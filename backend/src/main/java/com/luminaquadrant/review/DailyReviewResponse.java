package com.luminaquadrant.review;

import com.luminaquadrant.statistics.DailyStatistics;
import java.time.Instant;
import java.time.LocalDate;

public record DailyReviewResponse(
    LocalDate date,
    boolean exists,
    String wentWell,
    String obstacles,
    String tomorrowImprovement,
    Instant createdAt,
    Instant updatedAt,
    DailyStatistics statistics) {

  public static DailyReviewResponse of(
      LocalDate date, DailyReviewEntity review, DailyStatistics statistics) {
    if (review == null) {
      return new DailyReviewResponse(date, false, null, null, null, null, null, statistics);
    }
    return new DailyReviewResponse(
        date,
        true,
        review.getWentWell(),
        review.getObstacles(),
        review.getTomorrowImprovement(),
        review.getCreatedAt(),
        review.getUpdatedAt(),
        statistics);
  }
}
