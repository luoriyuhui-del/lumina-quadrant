package com.luminaquadrant.task;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;

@TableName("tasks")
public class TaskEntity {

  @TableId(type = IdType.AUTO)
  private Long id;

  private Long userId;
  private String title;
  private String notes;
  private String firstStep;
  private Boolean important;
  private Boolean urgent;
  private LocalDate plannedDate;
  private String repeatFreq;
  private String seriesKey;
  private Integer estimateMinutes;
  private String reminderPreset;
  private Integer reminderMinutesBefore;
  private Instant reminderNotifyAt;
  private String duePreset;
  private LocalTime dueTime;
  private Long sortOrder;
  private String subtasks;
  private String tags;
  private String dependsOn;
  private TaskStatus status;
  private Integer postponeCount;
  private Instant startedAt;
  private Instant completedAt;
  private Instant createdAt;
  private Instant updatedAt;

  public Long getId() {
    return id;
  }

  public void setId(Long id) {
    this.id = id;
  }

  public Long getUserId() {
    return userId;
  }

  public void setUserId(Long userId) {
    this.userId = userId;
  }

  public String getTitle() {
    return title;
  }

  public void setTitle(String title) {
    this.title = title;
  }

  public String getNotes() {
    return notes;
  }

  public void setNotes(String notes) {
    this.notes = notes;
  }

  public String getFirstStep() {
    return firstStep;
  }

  public void setFirstStep(String firstStep) {
    this.firstStep = firstStep;
  }

  public Boolean getImportant() {
    return important;
  }

  public void setImportant(Boolean important) {
    this.important = important;
  }

  public Boolean getUrgent() {
    return urgent;
  }

  public void setUrgent(Boolean urgent) {
    this.urgent = urgent;
  }

  public LocalDate getPlannedDate() {
    return plannedDate;
  }

  public void setPlannedDate(LocalDate plannedDate) {
    this.plannedDate = plannedDate;
  }

  public String getRepeatFreq() {
    return repeatFreq;
  }

  public String getSeriesKey() {
    return seriesKey;
  }

  public void setSeriesKey(String seriesKey) {
    this.seriesKey = seriesKey;
  }

  public void setRepeatFreq(String repeatFreq) {
    this.repeatFreq = repeatFreq;
  }

  public Integer getEstimateMinutes() {
    return estimateMinutes;
  }

  public void setEstimateMinutes(Integer estimateMinutes) {
    this.estimateMinutes = estimateMinutes;
  }

  public String getReminderPreset() {
    return reminderPreset;
  }

  public void setReminderPreset(String reminderPreset) {
    this.reminderPreset = reminderPreset;
  }

  public Integer getReminderMinutesBefore() {
    return reminderMinutesBefore;
  }

  public void setReminderMinutesBefore(Integer reminderMinutesBefore) {
    this.reminderMinutesBefore = reminderMinutesBefore;
  }

  public Instant getReminderNotifyAt() {
    return reminderNotifyAt;
  }

  public void setReminderNotifyAt(Instant reminderNotifyAt) {
    this.reminderNotifyAt = reminderNotifyAt;
  }

  public String getDuePreset() {
    return duePreset;
  }

  public void setDuePreset(String duePreset) {
    this.duePreset = duePreset;
  }

  public LocalTime getDueTime() {
    return dueTime;
  }

  public void setDueTime(LocalTime dueTime) {
    this.dueTime = dueTime;
  }

  public Long getSortOrder() {
    return sortOrder;
  }

  public void setSortOrder(Long sortOrder) {
    this.sortOrder = sortOrder;
  }

  public String getSubtasks() {
    return subtasks;
  }

  public void setSubtasks(String subtasks) {
    this.subtasks = subtasks;
  }

  public String getTags() {
    return tags;
  }

  public void setTags(String tags) {
    this.tags = tags;
  }

  public String getDependsOn() {
    return dependsOn;
  }

  public void setDependsOn(String dependsOn) {
    this.dependsOn = dependsOn;
  }

  public TaskStatus getStatus() {
    return status;
  }

  public void setStatus(TaskStatus status) {
    this.status = status;
  }

  public Integer getPostponeCount() {
    return postponeCount;
  }

  public void setPostponeCount(Integer postponeCount) {
    this.postponeCount = postponeCount;
  }

  public Instant getStartedAt() {
    return startedAt;
  }

  public void setStartedAt(Instant startedAt) {
    this.startedAt = startedAt;
  }

  public Instant getCompletedAt() {
    return completedAt;
  }

  public void setCompletedAt(Instant completedAt) {
    this.completedAt = completedAt;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }

  public void setCreatedAt(Instant createdAt) {
    this.createdAt = createdAt;
  }

  public Instant getUpdatedAt() {
    return updatedAt;
  }

  public void setUpdatedAt(Instant updatedAt) {
    this.updatedAt = updatedAt;
  }
}
