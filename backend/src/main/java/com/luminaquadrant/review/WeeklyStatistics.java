package com.luminaquadrant.review;

import com.luminaquadrant.task.Quadrant;
import java.math.BigDecimal;
import java.util.Map;

public record WeeklyStatistics(
    int plannedCount,
    int completedCount,
    BigDecimal completionRate,
    Map<Quadrant, Integer> quadrantBreakdown,
    int totalFocusMinutes,
    int reviewedDays) {}
