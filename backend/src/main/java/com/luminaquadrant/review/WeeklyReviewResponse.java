package com.luminaquadrant.review;

import java.time.Instant;
import java.time.LocalDate;

public record WeeklyReviewResponse(
    LocalDate weekStart,
    LocalDate weekEnd,
    boolean exists,
    String highlights,
    String blockers,
    String nextWeekFocus,
    Instant createdAt,
    Instant updatedAt,
    WeeklyStatistics statistics) {

  public static WeeklyReviewResponse of(
      LocalDate weekStart, WeeklyReviewEntity entity, WeeklyStatistics statistics) {
    LocalDate weekEnd = weekStart.plusDays(6);
    if (entity == null) {
      return new WeeklyReviewResponse(
          weekStart, weekEnd, false, null, null, null, null, null, statistics);
    }
    return new WeeklyReviewResponse(
        weekStart,
        weekEnd,
        true,
        entity.getHighlights(),
        entity.getBlockers(),
        entity.getNextWeekFocus(),
        entity.getCreatedAt(),
        entity.getUpdatedAt(),
        statistics);
  }
}
