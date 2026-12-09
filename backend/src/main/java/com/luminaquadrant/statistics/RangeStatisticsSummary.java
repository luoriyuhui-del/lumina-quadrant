package com.luminaquadrant.statistics;

import com.luminaquadrant.task.Quadrant;
import java.time.LocalDate;
import java.util.Map;

/** 单次区间统计聚合结果，避免趋势接口重复扫描任务表与专注表。 */
public record RangeStatisticsSummary(
    Map<LocalDate, DailyStatistics> daily,
    Map<Quadrant, Integer> quadrantBreakdown,
    FlowWindowProfile flowProfile) {}
