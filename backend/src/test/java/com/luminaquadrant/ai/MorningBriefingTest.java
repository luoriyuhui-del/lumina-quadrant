package com.luminaquadrant.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.luminaquadrant.ai.client.AiResponseParsers;
import com.luminaquadrant.ai.client.HeuristicDemoProvider;
import com.luminaquadrant.ai.client.OpenAiCompatibleClient;
import com.luminaquadrant.ai.client.SpeechToTextClient;
import com.luminaquadrant.ai.dto.MorningBriefingResponse;
import com.luminaquadrant.ai.prompt.PromptRegistry;
import com.luminaquadrant.restday.RestDayService;
import com.luminaquadrant.review.DailyReviewMapper;
import com.luminaquadrant.review.WeeklyReviewService;
import com.luminaquadrant.statistics.DailyStatistics;
import com.luminaquadrant.statistics.DailyStatisticsService;
import com.luminaquadrant.statistics.FlowWindowProfile;
import com.luminaquadrant.task.TaskEntity;
import com.luminaquadrant.task.TaskMapper;
import com.luminaquadrant.task.TaskStatus;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class MorningBriefingTest {

  private static final Clock FIXED_CLOCK =
      Clock.fixed(Instant.parse("2026-12-07T01:00:00Z"), ZoneId.of("Asia/Shanghai"));
  private static final LocalDate TODAY = LocalDate.of(2026, 12, 7);

  @Test
  void returnsRestDayTierWithZeroFocusItemsWhenTodayIsRestDay() {
    TaskMapper taskMapper = mock(TaskMapper.class);
    DailyStatisticsService statsService = mock(DailyStatisticsService.class);
    RestDayService restDayService = mock(RestDayService.class);
    AiInvocationMapper auditMapper = mock(AiInvocationMapper.class);

    TaskEntity overdue = task(1L, "清理旧待办", true, true, TODAY.minusDays(1), "先打开清单", 1);
    when(taskMapper.selectList(any())).thenReturn(List.of(overdue));
    when(restDayService.isRestDay(7L, TODAY)).thenReturn(true);
    when(restDayService.isRestDay(7L, TODAY.minusDays(1))).thenReturn(false);
    when(statsService.forDate(7L, TODAY.minusDays(1)))
        .thenReturn(new DailyStatistics(2, 2, BigDecimal.ONE, 2, 0, 30));

    AiOrchestrator orchestrator =
        buildOrchestrator(taskMapper, statsService, restDayService, auditMapper);
    MorningBriefingResponse emptyBefore = orchestrator.getMorningBriefing(7L, TODAY);
    assertThat(emptyBefore.exists()).isFalse();

    MorningBriefingResponse generated =
        orchestrator.generateMorningBriefing(7L, false, TODAY, false);
    assertThat(generated.exists()).isTrue();
    assertThat(generated.tier()).isEqualTo("REST_DAY");
    assertThat(generated.focusItems()).isEmpty();
    assertThat(generated.deferItems()).hasSize(1);
    assertThat(generated.deferItems().getFirst().action()).isEqualTo("POSTPONE_TOMORROW");

    // 第二次未传 forceRefresh 直接命中缓存，不消耗配额
    int quotaAfterFirst = orchestrator.status(7L, false).remainingQuota();
    MorningBriefingResponse cached = orchestrator.generateMorningBriefing(7L, false, TODAY, false);
    assertThat(cached.generatedAt()).isEqualTo(generated.generatedAt());
    assertThat(orchestrator.status(7L, false).remainingQuota()).isEqualTo(quotaAfterFirst);
  }

  @Test
  void returnsQuietYesterdayTierWithLowFrictionStartersWhenYesterdayHadNoActivity() {
    TaskMapper taskMapper = mock(TaskMapper.class);
    DailyStatisticsService statsService = mock(DailyStatisticsService.class);
    RestDayService restDayService = mock(RestDayService.class);
    AiInvocationMapper auditMapper = mock(AiInvocationMapper.class);

    TaskEntity heavy = task(10L, "系统重构方案", true, false, TODAY, null, 0);
    heavy.setEstimateMinutes(90);
    TaskEntity easy = task(11L, "回一封邮件", false, true, TODAY, "打开收件箱写两行", 0);
    easy.setEstimateMinutes(10);
    TaskEntity low = task(12L, "整理书签", false, false, TODAY, null, 2);
    low.setEstimateMinutes(15);

    when(taskMapper.selectList(any())).thenReturn(List.of(heavy, easy, low));
    when(restDayService.isRestDay(any(), any())).thenReturn(false);
    when(statsService.forDate(7L, TODAY.minusDays(1)))
        .thenReturn(new DailyStatistics(2, 0, BigDecimal.ZERO, 0, 1, 0));

    AiOrchestrator orchestrator =
        buildOrchestrator(taskMapper, statsService, restDayService, auditMapper);
    MorningBriefingResponse briefing =
        orchestrator.generateMorningBriefing(7L, false, TODAY, false);

    assertThat(briefing.tier()).isEqualTo("QUIET_YESTERDAY");
    assertThat(briefing.focusItems()).hasSize(2);
    assertThat(briefing.focusItems().getFirst().taskId()).isEqualTo(11L);
    assertThat(briefing.deferItems()).hasSize(1);
    assertThat(briefing.deferItems().getFirst().taskId()).isEqualTo(10L);
  }

  @Test
  void filtersHallucinatedTaskIdsAndDeduplicatesDeferItemsWhenParsingLlmJson() {
    TaskEntity real1 = task(101L, "完成评审 PPT", true, true, TODAY, "先写封面", 0);
    TaskEntity real2 = task(102L, "清理下载文件夹", false, false, TODAY, null, 2);

    String llmJson =
        """
        {
          "headline": "先搞定核心评审，其余杂事放一放。",
          "focusItems": [
            { "taskId": 9999, "reason": "编造的任务" },
            { "taskId": 101, "reason": "关键交付物" }
          ],
          "deferItems": [
            { "taskId": 101, "action": "POSTPONE_TOMORROW", "reason": "重复任务应过滤" },
            { "taskId": 102, "action": "MOVE_Q4", "reason": "低价值杂事" }
          ]
        }
        """;

    MorningBriefingResponse parsed =
        AiResponseParsers.parseMorningBriefing(
            llmJson,
            TODAY,
            "ACTIVE_RHYTHM",
            "昨天完成 3 项 · 专注 45 分钟",
            Map.of(101L, real1, 102L, real2),
            "LIVE",
            "deepseek-chat",
            FIXED_CLOCK.instant());

    assertThat(parsed.focusItems()).extracting("taskId").containsExactly(101L);
    assertThat(parsed.deferItems()).extracting("taskId").containsExactly(102L);
    assertThat(parsed.deferItems().getFirst().action()).isEqualTo("MOVE_Q4");
  }

  private AiOrchestrator buildOrchestrator(
      TaskMapper taskMapper,
      DailyStatisticsService statsService,
      RestDayService restDayService,
      AiInvocationMapper auditMapper) {
    when(statsService.flowWindowProfile(any(), any(), any()))
        .thenReturn(FlowWindowProfile.locked(0, List.of()));
    AiProperties props = new AiProperties(true, null, null, "deepseek-chat", 30, 30, true);
    AiContextAssembler assembler =
        new AiContextAssembler(
            taskMapper,
            statsService,
            mock(DailyReviewMapper.class),
            mock(WeeklyReviewService.class),
            restDayService);
    return new AiOrchestrator(
        props,
        new AiRateLimiter(props, FIXED_CLOCK),
        new AiCircuitBreaker(FIXED_CLOCK),
        new PromptRegistry(),
        new OpenAiCompatibleClient(props),
        new SpeechToTextClient(props),
        new HeuristicDemoProvider(),
        new AiAuditService(auditMapper),
        assembler,
        new MorningBriefingCache(FIXED_CLOCK),
        taskMapper,
        FIXED_CLOCK);
  }

  private static TaskEntity task(
      Long id,
      String title,
      boolean important,
      boolean urgent,
      LocalDate plannedDate,
      String firstStep,
      int postponeCount) {
    TaskEntity t = new TaskEntity();
    t.setId(id);
    t.setUserId(7L);
    t.setTitle(title);
    t.setImportant(important);
    t.setUrgent(urgent);
    t.setPlannedDate(plannedDate);
    t.setFirstStep(firstStep);
    t.setPostponeCount(postponeCount);
    t.setStatus(TaskStatus.TODO);
    return t;
  }
}
