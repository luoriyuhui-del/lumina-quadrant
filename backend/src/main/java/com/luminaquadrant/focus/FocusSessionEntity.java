package com.luminaquadrant.focus;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.Instant;

@TableName("focus_sessions")
public class FocusSessionEntity {

  @TableId(type = IdType.AUTO)
  private Long id;

  private Long userId;
  private Long taskId;
  private String mode;
  private Integer plannedSeconds;
  private Integer actualSeconds;
  private Boolean completed;
  private Instant startedAt;
  private Instant endedAt;
  private Instant createdAt;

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

  public Long getTaskId() {
    return taskId;
  }

  public void setTaskId(Long taskId) {
    this.taskId = taskId;
  }

  public String getMode() {
    return mode;
  }

  public void setMode(String mode) {
    this.mode = mode;
  }

  public Integer getPlannedSeconds() {
    return plannedSeconds;
  }

  public void setPlannedSeconds(Integer plannedSeconds) {
    this.plannedSeconds = plannedSeconds;
  }

  public Integer getActualSeconds() {
    return actualSeconds;
  }

  public void setActualSeconds(Integer actualSeconds) {
    this.actualSeconds = actualSeconds;
  }

  public Boolean getCompleted() {
    return completed;
  }

  public void setCompleted(Boolean completed) {
    this.completed = completed;
  }

  public Instant getStartedAt() {
    return startedAt;
  }

  public void setStartedAt(Instant startedAt) {
    this.startedAt = startedAt;
  }

  public Instant getEndedAt() {
    return endedAt;
  }

  public void setEndedAt(Instant endedAt) {
    this.endedAt = endedAt;
  }

  public Instant getCreatedAt() {
    return createdAt;
  }

  public void setCreatedAt(Instant createdAt) {
    this.createdAt = createdAt;
  }
}
