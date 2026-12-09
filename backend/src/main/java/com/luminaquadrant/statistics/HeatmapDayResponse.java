package com.luminaquadrant.statistics;

import java.time.LocalDate;

public record HeatmapDayResponse(
    LocalDate date, int completedCount, boolean reviewed, boolean restDay) {}
