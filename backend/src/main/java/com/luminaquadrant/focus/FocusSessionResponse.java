package com.luminaquadrant.focus;

import java.time.Instant;

public record FocusSessionResponse(
    Long id,
    Long taskId,
    String mode,
    int plannedSeconds,
    int actualSeconds,
    boolean completed,
    Instant startedAt,
    Instant endedAt) {

  public static FocusSessionResponse from(FocusSessionEntity entity) {
    return new FocusSessionResponse(
        entity.getId(),
        entity.getTaskId(),
        entity.getMode(),
        entity.getPlannedSeconds() == null ? 0 : entity.getPlannedSeconds(),
        entity.getActualSeconds() == null ? 0 : entity.getActualSeconds(),
        Boolean.TRUE.equals(entity.getCompleted()),
        entity.getStartedAt(),
        entity.getEndedAt());
  }
}
