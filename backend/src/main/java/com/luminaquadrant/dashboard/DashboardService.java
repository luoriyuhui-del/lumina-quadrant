package com.luminaquadrant.dashboard;

import com.luminaquadrant.ai.AiOrchestrator;
import com.luminaquadrant.ai.dto.MorningBriefingResponse;
import com.luminaquadrant.restday.RestDayResponse;
import com.luminaquadrant.restday.RestDayService;
import com.luminaquadrant.review.DailyReviewResponse;
import com.luminaquadrant.review.ReviewService;
import com.luminaquadrant.statistics.TrendsResponse;
import com.luminaquadrant.statistics.TrendsService;
import com.luminaquadrant.task.TaskResponse;
import com.luminaquadrant.task.TaskService;
import com.luminaquadrant.task.TodayTasksResponse;
import java.time.Clock;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

@Service
public class DashboardService {

  private static final Logger log = LoggerFactory.getLogger(DashboardService.class);
  private static final int FALLBACK_CANDIDATES_LIMIT = 12;
  private static final int RECENT_COMPLETED_LIMIT = 3;

  private final TaskService taskService;
  private final TrendsService trendsService;
  private final ReviewService reviewService;
  private final RestDayService restDayService;
  private final AiOrchestrator aiOrchestrator;
  private final Clock clock;

  @Autowired
  public DashboardService(
      TaskService taskService,
      TrendsService trendsService,
      ReviewService reviewService,
      RestDayService restDayService,
      ObjectProvider<AiOrchestrator> aiOrchestratorProvider,
      Clock clock) {
    this(
        taskService,
        trendsService,
        reviewService,
        restDayService,
        aiOrchestratorProvider.getIfAvailable(),
        clock);
  }

  DashboardService(
      TaskService taskService,
      TrendsService trendsService,
      ReviewService reviewService,
      RestDayService restDayService,
      AiOrchestrator aiOrchestrator,
      Clock clock) {
    this.taskService = taskService;
    this.trendsService = trendsService;
    this.reviewService = reviewService;
    this.restDayService = restDayService;
    this.aiOrchestrator = aiOrchestrator;
    this.clock = clock;
  }

  public TodayDashboardResponse todayDashboard(Long userId, LocalDate requestedDate) {
    LocalDate date =
        requestedDate != null
            ? requestedDate
            : LocalDate.now(clock.withZone(TaskService.BUSINESS_ZONE));

    TodayTasksResponse today = taskService.today(userId);
    Set<Long> excludeIds = new HashSet<>();
    today.overdue().forEach(task -> excludeIds.add(task.id()));
    today.today().forEach(task -> excludeIds.add(task.id()));

    List<TaskResponse> fallbackCandidates =
        taskService.fallbackCandidates(userId, excludeIds, FALLBACK_CANDIDATES_LIMIT);
    List<TaskResponse> recentCompleted =
        taskService.recentCompleted(userId, RECENT_COMPLETED_LIMIT);

    TrendsResponse trends7d = safeCall(() -> trendsService.get(userId, 7), "trends7d");
    DailyReviewResponse yesterdayReview =
        safeCall(() -> reviewService.get(userId, date.minusDays(1)), "yesterdayReview");
    RestDayResponse restDay =
        safeCall(() -> restDayService.get(userId, date), "restDay", RestDayResponse.inactive(date));
    MorningBriefingResponse morningBriefing =
        aiOrchestrator == null
            ? MorningBriefingResponse.empty(date)
            : safeCall(
                () -> aiOrchestrator.getMorningBriefing(userId, date),
                "morningBriefing",
                MorningBriefingResponse.empty(date));

    return new TodayDashboardResponse(
        date,
        today,
        fallbackCandidates,
        recentCompleted,
        trends7d,
        yesterdayReview,
        restDay,
        morningBriefing);
  }

  private <T> T safeCall(java.util.function.Supplier<T> supplier, String section) {
    return safeCall(supplier, section, null);
  }

  private <T> T safeCall(java.util.function.Supplier<T> supplier, String section, T fallback) {
    try {
      return supplier.get();
    } catch (RuntimeException ex) {
      log.warn("Dashboard optional section '{}' degraded: {}", section, ex.getMessage());
      return fallback;
    }
  }
}
