package com.luminaquadrant.statistics;

import com.luminaquadrant.task.Quadrant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

public record TrendsResponse(
    int days,
    LocalDate startDate,
    LocalDate endDate,
    int totalFocusMinutes,
    Map<Quadrant, Integer> quadrantBreakdown,
    List<TrendDayResponse> items,
    FlowWindowProfile flowProfile) {

  public TrendsResponse(
      int days,
      LocalDate startDate,
      LocalDate endDate,
      int totalFocusMinutes,
      Map<Quadrant, Integer> quadrantBreakdown,
      List<TrendDayResponse> items) {
    this(days, startDate, endDate, totalFocusMinutes, quadrantBreakdown, items, null);
  }
}
