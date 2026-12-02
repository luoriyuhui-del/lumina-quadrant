package com.luminaquadrant.statistics;

import java.time.LocalDate;
import java.util.List;

public record TrendsResponse(
    int days, LocalDate startDate, LocalDate endDate, List<TrendDayResponse> items) {}
