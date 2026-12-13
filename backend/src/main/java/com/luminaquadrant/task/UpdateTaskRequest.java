package com.luminaquadrant.task;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.time.LocalDate;
import java.util.List;

public class UpdateTaskRequest {

  @Size(min = 1, max = 200, message = "任务标题长度必须为 1 到 200 个字符")
  @Pattern(regexp = ".*\\S.*", message = "任务标题不能为空")
  private String title;

  @Size(max = 5000, message = "备注不能超过 5000 个字符")
  private String notes;

  @Size(max = 200, message = "第一步不能超过 200 个字符")
  private String firstStep;

  private Boolean important;
  private Boolean urgent;
  private LocalDate plannedDate;
  @Valid private RepeatDetails repeat;

  @Size(max = 50, message = "子任务数量不能超过 50 项")
  private List<@Valid SubtaskDetails> subtasks;

  @Min(value = 1, message = "预计耗时至少为 1 分钟")
  @Max(value = 1440, message = "预计耗时不能超过 1440 分钟")
  private Integer estimateMinutes;

  @Valid private ReminderDetails reminder;
  @Valid private DueDetails due;

  @Size(max = 10, message = "标签最多 10 个")
  private List<String> tags;

  @Size(max = 50, message = "依赖任务数量不能超过 50 项")
  private List<Long> dependsOn;

  private boolean titlePresent;
  private boolean notesPresent;
  private boolean firstStepPresent;
  private boolean importantPresent;
  private boolean urgentPresent;
  private boolean plannedDatePresent;
  private boolean repeatPresent;
  private boolean subtasksPresent;
  private boolean estimateMinutesPresent;
  private boolean reminderPresent;
  private boolean duePresent;
  private boolean tagsPresent;
  private boolean dependsOnPresent;

  public String title() {
    return title;
  }

  public void setTitle(String title) {
    this.title = title;
    this.titlePresent = true;
  }

  public String notes() {
    return notes;
  }

  public void setNotes(String notes) {
    this.notes = notes;
    this.notesPresent = true;
  }

  public String firstStep() {
    return firstStep;
  }

  public void setFirstStep(String firstStep) {
    this.firstStep = firstStep;
    this.firstStepPresent = true;
  }

  public Boolean important() {
    return important;
  }

  public void setImportant(Boolean important) {
    this.important = important;
    this.importantPresent = true;
  }

  public Boolean urgent() {
    return urgent;
  }

  public void setUrgent(Boolean urgent) {
    this.urgent = urgent;
    this.urgentPresent = true;
  }

  public LocalDate plannedDate() {
    return plannedDate;
  }

  public void setPlannedDate(LocalDate plannedDate) {
    this.plannedDate = plannedDate;
    this.plannedDatePresent = true;
  }

  public RepeatDetails repeat() {
    return repeat;
  }

  public void setRepeat(RepeatDetails repeat) {
    this.repeat = repeat;
    this.repeatPresent = true;
  }

  public List<SubtaskDetails> subtasks() {
    return subtasks;
  }

  public void setSubtasks(List<SubtaskDetails> subtasks) {
    this.subtasks = subtasks;
    this.subtasksPresent = true;
  }

  public Integer estimateMinutes() {
    return estimateMinutes;
  }

  public void setEstimateMinutes(Integer estimateMinutes) {
    this.estimateMinutes = estimateMinutes;
    this.estimateMinutesPresent = true;
  }

  public ReminderDetails reminder() {
    return reminder;
  }

  public void setReminder(ReminderDetails reminder) {
    this.reminder = reminder;
    this.reminderPresent = true;
  }

  public DueDetails due() {
    return due;
  }

  public void setDue(DueDetails due) {
    this.due = due;
    this.duePresent = true;
  }

  public List<String> tags() {
    return tags;
  }

  public void setTags(List<String> tags) {
    this.tags = tags;
    this.tagsPresent = true;
  }

  public List<Long> dependsOn() {
    return dependsOn;
  }

  public void setDependsOn(List<Long> dependsOn) {
    this.dependsOn = dependsOn;
    this.dependsOnPresent = true;
  }

  public boolean hasTitle() {
    return titlePresent;
  }

  public boolean hasNotes() {
    return notesPresent;
  }

  public boolean hasFirstStep() {
    return firstStepPresent;
  }

  public boolean hasImportant() {
    return importantPresent;
  }

  public boolean hasUrgent() {
    return urgentPresent;
  }

  public boolean hasPlannedDate() {
    return plannedDatePresent;
  }

  public boolean hasRepeat() {
    return repeatPresent;
  }

  public boolean hasSubtasks() {
    return subtasksPresent;
  }

  public boolean hasEstimateMinutes() {
    return estimateMinutesPresent;
  }

  public boolean hasReminder() {
    return reminderPresent;
  }

  public boolean hasDue() {
    return duePresent;
  }

  public boolean hasTags() {
    return tagsPresent;
  }

  public boolean hasDependsOn() {
    return dependsOnPresent;
  }
}
