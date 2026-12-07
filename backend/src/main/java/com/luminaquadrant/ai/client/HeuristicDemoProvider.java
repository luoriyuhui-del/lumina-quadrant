package com.luminaquadrant.ai.client;

import com.luminaquadrant.ai.dto.MorningBriefingItem;
import com.luminaquadrant.ai.dto.MorningBriefingResponse;
import com.luminaquadrant.ai.dto.MorningDeferItem;
import com.luminaquadrant.ai.dto.ParsedTaskDraft;
import com.luminaquadrant.ai.dto.SuggestedActionTask;
import com.luminaquadrant.ai.dto.UnstuckResponse;
import com.luminaquadrant.task.Quadrant;
import com.luminaquadrant.task.TaskEntity;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Consumer;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import tools.jackson.databind.ObjectMapper;

/** 零 API Key / 演示模式下的确定性中文启发式引擎，保证开源项目开箱即用且不编造数据。 */
@Component
public class HeuristicDemoProvider {

  public static final String PROVIDER_NAME = "heuristic-demo";
  public static final String MODEL_NAME = "lumina-demo-heuristic-v1";

  private static final ObjectMapper MAPPER = new ObjectMapper();

  public List<ParsedTaskDraft> parseCapture(String input, LocalDate today) {
    String[] segments =
        input.replace("另外", "；").replace("还有", "；").replace("顺便", "；顺便").split("[\\n;；。]+");
    List<ParsedTaskDraft> drafts = new ArrayList<>();
    for (String raw : segments) {
      String segment = raw.trim().replaceAll("^[，,、\\-\\d\\.\\s]+", "");
      if (segment.length() < 2) {
        continue;
      }
      if (drafts.size() >= 5) {
        break;
      }
      Quadrant quadrant = inferQuadrant(segment);
      LocalDate date = inferDate(segment, today, quadrant);
      int estimate = inferEstimate(segment, quadrant);
      String title = cleanTitle(segment);
      String firstStep = inferFirstStep(title, quadrant);
      List<String> subtasks = estimate >= 40 ? inferSubtasks(title) : List.of();
      List<String> tags = inferTags(segment, quadrant);
      String rationale = inferRationale(quadrant);
      drafts.add(
          new ParsedTaskDraft(
              title, quadrant, rationale, date, estimate, firstStep, subtasks, tags));
    }
    if (drafts.isEmpty()) {
      String clean = cleanTitle(input.trim());
      drafts.add(
          new ParsedTaskDraft(
              clean,
              Quadrant.Q2,
              "默认归入重要不紧急，建议主动安排专注块推进。",
              today,
              25,
              inferFirstStep(clean, Quadrant.Q2),
              List.of(),
              List.of("待整理")));
    }
    return drafts;
  }

  public UnstuckResponse buildUnstuck(
      TaskEntity task, long stuckDays, int postponeCount, String userNote) {
    Quadrant quadrant =
        Quadrant.from(
            Boolean.TRUE.equals(task.getImportant()), Boolean.TRUE.equals(task.getUrgent()));
    String title = task.getTitle();
    StringBuilder diagnosis = new StringBuilder();
    if (postponeCount >= 2) {
      diagnosis
          .append("「")
          .append(title)
          .append("」已连续顺延 ")
          .append(postponeCount)
          .append(" 次，通常是范围偏大或缺少一个无需动脑就能开始的物理入口。");
    } else if (stuckDays >= 3) {
      diagnosis
          .append("「")
          .append(title)
          .append("」已在待办里停留 ")
          .append(stuckDays)
          .append(" 天，大脑往往把「整件事」当成一次不可分割的重活。");
    } else {
      diagnosis.append("启动阻力主要来自第一步不够具体，先把它压小到两分钟就能落手的动作。");
    }
    if (StringUtils.hasText(userNote)) {
      diagnosis.append("结合你的反馈，建议先绕开完美主义，只交付一个粗糙雏形。");
    }

    List<String> microSteps =
        List.of(
            "只打开与「" + shorten(title, 18) + "」相关的文档或目录，不要求立刻做完",
            "新建三行草稿，把「" + shorten(title, 18) + "」最模糊的 1 个问题写出来",
            "打开 2 分钟起步计时器，只完成最小的一小块并允许自己 2 分钟后停下");

    List<String> subtasks = List.of("明确完成标准：写下「做到什么程度就算交付」", "完成核心主干 60% 的初版草稿", "快速自检收尾并标记完成");

    String action;
    String reason;
    if (quadrant == Quadrant.Q4) {
      action = "CANCEL";
      reason = "该任务既不重要也不紧急且迟迟未动，果断取消比持续占用注意力更划算。";
    } else if (quadrant == Quadrant.Q3 && postponeCount >= 2) {
      action = "MOVE_Q4";
      reason = "多次顺延仍未引发严重后果，说明它可能并没有看上去那么紧急，建议降级复判。";
    } else if (quadrant == Quadrant.Q1 && postponeCount >= 2) {
      action = "KEEP";
      reason = "属于重要且紧急事项，建议立刻选一条 2 分钟第一步并直接拉起专注计时器。";
    } else {
      action = "KEEP";
      reason = "属于有长期价值的事项，拆成 2 分钟第一步后锁定明天上午专注块推进最稳妥。";
    }

    return new UnstuckResponse(
        diagnosis.toString(), microSteps, subtasks, action, reason, "DEMO_FALLBACK", MODEL_NAME);
  }

  public MorningBriefingResponse buildMorningBriefing(
      LocalDate date,
      String tier,
      String yesterdaySummary,
      String bestWindowLabel,
      List<TaskEntity> candidates,
      Instant generatedAt) {
    List<TaskEntity> safeCandidates = candidates == null ? List.of() : candidates;
    if ("REST_DAY".equals(tier)) {
      List<MorningDeferItem> defer =
          safeCandidates.stream()
              .filter(t -> t.getPlannedDate() != null && !t.getPlannedDate().isAfter(date))
              .limit(2)
              .map(
                  t ->
                      new MorningDeferItem(
                          t.getId(),
                          t.getTitle(),
                          quadrantOf(t),
                          "POSTPONE_TOMORROW",
                          "休整日可安心顺延至明天"))
              .toList();
      return new MorningBriefingResponse(
          true,
          date,
          tier,
          "今天安心充电，护眼放松也是保持长期节奏的一步。",
          yesterdaySummary,
          List.of(),
          defer,
          "DEMO_FALLBACK",
          MODEL_NAME,
          generatedAt);
    }

    if ("QUIET_YESTERDAY".equals(tier)) {
      List<TaskEntity> easiest =
          safeCandidates.stream()
              .sorted(
                  Comparator.comparingInt(
                          (TaskEntity t) -> StringUtils.hasText(t.getFirstStep()) ? 0 : 1)
                      .thenComparingInt(
                          t -> t.getEstimateMinutes() == null ? 30 : t.getEstimateMinutes())
                      .thenComparingInt(t -> quadrantRank(quadrantOf(t))))
              .limit(2)
              .toList();
      Set<Long> focusIds = new HashSet<>();
      List<MorningBriefingItem> focus = new ArrayList<>();
      for (TaskEntity t : easiest) {
        focusIds.add(t.getId());
        Quadrant q = quadrantOf(t);
        String reason =
            StringUtils.hasText(t.getFirstStep()) ? "已有明确第一步，2 分钟就能启动" : "阻力较低，适合今天轻装开个头";
        focus.add(new MorningBriefingItem(t.getId(), t.getTitle(), q, t.getFirstStep(), reason));
      }
      List<MorningDeferItem> defer = pickDeferCandidates(safeCandidates, focusIds);
      String headline =
          focus.isEmpty()
              ? "今天桌面很干净，想到 1 件小事随时记下来就好。"
              : "昨天留白没关系，今天只挑 " + focus.size() + " 件最小阻力事项开个头。";
      return new MorningBriefingResponse(
          true,
          date,
          tier,
          headline,
          yesterdaySummary,
          focus,
          defer,
          "DEMO_FALLBACK",
          MODEL_NAME,
          generatedAt);
    }

    // ACTIVE_RHYTHM：优先 1 项 Q1 + 2 项 Q2（不足则从其他象限补足，最多 3 项）
    List<TaskEntity> ordered =
        safeCandidates.stream()
            .sorted(
                Comparator.comparingInt((TaskEntity t) -> quadrantRank(quadrantOf(t)))
                    .thenComparing(
                        t -> t.getPlannedDate() == null ? date.plusDays(30) : t.getPlannedDate()))
            .toList();
    List<MorningBriefingItem> focus = new ArrayList<>();
    Set<Long> focusIds = new HashSet<>();
    for (TaskEntity t : ordered) {
      if (focus.size() >= 3) {
        break;
      }
      Quadrant q = quadrantOf(t);
      if (q == Quadrant.Q4 && !focus.isEmpty()) {
        continue;
      }
      focusIds.add(t.getId());
      String reason =
          switch (q) {
            case Q1 -> "重要且紧迫，优先清理最减压";
            case Q2 ->
                StringUtils.hasText(bestWindowLabel)
                    ? "适合放进「" + bestWindowLabel + "」专注推进"
                    : "核心长期价值项，值得留出专注块";
            case Q3 -> "时效偏紧，快进快出不缠斗";
            case Q4 -> "收尾轻项，顺手完成即可";
          };
      focus.add(new MorningBriefingItem(t.getId(), t.getTitle(), q, t.getFirstStep(), reason));
    }
    List<MorningDeferItem> defer = pickDeferCandidates(safeCandidates, focusIds);
    String headline =
        focus.isEmpty()
            ? "今天核心待办已清空，留出时间推进你真正想做的事。"
            : (StringUtils.hasText(bestWindowLabel)
                ? "把今天收束到这 " + focus.size() + " 件事，黄金档「" + bestWindowLabel + "」留给重点。"
                : "先守住今天最关键的 " + focus.size() + " 件事，其余负担果断做减法。");
    return new MorningBriefingResponse(
        true,
        date,
        tier,
        headline,
        yesterdaySummary,
        focus,
        defer,
        "DEMO_FALLBACK",
        MODEL_NAME,
        generatedAt);
  }

  private List<MorningDeferItem> pickDeferCandidates(
      List<TaskEntity> candidates, Set<Long> focusIds) {
    List<MorningDeferItem> defer = new ArrayList<>();
    List<TaskEntity> remaining =
        candidates.stream()
            .filter(t -> !focusIds.contains(t.getId()))
            .sorted(Comparator.comparingInt((TaskEntity t) -> deferScore(t)).reversed())
            .toList();
    for (TaskEntity t : remaining) {
      if (defer.size() >= 2) {
        break;
      }
      Quadrant q = quadrantOf(t);
      int postpones = t.getPostponeCount() == null ? 0 : t.getPostponeCount();
      if (q == Quadrant.Q4 || (q == Quadrant.Q3 && postpones >= 2)) {
        defer.add(
            new MorningDeferItem(
                t.getId(),
                t.getTitle(),
                q,
                q == Quadrant.Q4 ? "POSTPONE_TOMORROW" : "MOVE_Q4",
                q == Quadrant.Q4 ? "低优先事项，今天先放一放" : "多次顺延的杂事，建议降级减压"));
      } else {
        defer.add(
            new MorningDeferItem(
                t.getId(), t.getTitle(), q, "POSTPONE_TOMORROW", "避免今日过载，先挪到明天更从容"));
      }
    }
    return defer;
  }

  private static Quadrant quadrantOf(TaskEntity t) {
    return Quadrant.from(Boolean.TRUE.equals(t.getImportant()), Boolean.TRUE.equals(t.getUrgent()));
  }

  private static int quadrantRank(Quadrant q) {
    return switch (q) {
      case Q1 -> 0;
      case Q2 -> 1;
      case Q3 -> 2;
      case Q4 -> 3;
    };
  }

  private static int deferScore(TaskEntity t) {
    Quadrant q = quadrantOf(t);
    int base =
        switch (q) {
          case Q4 -> 40;
          case Q3 -> 30;
          case Q2 -> 10;
          case Q1 -> 0;
        };
    int postpones = t.getPostponeCount() == null ? 0 : t.getPostponeCount();
    return base + Math.min(20, postpones * 5);
  }

  public void streamDailyReview(
      LocalDate date,
      int planned,
      int completed,
      int overdue,
      int focusMinutes,
      List<String> completedTitles,
      List<String> overdueTitles,
      Consumer<String> onRawDelta) {
    String wentWell =
        completed > 0
            ? String.format(
                "%s 共完成了 %d 项任务（当日计划 %d 项），累计专注 %d 分钟。%s 推进扎实，保持了稳定的执行手感。",
                date,
                completed,
                planned,
                focusMinutes,
                completedTitles.isEmpty() ? "核心事项" : "其中「" + completedTitles.getFirst() + "」等事项")
            : String.format(
                "%s 虽然还没有勾掉已完成的任务（累计专注 %d 分钟），但你愿意坐下来复盘本身就已经比逃避前进了一大步。", date, focusMinutes);

    String obstacles =
        overdue > 0
            ? String.format(
                "当前仍有 %d 项逾期未完成%s，容易在后台持续消耗心理能量，导致启动阻力变大。",
                overdue, overdueTitles.isEmpty() ? "" : "（例如「" + overdueTitles.getFirst() + "」）")
            : "今日节奏整体平稳，未出现明显逾期堆积；需警惕临时插入的 Q3 琐事切碎深度工作块。";

    String tomorrow =
        overdue > 0
            ? "明天上午优先为最久的逾期任务写一条「2 分钟第一步」，先启动 2 分钟计时器打破停滞，再处理其余事项。"
            : "明天上午 9:30 前先锁定一个 25 分钟无打扰专注块，优先推进 1 件 Q2 重要不紧急任务。";

    List<SuggestedActionTask> actions = new ArrayList<>();
    if (!overdueTitles.isEmpty()) {
      String stuck = overdueTitles.getFirst();
      actions.add(
          new SuggestedActionTask(
              "拆解并推进：" + shorten(stuck, 24), Quadrant.Q1, "先用 2 分钟把这项任务拆出最小一步并开始", 25));
    }
    actions.add(
        new SuggestedActionTask("锁定明日上午 25 分钟 Q2 深度专注块", Quadrant.Q2, "关闭消息提醒，打开今日最重要的一项长期任务", 25));

    String full =
        "[SECTION:wentWell]\n"
            + wentWell
            + "\n[SECTION:obstacles]\n"
            + obstacles
            + "\n[SECTION:tomorrowImprovement]\n"
            + tomorrow
            + "\n[SECTION:actions]\n"
            + MAPPER.writeValueAsString(actions);
    emitInChunks(full, onRawDelta);
  }

  public void streamWeeklyReview(
      LocalDate weekStart,
      LocalDate weekEnd,
      int planned,
      int completed,
      int totalFocusMinutes,
      int reviewedDays,
      Map<Quadrant, Integer> breakdown,
      Consumer<String> onRawDelta) {
    int q1 = breakdown.getOrDefault(Quadrant.Q1, 0);
    int q2 = breakdown.getOrDefault(Quadrant.Q2, 0);
    int q3 = breakdown.getOrDefault(Quadrant.Q3, 0);
    int q4 = breakdown.getOrDefault(Quadrant.Q4, 0);
    int important = q1 + q2;

    String highlights =
        String.format(
            "本周（%s 至 %s）共完成 %d 项任务（计划 %d 项），其中重要象限（Q1+Q2）完成 %d 项，累计专注 %d 分钟，写下 %d 份每日复盘。",
            weekStart, weekEnd, completed, planned, important, totalFocusMinutes, reviewedDays);

    String blockers =
        q3 > q2
            ? String.format("本周 Q3 紧急杂事完成 %d 项，高于 Q2 长期成长类（%d 项），存在被临时请求牵着走的趋势。", q3, q2)
            : (q4 > 0
                ? String.format("本周在 Q4 低价值事项上投入了 %d 项，建议下次先做减法再排程。", q4)
                : "本周整体象限结构较为健康，下一阶段可重点关注反复顺延的大颗粒任务拆解。");

    String nextFocus = "下周为 Q2 重要不紧急事项预留至少 3 个固定深度专注时段，并在每晚花 2 分钟完成每日复盘，让改进闭环真正落地。";

    List<SuggestedActionTask> actions =
        List.of(
            new SuggestedActionTask(
                "为下周挑出 2 件最值得推进的 Q2 长期事项", Quadrant.Q2, "在看板 Q2 中置顶两项核心任务并写好第一步", 20),
            new SuggestedActionTask(
                "清理看板中超过 3 天未动的低优先任务", Quadrant.Q4, "打开四象限看板，果断取消或顺延 2 件不再重要的杂事", 15));

    String full =
        "[SECTION:highlights]\n"
            + highlights
            + "\n[SECTION:blockers]\n"
            + blockers
            + "\n[SECTION:nextWeekFocus]\n"
            + nextFocus
            + "\n[SECTION:actions]\n"
            + MAPPER.writeValueAsString(actions);
    emitInChunks(full, onRawDelta);
  }

  private void emitInChunks(String text, Consumer<String> onRawDelta) {
    int step = 28;
    for (int i = 0; i < text.length(); i += step) {
      onRawDelta.accept(text.substring(i, Math.min(text.length(), i + step)));
    }
  }

  private Quadrant inferQuadrant(String text) {
    if (containsAny(
        text, "紧急", "截止", "ddl", "DDL", "明天前", "今晚", "评审", "论文", "交付", "上线", "答辩", "报税")) {
      return Quadrant.Q1;
    }
    if (containsAny(text, "快递", "回复", "发票", "报销", "电话", "打印", "顺便", "寄", "预约", "通知")) {
      return Quadrant.Q3;
    }
    if (containsAny(text, "书签", "清理桌面", "逛", "随便", "刷", "有空再")) {
      return Quadrant.Q4;
    }
    return Quadrant.Q2;
  }

  private LocalDate inferDate(String text, LocalDate today, Quadrant quadrant) {
    if (containsAny(text, "后天")) {
      return today.plusDays(2);
    }
    if (containsAny(text, "明天", "明晚", "明日")) {
      return today.plusDays(1);
    }
    if (containsAny(text, "今天", "今晚", "今日")) {
      return today;
    }
    if (containsAny(text, "这周", "本周", "周四", "周五", "周末")) {
      return today.plusDays(2);
    }
    return quadrant == Quadrant.Q4 ? null : today;
  }

  private int inferEstimate(String text, Quadrant quadrant) {
    if (containsAny(text, "论文", "重构", "架构", "PPT", "报告", "复习", "方案")) {
      return 60;
    }
    if (containsAny(text, "锻炼", "练背", "跑步", "健身", "阅读", "精读")) {
      return 40;
    }
    if (quadrant == Quadrant.Q3 || quadrant == Quadrant.Q4) {
      return 15;
    }
    return 30;
  }

  private String cleanTitle(String text) {
    String cleaned =
        text.replaceAll("^(今天|今晚|明天|明晚|后天|这周|本周|下周)(之?前|以内|晚上|上午|下午)?", "")
            .replaceAll("^(要|得|需要|必须|抽空|顺便|还要|记得|帮我)+", "")
            .replaceAll("^把(?=[^握关])", "")
            .trim();
    return cleaned.isEmpty() ? shorten(text, 60) : shorten(cleaned, 60);
  }

  private String inferFirstStep(String title, Quadrant quadrant) {
    if (containsAny(title, "快递", "寄", "取")) {
      return "先打开手机查一下取件码或填好寄件地址";
    }
    if (containsAny(title, "锻炼", "练背", "跑步", "健身")) {
      return "先换上运动鞋并把水壶装满水放在门口";
    }
    if (quadrant == Quadrant.Q1) {
      return "立刻打开与「" + shorten(title, 16) + "」对应的文档，先写完前 3 行";
    }
    return "花 2 分钟打开工具并列出「" + shorten(title, 16) + "」的最小起手动作";
  }

  private List<String> inferSubtasks(String title) {
    return List.of("明确「" + shorten(title, 16) + "」的核心输出要点", "集中 25 分钟完成主体初稿", "复查细节并收尾交付");
  }

  private List<String> inferTags(String text, Quadrant quadrant) {
    if (containsAny(text, "锻炼", "练背", "健身", "跑步")) {
      return List.of("健康");
    }
    if (containsAny(text, "论文", "阅读", "学习", "精读")) {
      return List.of("学习");
    }
    if (containsAny(text, "快递", "老妈", "家里", "买")) {
      return List.of("生活");
    }
    return quadrant == Quadrant.Q1 ? List.of("高优先") : List.of("推进");
  }

  private String inferRationale(Quadrant quadrant) {
    return switch (quadrant) {
      case Q1 -> "具有明确时间压力且影响关键结果，建议立即优先推进。";
      case Q2 -> "对长期成长或目标价值高但无需立刻救火，适合安排专注时间。";
      case Q3 -> "时效性较强但个人核心价值有限，建议快进快出控制耗时。";
      case Q4 -> "既不紧急也不核心，可暂缓或重新评估是否需要执行。";
    };
  }

  private boolean containsAny(String text, String... keywords) {
    for (String keyword : keywords) {
      if (text.contains(keyword)) {
        return true;
      }
    }
    return false;
  }

  private String shorten(String text, int max) {
    return text.length() <= max ? text : text.substring(0, max);
  }
}
