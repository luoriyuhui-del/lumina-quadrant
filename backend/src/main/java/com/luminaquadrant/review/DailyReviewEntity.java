package com.luminaquadrant.review;

import com.baomidou.mybatisplus.annotation.IdType;
import com.baomidou.mybatisplus.annotation.TableId;
import com.baomidou.mybatisplus.annotation.TableName;
import java.time.Instant;
import java.time.LocalDate;

@TableName("daily_reviews")
public class DailyReviewEntity {

  @TableId(type = IdType.AUTO)
  private Long id;

  private Long userId;
  private LocalDate reviewDate;
  private String wentWell;
  private String obstacles;
  private String tomorrowImprovement;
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

  public LocalDate getReviewDate() {
    return reviewDate;
  }

  public void setReviewDate(LocalDate reviewDate) {
    this.reviewDate = reviewDate;
  }

  public String getWentWell() {
    return wentWell;
  }

  public void setWentWell(String wentWell) {
    this.wentWell = wentWell;
  }

  public String getObstacles() {
    return obstacles;
  }

  public void setObstacles(String obstacles) {
    this.obstacles = obstacles;
  }

  public String getTomorrowImprovement() {
    return tomorrowImprovement;
  }

  public void setTomorrowImprovement(String tomorrowImprovement) {
    this.tomorrowImprovement = tomorrowImprovement;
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
