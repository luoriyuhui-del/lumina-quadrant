package com.luminaquadrant.statistics;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.luminaquadrant.task.Quadrant;
import com.luminaquadrant.task.TaskEntity;
import com.luminaquadrant.task.TaskMapper;
import com.luminaquadrant.task.TaskStatus;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class DailyStatisticsServiceTest {

  private static final LocalDate DATE = LocalDate.of(2026, 10, 28);
  @Mock private TaskMapper taskMapper;
  @InjectMocks private DailyStatisticsService statisticsService;

  @Test
  void separatesPlannedCompletionFromActualCompletionAndCancellation() {
    List<TaskEntity> tasks =
        List.of(
            task(TaskStatus.COMPLETED, DATE, Instant.parse("2026-10-27T16:00:00Z"), true),
            task(TaskStatus.CANCELLED, DATE, null, false),
            task(
                TaskStatus.COMPLETED,
                DATE.minusDays(1),
                Instant.parse("2026-10-27T18:00:00Z"),
                false),
            task(TaskStatus.TODO, DATE.minusDays(1), null, true),
            task(TaskStatus.COMPLETED, DATE, Instant.parse("2026-10-28T16:00:00Z"), true),
            task(TaskStatus.TODO, DATE, null, false));
    when(taskMapper.selectList(any())).thenReturn(tasks);

    DailyStatistics result = statisticsService.forDate(7L, DATE);

    assertThat(result.plannedCount()).isEqualTo(3);
    assertThat(result.completedCount()).isEqualTo(2);
    assertThat(result.completionRate()).isEqualByComparingTo(new BigDecimal("0.6667"));
    assertThat(result.importantCompletedCount()).isEqualTo(1);
    assertThat(result.overdueCount()).isEqualTo(1);
    TrendDayResponse trend = TrendDayResponse.of(DATE, result, false);
    assertThat(trend.importantCompletionRatio()).isEqualByComparingTo(new BigDecimal("0.5000"));
  }

  @Test
  void emptyDatesHaveZeroCountsAndNullRatios() {
    when(taskMapper.selectList(any())).thenReturn(List.of());

    Map<LocalDate, DailyStatistics> result = statisticsService.forRange(7L, DATE, DATE.plusDays(2));

    assertThat(result).hasSize(3);
    assertThat(result.values())
        .allMatch(
            value ->
                value.plannedCount() == 0
                    && value.completedCount() == 0
                    && value.completionRate() == null);
    TrendDayResponse trend = TrendDayResponse.of(DATE, result.get(DATE), false);
    assertThat(trend.importantCompletionRatio()).isNull();
  }

  @Test
  void actualCompletionUsesShanghaiMidnight() {
    when(taskMapper.selectList(any()))
        .thenReturn(
            List.of(
                task(TaskStatus.COMPLETED, null, Instant.parse("2026-10-27T15:59:59Z"), true),
                task(TaskStatus.COMPLETED, null, Instant.parse("2026-10-27T16:00:00Z"), false)));

    Map<LocalDate, DailyStatistics> result =
        statisticsService.forRange(7L, DATE.minusDays(1), DATE);

    assertThat(result.get(DATE.minusDays(1)).completedCount()).isEqualTo(1);
    assertThat(result.get(DATE).completedCount()).isEqualTo(1);
  }

  @Test
  void summarizeRangeComputesDailyBreakdownAndFlowProfileInSingleQuery() {
    when(taskMapper.selectList(any()))
        .thenReturn(
            List.of(
                task(TaskStatus.COMPLETED, DATE, Instant.parse("2026-10-28T02:00:00Z"), true),
                task(TaskStatus.TODO, DATE.minusDays(2), null, true)));

    RangeStatisticsSummary summary =
        statisticsService.summarizeRange(7L, DATE.minusDays(1), DATE, true);

    assertThat(summary.daily().get(DATE.minusDays(1)).overdueCount()).isEqualTo(1);
    assertThat(summary.daily().get(DATE).overdueCount()).isEqualTo(1);
    assertThat(summary.daily().get(DATE).completedCount()).isEqualTo(1);
    assertThat(summary.quadrantBreakdown().get(Quadrant.Q2)).isEqualTo(1);
    assertThat(summary.flowProfile()).isNotNull();
    verify(taskMapper, times(1)).selectList(any());
  }

  private TaskEntity task(
      TaskStatus status, LocalDate plannedDate, Instant completedAt, boolean important) {
    TaskEntity task = new TaskEntity();
    task.setStatus(status);
    task.setPlannedDate(plannedDate);
    task.setCompletedAt(completedAt);
    task.setImportant(important);
    task.setUrgent(false);
    return task;
  }
}
