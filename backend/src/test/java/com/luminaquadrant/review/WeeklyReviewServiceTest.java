package com.luminaquadrant.review;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.luminaquadrant.statistics.DailyStatistics;
import com.luminaquadrant.statistics.DailyStatisticsService;
import com.luminaquadrant.task.Quadrant;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.DuplicateKeyException;

@ExtendWith(MockitoExtension.class)
class WeeklyReviewServiceTest {

  @Mock private WeeklyReviewMapper weeklyReviewMapper;
  @Mock private DailyReviewMapper dailyReviewMapper;
  @Mock private DailyStatisticsService statisticsService;
  private WeeklyReviewService service;

  @BeforeEach
  void setUp() {
    service = new WeeklyReviewService(weeklyReviewMapper, dailyReviewMapper, statisticsService);
  }

  @Test
  void normalizesAnyDayInWeekToMondayAndAggregatesStatistics() {
    // 2026-12-02 is Wednesday -> Monday is 2026-11-30, Sunday is 2026-12-06
    LocalDate wednesday = LocalDate.of(2026, 12, 2);
    LocalDate monday = LocalDate.of(2026, 11, 30);
    LocalDate sunday = LocalDate.of(2026, 12, 6);

    Map<LocalDate, DailyStatistics> range = new LinkedHashMap<>();
    range.put(monday, new DailyStatistics(2, 2, new BigDecimal("1.0000"), 1, 0, 45));
    range.put(wednesday, new DailyStatistics(3, 2, new BigDecimal("0.6667"), 2, 1, 30));
    when(statisticsService.forRange(7L, monday, sunday)).thenReturn(range);
    when(statisticsService.quadrantBreakdown(7L, monday, sunday))
        .thenReturn(Map.of(Quadrant.Q1, 1, Quadrant.Q2, 2, Quadrant.Q3, 1, Quadrant.Q4, 0));
    DailyReviewEntity r1 = new DailyReviewEntity();
    DailyReviewEntity r2 = new DailyReviewEntity();
    when(dailyReviewMapper.selectList(any())).thenReturn(List.of(r1, r2));
    when(weeklyReviewMapper.selectOne(any())).thenReturn(null);

    WeeklyReviewResponse response = service.get(7L, wednesday);

    assertThat(response.weekStart()).isEqualTo(monday);
    assertThat(response.weekEnd()).isEqualTo(sunday);
    assertThat(response.exists()).isFalse();
    assertThat(response.statistics().plannedCount()).isEqualTo(5);
    assertThat(response.statistics().completedCount()).isEqualTo(4);
    assertThat(response.statistics().completionRate()).isEqualByComparingTo("0.8000");
    assertThat(response.statistics().totalFocusMinutes()).isEqualTo(75);
    assertThat(response.statistics().reviewedDays()).isEqualTo(2);
    assertThat(response.statistics().quadrantBreakdown().get(Quadrant.Q2)).isEqualTo(2);
  }

  @Test
  void putCreatesWeeklyReviewWhenMissing() {
    LocalDate monday = LocalDate.of(2026, 11, 30);
    WeeklyReviewEntity saved = new WeeklyReviewEntity();
    saved.setId(10L);
    saved.setUserId(7L);
    saved.setWeekStart(monday);
    saved.setHighlights("稳步推进阶段一");
    when(weeklyReviewMapper.selectOne(any())).thenReturn(null, saved);
    when(statisticsService.forRange(eq(7L), eq(monday), eq(monday.plusDays(6))))
        .thenReturn(Map.of());
    when(statisticsService.quadrantBreakdown(eq(7L), eq(monday), eq(monday.plusDays(6))))
        .thenReturn(DailyStatisticsService.emptyQuadrantBreakdown());
    when(dailyReviewMapper.selectList(any())).thenReturn(List.of());

    WeeklyReviewResponse response =
        service.put(
            7L,
            LocalDate.of(2026, 12, 3),
            new UpsertWeeklyReviewRequest("  稳步推进阶段一  ", null, "开启阶段二"));

    verify(weeklyReviewMapper).insert(any(WeeklyReviewEntity.class));
    assertThat(response.exists()).isTrue();
    assertThat(response.highlights()).isEqualTo("稳步推进阶段一");
  }

  @Test
  void putRecoversFromConcurrentDuplicateInsertByUpdatingExistingWeeklyReview() {
    LocalDate monday = LocalDate.of(2026, 11, 30);
    WeeklyReviewEntity concurrent = new WeeklyReviewEntity();
    concurrent.setId(22L);
    concurrent.setUserId(7L);
    concurrent.setWeekStart(monday);
    concurrent.setHighlights("并发幂等写入");
    when(weeklyReviewMapper.selectOne(any())).thenReturn(null, concurrent, concurrent);
    when(weeklyReviewMapper.insert(any(WeeklyReviewEntity.class)))
        .thenThrow(new DuplicateKeyException("duplicate key"));
    when(statisticsService.forRange(eq(7L), eq(monday), eq(monday.plusDays(6))))
        .thenReturn(Map.of());
    when(statisticsService.quadrantBreakdown(eq(7L), eq(monday), eq(monday.plusDays(6))))
        .thenReturn(DailyStatisticsService.emptyQuadrantBreakdown());
    when(dailyReviewMapper.selectList(any())).thenReturn(List.of());

    WeeklyReviewResponse response =
        service.put(
            7L, LocalDate.of(2026, 12, 3), new UpsertWeeklyReviewRequest("并发幂等写入", null, null));

    verify(weeklyReviewMapper).update(isNull(), any());
    assertThat(response.exists()).isTrue();
    assertThat(response.highlights()).isEqualTo("并发幂等写入");
  }
}
