package com.luminaquadrant.statistics;

import java.math.BigDecimal;

public record DailyStatistics(
    int plannedCount,
    int completedCount,
    BigDecimal completionRate,
    int importantCompletedCount,
    int overdueCount) {}
