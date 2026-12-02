package com.luminaquadrant.statistics;

import java.math.BigDecimal;
import java.time.LocalDate;

public record TrendDayResponse(
    LocalDate date,
    int plannedCount,
    int completedCount,
    BigDecimal completionRate,
    int importantCompletedCount,
    BigDecimal importantCompletionRatio,
    int overdueCount,
    boolean reviewed) {

  public static TrendDayResponse of(LocalDate date, DailyStatistics statistics, boolean reviewed) {
    BigDecimal importantRatio =
        statistics.completedCount() == 0
            ? null
            : BigDecimal.valueOf(statistics.importantCompletedCount())
                .divide(
                    BigDecimal.valueOf(statistics.completedCount()),
                    4,
                    java.math.RoundingMode.HALF_UP);
    return new TrendDayResponse(
        date,
        statistics.plannedCount(),
        statistics.completedCount(),
        statistics.completionRate(),
        statistics.importantCompletedCount(),
        importantRatio,
        statistics.overdueCount(),
        reviewed);
  }
}
