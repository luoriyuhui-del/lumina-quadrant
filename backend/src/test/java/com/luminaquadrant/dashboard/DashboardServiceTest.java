package com.luminaquadrant.dashboard;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anySet;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.luminaquadrant.ai.AiOrchestrator;
import com.luminaquadrant.restday.RestDayResponse;
import com.luminaquadrant.restday.RestDayService;
import com.luminaquadrant.review.DailyReviewResponse;
import com.luminaquadrant.review.ReviewService;
import com.luminaquadrant.statistics.DailyStatistics;
import com.luminaquadrant.statistics.TrendsResponse;
import com.luminaquadrant.statistics.TrendsService;
import com.luminaquadrant.task.TaskService;
import com.luminaquadrant.task.TodayTasksResponse;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class DashboardServiceTest {

  @Test
  void aggregatesTodaySectionsAndDegradesOptionalFailuresGracefully() {
    TaskService taskService = mock(TaskService.class);
    TrendsService trendsService = mock(TrendsService.class);
    ReviewService reviewService = mock(ReviewService.class);
    RestDayService restDayService = mock(RestDayService.class);
    AiOrchestrator aiOrchestrator = mock(AiOrchestrator.class);
    Clock clock = Clock.fixed(Instant.parse("2026-12-09T02:00:00Z"), ZoneOffset.UTC);

    LocalDate today = LocalDate.of(2026, 12, 9);
    TodayTasksResponse todayTasks = new TodayTasksResponse(List.of(), List.of(), List.of());
    when(taskService.today(1L)).thenReturn(todayTasks);
    when(taskService.fallbackCandidates(eq(1L), anySet(), anyInt())).thenReturn(List.of());
    when(taskService.recentCompleted(eq(1L), anyInt())).thenReturn(List.of());
    when(trendsService.get(1L, 7))
        .thenReturn(new TrendsResponse(7, today.minusDays(6), today, 0, Map.of(), List.of(), null));
    when(reviewService.get(1L, today.minusDays(1)))
        .thenReturn(
            new DailyReviewResponse(
                today.minusDays(1),
                true,
                null,
                null,
                "先做重要不紧急",
                null,
                null,
                new DailyStatistics(0, 0, null, 0, 0, 0)));
    when(restDayService.get(1L, today)).thenReturn(RestDayResponse.inactive(today));
    when(aiOrchestrator.getMorningBriefing(1L, today))
        .thenThrow(new RuntimeException("redis timeout"));

    DashboardService service =
        new DashboardService(
            taskService, trendsService, reviewService, restDayService, aiOrchestrator, clock);

    TodayDashboardResponse res = service.todayDashboard(1L, today);

    assertThat(res.date()).isEqualTo(today);
    assertThat(res.today()).isEqualTo(todayTasks);
    assertThat(res.trends7d()).isNotNull();
    assertThat(res.yesterdayReview().tomorrowImprovement()).isEqualTo("先做重要不紧急");
    assertThat(res.restDay().active()).isFalse();
    assertThat(res.morningBriefing().exists()).isFalse();
  }
}
