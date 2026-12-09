package com.luminaquadrant.review;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.luminaquadrant.statistics.DailyStatistics;
import com.luminaquadrant.statistics.DailyStatisticsService;
import com.luminaquadrant.sync.SyncEventHub;
import com.luminaquadrant.task.Quadrant;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

@Service
public class WeeklyReviewService {

  private final WeeklyReviewMapper weeklyReviewMapper;
  private final DailyReviewMapper dailyReviewMapper;
  private final DailyStatisticsService statisticsService;
  private final SyncEventHub syncEventHub;

  @Autowired
  public WeeklyReviewService(
      WeeklyReviewMapper weeklyReviewMapper,
      DailyReviewMapper dailyReviewMapper,
      DailyStatisticsService statisticsService,
      ObjectProvider<SyncEventHub> syncEventHubProvider) {
    this(
        weeklyReviewMapper,
        dailyReviewMapper,
        statisticsService,
        syncEventHubProvider.getIfAvailable());
  }

  public WeeklyReviewService(
      WeeklyReviewMapper weeklyReviewMapper,
      DailyReviewMapper dailyReviewMapper,
      DailyStatisticsService statisticsService) {
    this(weeklyReviewMapper, dailyReviewMapper, statisticsService, (SyncEventHub) null);
  }

  WeeklyReviewService(
      WeeklyReviewMapper weeklyReviewMapper,
      DailyReviewMapper dailyReviewMapper,
      DailyStatisticsService statisticsService,
      SyncEventHub syncEventHub) {
    this.weeklyReviewMapper = weeklyReviewMapper;
    this.dailyReviewMapper = dailyReviewMapper;
    this.statisticsService = statisticsService;
    this.syncEventHub = syncEventHub;
  }

  public WeeklyReviewResponse get(Long userId, LocalDate anyDateInWeek) {
    LocalDate weekStart = normalizeWeekStart(anyDateInWeek);
    return WeeklyReviewResponse.of(
        weekStart, find(userId, weekStart), aggregateStatistics(userId, weekStart));
  }

  public WeeklyReviewResponse put(
      Long userId, LocalDate anyDateInWeek, UpsertWeeklyReviewRequest request) {
    LocalDate weekStart = normalizeWeekStart(anyDateInWeek);
    String highlights = normalize(request.highlights());
    String blockers = normalize(request.blockers());
    String nextWeekFocus = normalize(request.nextWeekFocus());
    WeeklyReviewEntity existing = find(userId, weekStart);
    if (existing == null) {
      WeeklyReviewEntity entity = new WeeklyReviewEntity();
      entity.setUserId(userId);
      entity.setWeekStart(weekStart);
      entity.setHighlights(highlights);
      entity.setBlockers(blockers);
      entity.setNextWeekFocus(nextWeekFocus);
      try {
        weeklyReviewMapper.insert(entity);
      } catch (DuplicateKeyException ignored) {
        // 并发双击首次保存同一周复盘：唯一键兜底后自动转为幂等更新，避免 409/500
        WeeklyReviewEntity concurrent = find(userId, weekStart);
        if (concurrent != null) {
          updateExisting(concurrent.getId(), userId, highlights, blockers, nextWeekFocus);
        }
      }
    } else {
      updateExisting(existing.getId(), userId, highlights, blockers, nextWeekFocus);
    }
    if (syncEventHub != null) {
      syncEventHub.publish(userId, "REVIEW", "UPDATED", null, weekStart.toString());
    }
    return get(userId, weekStart);
  }

  private void updateExisting(
      Long id, Long userId, String highlights, String blockers, String nextWeekFocus) {
    weeklyReviewMapper.update(
        null,
        Wrappers.<WeeklyReviewEntity>lambdaUpdate()
            .eq(WeeklyReviewEntity::getId, id)
            .eq(WeeklyReviewEntity::getUserId, userId)
            .set(WeeklyReviewEntity::getHighlights, highlights)
            .set(WeeklyReviewEntity::getBlockers, blockers)
            .set(WeeklyReviewEntity::getNextWeekFocus, nextWeekFocus));
  }

  public static LocalDate normalizeWeekStart(LocalDate date) {
    return date.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
  }

  private WeeklyStatistics aggregateStatistics(Long userId, LocalDate weekStart) {
    LocalDate weekEnd = weekStart.plusDays(6);
    Map<LocalDate, DailyStatistics> dailyMap =
        statisticsService.forRange(userId, weekStart, weekEnd);
    int planned = dailyMap.values().stream().mapToInt(DailyStatistics::plannedCount).sum();
    int completed = dailyMap.values().stream().mapToInt(DailyStatistics::completedCount).sum();
    int totalFocusMinutes =
        dailyMap.values().stream().mapToInt(DailyStatistics::focusMinutes).sum();
    BigDecimal rate =
        planned == 0
            ? null
            : BigDecimal.valueOf(Math.min(completed, planned))
                .divide(BigDecimal.valueOf(planned), 4, RoundingMode.HALF_UP);

    Map<Quadrant, Integer> breakdown =
        statisticsService.quadrantBreakdown(userId, weekStart, weekEnd);
    if (breakdown == null || breakdown.isEmpty()) {
      breakdown = DailyStatisticsService.emptyQuadrantBreakdown();
    }
    List<DailyReviewEntity> dailyReviews =
        dailyReviewMapper.selectList(
            Wrappers.<DailyReviewEntity>lambdaQuery()
                .eq(DailyReviewEntity::getUserId, userId)
                .ge(DailyReviewEntity::getReviewDate, weekStart)
                .le(DailyReviewEntity::getReviewDate, weekEnd));
    int reviewedDays = dailyReviews == null ? 0 : dailyReviews.size();

    return new WeeklyStatistics(
        planned, completed, rate, breakdown, totalFocusMinutes, reviewedDays);
  }

  private WeeklyReviewEntity find(Long userId, LocalDate weekStart) {
    return weeklyReviewMapper.selectOne(
        Wrappers.<WeeklyReviewEntity>lambdaQuery()
            .eq(WeeklyReviewEntity::getUserId, userId)
            .eq(WeeklyReviewEntity::getWeekStart, weekStart));
  }

  private String normalize(String value) {
    return StringUtils.hasText(value) ? value.trim() : null;
  }
}
