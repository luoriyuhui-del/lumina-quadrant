package com.luminaquadrant.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.luminaquadrant.ai.client.HeuristicDemoProvider;
import com.luminaquadrant.ai.client.OpenAiCompatibleClient;
import com.luminaquadrant.ai.dto.CaptureParseRequest;
import com.luminaquadrant.ai.dto.CaptureParseResponse;
import com.luminaquadrant.ai.dto.UnstuckRequest;
import com.luminaquadrant.ai.dto.UnstuckResponse;
import com.luminaquadrant.ai.prompt.PromptRegistry;
import com.luminaquadrant.common.api.ApiException;
import com.luminaquadrant.review.DailyReviewMapper;
import com.luminaquadrant.review.WeeklyReviewService;
import com.luminaquadrant.statistics.DailyStatisticsService;
import com.luminaquadrant.task.Quadrant;
import com.luminaquadrant.task.TaskEntity;
import com.luminaquadrant.task.TaskMapper;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class AiOrchestratorTest {

  private static final Clock FIXED_CLOCK =
      Clock.fixed(Instant.parse("2026-12-02T04:00:00Z"), ZoneOffset.UTC);

  @Mock private AiInvocationMapper invocationMapper;
  @Mock private TaskMapper taskMapper;
  @Mock private DailyStatisticsService statisticsService;
  @Mock private DailyReviewMapper dailyReviewMapper;
  @Mock private WeeklyReviewService weeklyReviewService;

  private AiOrchestrator orchestrator;

  @BeforeEach
  void setUp() {
    AiProperties properties =
        new AiProperties(true, "https://example.com/v1", "", "demo", 30, 2, true);
    orchestrator =
        new AiOrchestrator(
            properties,
            new AiRateLimiter(properties, FIXED_CLOCK),
            new PromptRegistry(),
            new OpenAiCompatibleClient(properties),
            new HeuristicDemoProvider(),
            invocationMapper,
            taskMapper,
            statisticsService,
            dailyReviewMapper,
            weeklyReviewService,
            FIXED_CLOCK);
  }

  @Test
  void parsesMultiTaskCaptureInDemoFallbackAndRecordsAudit() {
    CaptureParseResponse response =
        orchestrator.parseCapture(7L, new CaptureParseRequest("明晚前要把论文终稿改完发导师；这周抽空练两次背；顺便去取个快递"));

    assertThat(response.engineMode()).isEqualTo("DEMO_FALLBACK");
    assertThat(response.items()).hasSize(3);
    assertThat(response.items().get(0).quadrant()).isEqualTo(Quadrant.Q1);
    assertThat(response.items().get(1).quadrant()).isEqualTo(Quadrant.Q2);
    assertThat(response.items().get(2).quadrant()).isEqualTo(Quadrant.Q3);
    assertThat(response.items()).allMatch(item -> !item.firstStep().isBlank());
    verify(invocationMapper).insert(any(AiInvocationEntity.class));
  }

  @Test
  void unstuckCoachRecommendsCancellingStaleQ4Task() {
    TaskEntity q4Task = new TaskEntity();
    q4Task.setId(20L);
    q4Task.setUserId(7L);
    q4Task.setTitle("整理旧书签");
    q4Task.setImportant(false);
    q4Task.setUrgent(false);
    q4Task.setPostponeCount(2);
    q4Task.setCreatedAt(FIXED_CLOCK.instant().minusSeconds(4 * 86400L));
    when(taskMapper.selectOne(any())).thenReturn(q4Task);

    UnstuckResponse response = orchestrator.unstuckTask(7L, 20L, new UnstuckRequest("一直提不起劲"));

    assertThat(response.microSteps()).hasSize(3);
    assertThat(response.strategicAction()).isEqualTo("CANCEL");
    assertThat(response.diagnosis()).contains("顺延 2 次");
  }

  @Test
  void enforcesHourlyRateLimitWith429() {
    orchestrator.parseCapture(7L, new CaptureParseRequest("任务一"));
    orchestrator.parseCapture(7L, new CaptureParseRequest("任务二"));

    assertThat(orchestrator.status(7L).remainingQuota()).isZero();
    assertThatThrownBy(() -> orchestrator.parseCapture(7L, new CaptureParseRequest("任务三")))
        .isInstanceOfSatisfying(
            ApiException.class,
            error -> {
              assertThat(error.getStatus().value()).isEqualTo(429);
              assertThat(error.getCode()).isEqualTo("AI_RATE_LIMITED");
            });
  }
}
