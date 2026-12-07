package com.luminaquadrant.ai.dto;

public record AiStatusResponse(
    boolean enabled,
    String engineMode,
    String provider,
    String model,
    int hourlyLimit,
    int remainingQuota,
    boolean sttConfigured) {

  public AiStatusResponse(
      boolean enabled,
      String engineMode,
      String provider,
      String model,
      int hourlyLimit,
      int remainingQuota) {
    this(enabled, engineMode, provider, model, hourlyLimit, remainingQuota, false);
  }
}
