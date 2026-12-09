package com.luminaquadrant.statistics;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.luminaquadrant.focus.FocusSessionEntity;
import com.luminaquadrant.focus.FocusSessionMapper;
import com.luminaquadrant.focus.FocusSessionService;
import com.luminaquadrant.task.Quadrant;
import com.luminaquadrant.task.TaskEntity;
import com.luminaquadrant.task.TaskMapper;
import com.luminaquadrant.task.TaskService;
import com.luminaquadrant.task.TaskStatus;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.EnumMap;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

@Service
public class DailyStatisticsService {

  private static final Set<TaskStatus> ACTIVE_STATUSES =
      EnumSet.of(TaskStatus.TODO, TaskStatus.IN_PROGRESS);

  private final TaskMapper taskMapper;
  private final FocusSessionMapper focusSessionMapper;

  @Autowired
  public DailyStatisticsService(TaskMapper taskMapper, FocusSessionMapper focusSessionMapper) {
    this.taskMapper = taskMapper;
    this.focusSessionMapper = focusSessionMapper;
  }

  public DailyStatisticsService(TaskMapper taskMapper) {
    this(taskMapper, null);
  }

  public DailyStatistics forDate(Long userId, LocalDate date) {
    return forRange(userId, date, date).get(date);
  }

  public Map<LocalDate, DailyStatistics> forRange(
      Long userId, LocalDate startDate, LocalDate endDate) {
    return summarizeRange(userId, startDate, endDate, false).daily();
  }

  public Map<Quadrant, Integer> quadrantBreakdown(
      Long userId, LocalDate startDate, LocalDate endDate) {
    return summarizeRange(userId, startDate, endDate, false).quadrantBreakdown();
  }

  /** 按上海时区 4 个时段聚合专注时长、任务完成数与 Q2 高价值产出，生成个人黄金心流窗口画像。 */
  public FlowWindowProfile flowWindowProfile(Long userId, LocalDate startDate, LocalDate endDate) {
    return summarizeRange(userId, startDate, endDate, true).flowProfile();
  }

  /**
   * 单次区间线性聚合（O(tasks + sessions + days)）：
   *
   * <p>只执行 1 次任务查询 + 1 次专注查询，一次扫描同时产出每日统计、四象限完成分布与黄金心流窗口画像，彻底消灭重复查表与 O(days×tasks) 双层遍历。
   */
  public RangeStatisticsSummary summarizeRange(
      Long userId, LocalDate startDate, LocalDate endDate, boolean includeFlowProfile) {
    int dayCount = (int) ChronoUnit.DAYS.between(startDate, endDate) + 1;
    int[] plannedCount = new int[dayCount];
    int[] plannedCompleted = new int[dayCount];
    int[] completedCount = new int[dayCount];
    int[] importantCompleted = new int[dayCount];
    int[] overdueDiff = new int[dayCount];
    int[] focusSecondsByDay = new int[dayCount];

    int[] flowFocusSeconds = new int[4];
    int[] flowCompletedCounts = new int[4];
    int[] flowQ2Counts = new int[4];
    int flowSamples = 0;

    Map<Quadrant, Integer> breakdown = emptyQuadrantBreakdown();

    List<TaskEntity> tasks = queryTasksInRange(userId, startDate, endDate);
    for (TaskEntity task : tasks) {
      TaskStatus status = task.getStatus();
      LocalDate planned = task.getPlannedDate();

      if (planned != null && status != TaskStatus.CANCELLED) {
        if (!planned.isBefore(startDate) && !planned.isAfter(endDate)) {
          int idx = (int) ChronoUnit.DAYS.between(startDate, planned);
          plannedCount[idx]++;
          if (status == TaskStatus.COMPLETED) {
            plannedCompleted[idx]++;
          }
        }
        if (ACTIVE_STATUSES.contains(status) && planned.isBefore(endDate)) {
          LocalDate firstOverdue = planned.plusDays(1);
          int startIdx =
              !firstOverdue.isAfter(startDate)
                  ? 0
                  : (int) ChronoUnit.DAYS.between(startDate, firstOverdue);
          if (startIdx < dayCount) {
            overdueDiff[startIdx]++;
          }
        }
      }

      if (status == TaskStatus.COMPLETED && task.getCompletedAt() != null) {
        var zoned = task.getCompletedAt().atZone(TaskService.BUSINESS_ZONE);
        LocalDate completedDate = zoned.toLocalDate();
        if (!completedDate.isBefore(startDate) && !completedDate.isAfter(endDate)) {
          int idx = (int) ChronoUnit.DAYS.between(startDate, completedDate);
          completedCount[idx]++;
          boolean important = Boolean.TRUE.equals(task.getImportant());
          if (important) {
            importantCompleted[idx]++;
          }
          Quadrant quadrant = Quadrant.from(important, Boolean.TRUE.equals(task.getUrgent()));
          breakdown.computeIfPresent(quadrant, (key, value) -> value + 1);

          if (includeFlowProfile) {
            int bucket = bucketOfHour(zoned.getHour());
            flowCompletedCounts[bucket]++;
            if (quadrant == Quadrant.Q2) {
              flowQ2Counts[bucket]++;
            }
            flowSamples++;
          }
        }
      }
    }

    if (focusSessionMapper != null) {
      List<FocusSessionEntity> sessions = queryFocusSessionsInRange(userId, startDate, endDate);
      for (FocusSessionEntity session : sessions) {
        if (session.getStartedAt() == null
            || session.getActualSeconds() == null
            || session.getActualSeconds() <= 0) {
          continue;
        }
        var zoned = session.getStartedAt().atZone(TaskService.BUSINESS_ZONE);
        LocalDate sessionDate = zoned.toLocalDate();
        if (!sessionDate.isBefore(startDate) && !sessionDate.isAfter(endDate)) {
          int idx = (int) ChronoUnit.DAYS.between(startDate, sessionDate);
          focusSecondsByDay[idx] += session.getActualSeconds();
        }
        if (includeFlowProfile) {
          int bucket = bucketOfHour(zoned.getHour());
          flowFocusSeconds[bucket] += session.getActualSeconds();
          flowSamples++;
        }
      }
    }

    Map<LocalDate, DailyStatistics> daily = new LinkedHashMap<>(dayCount);
    int runningOverdue = 0;
    for (int i = 0; i < dayCount; i++) {
      runningOverdue += overdueDiff[i];
      LocalDate date = startDate.plusDays(i);
      BigDecimal completionRate =
          plannedCount[i] == 0
              ? null
              : BigDecimal.valueOf(plannedCompleted[i])
                  .divide(BigDecimal.valueOf(plannedCount[i]), 4, RoundingMode.HALF_UP);
      daily.put(
          date,
          new DailyStatistics(
              plannedCount[i],
              completedCount[i],
              completionRate,
              importantCompleted[i],
              runningOverdue,
              FocusSessionService.secondsToMinutes(focusSecondsByDay[i])));
    }

    FlowWindowProfile flowProfile =
        includeFlowProfile
            ? buildFlowWindowProfile(
                flowFocusSeconds, flowCompletedCounts, flowQ2Counts, flowSamples)
            : null;
    return new RangeStatisticsSummary(daily, breakdown, flowProfile);
  }

  /** 轻量热力图日完成数聚合：仅投影查询区间内已完成任务的 completed_at，不拉取计划或专注表。 */
  public Map<LocalDate, Integer> completedCountsByDate(
      Long userId, LocalDate startDate, LocalDate endDate) {
    Instant start = startDate.atStartOfDay(TaskService.BUSINESS_ZONE).toInstant();
    Instant endExclusive = endDate.plusDays(1).atStartOfDay(TaskService.BUSINESS_ZONE).toInstant();
    List<TaskEntity> completed =
        taskMapper.selectList(
            Wrappers.<TaskEntity>lambdaQuery()
                .select(TaskEntity::getCompletedAt)
                .eq(TaskEntity::getUserId, userId)
                .eq(TaskEntity::getStatus, TaskStatus.COMPLETED)
                .ge(TaskEntity::getCompletedAt, start)
                .lt(TaskEntity::getCompletedAt, endExclusive));
    Map<LocalDate, Integer> counts = new LinkedHashMap<>();
    if (completed != null) {
      for (TaskEntity task : completed) {
        if (task.getCompletedAt() == null) {
          continue;
        }
        LocalDate completedDate =
            task.getCompletedAt().atZone(TaskService.BUSINESS_ZONE).toLocalDate();
        if (!completedDate.isBefore(startDate) && !completedDate.isAfter(endDate)) {
          counts.merge(completedDate, 1, Integer::sum);
        }
      }
    }
    return counts;
  }

  private FlowWindowProfile buildFlowWindowProfile(
      int[] focusSeconds, int[] completedCounts, int[] q2Counts, int sampleCount) {
    String[] keys = {"MORNING", "AFTERNOON", "EVENING", "LATE_NIGHT"};
    String[] labels = {"清晨与上午", "午后推进", "晚间沉淀", "深夜静思"};
    String[] ranges = {"06:00–12:00", "12:00–18:00", "18:00–24:00", "00:00–06:00"};

    List<FlowWindowSlot> slots = new java.util.ArrayList<>(4);
    FlowWindowSlot best = null;
    for (int i = 0; i < 4; i++) {
      int minutes = FocusSessionService.secondsToMinutes(focusSeconds[i]);
      int score = minutes + completedCounts[i] * 15 + q2Counts[i] * 10;
      FlowWindowSlot slot =
          new FlowWindowSlot(
              keys[i], labels[i], ranges[i], minutes, completedCounts[i], q2Counts[i], score);
      slots.add(slot);
      if (best == null || slot.score() > best.score()) {
        best = slot;
      }
    }

    if (sampleCount < FlowWindowProfile.REQUIRED_SAMPLES || best == null || best.score() == 0) {
      return FlowWindowProfile.locked(sampleCount, slots);
    }

    String q2Hint = best.q2CompletedCount() > 0 ? " · Q2 " + best.q2CompletedCount() + " 项" : "";
    String insight =
        String.format(
            "%s表现最佳 · 完成 %d 项 · 专注 %d 分钟%s",
            best.label(), best.completedCount(), best.focusMinutes(), q2Hint);

    return new FlowWindowProfile(
        true,
        sampleCount,
        FlowWindowProfile.REQUIRED_SAMPLES,
        best.key(),
        best.label() + "（" + best.rangeLabel() + "）",
        insight,
        slots);
  }

  private static int bucketOfHour(int hour) {
    if (hour >= 6 && hour < 12) return 0;
    if (hour >= 12 && hour < 18) return 1;
    if (hour >= 18) return 2;
    return 3;
  }

  public static Map<Quadrant, Integer> emptyQuadrantBreakdown() {
    Map<Quadrant, Integer> counts = new EnumMap<>(Quadrant.class);
    for (Quadrant quadrant : Quadrant.values()) {
      counts.put(quadrant, 0);
    }
    return counts;
  }

  private List<TaskEntity> queryTasksInRange(Long userId, LocalDate startDate, LocalDate endDate) {
    Instant start = startDate.atStartOfDay(TaskService.BUSINESS_ZONE).toInstant();
    Instant endExclusive = endDate.plusDays(1).atStartOfDay(TaskService.BUSINESS_ZONE).toInstant();
    List<TaskEntity> tasks =
        taskMapper.selectList(
            Wrappers.<TaskEntity>lambdaQuery()
                .eq(TaskEntity::getUserId, userId)
                .and(
                    query ->
                        query
                            .between(TaskEntity::getPlannedDate, startDate, endDate)
                            .or(
                                overdue ->
                                    overdue
                                        .in(TaskEntity::getStatus, ACTIVE_STATUSES)
                                        .lt(TaskEntity::getPlannedDate, endDate))
                            .or(
                                completed ->
                                    completed
                                        .eq(TaskEntity::getStatus, TaskStatus.COMPLETED)
                                        .ge(TaskEntity::getCompletedAt, start)
                                        .lt(TaskEntity::getCompletedAt, endExclusive))));
    return tasks == null ? List.of() : tasks;
  }

  private List<FocusSessionEntity> queryFocusSessionsInRange(
      Long userId, LocalDate startDate, LocalDate endDate) {
    Instant start = startDate.atStartOfDay(TaskService.BUSINESS_ZONE).toInstant();
    Instant endExclusive = endDate.plusDays(1).atStartOfDay(TaskService.BUSINESS_ZONE).toInstant();
    List<FocusSessionEntity> sessions =
        focusSessionMapper.selectList(
            Wrappers.<FocusSessionEntity>lambdaQuery()
                .eq(FocusSessionEntity::getUserId, userId)
                .ge(FocusSessionEntity::getStartedAt, start)
                .lt(FocusSessionEntity::getStartedAt, endExclusive));
    return sessions == null ? List.of() : sessions;
  }
}
