package com.luminaquadrant.task;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.luminaquadrant.common.api.ApiException;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.util.StringUtils;

final class TaskDetailsService {

  private final TaskMapper taskMapper;
  private final Clock clock;

  TaskDetailsService(TaskMapper taskMapper, Clock clock) {
    this.taskMapper = taskMapper;
    this.clock = clock;
  }

  void applyCreate(TaskEntity task, Long userId, CreateTaskRequest request) {
    task.setNotes(normalizeNotes(request.notes()));
    task.setFirstStep(normalizeFirstStep(request.firstStep()));
    task.setRepeatFreq("never");
    task.setReminderPreset("off");
    task.setDuePreset("none");
    task.setSubtasks(TaskJson.write(List.of()));
    task.setTags(TaskJson.write(List.of()));
    task.setDependsOn(TaskJson.write(List.of()));
    applyRepeat(task, request.repeat());
    applySubtasks(task, request.subtasks());
    task.setEstimateMinutes(request.estimateMinutes());
    applyTags(task, request.tags());
    applyDependencies(task, userId, request.dependsOn());
    if (request.due() == null) {
      applyLegacyDate(task, request.plannedDate());
    } else {
      applyDue(task, request.due());
    }
    applyReminder(task, request.reminder());
    refreshReminder(task);
  }

  boolean applyUpdate(TaskEntity task, Long userId, UpdateTaskRequest request) {
    boolean changed = false;
    if (request.hasNotes()) {
      task.setNotes(normalizeNotes(request.notes()));
      changed = true;
    }
    if (request.hasFirstStep()) {
      task.setFirstStep(normalizeFirstStep(request.firstStep()));
      changed = true;
    }
    if (request.hasRepeat()) {
      applyRepeat(task, request.repeat());
      changed = true;
    }
    if (request.hasSubtasks()) {
      applySubtasks(task, request.subtasks());
      changed = true;
    }
    if (request.hasEstimateMinutes()) {
      task.setEstimateMinutes(request.estimateMinutes());
      changed = true;
    }
    if (request.hasTags()) {
      applyTags(task, request.tags());
      changed = true;
    }
    if (request.hasDependsOn()) {
      applyDependencies(task, userId, request.dependsOn());
      changed = true;
    }
    boolean timingChanged = false;
    if (request.hasDue()) {
      applyDue(task, request.due());
      changed = true;
      timingChanged = true;
    } else if (request.hasPlannedDate()) {
      applyLegacyDate(task, request.plannedDate());
      changed = true;
      timingChanged = true;
    }
    if (request.hasReminder()) {
      applyReminder(task, request.reminder());
      changed = true;
      timingChanged = true;
    }
    if (timingChanged) refreshReminder(task);
    return changed;
  }

  private void applyRepeat(TaskEntity task, RepeatDetails repeat) {
    if (repeat == null) return;
    if (repeat.freq() == null || repeat.rrule() != null) {
      throw validation("重复规则仅支持 never、daily、weekly、monthly，rrule 必须为 null");
    }
    task.setRepeatFreq(repeat.freq());
  }

  private void applySubtasks(TaskEntity task, List<SubtaskDetails> subtasks) {
    if (subtasks == null) {
      task.setSubtasks(TaskJson.write(List.of()));
      return;
    }
    List<SubtaskDetails> sorted = new ArrayList<>(subtasks);
    sorted.sort(
        Comparator.comparing(
            SubtaskDetails::order, Comparator.nullsLast(Comparator.naturalOrder())));
    List<SubtaskDetails> normalized = new ArrayList<>();
    Set<String> ids = new HashSet<>();
    for (int index = 0; index < sorted.size(); index++) {
      SubtaskDetails subtask = sorted.get(index);
      if (subtask == null || !StringUtils.hasText(subtask.title())) {
        throw validation("子任务标题不能为空");
      }
      String id = StringUtils.hasText(subtask.id()) ? subtask.id() : UUID.randomUUID().toString();
      if (!ids.add(id)) throw validation("子任务 ID 不能重复");
      normalized.add(
          new SubtaskDetails(
              id, subtask.title().trim(), subtask.done() != null && subtask.done(), index));
    }
    task.setSubtasks(TaskJson.write(normalized));
  }

  private void applyTags(TaskEntity task, List<String> tags) {
    if (tags == null) {
      task.setTags(TaskJson.write(List.of()));
      return;
    }
    if (tags.size() > 10) throw validation("标签最多 10 个");
    Set<String> normalized = new LinkedHashSet<>();
    for (String tag : tags) {
      if (!StringUtils.hasText(tag) || tag.trim().length() > 30) {
        throw validation("标签不能为空且不能超过 30 个字符");
      }
      normalized.add(tag.trim());
    }
    task.setTags(TaskJson.write(List.copyOf(normalized)));
  }

  private static final int MAX_DEPENDENCY_TRAVERSAL_NODES = 512;

  private void applyDependencies(TaskEntity task, Long userId, List<Long> dependencies) {
    if (dependencies == null) {
      task.setDependsOn(TaskJson.write(List.of()));
      return;
    }
    if (dependencies.stream().anyMatch(java.util.Objects::isNull)) {
      throw validation("依赖任务不能为空");
    }
    List<Long> normalized = List.copyOf(new LinkedHashSet<>(dependencies));
    if (normalized.isEmpty()) {
      task.setDependsOn(TaskJson.write(List.of()));
      return;
    }
    if (task.getId() != null && normalized.contains(task.getId())) {
      throw validation("任务不能依赖自身");
    }
    // 仅按需查询本次引用的依赖 ID，彻底避免拉取用户全量任务表
    List<TaskEntity> directDeps =
        taskMapper.selectList(
            Wrappers.<TaskEntity>lambdaQuery()
                .select(TaskEntity::getId, TaskEntity::getDependsOn)
                .eq(TaskEntity::getUserId, userId)
                .in(TaskEntity::getId, normalized));
    Map<Long, List<Long>> loadedDeps = new HashMap<>();
    if (directDeps != null) {
      for (TaskEntity dep : directDeps) {
        if (dep.getId() != null) {
          loadedDeps.put(dep.getId(), TaskJson.readDependencies(dep.getDependsOn()));
        }
      }
    }
    for (Long dependency : normalized) {
      if (!loadedDeps.containsKey(dependency)) {
        throw new ApiException(HttpStatus.NOT_FOUND, "TASK_NOT_FOUND", "依赖任务不存在");
      }
    }
    if (task.getId() != null) {
      detectCycleOnDemand(userId, task.getId(), normalized, loadedDeps);
    }
    task.setDependsOn(TaskJson.write(normalized));
  }

  /** 按需逐层 BFS 环检测：仅查询可达依赖链上的节点，命中即停，绝不加载全量任务。 */
  private void detectCycleOnDemand(
      Long userId, Long targetTaskId, List<Long> initialFrontier, Map<Long, List<Long>> cache) {
    Set<Long> visited = new HashSet<>(initialFrontier);
    Set<Long> nextLayer = new LinkedHashSet<>();

    for (Long depId : initialFrontier) {
      for (Long next : cache.getOrDefault(depId, List.of())) {
        if (targetTaskId.equals(next)) {
          throw validation("任务依赖不能形成循环");
        }
        if (visited.add(next)) {
          nextLayer.add(next);
        }
      }
    }

    while (!nextLayer.isEmpty() && visited.size() <= MAX_DEPENDENCY_TRAVERSAL_NODES) {
      List<Long> toFetch = nextLayer.stream().filter(id -> !cache.containsKey(id)).toList();
      if (!toFetch.isEmpty()) {
        List<TaskEntity> fetched =
            taskMapper.selectList(
                Wrappers.<TaskEntity>lambdaQuery()
                    .select(TaskEntity::getId, TaskEntity::getDependsOn)
                    .eq(TaskEntity::getUserId, userId)
                    .in(TaskEntity::getId, toFetch));
        for (Long id : toFetch) {
          cache.put(id, List.of());
        }
        if (fetched != null) {
          for (TaskEntity entity : fetched) {
            if (entity.getId() != null) {
              cache.put(entity.getId(), TaskJson.readDependencies(entity.getDependsOn()));
            }
          }
        }
      }

      Set<Long> upcoming = new LinkedHashSet<>();
      for (Long current : nextLayer) {
        for (Long next : cache.getOrDefault(current, List.of())) {
          if (targetTaskId.equals(next)) {
            throw validation("任务依赖不能形成循环");
          }
          if (visited.add(next)) {
            upcoming.add(next);
          }
        }
      }
      nextLayer = upcoming;
    }
  }

  private void applyDue(TaskEntity task, DueDetails due) {
    if (due == null || due.preset() == null) throw validation("截止日期预设不能为空");
    LocalDate today = LocalDate.now(clock.withZone(TaskService.BUSINESS_ZONE));
    LocalDate date =
        switch (due.preset()) {
          case "none" -> null;
          case "today" -> today;
          case "this_week" -> today.with(TemporalAdjusters.nextOrSame(DayOfWeek.SUNDAY));
          case "next_week" -> today.with(TemporalAdjusters.next(DayOfWeek.MONDAY));
          case "exact" -> due.date();
          default -> throw validation("不支持的截止日期预设");
        };
    if ("exact".equals(due.preset()) && date == null) {
      throw validation("精确截止日期不能为空");
    }
    task.setDuePreset(due.preset());
    task.setPlannedDate(date);
    task.setDueTime("none".equals(due.preset()) ? null : due.at());
  }

  private void applyLegacyDate(TaskEntity task, LocalDate date) {
    task.setPlannedDate(date);
    task.setDuePreset(date == null ? "none" : "exact");
    if (date == null) task.setDueTime(null);
  }

  private void applyReminder(TaskEntity task, ReminderDetails reminder) {
    if (reminder == null) return;
    if (reminder.preset() == null) throw validation("提醒预设不能为空");
    task.setReminderPreset(reminder.preset());
  }

  private void refreshReminder(TaskEntity task) {
    String preset = task.getReminderPreset() == null ? "off" : task.getReminderPreset();
    Integer minutes =
        switch (preset) {
          case "off" -> null;
          case "15m" -> 15;
          case "30m" -> 30;
          case "1h" -> 60;
          case "2h" -> 120;
          case "1d" -> 1440;
          default -> throw validation("不支持的提醒预设");
        };
    task.setReminderMinutesBefore(minutes);
    if (minutes == null || task.getPlannedDate() == null || task.getDueTime() == null) {
      task.setReminderNotifyAt(null);
      return;
    }
    task.setReminderNotifyAt(
        LocalDateTime.of(task.getPlannedDate(), task.getDueTime())
            .atZone(TaskService.BUSINESS_ZONE)
            .minusMinutes(minutes)
            .toInstant());
  }

  private String normalizeNotes(String notes) {
    return StringUtils.hasText(notes) ? notes.trim() : null;
  }

  private String normalizeFirstStep(String firstStep) {
    return StringUtils.hasText(firstStep) ? firstStep.trim() : null;
  }

  private ApiException validation(String message) {
    return new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_FAILED", message);
  }
}
