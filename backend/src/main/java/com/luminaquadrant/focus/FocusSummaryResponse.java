package com.luminaquadrant.focus;

import java.time.LocalDate;
import java.util.Map;

public record FocusSummaryResponse(
    int days,
    LocalDate startDate,
    LocalDate endDate,
    int totalSessions,
    int totalMinutes,
    Map<LocalDate, Integer> dailyMinutes) {}
