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
    List<TaskEntity> tasks = queryTasksInRange(userId, startDate, endDate);
    Map<LocalDate, Integer> focusMinutes = queryFocusMinutesInRange(userId, startDate, endDate);

    Map<LocalDate, DailyStatistics> result = new LinkedHashMap<>();
    for (LocalDate date = startDate; !date.isAfter(endDate); date = date.plusDays(1)) {
      result.put(date, calculate(date, tasks, focusMinutes.getOrDefault(date, 0)));
    }
    return result;
  }

  public Map<Quadrant, Integer> quadrantBreakdown(
      Long userId, LocalDate startDate, LocalDate endDate) {
    List<TaskEntity> tasks = queryTasksInRange(userId, startDate, endDate);
    Map<Quadrant, Integer> counts = emptyQuadrantBreakdown();
    for (TaskEntity task : tasks) {
      if (task.getStatus() != TaskStatus.COMPLETED || task.getCompletedAt() == null) {
        continue;
      }
      LocalDate completedDate =
          task.getCompletedAt().atZone(TaskService.BUSINESS_ZONE).toLocalDate();
      if (completedDate.isBefore(startDate) || completedDate.isAfter(endDate)) {
        continue;
      }
      Quadrant quadrant =
          Quadrant.from(
              Boolean.TRUE.equals(task.getImportant()), Boolean.TRUE.equals(task.getUrgent()));
      counts.computeIfPresent(quadrant, (key, value) -> value + 1);
    }
    return counts;
  }

  /** 按上海时区 4 个时段聚合专注时长、任务完成数与 Q2 高价值产出，生成个人黄金心流窗口画像。 */
  public FlowWindowProfile flowWindowProfile(Long userId, LocalDate startDate, LocalDate endDate) {
    Instant start = startDate.atStartOfDay(TaskService.BUSINESS_ZONE).toInstant();
    Instant endExclusive = endDate.plusDays(1).atStartOfDay(TaskService.BUSINESS_ZONE).toInstant();

    int[] focusSeconds = new int[4];
    int[] completedCounts = new int[4];
    int[] q2Counts = new int[4];
    int sampleCount = 0;

    if (focusSessionMapper != null) {
      List<FocusSessionEntity> sessions =
          focusSessionMapper.selectList(
              Wrappers.<FocusSessionEntity>lambdaQuery()
                  .eq(FocusSessionEntity::getUserId, userId)
                  .ge(FocusSessionEntity::getStartedAt, start)
                  .lt(FocusSessionEntity::getStartedAt, endExclusive));
      if (sessions != null) {
        for (FocusSessionEntity session : sessions) {
          if (session.getStartedAt() == null || session.getActualSeconds() == null) {
            continue;
          }
          if (session.getActualSeconds() <= 0) {
            continue;
          }
          int bucket =
              bucketOfHour(session.getStartedAt().atZone(TaskService.BUSINESS_ZONE).getHour());
          focusSeconds[bucket] += session.getActualSeconds();
          sampleCount++;
        }
      }
    }

    List<TaskEntity> tasks = queryTasksInRange(userId, startDate, endDate);
    for (TaskEntity task : tasks) {
      if (task.getStatus() != TaskStatus.COMPLETED || task.getCompletedAt() == null) {
        continue;
      }
      var zoned = task.getCompletedAt().atZone(TaskService.BUSINESS_ZONE);
      LocalDate completedDate = zoned.toLocalDate();
      if (completedDate.isBefore(startDate) || completedDate.isAfter(endDate)) {
        continue;
      }
      int bucket = bucketOfHour(zoned.getHour());
      completedCounts[bucket]++;
      Quadrant quadrant =
          Quadrant.from(
              Boolean.TRUE.equals(task.getImportant()), Boolean.TRUE.equals(task.getUrgent()));
      if (quadrant == Quadrant.Q2) {
        q2Counts[bucket]++;
      }
      sampleCount++;
    }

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
                            .le(TaskEntity::getPlannedDate, endDate)
                            .or()
                            .ge(TaskEntity::getCompletedAt, start)
                            .lt(TaskEntity::getCompletedAt, endExclusive)));
    return tasks == null ? List.of() : tasks;
  }

  private Map<LocalDate, Integer> queryFocusMinutesInRange(
      Long userId, LocalDate startDate, LocalDate endDate) {
    Map<LocalDate, Integer> secondsByDate = new LinkedHashMap<>();
    for (LocalDate date = startDate; !date.isAfter(endDate); date = date.plusDays(1)) {
      secondsByDate.put(date, 0);
    }
    if (focusSessionMapper == null) {
      return secondsByDate;
    }
    Instant start = startDate.atStartOfDay(TaskService.BUSINESS_ZONE).toInstant();
    Instant endExclusive = endDate.plusDays(1).atStartOfDay(TaskService.BUSINESS_ZONE).toInstant();
    List<FocusSessionEntity> sessions =
        focusSessionMapper.selectList(
            Wrappers.<FocusSessionEntity>lambdaQuery()
                .eq(FocusSessionEntity::getUserId, userId)
                .ge(FocusSessionEntity::getStartedAt, start)
                .lt(FocusSessionEntity::getStartedAt, endExclusive));
    if (sessions != null) {
      for (FocusSessionEntity session : sessions) {
        if (session.getStartedAt() == null || session.getActualSeconds() == null) {
          continue;
        }
        LocalDate date = session.getStartedAt().atZone(TaskService.BUSINESS_ZONE).toLocalDate();
        secondsByDate.computeIfPresent(date, (key, value) -> value + session.getActualSeconds());
      }
    }
    Map<LocalDate, Integer> minutesByDate = new LinkedHashMap<>();
    secondsByDate.forEach(
        (date, seconds) -> minutesByDate.put(date, FocusSessionService.secondsToMinutes(seconds)));
    return minutesByDate;
  }

  private DailyStatistics calculate(LocalDate date, List<TaskEntity> tasks, int focusMinutes) {
    List<TaskEntity> planned =
        tasks.stream()
            .filter(task -> date.equals(task.getPlannedDate()))
            .filter(task -> task.getStatus() != TaskStatus.CANCELLED)
            .toList();
    int plannedCompleted =
        (int) planned.stream().filter(task -> task.getStatus() == TaskStatus.COMPLETED).count();
    List<TaskEntity> completed =
        tasks.stream()
            .filter(task -> task.getStatus() == TaskStatus.COMPLETED)
            .filter(task -> task.getCompletedAt() != null)
            .filter(
                task ->
                    date.equals(
                        task.getCompletedAt().atZone(TaskService.BUSINESS_ZONE).toLocalDate()))
            .toList();
    int importantCompleted =
        (int) completed.stream().filter(task -> Boolean.TRUE.equals(task.getImportant())).count();
    int overdue =
        (int)
            tasks.stream()
                .filter(task -> ACTIVE_STATUSES.contains(task.getStatus()))
                .filter(task -> task.getPlannedDate() != null)
                .filter(task -> task.getPlannedDate().isBefore(date))
                .count();
    BigDecimal completionRate =
        planned.isEmpty()
            ? null
            : BigDecimal.valueOf(plannedCompleted)
                .divide(BigDecimal.valueOf(planned.size()), 4, RoundingMode.HALF_UP);
    return new DailyStatistics(
        planned.size(),
        completed.size(),
        completionRate,
        importantCompleted,
        overdue,
        focusMinutes);
  }
}
