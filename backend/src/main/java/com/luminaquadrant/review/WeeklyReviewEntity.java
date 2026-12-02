package com.luminaquadrant.review;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.Instant;
import java.time.LocalDate;

@TableName("weekly_reviews")
public class WeeklyReviewEntity {

  @TableId(type = IdType.AUTO)
  private Long id;

  private Long userId;
  private LocalDate weekStart;
  private String highlights;
  private String blockers;
  private String nextWeekFocus;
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

  public LocalDate getWeekStart() {
    return weekStart;
  }

  public void setWeekStart(LocalDate weekStart) {
    this.weekStart = weekStart;
  }

  public String getHighlights() {
    return highlights;
  }

  public void setHighlights(String highlights) {
    this.highlights = highlights;
  }

  public String getBlockers() {
    return blockers;
  }

  public void setBlockers(String blockers) {
    this.blockers = blockers;
  }

  public String getNextWeekFocus() {
    return nextWeekFocus;
  }

  public void setNextWeekFocus(String nextWeekFocus) {
    this.nextWeekFocus = nextWeekFocus;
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
