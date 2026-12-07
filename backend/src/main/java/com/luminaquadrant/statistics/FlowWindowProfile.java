package com.luminaquadrant.statistics;

import java.util.List;

public record FlowWindowProfile(
    boolean unlocked,
    int sampleCount,
    int requiredSamples,
    String bestWindowKey,
    String bestWindowLabel,
    String insight,
    List<FlowWindowSlot> slots) {

  public static final int REQUIRED_SAMPLES = 5;

  public static FlowWindowProfile locked(int sampleCount, List<FlowWindowSlot> slots) {
    int remaining = Math.max(1, REQUIRED_SAMPLES - sampleCount);
    return new FlowWindowProfile(
        false,
        sampleCount,
        REQUIRED_SAMPLES,
        null,
        null,
        "再完成 " + remaining + " 次专注或任务即可解锁",
        slots);
  }
}
