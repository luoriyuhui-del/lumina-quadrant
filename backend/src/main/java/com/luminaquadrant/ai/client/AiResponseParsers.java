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
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.BiConsumer;
import org.springframework.util.StringUtils;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

public final class AiResponseParsers {

  private static final ObjectMapper MAPPER = new ObjectMapper();
  private static final Set<String> VALID_ACTIONS =
      Set.of("KEEP", "MOVE_Q2", "MOVE_Q4", "POSTPONE", "CANCEL");

  private AiResponseParsers() {}

  public static String extractJson(String raw, char openChar, char closeChar) {
    if (raw == null) {
      return "";
    }
    String trimmed = raw.trim();
    if (trimmed.startsWith("```")) {
      int firstNewline = trimmed.indexOf('\n');
      if (firstNewline > 0) {
        trimmed = trimmed.substring(firstNewline + 1);
      }
      int closingFence = trimmed.lastIndexOf("```");
      if (closingFence >= 0) {
        trimmed = trimmed.substring(0, closingFence);
      }
      trimmed = trimmed.trim();
    }
    int start = trimmed.indexOf(openChar);
    int end = trimmed.lastIndexOf(closeChar);
    if (start >= 0 && end > start) {
      return trimmed.substring(start, end + 1);
    }
    return trimmed;
  }

  public static List<ParsedTaskDraft> parseCaptureDrafts(String raw, LocalDate fallbackDate) {
    String json = extractJson(raw, '{', '}');
    JsonNode root = MAPPER.readTree(json);
    JsonNode itemsNode = root.path("items");
    List<ParsedTaskDraft> result = new ArrayList<>();
    if (itemsNode.isArray()) {
      for (JsonNode node : itemsNode) {
        if (result.size() >= 5) {
          break;
        }
        String title = truncate(node.path("title").asString("").trim(), 200);
        if (!StringUtils.hasText(title)) {
          continue;
        }
        Quadrant quadrant = parseQuadrant(node.path("quadrant").asString("Q2"));
        String rationale = truncate(node.path("rationale").asString("根据重要与紧急程度归类").trim(), 120);
        LocalDate plannedDate = parseDate(node.path("plannedDate").asString(""), fallbackDate);
        Integer estimate = clampEstimate(node.path("estimateMinutes"));
        String firstStep = truncate(node.path("firstStep").asString("").trim(), 200);
        if (!StringUtils.hasText(firstStep)) {
          firstStep = "先打开相关文档或工具，花 2 分钟写下第一步清单";
        }
        List<String> subtasks = readStringList(node.path("subtasks"), 5, 160);
        List<String> tags = readStringList(node.path("tags"), 3, 24);
        result.add(
            new ParsedTaskDraft(
                title, quadrant, rationale, plannedDate, estimate, firstStep, subtasks, tags));
      }
    }
    return result;
  }

  public static UnstuckResponse parseUnstuck(String raw, String engineMode, String model) {
    String json = extractJson(raw, '{', '}');
    JsonNode root = MAPPER.readTree(json);
    String diagnosis =
        truncate(
            root.path("diagnosis").asString("这项任务阻力主要来自范围偏大或启动门槛偏高，可以先把它缩到两分钟动作。").trim(), 200);
    List<String> microSteps = readStringList(root.path("microSteps"), 3, 120);
    if (microSteps.isEmpty()) {
      microSteps = List.of("先把与任务相关的文件或页面打开", "用 2 分钟在草稿里写下 3 个最粗略的要点", "设定 2 分钟起步计时器，只推进第一小块");
    }
    List<String> subtasks = readStringList(root.path("suggestedSubtasks"), 4, 120);
    String action = root.path("strategicAction").asString("KEEP").trim().toUpperCase();
    if (!VALID_ACTIONS.contains(action)) {
      action = "KEEP";
    }
    String reason =
        truncate(root.path("strategicReason").asString("先用最小动作打破停滞，再决定后续投入。").trim(), 160);
    return new UnstuckResponse(diagnosis, microSteps, subtasks, action, reason, engineMode, model);
  }

  public static MorningBriefingResponse parseMorningBriefing(
      String raw,
      LocalDate date,
      String tier,
      String yesterdaySummary,
      Map<Long, TaskEntity> candidateById,
      String engineMode,
      String model,
      Instant generatedAt) {
    String json = extractJson(raw, '{', '}');
    JsonNode root = MAPPER.readTree(json);
    String defaultHeadline =
        switch (tier) {
          case "REST_DAY" -> "今天安心充电，把待办先放一边。";
          case "QUIET_YESTERDAY" -> "新的一天轻装起步，挑 1 件小事开个头就好。";
          default -> "先做最关键的 3 件事，其余交给明天。";
        };
    String headline = truncate(root.path("headline").asString(defaultHeadline).trim(), 48);
    if (!StringUtils.hasText(headline)) {
      headline = defaultHeadline;
    }

    Set<Long> usedIds = new HashSet<>();
    List<MorningBriefingItem> focusItems = new ArrayList<>();
    int maxFocus = "REST_DAY".equals(tier) ? 0 : ("QUIET_YESTERDAY".equals(tier) ? 2 : 3);
    JsonNode focusNode = root.path("focusItems");
    if (maxFocus > 0 && focusNode.isArray()) {
      for (JsonNode node : focusNode) {
        if (focusItems.size() >= maxFocus) {
          break;
        }
        long id = node.path("taskId").asLong(-1L);
        TaskEntity task = candidateById.get(id);
        if (task == null || !usedIds.add(id)) {
          continue;
        }
        Quadrant quadrant =
            Quadrant.from(
                Boolean.TRUE.equals(task.getImportant()), Boolean.TRUE.equals(task.getUrgent()));
        String reason = truncate(node.path("reason").asString("今日核心推进项").trim(), 28);
        if (!StringUtils.hasText(reason)) {
          reason = "今日核心推进项";
        }
        focusItems.add(
            new MorningBriefingItem(
                task.getId(), task.getTitle(), quadrant, task.getFirstStep(), reason));
      }
    }

    List<MorningDeferItem> deferItems = new ArrayList<>();
    JsonNode deferNode = root.path("deferItems");
    if (deferNode.isArray()) {
      for (JsonNode node : deferNode) {
        if (deferItems.size() >= 2) {
          break;
        }
        long id = node.path("taskId").asLong(-1L);
        TaskEntity task = candidateById.get(id);
        if (task == null || !usedIds.add(id)) {
          continue;
        }
        Quadrant quadrant =
            Quadrant.from(
                Boolean.TRUE.equals(task.getImportant()), Boolean.TRUE.equals(task.getUrgent()));
        String rawAction = node.path("action").asString("POSTPONE_TOMORROW").trim().toUpperCase();
        String action = "MOVE_Q4".equals(rawAction) ? "MOVE_Q4" : "POSTPONE_TOMORROW";
        String reason =
            truncate(
                node.path("reason")
                    .asString("MOVE_Q4".equals(action) ? "非核心事项可降级减压" : "今天先挪开，减少干扰")
                    .trim(),
                28);
        deferItems.add(
            new MorningDeferItem(task.getId(), task.getTitle(), quadrant, action, reason));
      }
    }

    return new MorningBriefingResponse(
        true,
        date,
        tier,
        headline,
        yesterdaySummary,
        focusItems,
        deferItems,
        engineMode,
        model,
        generatedAt);
  }

  public static ParsedReviewOutput parseStructuredReview(String raw, List<String> sectionOrder) {
    Map<String, String> sections = new LinkedHashMap<>();
    for (String key : sectionOrder) {
      sections.put(key, "");
    }
    String actionsRaw = "";
    String currentKey = sectionOrder.getFirst();
    StringBuilder buffer = new StringBuilder();

    String normalized = raw == null ? "" : raw.replace("\r\n", "\n");
    for (String line : normalized.split("\n", -1)) {
      String trimmed = line.trim();
      if (trimmed.startsWith("[SECTION:") && trimmed.endsWith("]")) {
        actionsRaw = flushSection(currentKey, buffer, sections, actionsRaw);
        currentKey = trimmed.substring(9, trimmed.length() - 1).trim();
        buffer.setLength(0);
      } else {
        if (!buffer.isEmpty()) {
          buffer.append('\n');
        }
        buffer.append(line);
      }
    }
    actionsRaw = flushSection(currentKey, buffer, sections, actionsRaw);

    List<SuggestedActionTask> tasks = parseSuggestedActions(actionsRaw);
    return new ParsedReviewOutput(sections, tasks);
  }

  public static List<SuggestedActionTask> parseSuggestedActions(String raw) {
    if (!StringUtils.hasText(raw)) {
      return List.of();
    }
    try {
      String json = extractJson(raw, '[', ']');
      JsonNode array = MAPPER.readTree(json);
      if (!array.isArray()) {
        return List.of();
      }
      List<SuggestedActionTask> list = new ArrayList<>();
      for (JsonNode node : array) {
        if (list.size() >= 3) {
          break;
        }
        String title = truncate(node.path("title").asString("").trim(), 120);
        if (!StringUtils.hasText(title)) {
          continue;
        }
        Quadrant quadrant = parseQuadrant(node.path("quadrant").asString("Q2"));
        String firstStep = truncate(node.path("firstStep").asString("").trim(), 160);
        Integer estimate = clampEstimate(node.path("estimateMinutes"));
        list.add(new SuggestedActionTask(title, quadrant, firstStep, estimate));
      }
      return list;
    } catch (Exception ignored) {
      return List.of();
    }
  }

  /** 将 LLM 逐段标记的流式文本实时拆发给 (sectionKey, deltaText) 回调。 */
  public static final class SectionStreamRouter {
    private final Set<String> visibleSections;
    private final BiConsumer<String, String> onSectionDelta;
    private String currentSection;
    private final StringBuilder pending = new StringBuilder();

    public SectionStreamRouter(
        List<String> visibleSections, BiConsumer<String, String> onSectionDelta) {
      this.visibleSections = Set.copyOf(visibleSections);
      this.currentSection = visibleSections.getFirst();
      this.onSectionDelta = onSectionDelta;
    }

    public void accept(String chunk) {
      if (chunk == null || chunk.isEmpty()) {
        return;
      }
      pending.append(chunk);
      drain(false);
    }

    public void finish() {
      drain(true);
    }

    private void drain(boolean eof) {
      while (true) {
        int markerStart = pending.indexOf("[SECTION:");
        if (markerStart >= 0) {
          if (markerStart > 0) {
            emit(pending.substring(0, markerStart));
            pending.delete(0, markerStart);
          }
          int markerEnd = pending.indexOf("]");
          if (markerEnd < 0) {
            return;
          }
          currentSection = pending.substring(9, markerEnd).trim();
          int after = markerEnd + 1;
          while (after < pending.length()
              && (pending.charAt(after) == '\r' || pending.charAt(after) == '\n')) {
            after++;
          }
          pending.delete(0, after);
          continue;
        }

        if (eof) {
          if (!pending.isEmpty()) {
            emit(pending.toString());
            pending.setLength(0);
          }
          return;
        }

        int maybeBracket = pending.lastIndexOf("[");
        if (maybeBracket >= 0 && pending.length() - maybeBracket < 24) {
          if (maybeBracket > 0) {
            emit(pending.substring(0, maybeBracket));
            pending.delete(0, maybeBracket);
          }
          return;
        }

        if (!pending.isEmpty()) {
          emit(pending.toString());
          pending.setLength(0);
        }
        return;
      }
    }

    private void emit(String text) {
      if (text != null && !text.isEmpty() && visibleSections.contains(currentSection)) {
        onSectionDelta.accept(currentSection, text);
      }
    }
  }

  public record ParsedReviewOutput(
      Map<String, String> sections, List<SuggestedActionTask> suggestedTasks) {}

  private static String flushSection(
      String key, StringBuilder buffer, Map<String, String> sections, String actionsRaw) {
    String text = buffer.toString().trim();
    if ("actions".equals(key)) {
      return text;
    }
    if (sections.containsKey(key) && StringUtils.hasText(text)) {
      sections.put(key, text);
    }
    return actionsRaw;
  }

  private static Quadrant parseQuadrant(String value) {
    if (value == null) {
      return Quadrant.Q2;
    }
    return switch (value.trim().toUpperCase()) {
      case "Q1" -> Quadrant.Q1;
      case "Q2" -> Quadrant.Q2;
      case "Q3" -> Quadrant.Q3;
      case "Q4" -> Quadrant.Q4;
      default -> Quadrant.Q2;
    };
  }

  private static LocalDate parseDate(String value, LocalDate fallback) {
    if (!StringUtils.hasText(value) || "null".equalsIgnoreCase(value.trim())) {
      return null;
    }
    try {
      return LocalDate.parse(value.trim());
    } catch (Exception ignored) {
      return fallback;
    }
  }

  private static Integer clampEstimate(JsonNode node) {
    if (node == null || node.isMissingNode() || node.isNull()) {
      return 25;
    }
    int val = node.asInt(25);
    return Math.max(5, Math.min(480, val));
  }

  private static List<String> readStringList(JsonNode node, int maxItems, int maxLen) {
    if (node == null || !node.isArray()) {
      return List.of();
    }
    List<String> out = new ArrayList<>();
    for (JsonNode element : node) {
      if (out.size() >= maxItems) {
        break;
      }
      String text = truncate(element.asString("").trim(), maxLen);
      if (StringUtils.hasText(text)) {
        out.add(text);
      }
    }
    return out;
  }

  private static String truncate(String text, int maxLen) {
    if (text == null || text.length() <= maxLen) {
      return text;
    }
    return text.substring(0, maxLen);
  }
}
