package com.luminaquadrant.task;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

public record TaskResponse(
    Long id,
    String title,
    String notes,
    String firstStep,
    Boolean important,
    Boolean urgent,
    Quadrant quadrant,
    LocalDate plannedDate,
    RepeatDetails repeat,
    List<SubtaskDetails> subtasks,
    Integer estimateMinutes,
    ReminderDetails reminder,
    DueDetails due,
    List<String> tags,
    List<Long> dependsOn,
    Long order,
    TaskStatus status,
    int postponeCount,
    Instant startedAt,
    Instant completedAt,
    Instant createdAt,
    Instant updatedAt) {

  public static TaskResponse from(TaskEntity task) {
    String repeat = task.getRepeatFreq() == null ? "never" : task.getRepeatFreq();
    String reminder = task.getReminderPreset() == null ? "off" : task.getReminderPreset();
    String due =
        task.getDuePreset() == null
            ? task.getPlannedDate() == null ? "none" : "exact"
            : task.getDuePreset();
    return new TaskResponse(
        task.getId(),
        task.getTitle(),
        task.getNotes(),
        task.getFirstStep(),
        task.getImportant(),
        task.getUrgent(),
        Quadrant.from(task.getImportant(), task.getUrgent()),
        task.getPlannedDate(),
        new RepeatDetails(repeat, null),
        TaskJson.readSubtasks(task.getSubtasks()),
        task.getEstimateMinutes(),
        new ReminderDetails(reminder, task.getReminderMinutesBefore(), task.getReminderNotifyAt()),
        new DueDetails(due, task.getPlannedDate(), task.getDueTime()),
        TaskJson.readTags(task.getTags()),
        TaskJson.readDependencies(task.getDependsOn()),
        task.getSortOrder() == null ? 0L : task.getSortOrder(),
        task.getStatus(),
        task.getPostponeCount() == null ? 0 : task.getPostponeCount(),
        task.getStartedAt(),
        task.getCompletedAt(),
        task.getCreatedAt(),
        task.getUpdatedAt());
  }
}
