package com.luminaquadrant.task;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.baomidou.mybatisplus.core.conditions.update.LambdaUpdateWrapper;
import com.luminaquadrant.common.api.ApiException;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class TaskServiceTest {

  private static final Instant NOW = Instant.parse("2026-10-27T16:30:00Z");
  private static final LocalDate SHANGHAI_TODAY = LocalDate.of(2026, 10, 28);

  @Mock private TaskMapper taskMapper;
  private TaskService taskService;

  @org.junit.jupiter.api.BeforeAll
  static void initializeTableInfo() {
    com.baomidou.mybatisplus.core.metadata.TableInfoHelper.initTableInfo(
        new org.apache.ibatis.builder.MapperBuilderAssistant(
            new com.baomidou.mybatisplus.core.MybatisConfiguration(), ""),
        TaskEntity.class);
  }

  @BeforeEach
  void setUp() {
    taskService = new TaskService(taskMapper, Clock.fixed(NOW, ZoneOffset.UTC));
  }

  @ParameterizedTest
  @CsvSource({"true,true,Q1", "true,false,Q2", "false,true,Q3", "false,false,Q4"})
  void calculatesQuadrant(boolean important, boolean urgent, Quadrant expected) {
    assertThat(Quadrant.from(important, urgent)).isEqualTo(expected);
  }

  @Test
  void createsTodoWithTrimmedTitleAndCurrentUser() {
    TaskService service = taskService;
    CreateTaskRequest request =
        new CreateTaskRequest("  Important work  ", "notes", true, false, null);

    TaskResponse response = service.create(7L, request);

    ArgumentCaptor<TaskEntity> captor = ArgumentCaptor.forClass(TaskEntity.class);
    verify(taskMapper).insert(captor.capture());
    assertThat(captor.getValue().getUserId()).isEqualTo(7L);
    assertThat(captor.getValue().getTitle()).isEqualTo("Important work");
    assertThat(captor.getValue().getStatus()).isEqualTo(TaskStatus.TODO);
    assertThat(response.quadrant()).isEqualTo(Quadrant.Q2);
  }

  @Test
  void missingOrForeignTaskReturnsNotFound() {
    when(taskMapper.selectOne(any())).thenReturn(null);

    assertThatThrownBy(() -> taskService.get(7L, 42L))
        .isInstanceOfSatisfying(
            ApiException.class, error -> assertThat(error.getStatus().value()).isEqualTo(404));
  }

  @Test
  void patchCanClearNotesAndPlannedDateWithoutChangingStatus() {
    TaskEntity existing = task(TaskStatus.IN_PROGRESS);
    when(taskMapper.selectOne(any())).thenReturn(existing);
    when(taskMapper.update(isNull(), any())).thenReturn(1);
    UpdateTaskRequest request = new UpdateTaskRequest();
    request.setNotes(null);
    request.setPlannedDate(null);

    taskService.update(7L, 42L, request);

    ArgumentCaptor<LambdaUpdateWrapper<TaskEntity>> captor =
        ArgumentCaptor.forClass(LambdaUpdateWrapper.class);
    verify(taskMapper).update(isNull(), captor.capture());
    assertThat(captor.getValue().getSqlSet()).contains("notes=", "planned_date=");
    assertThat(captor.getValue().getParamNameValuePairs().values())
        .contains(null, null)
        .doesNotContain(TaskStatus.COMPLETED, TaskStatus.CANCELLED);
    assertThat(captor.getValue().getSqlSet())
        .doesNotContain("status", "started_at", "completed_at");
  }

  @Test
  void startRecordsTimeAndRequiresTodo() {
    TaskEntity existing = task(TaskStatus.TODO);
    when(taskMapper.selectOne(any())).thenReturn(existing);
    when(taskMapper.update(isNull(), any())).thenReturn(1);

    taskService.start(7L, 42L);

    ArgumentCaptor<LambdaUpdateWrapper<TaskEntity>> captor =
        ArgumentCaptor.forClass(LambdaUpdateWrapper.class);
    verify(taskMapper).update(isNull(), captor.capture());
    assertThat(captor.getValue().getSqlSet()).contains("status=", "started_at=");
    assertThat(captor.getValue().getParamNameValuePairs()).containsValue(NOW);
  }

  @Test
  void todoCanCompleteDirectlyWithoutStartedAt() {
    TaskEntity existing = task(TaskStatus.TODO);
    when(taskMapper.selectOne(any())).thenReturn(existing);
    when(taskMapper.update(isNull(), any())).thenReturn(1);

    taskService.complete(7L, 42L);

    ArgumentCaptor<LambdaUpdateWrapper<TaskEntity>> captor =
        ArgumentCaptor.forClass(LambdaUpdateWrapper.class);
    verify(taskMapper).update(isNull(), captor.capture());
    assertThat(captor.getValue().getSqlSet())
        .contains("completed_at=")
        .doesNotContain("started_at=");
  }

  @ParameterizedTest
  @CsvSource({"COMPLETED", "CANCELLED"})
  void terminalTasksRejectEveryAction(TaskStatus status) {
    when(taskMapper.selectOne(any())).thenReturn(task(status));

    for (String action : List.of("start", "complete", "cancel", "postpone")) {
      assertThatThrownBy(() -> invokeAction(action))
          .isInstanceOfSatisfying(
              ApiException.class, error -> assertThat(error.getStatus().value()).isEqualTo(409));
    }
  }

  @Test
  void failedConditionalUpdateReturnsConflict() {
    when(taskMapper.selectOne(any())).thenReturn(task(TaskStatus.IN_PROGRESS));
    when(taskMapper.update(isNull(), any())).thenReturn(0);

    assertThatThrownBy(() -> taskService.complete(7L, 42L))
        .isInstanceOfSatisfying(
            ApiException.class, error -> assertThat(error.getStatus().value()).isEqualTo(409));
  }

  @Test
  void postponeUsesTomorrowInShanghai() {
    TaskEntity existing = task(TaskStatus.IN_PROGRESS);
    when(taskMapper.selectOne(any())).thenReturn(existing);
    when(taskMapper.update(isNull(), any())).thenReturn(1);

    taskService.postpone(7L, 42L);

    ArgumentCaptor<LambdaUpdateWrapper<TaskEntity>> captor =
        ArgumentCaptor.forClass(LambdaUpdateWrapper.class);
    verify(taskMapper).update(isNull(), captor.capture());
    assertThat(captor.getValue().getParamNameValuePairs())
        .containsValue(SHANGHAI_TODAY.plusDays(1));
  }

  @Test
  void todayUsesShanghaiDayBoundariesAndSeparateGroups() {
    TaskEntity overdue = task(TaskStatus.TODO);
    TaskEntity today = task(TaskStatus.IN_PROGRESS);
    TaskEntity completed = task(TaskStatus.COMPLETED);
    // GET /today 纯只读，不再执行重复任务写操作，直接查逾期/今日/今日已完成 3 组
    when(taskMapper.selectList(any()))
        .thenReturn(new ArrayList<>(List.of(overdue)))
        .thenReturn(new ArrayList<>(List.of(today)))
        .thenReturn(new ArrayList<>(List.of(completed)));

    TodayTasksResponse response = taskService.today(7L);

    assertThat(response.overdue()).containsExactly(TaskResponse.from(overdue));
    assertThat(response.today()).containsExactly(TaskResponse.from(today));
    assertThat(response.completedToday()).containsExactly(TaskResponse.from(completed));
    verify(taskMapper, never()).insert(any(TaskEntity.class));
  }

  @Test
  void listPageUsesSqlCountAndShortCircuitsOutOfRangePages() {
    when(taskMapper.selectCount(any())).thenReturn(2L);
    when(taskMapper.selectList(any())).thenReturn(new ArrayList<>(List.of(task(TaskStatus.TODO))));

    TaskPageResponse firstPage = taskService.listPage(7L, null, null, null, 0, 1);
    assertThat(firstPage.total()).isEqualTo(2L);
    assertThat(firstPage.items()).hasSize(1);
    assertThat(firstPage.hasMore()).isTrue();

    TaskPageResponse emptyPage = taskService.listPage(7L, null, null, null, 5, 1);
    assertThat(emptyPage.total()).isEqualTo(2L);
    assertThat(emptyPage.items()).isEmpty();
    assertThat(emptyPage.hasMore()).isFalse();
    verify(taskMapper, times(1)).selectList(any());
  }

  @Test
  void rollRecurringTasksSpawnsDueInstanceExplicitly() {
    TaskEntity completedDaily = task(TaskStatus.COMPLETED);
    completedDaily.setRepeatFreq("daily");
    completedDaily.setPlannedDate(SHANGHAI_TODAY.minusDays(1));
    completedDaily.setCompletedAt(NOW.minusSeconds(86_400));
    when(taskMapper.selectList(any()))
        .thenReturn(new ArrayList<>(List.of(completedDaily)))
        .thenReturn(new ArrayList<>());

    int spawned = taskService.rollRecurringTasksForUser(7L);

    assertThat(spawned).isEqualTo(1);
    verify(taskMapper).insert(any(TaskEntity.class));
  }

  @Test
  void createsCompleteDetailsAndCalculatesUtcReminder() {
    CreateTaskRequest request =
        new CreateTaskRequest(
            "Detailed",
            "notes",
            "  打开编辑器的空文件  ",
            true,
            false,
            null,
            new RepeatDetails("weekly", null),
            List.of(new SubtaskDetails(null, "First step", false, 0)),
            45,
            new ReminderDetails("30m", null, null),
            new DueDetails("exact", LocalDate.of(2026, 10, 29), java.time.LocalTime.of(12, 0)),
            List.of("笔记", "笔记"),
            List.of(42L));
    when(taskMapper.selectList(any())).thenReturn(new ArrayList<>(List.of(task(TaskStatus.TODO))));

    TaskResponse response = taskService.create(7L, request);

    assertThat(response.firstStep()).isEqualTo("打开编辑器的空文件");
    assertThat(response.repeat().freq()).isEqualTo("weekly");
    assertThat(response.subtasks().getFirst().id()).isNotBlank();
    assertThat(response.estimateMinutes()).isEqualTo(45);
    assertThat(response.reminder().minutesBefore()).isEqualTo(30);
    assertThat(response.reminder().notifyAt()).isEqualTo(Instant.parse("2026-10-29T03:30:00Z"));
    assertThat(response.due().at()).isEqualTo(java.time.LocalTime.NOON);
    assertThat(response.tags()).containsExactly("笔记");
    assertThat(response.order()).isEqualTo(1024L);
  }

  @Test
  void rejectsCyclicDependencies() {
    TaskEntity existing = task(TaskStatus.TODO);
    TaskEntity other = task(TaskStatus.TODO);
    other.setId(43L);
    other.setDependsOn("[42]");
    when(taskMapper.selectOne(any())).thenReturn(existing);
    when(taskMapper.selectList(any())).thenReturn(new ArrayList<>(List.of(existing, other)));
    UpdateTaskRequest request = new UpdateTaskRequest();
    request.setDependsOn(List.of(43L));

    assertThatThrownBy(() -> taskService.update(7L, 42L, request))
        .isInstanceOfSatisfying(
            ApiException.class, error -> assertThat(error.getStatus().value()).isEqualTo(400));
  }

  @Test
  void rejectsMultiHopCyclicDependenciesOnDemand() {
    TaskEntity existing = task(TaskStatus.TODO);
    TaskEntity hop1 = task(TaskStatus.TODO);
    hop1.setId(43L);
    hop1.setDependsOn("[44]");
    TaskEntity hop2 = task(TaskStatus.TODO);
    hop2.setId(44L);
    hop2.setDependsOn("[42]");
    when(taskMapper.selectOne(any())).thenReturn(existing);
    when(taskMapper.selectList(any()))
        .thenReturn(new ArrayList<>(List.of(hop1)))
        .thenReturn(new ArrayList<>(List.of(hop2)));
    UpdateTaskRequest request = new UpdateTaskRequest();
    request.setDependsOn(List.of(43L));

    assertThatThrownBy(() -> taskService.update(7L, 42L, request))
        .isInstanceOfSatisfying(
            ApiException.class, error -> assertThat(error.getStatus().value()).isEqualTo(400));
  }

  @Test
  void movesTaskIntoTargetQuadrantBetweenPeers() {
    TaskEntity existing = task(TaskStatus.TODO);
    TaskEntity first = task(TaskStatus.TODO);
    first.setId(43L);
    first.setImportant(true);
    first.setUrgent(true);
    first.setSortOrder(1024L);
    TaskEntity second = task(TaskStatus.TODO);
    second.setId(44L);
    second.setImportant(true);
    second.setUrgent(true);
    second.setSortOrder(2048L);
    when(taskMapper.selectOne(any())).thenReturn(existing);
    when(taskMapper.selectList(any())).thenReturn(new ArrayList<>(List.of(first, second)));
    when(taskMapper.update(isNull(), any())).thenReturn(1);

    TaskResponse response = taskService.move(7L, 42L, new MoveTaskRequest(Quadrant.Q1, 43L, 44L));

    assertThat(response.quadrant()).isEqualTo(Quadrant.Q1);
    assertThat(response.order()).isEqualTo(1536L);
  }

  @Test
  void stopsInProgressTaskBackToTodoAndClearsStartedAt() {
    TaskEntity inProgress = task(TaskStatus.IN_PROGRESS);
    inProgress.setStartedAt(NOW);
    TaskEntity stopped = task(TaskStatus.TODO);
    stopped.setStartedAt(null);
    when(taskMapper.selectOne(any())).thenReturn(inProgress, stopped);
    when(taskMapper.update(isNull(), any())).thenReturn(1);

    TaskResponse response = taskService.stop(7L, 42L);

    assertThat(response.status()).isEqualTo(TaskStatus.TODO);
    assertThat(response.startedAt()).isNull();
  }

  @Test
  void rejectsStoppingTaskThatIsNotInProgress() {
    when(taskMapper.selectOne(any())).thenReturn(task(TaskStatus.TODO));

    assertThatThrownBy(() -> taskService.stop(7L, 42L))
        .isInstanceOfSatisfying(
            ApiException.class, error -> assertThat(error.getStatus().value()).isEqualTo(409));
  }

  private TaskEntity task(TaskStatus status) {
    TaskEntity task = new TaskEntity();
    task.setId(42L);
    task.setUserId(7L);
    task.setTitle("Task");
    task.setImportant(true);
    task.setUrgent(false);
    task.setStatus(status);
    task.setPlannedDate(SHANGHAI_TODAY);
    task.setCreatedAt(NOW);
    task.setUpdatedAt(NOW);
    return task;
  }

  private void invokeAction(String action) {
    switch (action) {
      case "start" -> taskService.start(7L, 42L);
      case "complete" -> taskService.complete(7L, 42L);
      case "cancel" -> taskService.cancel(7L, 42L);
      case "postpone" -> taskService.postpone(7L, 42L);
      default -> throw new IllegalArgumentException(action);
    }
  }
}
