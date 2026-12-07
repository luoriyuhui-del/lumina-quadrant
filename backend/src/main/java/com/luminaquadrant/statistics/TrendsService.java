package com.luminaquadrant.statistics;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.luminaquadrant.common.api.ApiException;
import com.luminaquadrant.restday.RestDayService;
import com.luminaquadrant.review.DailyReviewEntity;
import com.luminaquadrant.review.DailyReviewMapper;
import com.luminaquadrant.task.Quadrant;
import com.luminaquadrant.task.TaskService;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

@Service
public class TrendsService {

  /** 展示窗口白名单：一周、一月、季度、半年、一年。 */
  private static final Set<Integer> ALLOWED_DAYS = Set.of(7, 30, 90, 180, 365);

  private final DailyStatisticsService statisticsService;
  private final DailyReviewMapper reviewMapper;
  private final RestDayService restDayService;
  private final Clock clock;

  @Autowired
  public TrendsService(
      DailyStatisticsService statisticsService,
      DailyReviewMapper reviewMapper,
      RestDayService restDayService,
      Clock clock) {
    this.statisticsService = statisticsService;
    this.reviewMapper = reviewMapper;
    this.restDayService = restDayService;
    this.clock = clock;
  }

  public TrendsService(
      DailyStatisticsService statisticsService, DailyReviewMapper reviewMapper, Clock clock) {
    this(statisticsService, reviewMapper, null, clock);
  }

  public TrendsResponse get(Long userId, int days) {
    if (!ALLOWED_DAYS.contains(days)) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST, "INVALID_TREND_DAYS", "趋势统计天数仅支持 7、30、90、180 或 365");
    }
    LocalDate endDate = LocalDate.now(clock.withZone(TaskService.BUSINESS_ZONE));
    LocalDate startDate = endDate.minusDays(days - 1L);
    Map<LocalDate, DailyStatistics> statistics =
        statisticsService.forRange(userId, startDate, endDate);
    Map<Quadrant, Integer> breakdown =
        statisticsService.quadrantBreakdown(userId, startDate, endDate);
    if (breakdown == null || breakdown.isEmpty()) {
      breakdown = DailyStatisticsService.emptyQuadrantBreakdown();
    }
    Set<LocalDate> reviewDates =
        reviewMapper
            .selectList(
                Wrappers.<DailyReviewEntity>lambdaQuery()
                    .eq(DailyReviewEntity::getUserId, userId)
                    .ge(DailyReviewEntity::getReviewDate, startDate)
                    .le(DailyReviewEntity::getReviewDate, endDate))
            .stream()
            .map(DailyReviewEntity::getReviewDate)
            .collect(Collectors.toSet());
    Set<LocalDate> restDates =
        restDayService == null ? Set.of() : restDayService.datesInRange(userId, startDate, endDate);
    List<TrendDayResponse> items =
        statistics.entrySet().stream()
            .map(
                entry ->
                    TrendDayResponse.of(
                        entry.getKey(),
                        entry.getValue(),
                        reviewDates.contains(entry.getKey()),
                        restDates.contains(entry.getKey())))
            .toList();
    int totalFocusMinutes = items.stream().mapToInt(TrendDayResponse::focusMinutes).sum();
    FlowWindowProfile flowProfile =
        days <= 90 ? statisticsService.flowWindowProfile(userId, startDate, endDate) : null;
    return new TrendsResponse(
        days, startDate, endDate, totalFocusMinutes, breakdown, items, flowProfile);
  }
}
