package com.luminaquadrant.statistics;

import java.time.LocalDate;
import java.util.List;

public record HeatmapResponse(
    int days, LocalDate startDate, LocalDate endDate, List<HeatmapDayResponse> items) {}
