package com.luminaquadrant.review;

import com.luminaquadrant.restday.RestDayResponse;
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
    DailyStatistics statistics,
    RestDayResponse restDay) {

  public DailyReviewResponse(
      LocalDate date,
      boolean exists,
      String wentWell,
      String obstacles,
      String tomorrowImprovement,
      Instant createdAt,
      Instant updatedAt,
      DailyStatistics statistics) {
    this(
        date,
        exists,
        wentWell,
        obstacles,
        tomorrowImprovement,
        createdAt,
        updatedAt,
        statistics,
        null);
  }

  public static DailyReviewResponse of(
      LocalDate date, DailyReviewEntity review, DailyStatistics statistics) {
    return of(date, review, statistics, null);
  }

  public static DailyReviewResponse of(
      LocalDate date,
      DailyReviewEntity review,
      DailyStatistics statistics,
      RestDayResponse restDay) {
    if (review == null) {
      return new DailyReviewResponse(
          date, false, null, null, null, null, null, statistics, restDay);
    }
    return new DailyReviewResponse(
        date,
        true,
        review.getWentWell(),
        review.getObstacles(),
        review.getTomorrowImprovement(),
        review.getCreatedAt(),
        review.getUpdatedAt(),
        statistics,
        restDay);
  }
}
