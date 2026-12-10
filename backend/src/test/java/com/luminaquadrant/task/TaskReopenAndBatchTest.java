package com.luminaquadrant.task;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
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
  void batchCreateCreatesAllTasksInOrderWithSingleBatchInsert() {
    AtomicLong seq = new AtomicLong(10L);
    when(taskMapper.selectList(any())).thenReturn(List.of());
    doAnswer(
            invocation -> {
              @SuppressWarnings("unchecked")
              List<TaskEntity> batch = invocation.getArgument(0);
              for (TaskEntity entity : batch) {
                entity.setId(seq.incrementAndGet());
              }
              return batch.size();
            })
        .when(taskMapper)
        .insertBatch(any());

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
            null);
    CreateTaskRequest r2 =
        new CreateTaskRequest(
            "整理上线清单",
            null,
            null,
            true,
            true,
            LocalDate.of(2026, 12, 2),
            null,
            null,
            null,
            null,
            null,
            null,
            null);
    CreateTaskRequest r3 =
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
            null);

    List<TaskResponse> created =
        taskService.batchCreate(7L, new BatchCreateTasksRequest(List.of(r1, r2, r3)));

    assertThat(created).hasSize(3);
    assertThat(created.get(0).quadrant()).isEqualTo(Quadrant.Q1);
    assertThat(created.get(0).order()).isEqualTo(1024L);
    assertThat(created.get(1).quadrant()).isEqualTo(Quadrant.Q1);
    assertThat(created.get(1).order()).isEqualTo(2048L);
    assertThat(created.get(2).quadrant()).isEqualTo(Quadrant.Q3);
    assertThat(created.get(2).order()).isEqualTo(1024L);
    // Q1 + Q3 仅预查 2 次 max(sort_order) + 1 次批量 insertBatch，绝不逐条 insert
    verify(taskMapper, times(2)).selectList(any());
    verify(taskMapper, times(1)).insertBatch(any());
    verify(taskMapper, never()).insert(any(TaskEntity.class));
  }

  @Test
  void batchCreateGuardsAgainstInvalidUserNullItemAndMissingGeneratedId() {
    assertThatThrownBy(() -> taskService.batchCreate(0L, new BatchCreateTasksRequest(List.of())))
        .isInstanceOfSatisfying(
            ApiException.class, error -> assertThat(error.getStatus().value()).isEqualTo(401));

    assertThatThrownBy(
            () ->
                taskService.batchCreate(
                    7L,
                    new BatchCreateTasksRequest(java.util.Arrays.asList((CreateTaskRequest) null))))
        .isInstanceOfSatisfying(
            ApiException.class, error -> assertThat(error.getStatus().value()).isEqualTo(400));

    CreateTaskRequest valid =
        new CreateTaskRequest(
            "Valid task",
            null,
            null,
            true,
            false,
            LocalDate.of(2026, 12, 2),
            null,
            null,
            null,
            null,
            null,
            null,
            null);
    when(taskMapper.selectList(any())).thenReturn(List.of());
    when(taskMapper.insertBatch(any())).thenReturn(1);
    assertThatThrownBy(
            () -> taskService.batchCreate(7L, new BatchCreateTasksRequest(List.of(valid))))
        .isInstanceOf(IllegalStateException.class)
        .hasMessageContaining("generated task id");
  }
}
