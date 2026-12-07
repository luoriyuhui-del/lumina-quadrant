package com.luminaquadrant.statistics;

public record FlowWindowSlot(
    String key,
    String label,
    String rangeLabel,
    int focusMinutes,
    int completedCount,
    int q2CompletedCount,
    int score) {}
