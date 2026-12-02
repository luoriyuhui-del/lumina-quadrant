package com.luminaquadrant.ai;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.luminaquadrant.ai.client.AiResponseParsers;
import com.luminaquadrant.ai.client.HeuristicDemoProvider;
import com.luminaquadrant.ai.client.LlmResult;
import com.luminaquadrant.ai.client.OpenAiCompatibleClient;
import com.luminaquadrant.ai.dto.AiStatusResponse;
import com.luminaquadrant.ai.dto.CaptureParseRequest;
import com.luminaquadrant.ai.dto.CaptureParseResponse;
import com.luminaquadrant.ai.dto.ParsedTaskDraft;
import com.luminaquadrant.ai.dto.ReviewDraftResult;
import com.luminaquadrant.ai.dto.UnstuckRequest;
import com.luminaquadrant.ai.dto.UnstuckResponse;
import com.luminaquadrant.ai.prompt.PromptRegistry;
import com.luminaquadrant.common.api.ApiException;
import com.luminaquadrant.review.DailyReviewMapper;
import com.luminaquadrant.review.WeeklyReviewService;
import com.luminaquadrant.statistics.DailyStatisticsService;
import com.luminaquadrant.task.TaskEntity;
import com.luminaquadrant.task.TaskMapper;
import com.luminaquadrant.task.TaskService;
import jakarta.annotation.PreDestroy;
import java.io.IOException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Semaphore;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * AI 核心编排器：
 *
 * <p>整合分层限流、全站每日预算熔断、上游 LLM 熔断器与虚拟线程 Semaphore 背压控制；上下文构建与审计写入分别委托给 {@link AiContextAssembler} 与
 * {@link AiAuditService}。
 */
@Service
public class AiOrchestrator {

  private static final Logger log = LoggerFactory.getLogger(AiOrchestrator.class);
  private static final List<String> DAILY_SECTIONS =
      List.of("wentWell", "obstacles", "tomorrowImprovement");
  private static final List<String> WEEKLY_SECTIONS =
      List.of("highlights", "blockers", "nextWeekFocus");

  private final AiProperties properties;
  private final AiRateLimiter rateLimiter;
  private final AiCircuitBreaker circuitBreaker;
  private final PromptRegistry promptRegistry;
  private final OpenAiCompatibleClient openAiClient;
  private final HeuristicDemoProvider demoProvider;
  private final AiAuditService auditService;
  private final AiContextAssembler contextAssembler;
  private final TaskMapper taskMapper;
  private final Clock clock;
  private final ExecutorService streamExecutor = Executors.newVirtualThreadPerTaskExecutor();
  private final Semaphore streamPermits;

  @Autowired
  public AiOrchestrator(
      AiProperties properties,
      AiRateLimiter rateLimiter,
      AiCircuitBreaker circuitBreaker,
      PromptRegistry promptRegistry,
      OpenAiCompatibleClient openAiClient,
      HeuristicDemoProvider demoProvider,
      AiAuditService auditService,
      AiContextAssembler contextAssembler,
      TaskMapper taskMapper,
      Clock clock) {
    this.properties = properties;
    this.rateLimiter = rateLimiter;
    this.circuitBreaker = circuitBreaker;
    this.promptRegistry = promptRegistry;
    this.openAiClient = openAiClient;
    this.demoProvider = demoProvider;
    this.auditService = auditService;
    this.contextAssembler = contextAssembler;
    this.taskMapper = taskMapper;
    this.clock = clock;
    this.streamPermits = new Semaphore(properties.resolvedMaxConcurrentStreams());
  }

  /** 兼容旧单测构造器。 */
  AiOrchestrator(
      AiProperties properties,
      AiRateLimiter rateLimiter,
      PromptRegistry promptRegistry,
      OpenAiCompatibleClient openAiClient,
      HeuristicDemoProvider demoProvider,
      AiInvocationMapper invocationMapper,
      TaskMapper taskMapper,
      DailyStatisticsService statisticsService,
      DailyReviewMapper dailyReviewMapper,
      WeeklyReviewService weeklyReviewService,
      Clock clock) {
    this(
        properties,
        rateLimiter,
        new AiCircuitBreaker(clock),
        promptRegistry,
        openAiClient,
        demoProvider,
        new AiAuditService(invocationMapper),
        new AiContextAssembler(
            taskMapper, statisticsService, dailyReviewMapper, weeklyReviewService),
        taskMapper,
        clock);
  }

  @PreDestroy
  void shutdown() {
    streamExecutor.shutdownNow();
  }

  public AiStatusResponse status(Long userId) {
    return status(userId, false);
  }

  public AiStatusResponse status(Long userId, boolean demo) {
    boolean live = openAiClient.isLive();
    String mode = !properties.isEnabled() ? "DISABLED" : (live ? "LIVE" : "DEMO_FALLBACK");
    String provider = live ? openAiClient.providerName() : HeuristicDemoProvider.PROVIDER_NAME;
    String model = live ? openAiClient.modelName() : HeuristicDemoProvider.MODEL_NAME;
    return new AiStatusResponse(
        properties.isEnabled(),
        mode,
        provider,
        model,
        properties.resolvedRateLimitPerHour(demo),
        rateLimiter.remaining(userId, demo));
  }

  public CaptureParseResponse parseCapture(Long userId, CaptureParseRequest request) {
    return parseCapture(userId, false, request);
  }

  public CaptureParseResponse parseCapture(Long userId, boolean demo, CaptureParseRequest request) {
    ensureEnabled();
    rateLimiter.checkAndAcquire(userId, demo);
    LocalDate today = LocalDate.now(clock.withZone(TaskService.BUSINESS_ZONE));
    long startedNanos = System.nanoTime();

    if (canAttemptLiveCall()) {
      String systemPrompt =
          promptRegistry.render("capture-parse", Map.of("today", today.toString()));
      String userPrompt = contextAssembler.buildCaptureUserPrompt(today, request.input());
      try {
        LlmResult llm = openAiClient.completeJson(systemPrompt, userPrompt);
        List<ParsedTaskDraft> drafts = AiResponseParsers.parseCaptureDrafts(llm.content(), today);
        if (drafts.isEmpty()) {
          throw new ApiException(HttpStatus.BAD_GATEWAY, "AI_PARSE_ERROR", "AI 未能拆解出有效任务");
        }
        circuitBreaker.recordSuccess();
        auditService.record(
            userId,
            "CAPTURE_PARSE",
            llm.provider(),
            llm.model(),
            "SUCCESS",
            llm.promptTokens(),
            llm.completionTokens(),
            elapsedMs(startedNanos),
            null);
        return new CaptureParseResponse(drafts, "LIVE", llm.model(), "AI 建议 · 请核对后确认入格");
      } catch (ApiException exception) {
        circuitBreaker.recordFailure();
        if (!properties.isDemoFallbackEnabled()) {
          auditService.record(
              userId,
              "CAPTURE_PARSE",
              openAiClient.providerName(),
              openAiClient.modelName(),
              "ERROR",
              null,
              null,
              elapsedMs(startedNanos),
              exception.getCode());
          throw exception;
        }
        log.warn(
            "AI capture-parse live call failed ({}), falling back to demo engine",
            exception.getCode());
        return fallbackCapture(
            userId, request.input(), today, startedNanos, "FALLBACK", exception.getCode());
      }
    }

    ensureFallbackAllowed();
    return fallbackCapture(userId, request.input(), today, startedNanos, "DEMO", null);
  }

  public UnstuckResponse unstuckTask(Long userId, Long taskId, UnstuckRequest request) {
    return unstuckTask(userId, false, taskId, request);
  }

  public UnstuckResponse unstuckTask(
      Long userId, boolean demo, Long taskId, UnstuckRequest request) {
    ensureEnabled();
    rateLimiter.checkAndAcquire(userId, demo);
    TaskEntity task =
        taskMapper.selectOne(
            Wrappers.<TaskEntity>lambdaQuery()
                .eq(TaskEntity::getId, taskId)
                .eq(TaskEntity::getUserId, userId));
    if (task == null) {
      throw new ApiException(HttpStatus.NOT_FOUND, "TASK_NOT_FOUND", "任务不存在");
    }

    long startedNanos = System.nanoTime();
    long stuckDays = computeStuckDays(task);
    int postponeCount = task.getPostponeCount() == null ? 0 : task.getPostponeCount();
    String userNote = request == null ? null : request.userNote();

    if (canAttemptLiveCall()) {
      String systemPrompt = promptRegistry.render("task-unstuck", Map.of());
      String userPrompt =
          contextAssembler.buildUnstuckUserPrompt(task, stuckDays, postponeCount, userNote);
      try {
        LlmResult llm = openAiClient.completeJson(systemPrompt, userPrompt);
        UnstuckResponse response =
            AiResponseParsers.parseUnstuck(llm.content(), "LIVE", llm.model());
        circuitBreaker.recordSuccess();
        auditService.record(
            userId,
            "TASK_UNSTUCK",
            llm.provider(),
            llm.model(),
            "SUCCESS",
            llm.promptTokens(),
            llm.completionTokens(),
            elapsedMs(startedNanos),
            null);
        return response;
      } catch (ApiException exception) {
        circuitBreaker.recordFailure();
        if (!properties.isDemoFallbackEnabled()) {
          auditService.record(
              userId,
              "TASK_UNSTUCK",
              openAiClient.providerName(),
              openAiClient.modelName(),
              "ERROR",
              null,
              null,
              elapsedMs(startedNanos),
              exception.getCode());
          throw exception;
        }
        log.warn(
            "AI unstuck live call failed ({}), falling back to demo engine", exception.getCode());
        return fallbackUnstuck(
            userId,
            task,
            stuckDays,
            postponeCount,
            userNote,
            startedNanos,
            "FALLBACK",
            exception.getCode());
      }
    }

    ensureFallbackAllowed();
    return fallbackUnstuck(
        userId, task, stuckDays, postponeCount, userNote, startedNanos, "DEMO", null);
  }

  public SseEmitter streamDailyReview(Long userId, LocalDate targetDate) {
    return streamDailyReview(userId, false, targetDate);
  }

  public SseEmitter streamDailyReview(Long userId, boolean demo, LocalDate targetDate) {
    ensureEnabled();
    rateLimiter.checkAndAcquire(userId, demo);
    LocalDate date =
        targetDate != null ? targetDate : LocalDate.now(clock.withZone(TaskService.BUSINESS_ZONE));
    return openBoundedStream(
        emitter -> {
          long startedNanos = System.nanoTime();
          var ctx = contextAssembler.loadDailyReviewContext(userId, date);
          runReviewStream(
              emitter,
              userId,
              "daily",
              "DAILY_REVIEW",
              "review-daily",
              date.toString(),
              DAILY_SECTIONS,
              ctx.userPrompt(),
              startedNanos,
              chunkConsumer ->
                  demoProvider.streamDailyReview(
                      date,
                      ctx.stats().plannedCount(),
                      ctx.stats().completedCount(),
                      ctx.stats().overdueCount(),
                      ctx.stats().focusMinutes(),
                      ctx.completedTitles(),
                      ctx.overdueTitles(),
                      chunkConsumer));
        });
  }

  public SseEmitter streamWeeklyReview(Long userId, LocalDate targetDate) {
    return streamWeeklyReview(userId, false, targetDate);
  }

  public SseEmitter streamWeeklyReview(Long userId, boolean demo, LocalDate targetDate) {
    ensureEnabled();
    rateLimiter.checkAndAcquire(userId, demo);
    LocalDate anchor =
        targetDate != null ? targetDate : LocalDate.now(clock.withZone(TaskService.BUSINESS_ZONE));
    LocalDate weekStart = WeeklyReviewService.normalizeWeekStart(anchor);
    LocalDate weekEnd = weekStart.plusDays(6);
    return openBoundedStream(
        emitter -> {
          long startedNanos = System.nanoTime();
          var ctx = contextAssembler.loadWeeklyReviewContext(userId, weekStart, weekEnd);
          runReviewStream(
              emitter,
              userId,
              "weekly",
              "WEEKLY_REVIEW",
              "review-weekly",
              ctx.periodLabel(),
              WEEKLY_SECTIONS,
              ctx.userPrompt(),
              startedNanos,
              chunkConsumer ->
                  demoProvider.streamWeeklyReview(
                      weekStart,
                      weekEnd,
                      ctx.stats().plannedCount(),
                      ctx.stats().completedCount(),
                      ctx.stats().totalFocusMinutes(),
                      ctx.stats().reviewedDays(),
                      ctx.stats().quadrantBreakdown(),
                      chunkConsumer));
        });
  }

  private SseEmitter openBoundedStream(Consumer<SseEmitter> task) {
    if (!streamPermits.tryAcquire()) {
      throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "AI_BUSY", "当前 AI 并发请求较多，请稍后再试");
    }
    AtomicBoolean released = new AtomicBoolean(false);
    Runnable release =
        () -> {
          if (released.compareAndSet(false, true)) {
            streamPermits.release();
          }
        };
    SseEmitter emitter =
        new SseEmitter(Duration.ofSeconds(properties.resolvedTimeoutSeconds() + 15L).toMillis());
    emitter.onCompletion(release);
    emitter.onTimeout(release);
    emitter.onError(ignored -> release.run());

    streamExecutor.submit(
        () -> {
          try {
            task.accept(emitter);
          } catch (Exception error) {
            log.warn("SSE review stream aborted", error);
            emitter.completeWithError(error);
          } finally {
            release.run();
          }
        });
    return emitter;
  }

  private void runReviewStream(
      SseEmitter emitter,
      Long userId,
      String periodType,
      String featureName,
      String promptName,
      String periodLabel,
      List<String> sections,
      String userPrompt,
      long startedNanos,
      Consumer<Consumer<String>> demoStreamer) {
    if (canAttemptLiveCall()) {
      sendEvent(
          emitter,
          "meta",
          Map.of("engineMode", "LIVE", "model", openAiClient.modelName(), "period", periodLabel));
      String systemPrompt = promptRegistry.render(promptName, Map.of());
      try {
        AiResponseParsers.SectionStreamRouter router =
            new AiResponseParsers.SectionStreamRouter(
                sections,
                (section, text) ->
                    sendEvent(emitter, "delta", Map.of("section", section, "text", text)));
        LlmResult llm = openAiClient.streamText(systemPrompt, userPrompt, router::accept);
        router.finish();
        circuitBreaker.recordSuccess();
        AiResponseParsers.ParsedReviewOutput parsed =
            AiResponseParsers.parseStructuredReview(llm.content(), sections);
        ReviewDraftResult result =
            new ReviewDraftResult(
                periodType,
                periodLabel,
                parsed.sections(),
                parsed.suggestedTasks(),
                "LIVE",
                llm.model());
        auditService.record(
            userId,
            featureName,
            llm.provider(),
            llm.model(),
            "SUCCESS",
            llm.promptTokens(),
            llm.completionTokens(),
            elapsedMs(startedNanos),
            null);
        sendEvent(emitter, "done", result);
        emitter.complete();
        return;
      } catch (ApiException exception) {
        circuitBreaker.recordFailure();
        if (!properties.isDemoFallbackEnabled()) {
          auditService.record(
              userId,
              featureName,
              openAiClient.providerName(),
              openAiClient.modelName(),
              "ERROR",
              null,
              null,
              elapsedMs(startedNanos),
              exception.getCode());
          sendEvent(
              emitter,
              "error",
              Map.of("code", exception.getCode(), "message", exception.getMessage()));
          emitter.complete();
          return;
        }
        log.warn(
            "AI {} stream failed ({}), falling back to demo", featureName, exception.getCode());
      }
    }

    sendEvent(
        emitter,
        "meta",
        Map.of(
            "engineMode",
            "DEMO_FALLBACK",
            "model",
            HeuristicDemoProvider.MODEL_NAME,
            "period",
            periodLabel));
    StringBuilder raw = new StringBuilder();
    AiResponseParsers.SectionStreamRouter router =
        new AiResponseParsers.SectionStreamRouter(
            sections,
            (section, text) ->
                sendEvent(emitter, "delta", Map.of("section", section, "text", text)));
    demoStreamer.accept(
        chunk -> {
          raw.append(chunk);
          router.accept(chunk);
        });
    router.finish();
    AiResponseParsers.ParsedReviewOutput parsed =
        AiResponseParsers.parseStructuredReview(raw.toString(), sections);
    ReviewDraftResult result =
        new ReviewDraftResult(
            periodType,
            periodLabel,
            parsed.sections(),
            parsed.suggestedTasks(),
            "DEMO_FALLBACK",
            HeuristicDemoProvider.MODEL_NAME);
    auditService.record(
        userId,
        featureName,
        HeuristicDemoProvider.PROVIDER_NAME,
        HeuristicDemoProvider.MODEL_NAME,
        "DEMO",
        null,
        null,
        elapsedMs(startedNanos),
        null);
    sendEvent(emitter, "done", result);
    emitter.complete();
  }

  private boolean canAttemptLiveCall() {
    if (!openAiClient.isLive()) {
      return false;
    }
    if (!circuitBreaker.allowLiveCall()) {
      log.warn("AI circuit breaker is OPEN, short-circuiting live LLM call");
      return false;
    }
    if (!rateLimiter.tryAcquireGlobalDailyLiveBudget()) {
      log.warn("Global daily LIVE AI budget exhausted, degrading gracefully to demo engine");
      return false;
    }
    return true;
  }

  private void ensureFallbackAllowed() {
    if (!properties.isDemoFallbackEnabled()) {
      throw new ApiException(
          HttpStatus.SERVICE_UNAVAILABLE, "AI_NOT_CONFIGURED", "AI 实时服务暂不可用或未配置密钥");
    }
  }

  private CaptureParseResponse fallbackCapture(
      Long userId,
      String input,
      LocalDate today,
      long startedNanos,
      String auditStatus,
      String errorCode) {
    List<ParsedTaskDraft> drafts = demoProvider.parseCapture(input, today);
    auditService.record(
        userId,
        "CAPTURE_PARSE",
        HeuristicDemoProvider.PROVIDER_NAME,
        HeuristicDemoProvider.MODEL_NAME,
        auditStatus,
        null,
        null,
        elapsedMs(startedNanos),
        errorCode);
    return new CaptureParseResponse(
        drafts,
        "DEMO_FALLBACK",
        HeuristicDemoProvider.MODEL_NAME,
        "演示引擎建议 · 配置 AI_API_KEY 即可无缝切换真实大模型");
  }

  private UnstuckResponse fallbackUnstuck(
      Long userId,
      TaskEntity task,
      long stuckDays,
      int postponeCount,
      String userNote,
      long startedNanos,
      String auditStatus,
      String errorCode) {
    UnstuckResponse response = demoProvider.buildUnstuck(task, stuckDays, postponeCount, userNote);
    auditService.record(
        userId,
        "TASK_UNSTUCK",
        HeuristicDemoProvider.PROVIDER_NAME,
        HeuristicDemoProvider.MODEL_NAME,
        auditStatus,
        null,
        null,
        elapsedMs(startedNanos),
        errorCode);
    return response;
  }

  private void ensureEnabled() {
    if (!properties.isEnabled()) {
      throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "AI_DISABLED", "AI 功能当前已关闭");
    }
  }

  private long computeStuckDays(TaskEntity task) {
    Instant created = task.getCreatedAt();
    if (created == null) {
      return 0L;
    }
    return Math.max(0L, Duration.between(created, clock.instant()).toDays());
  }

  private void sendEvent(SseEmitter emitter, String name, Object payload) {
    try {
      emitter.send(SseEmitter.event().name(name).data(payload, MediaType.APPLICATION_JSON));
    } catch (IOException error) {
      throw new IllegalStateException("Client disconnected from SSE stream", error);
    }
  }

  private int elapsedMs(long startedNanos) {
    return (int) Math.max(0L, (System.nanoTime() - startedNanos) / 1_000_000L);
  }
}
