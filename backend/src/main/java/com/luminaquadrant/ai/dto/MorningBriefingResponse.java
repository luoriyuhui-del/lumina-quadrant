package com.luminaquadrant.ai.dto;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

public record MorningBriefingResponse(
    boolean exists,
    LocalDate date,
    String tier,
    String headline,
    String yesterdaySummary,
    List<MorningBriefingItem> focusItems,
    List<MorningDeferItem> deferItems,
    String engineMode,
    String model,
    Instant generatedAt) {

  public static MorningBriefingResponse empty(LocalDate date) {
    return new MorningBriefingResponse(
        false, date, null, null, null, List.of(), List.of(), null, null, null);
  }
}
