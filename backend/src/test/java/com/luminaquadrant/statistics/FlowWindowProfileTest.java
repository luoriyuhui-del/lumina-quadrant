package com.luminaquadrant.statistics;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.luminaquadrant.focus.FocusSessionEntity;
import com.luminaquadrant.focus.FocusSessionMapper;
import com.luminaquadrant.task.TaskEntity;
import com.luminaquadrant.task.TaskMapper;
import com.luminaquadrant.task.TaskStatus;
import java.time.LocalDate;
import java.time.ZonedDateTime;
import java.util.List;
import org.junit.jupiter.api.Test;

class FlowWindowProfileTest {

  private final TaskMapper taskMapper = mock(TaskMapper.class);
  private final FocusSessionMapper focusMapper = mock(FocusSessionMapper.class);
  private final DailyStatisticsService service =
      new DailyStatisticsService(taskMapper, focusMapper);

  @Test
  void staysLockedWhenSampleCountBelowThreshold() {
    when(focusMapper.selectList(any())).thenReturn(List.of());
    when(taskMapper.selectList(any())).thenReturn(List.of());

    FlowWindowProfile profile =
        service.flowWindowProfile(1L, LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 7));

    assertThat(profile.unlocked()).isFalse();
    assertThat(profile.sampleCount()).isZero();
    assertThat(profile.slots()).hasSize(4);
    assertThat(profile.insight()).contains("5");
  }

  @Test
  void unlocksAndIdentifiesMorningGoldenWindow() {
    FocusSessionEntity morningFocus = new FocusSessionEntity();
    morningFocus.setStartedAt(ZonedDateTime.parse("2026-12-07T09:30:00+08:00").toInstant());
    morningFocus.setActualSeconds(45 * 60);

    FocusSessionEntity afternoonFocus = new FocusSessionEntity();
    afternoonFocus.setStartedAt(ZonedDateTime.parse("2026-12-07T15:00:00+08:00").toInstant());
    afternoonFocus.setActualSeconds(15 * 60);

    when(focusMapper.selectList(any())).thenReturn(List.of(morningFocus, afternoonFocus));
    when(taskMapper.selectList(any()))
        .thenReturn(
            List.of(
                completedTask("2026-12-07T10:00:00+08:00", true, false),
                completedTask("2026-12-07T10:45:00+08:00", true, false),
                completedTask("2026-12-07T11:15:00+08:00", true, true)));

    FlowWindowProfile profile =
        service.flowWindowProfile(1L, LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 7));

    assertThat(profile.unlocked()).isTrue();
    assertThat(profile.sampleCount()).isEqualTo(5);
    assertThat(profile.bestWindowKey()).isEqualTo("MORNING");
    assertThat(profile.insight()).contains("清晨与上午");
    assertThat(profile.insight()).contains("Q2");
  }

  private static TaskEntity completedTask(String isoTime, boolean important, boolean urgent) {
    TaskEntity entity = new TaskEntity();
    entity.setStatus(TaskStatus.COMPLETED);
    entity.setImportant(important);
    entity.setUrgent(urgent);
    entity.setCompletedAt(ZonedDateTime.parse(isoTime).toInstant());
    return entity;
  }
}
