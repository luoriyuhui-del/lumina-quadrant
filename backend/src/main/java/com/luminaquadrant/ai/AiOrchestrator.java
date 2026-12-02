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
import com.luminaquadrant.review.DailyReviewEntity;
import com.luminaquadrant.review.DailyReviewMapper;
import com.luminaquadrant.review.WeeklyReviewResponse;
import com.luminaquadrant.review.WeeklyReviewService;
import com.luminaquadrant.statistics.DailyStatistics;
import com.luminaquadrant.statistics.DailyStatisticsService;
import com.luminaquadrant.task.Quadrant;
import com.luminaquadrant.task.TaskEntity;
import com.luminaquadrant.task.TaskMapper;
import com.luminaquadrant.task.TaskService;
import com.luminaquadrant.task.TaskStatus;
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
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@Service
public class AiOrchestrator {

  private static final Logger log = LoggerFactory.getLogger(AiOrchestrator.class);
  private static final List<String> DAILY_SECTIONS =
      List.of("wentWell", "obstacles", "tomorrowImprovement");
  private static final List<String> WEEKLY_SECTIONS =
      List.of("highlights", "blockers", "nextWeekFocus");

  private final AiProperties properties;
  private final AiRateLimiter rateLimiter;
  private final PromptRegistry promptRegistry;
  private final OpenAiCompatibleClient openAiClient;
  private final HeuristicDemoProvider demoProvider;
  private final AiInvocationMapper invocationMapper;
  private final TaskMapper taskMapper;
  private final DailyStatisticsService statisticsService;
  private final DailyReviewMapper dailyReviewMapper;
  private final WeeklyReviewService weeklyReviewService;
  private final Clock clock;
  private final ExecutorService streamExecutor = Executors.newVirtualThreadPerTaskExecutor();

  public AiOrchestrator(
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
    this.properties = properties;
    this.rateLimiter = rateLimiter;
    this.promptRegistry = promptRegistry;
    this.openAiClient = openAiClient;
    this.demoProvider = demoProvider;
    this.invocationMapper = invocationMapper;
    this.taskMapper = taskMapper;
    this.statisticsService = statisticsService;
    this.dailyReviewMapper = dailyReviewMapper;
    this.weeklyReviewService = weeklyReviewService;
    this.clock = clock;
  }

  @PreDestroy
  void shutdown() {
    streamExecutor.shutdownNow();
  }

  public AiStatusResponse status(Long userId) {
    boolean live = openAiClient.isLive();
    String mode = !properties.isEnabled() ? "DISABLED" : (live ? "LIVE" : "DEMO_FALLBACK");
    String provider = live ? openAiClient.providerName() : HeuristicDemoProvider.PROVIDER_NAME;
    String model = live ? openAiClient.modelName() : HeuristicDemoProvider.MODEL_NAME;
    return new AiStatusResponse(
        properties.isEnabled(),
        mode,
        provider,
        model,
        properties.resolvedRateLimitPerHour(),
        rateLimiter.remaining(userId));
  }

  public CaptureParseResponse parseCapture(Long userId, CaptureParseRequest request) {
    ensureEnabled();
    rateLimiter.checkAndAcquire(userId);
    LocalDate today = LocalDate.now(clock.withZone(TaskService.BUSINESS_ZONE));
    long startedNanos = System.nanoTime();

    if (openAiClient.isLive()) {
      String systemPrompt =
          promptRegistry.render("capture-parse", Map.of("today", today.toString()));
      String userPrompt = "基准日期：" + today + "\n用户输入：\n" + request.input().trim();
      try {
        LlmResult llm = openAiClient.completeJson(systemPrompt, userPrompt);
        List<ParsedTaskDraft> drafts = AiResponseParsers.parseCaptureDrafts(llm.content(), today);
        if (drafts.isEmpty()) {
          throw new ApiException(HttpStatus.BAD_GATEWAY, "AI_PARSE_ERROR", "AI 未能拆解出有效任务");
        }
        recordAudit(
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
        if (!properties.isDemoFallbackEnabled()) {
          recordAudit(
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

    if (!properties.isDemoFallbackEnabled()) {
      throw new ApiException(
          HttpStatus.SERVICE_UNAVAILABLE, "AI_NOT_CONFIGURED", "尚未配置大模型 API Key");
    }
    return fallbackCapture(userId, request.input(), today, startedNanos, "DEMO", null);
  }

  public UnstuckResponse unstuckTask(Long userId, Long taskId, UnstuckRequest request) {
    ensureEnabled();
    rateLimiter.checkAndAcquire(userId);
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

    if (openAiClient.isLive()) {
      String systemPrompt = promptRegistry.render("task-unstuck", Map.of());
      Quadrant quadrant =
          Quadrant.from(
              Boolean.TRUE.equals(task.getImportant()), Boolean.TRUE.equals(task.getUrgent()));
      String userPrompt =
          String.format(
              "任务标题：%s%n备注：%s%n当前象限：%s%n已停留天数：%d 天%n顺延次数：%d 次%n现有第一步：%s%n用户自述卡点：%s",
              task.getTitle(),
              StringUtils.hasText(task.getNotes()) ? task.getNotes() : "无",
              quadrant,
              stuckDays,
              postponeCount,
              StringUtils.hasText(task.getFirstStep()) ? task.getFirstStep() : "无",
              StringUtils.hasText(userNote) ? userNote.trim() : "未补充");
      try {
        LlmResult llm = openAiClient.completeJson(systemPrompt, userPrompt);
        UnstuckResponse response =
            AiResponseParsers.parseUnstuck(llm.content(), "LIVE", llm.model());
        recordAudit(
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
        if (!properties.isDemoFallbackEnabled()) {
          recordAudit(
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

    if (!properties.isDemoFallbackEnabled()) {
      throw new ApiException(
          HttpStatus.SERVICE_UNAVAILABLE, "AI_NOT_CONFIGURED", "尚未配置大模型 API Key");
    }
    return fallbackUnstuck(
        userId, task, stuckDays, postponeCount, userNote, startedNanos, "DEMO", null);
  }

  public SseEmitter streamDailyReview(Long userId, LocalDate targetDate) {
    ensureEnabled();
    rateLimiter.checkAndAcquire(userId);
    LocalDate date =
        targetDate != null ? targetDate : LocalDate.now(clock.withZone(TaskService.BUSINESS_ZONE));
    SseEmitter emitter =
        new SseEmitter(Duration.ofSeconds(properties.resolvedTimeoutSeconds() + 15L).toMillis());

    streamExecutor.submit(
        () -> {
          long startedNanos = System.nanoTime();
          try {
            DailyStatistics stats = statisticsService.forDate(userId, date);
            List<TaskEntity> allTasks =
                taskMapper.selectList(
                    Wrappers.<TaskEntity>lambdaQuery().eq(TaskEntity::getUserId, userId));
            List<TaskEntity> safeTasks = allTasks == null ? List.of() : allTasks;
            List<String> completedTitles =
                safeTasks.stream()
                    .filter(
                        t ->
                            t.getStatus() == TaskStatus.COMPLETED
                                && t.getCompletedAt() != null
                                && date.equals(
                                    t.getCompletedAt()
                                        .atZone(TaskService.BUSINESS_ZONE)
                                        .toLocalDate()))
                    .map(TaskEntity::getTitle)
                    .limit(8)
                    .toList();
            List<String> overdueTitles =
                safeTasks.stream()
                    .filter(
                        t ->
                            (t.getStatus() == TaskStatus.TODO
                                    || t.getStatus() == TaskStatus.IN_PROGRESS)
                                && t.getPlannedDate() != null
                                && t.getPlannedDate().isBefore(date))
                    .map(TaskEntity::getTitle)
                    .limit(8)
                    .toList();

            if (openAiClient.isLive()) {
              sendEvent(
                  emitter,
                  "meta",
                  Map.of(
                      "engineMode", "LIVE",
                      "model", openAiClient.modelName(),
                      "period", date.toString()));
              String systemPrompt = promptRegistry.render("review-daily", Map.of());
              String userPrompt =
                  String.format(
                      "复盘日期：%s%n当日计划数：%d%n实际完成数：%d%n重要完成数：%d%n当前逾期数：%d%n当日专注时长：%d 分钟%n已完成任务：%s%n逾期未完成任务：%s",
                      date,
                      stats.plannedCount(),
                      stats.completedCount(),
                      stats.importantCompletedCount(),
                      stats.overdueCount(),
                      stats.focusMinutes(),
                      completedTitles.isEmpty() ? "无" : String.join("；", completedTitles),
                      overdueTitles.isEmpty() ? "无" : String.join("；", overdueTitles));
              try {
                AiResponseParsers.SectionStreamRouter router =
                    new AiResponseParsers.SectionStreamRouter(
                        DAILY_SECTIONS,
                        (section, text) ->
                            sendEvent(emitter, "delta", Map.of("section", section, "text", text)));
                LlmResult llm = openAiClient.streamText(systemPrompt, userPrompt, router::accept);
                router.finish();
                AiResponseParsers.ParsedReviewOutput parsed =
                    AiResponseParsers.parseStructuredReview(llm.content(), DAILY_SECTIONS);
                ReviewDraftResult result =
                    new ReviewDraftResult(
                        "daily",
                        date.toString(),
                        parsed.sections(),
                        parsed.suggestedTasks(),
                        "LIVE",
                        llm.model());
                recordAudit(
                    userId,
                    "DAILY_REVIEW",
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
                if (!properties.isDemoFallbackEnabled()) {
                  recordAudit(
                      userId,
                      "DAILY_REVIEW",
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
                    "AI daily review stream failed ({}), falling back to demo",
                    exception.getCode());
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
                    date.toString()));
            StringBuilder raw = new StringBuilder();
            AiResponseParsers.SectionStreamRouter router =
                new AiResponseParsers.SectionStreamRouter(
                    DAILY_SECTIONS,
                    (section, text) ->
                        sendEvent(emitter, "delta", Map.of("section", section, "text", text)));
            demoProvider.streamDailyReview(
                date,
                stats.plannedCount(),
                stats.completedCount(),
                stats.overdueCount(),
                stats.focusMinutes(),
                completedTitles,
                overdueTitles,
                chunk -> {
                  raw.append(chunk);
                  router.accept(chunk);
                });
            router.finish();
            AiResponseParsers.ParsedReviewOutput parsed =
                AiResponseParsers.parseStructuredReview(raw.toString(), DAILY_SECTIONS);
            ReviewDraftResult result =
                new ReviewDraftResult(
                    "daily",
                    date.toString(),
                    parsed.sections(),
                    parsed.suggestedTasks(),
                    "DEMO_FALLBACK",
                    HeuristicDemoProvider.MODEL_NAME);
            recordAudit(
                userId,
                "DAILY_REVIEW",
                HeuristicDemoProvider.PROVIDER_NAME,
                HeuristicDemoProvider.MODEL_NAME,
                "DEMO",
                null,
                null,
                elapsedMs(startedNanos),
                null);
            sendEvent(emitter, "done", result);
            emitter.complete();
          } catch (Exception error) {
            log.warn("SSE daily review stream aborted", error);
            emitter.completeWithError(error);
          }
        });

    return emitter;
  }

  public SseEmitter streamWeeklyReview(Long userId, LocalDate targetDate) {
    ensureEnabled();
    rateLimiter.checkAndAcquire(userId);
    LocalDate anchor =
        targetDate != null ? targetDate : LocalDate.now(clock.withZone(TaskService.BUSINESS_ZONE));
    LocalDate weekStart = WeeklyReviewService.normalizeWeekStart(anchor);
    LocalDate weekEnd = weekStart.plusDays(6);
    SseEmitter emitter =
        new SseEmitter(Duration.ofSeconds(properties.resolvedTimeoutSeconds() + 15L).toMillis());

    streamExecutor.submit(
        () -> {
          long startedNanos = System.nanoTime();
          try {
            WeeklyReviewResponse weekly = weeklyReviewService.get(userId, weekStart);
            var stats = weekly.statistics();
            List<DailyReviewEntity> dailyNotes =
                dailyReviewMapper.selectList(
                    Wrappers.<DailyReviewEntity>lambdaQuery()
                        .eq(DailyReviewEntity::getUserId, userId)
                        .ge(DailyReviewEntity::getReviewDate, weekStart)
                        .le(DailyReviewEntity::getReviewDate, weekEnd));
            String notesDigest =
                dailyNotes == null || dailyNotes.isEmpty()
                    ? "本周暂无每日复盘记录"
                    : dailyNotes.stream()
                        .map(
                            r ->
                                r.getReviewDate()
                                    + "：好="
                                    + safeText(r.getWentWell())
                                    + " / 阻="
                                    + safeText(r.getObstacles()))
                        .reduce((a, b) -> a + "\n" + b)
                        .orElse("无");
            String periodLabel = weekStart + " ~ " + weekEnd;

            if (openAiClient.isLive()) {
              sendEvent(
                  emitter,
                  "meta",
                  Map.of(
                      "engineMode",
                      "LIVE",
                      "model",
                      openAiClient.modelName(),
                      "period",
                      periodLabel));
              String systemPrompt = promptRegistry.render("review-weekly", Map.of());
              String userPrompt =
                  String.format(
                      "周期：%s%n计划数：%d%n完成数：%d%n总专注分钟：%d%n已复盘天数：%d%n四象限完成分布：%s%n本周每日复盘摘录：%n%s",
                      periodLabel,
                      stats.plannedCount(),
                      stats.completedCount(),
                      stats.totalFocusMinutes(),
                      stats.reviewedDays(),
                      stats.quadrantBreakdown(),
                      notesDigest);
              try {
                AiResponseParsers.SectionStreamRouter router =
                    new AiResponseParsers.SectionStreamRouter(
                        WEEKLY_SECTIONS,
                        (section, text) ->
                            sendEvent(emitter, "delta", Map.of("section", section, "text", text)));
                LlmResult llm = openAiClient.streamText(systemPrompt, userPrompt, router::accept);
                router.finish();
                AiResponseParsers.ParsedReviewOutput parsed =
                    AiResponseParsers.parseStructuredReview(llm.content(), WEEKLY_SECTIONS);
                ReviewDraftResult result =
                    new ReviewDraftResult(
                        "weekly",
                        periodLabel,
                        parsed.sections(),
                        parsed.suggestedTasks(),
                        "LIVE",
                        llm.model());
                recordAudit(
                    userId,
                    "WEEKLY_REVIEW",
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
                if (!properties.isDemoFallbackEnabled()) {
                  recordAudit(
                      userId,
                      "WEEKLY_REVIEW",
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
                    "AI weekly review stream failed ({}), falling back to demo",
                    exception.getCode());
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
                    WEEKLY_SECTIONS,
                    (section, text) ->
                        sendEvent(emitter, "delta", Map.of("section", section, "text", text)));
            demoProvider.streamWeeklyReview(
                weekStart,
                weekEnd,
                stats.plannedCount(),
                stats.completedCount(),
                stats.totalFocusMinutes(),
                stats.reviewedDays(),
                stats.quadrantBreakdown(),
                chunk -> {
                  raw.append(chunk);
                  router.accept(chunk);
                });
            router.finish();
            AiResponseParsers.ParsedReviewOutput parsed =
                AiResponseParsers.parseStructuredReview(raw.toString(), WEEKLY_SECTIONS);
            ReviewDraftResult result =
                new ReviewDraftResult(
                    "weekly",
                    periodLabel,
                    parsed.sections(),
                    parsed.suggestedTasks(),
                    "DEMO_FALLBACK",
                    HeuristicDemoProvider.MODEL_NAME);
            recordAudit(
                userId,
                "WEEKLY_REVIEW",
                HeuristicDemoProvider.PROVIDER_NAME,
                HeuristicDemoProvider.MODEL_NAME,
                "DEMO",
                null,
                null,
                elapsedMs(startedNanos),
                null);
            sendEvent(emitter, "done", result);
            emitter.complete();
          } catch (Exception error) {
            log.warn("SSE weekly review stream aborted", error);
            emitter.completeWithError(error);
          }
        });

    return emitter;
  }

  private CaptureParseResponse fallbackCapture(
      Long userId,
      String input,
      LocalDate today,
      long startedNanos,
      String auditStatus,
      String errorCode) {
    List<ParsedTaskDraft> drafts = demoProvider.parseCapture(input, today);
    recordAudit(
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
    recordAudit(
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

  private void recordAudit(
      Long userId,
      String feature,
      String provider,
      String model,
      String status,
      Integer promptTokens,
      Integer completionTokens,
      int latencyMs,
      String errorCode) {
    try {
      AiInvocationEntity entity = new AiInvocationEntity();
      entity.setUserId(userId);
      entity.setFeature(feature);
      entity.setProvider(provider);
      entity.setModel(model);
      entity.setStatus(status);
      entity.setPromptTokens(promptTokens);
      entity.setCompletionTokens(completionTokens);
      entity.setLatencyMs(latencyMs);
      entity.setErrorCode(errorCode);
      invocationMapper.insert(entity);
    } catch (Exception ignored) {
      // 审计写入失败不阻断用户主流程
    }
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

  private String safeText(String text) {
    return StringUtils.hasText(text) ? text.trim() : "无";
  }
}
