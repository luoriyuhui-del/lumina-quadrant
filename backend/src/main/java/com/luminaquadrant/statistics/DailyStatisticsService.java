package com.luminaquadrant.statistics;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.luminaquadrant.task.TaskEntity;
import com.luminaquadrant.task.TaskMapper;
import com.luminaquadrant.task.TaskService;
import com.luminaquadrant.task.TaskStatus;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Service;

@Service
public class DailyStatisticsService {

  private static final Set<TaskStatus> ACTIVE_STATUSES =
      EnumSet.of(TaskStatus.TODO, TaskStatus.IN_PROGRESS);

  private final TaskMapper taskMapper;

  public DailyStatisticsService(TaskMapper taskMapper) {
    this.taskMapper = taskMapper;
  }

  public DailyStatistics forDate(Long userId, LocalDate date) {
    return forRange(userId, date, date).get(date);
  }

  public Map<LocalDate, DailyStatistics> forRange(
      Long userId, LocalDate startDate, LocalDate endDate) {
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

    Map<LocalDate, DailyStatistics> result = new LinkedHashMap<>();
    for (LocalDate date = startDate; !date.isAfter(endDate); date = date.plusDays(1)) {
      result.put(date, calculate(date, tasks));
    }
    return result;
  }

  private DailyStatistics calculate(LocalDate date, List<TaskEntity> tasks) {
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
        planned.size(), completed.size(), completionRate, importantCompleted, overdue);
  }
}
