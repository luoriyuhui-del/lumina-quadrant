package com.luminaquadrant.focus;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.when;

import com.luminaquadrant.common.api.ApiException;
import com.luminaquadrant.task.TaskEntity;
import com.luminaquadrant.task.TaskMapper;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class FocusSessionServiceTest {

  private static final Clock FIXED_CLOCK =
      Clock.fixed(Instant.parse("2026-10-28T02:00:00Z"), ZoneOffset.UTC);

  @Mock private FocusSessionMapper focusSessionMapper;
  @Mock private TaskMapper taskMapper;
  private FocusSessionService service;

  @BeforeEach
  void setUp() {
    service = new FocusSessionService(focusSessionMapper, taskMapper, FIXED_CLOCK);
  }

  @Test
  void recordsValidFocusSessionForOwnedTask() {
    TaskEntity task = new TaskEntity();
    task.setId(12L);
    task.setUserId(7L);
    when(taskMapper.selectOne(any())).thenReturn(task);
    doAnswer(
            invocation -> {
              FocusSessionEntity entity = invocation.getArgument(0);
              entity.setId(88L);
              return 1;
            })
        .when(focusSessionMapper)
        .insert(any(FocusSessionEntity.class));

    FocusSessionResponse response =
        service.record(
            7L, new CreateFocusSessionRequest(12L, "focus", 1500, 1500, true, null, null));

    assertThat(response.id()).isEqualTo(88L);
    assertThat(response.taskId()).isEqualTo(12L);
    assertThat(response.mode()).isEqualTo("focus");
    assertThat(response.completed()).isTrue();
    assertThat(response.endedAt()).isEqualTo(FIXED_CLOCK.instant());
    assertThat(response.startedAt()).isEqualTo(FIXED_CLOCK.instant().minusSeconds(1500));
  }

  @Test
  void rejectsInvalidModeAndUnownedTask() {
    assertThatThrownBy(
            () ->
                service.record(
                    7L, new CreateFocusSessionRequest(null, "turbo", 600, 600, true, null, null)))
        .isInstanceOfSatisfying(
            ApiException.class, error -> assertThat(error.getStatus().value()).isEqualTo(400));

    when(taskMapper.selectOne(any())).thenReturn(null);
    assertThatThrownBy(
            () ->
                service.record(
                    7L, new CreateFocusSessionRequest(99L, "warmup", 120, 120, true, null, null)))
        .isInstanceOfSatisfying(
            ApiException.class, error -> assertThat(error.getStatus().value()).isEqualTo(404));
  }

  @Test
  void aggregatesDailyFocusMinutesUsingShanghaiDateBoundary() {
    FocusSessionEntity s1 = new FocusSessionEntity();
    s1.setStartedAt(Instant.parse("2026-10-27T15:30:00Z")); // 2026-10-27 23:30 Shanghai
    s1.setActualSeconds(900); // 15 min
    FocusSessionEntity s2 = new FocusSessionEntity();
    s2.setStartedAt(Instant.parse("2026-10-27T16:15:00Z")); // 2026-10-28 00:15 Shanghai
    s2.setActualSeconds(1500); // 25 min
    when(focusSessionMapper.selectList(any())).thenReturn(List.of(s1, s2));

    FocusSummaryResponse summary = service.summary(7L, 7);

    assertThat(summary.totalSessions()).isEqualTo(2);
    assertThat(summary.totalMinutes()).isEqualTo(40);
    assertThat(summary.dailyMinutes().get(LocalDate.of(2026, 10, 27))).isEqualTo(15);
    assertThat(summary.dailyMinutes().get(LocalDate.of(2026, 10, 28))).isEqualTo(25);
  }
}
