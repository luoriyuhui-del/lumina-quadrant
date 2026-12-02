package com.luminaquadrant.task;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.luminaquadrant.common.api.ApiException;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class TaskReopenAndBatchTest {

  private static final Clock FIXED_CLOCK =
      Clock.fixed(Instant.parse("2026-12-02T04:00:00Z"), ZoneOffset.UTC);

  @Mock private TaskMapper taskMapper;
  private TaskService taskService;

  @BeforeAll
  static void initializeTableInfo() {
    com.baomidou.mybatisplus.core.metadata.TableInfoHelper.initTableInfo(
        new org.apache.ibatis.builder.MapperBuilderAssistant(
            new com.baomidou.mybatisplus.core.MybatisConfiguration(), ""),
        TaskEntity.class);
  }

  @BeforeEach
  void setUp() {
    taskService = new TaskService(taskMapper, FIXED_CLOCK);
  }

  @Test
  void reopenRestoresCompletedTaskToTodo() {
    TaskEntity completed = new TaskEntity();
    completed.setId(15L);
    completed.setUserId(7L);
    completed.setTitle("写架构文档");
    completed.setImportant(true);
    completed.setUrgent(false);
    completed.setStatus(TaskStatus.COMPLETED);
    completed.setCompletedAt(Instant.parse("2026-12-02T01:00:00Z"));

    TaskEntity reopened = new TaskEntity();
    reopened.setId(15L);
    reopened.setUserId(7L);
    reopened.setTitle("写架构文档");
    reopened.setImportant(true);
    reopened.setUrgent(false);
    reopened.setStatus(TaskStatus.TODO);
    reopened.setCompletedAt(null);

    when(taskMapper.selectOne(any())).thenReturn(completed, reopened);
    when(taskMapper.update(isNull(), any())).thenReturn(1);

    TaskResponse result = taskService.reopen(7L, 15L);

    assertThat(result.status()).isEqualTo(TaskStatus.TODO);
    assertThat(result.completedAt()).isNull();
    verify(taskMapper).update(isNull(), any());
  }

  @Test
  void reopenRejectsActiveTask() {
    TaskEntity active = new TaskEntity();
    active.setId(16L);
    active.setUserId(7L);
    active.setStatus(TaskStatus.TODO);
    when(taskMapper.selectOne(any())).thenReturn(active);

    assertThatThrownBy(() -> taskService.reopen(7L, 16L))
        .isInstanceOfSatisfying(
            ApiException.class, error -> assertThat(error.getStatus().value()).isEqualTo(409));
  }

  @Test
  void batchCreateCreatesAllTasksInOrder() {
    AtomicLong seq = new AtomicLong(10L);
    when(taskMapper.selectList(any())).thenReturn(List.of());
    doAnswer(
            invocation -> {
              TaskEntity entity = invocation.getArgument(0);
              entity.setId(seq.incrementAndGet());
              return 1;
            })
        .when(taskMapper)
        .insert(any(TaskEntity.class));

    CreateTaskRequest r1 =
        new CreateTaskRequest(
            "提交评审稿",
            null,
            "先导出 PDF",
            true,
            true,
            LocalDate.of(2026, 12, 2),
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null);
    CreateTaskRequest r2 =
        new CreateTaskRequest(
            "取快递",
            null,
            null,
            false,
            true,
            LocalDate.of(2026, 12, 2),
            null,
            null,
            null,
            null,
            null,
            null,
            null,
            null);

    List<TaskResponse> created =
        taskService.batchCreate(7L, new BatchCreateTasksRequest(List.of(r1, r2)));

    assertThat(created).hasSize(2);
    assertThat(created.get(0).quadrant()).isEqualTo(Quadrant.Q1);
    assertThat(created.get(0).postponeCount()).isZero();
    assertThat(created.get(1).quadrant()).isEqualTo(Quadrant.Q3);
  }
}
