package com.luminaquadrant.sync;

public record SyncEvent(
    String eventId,
    Long userId,
    String resource,
    String action,
    Long entityId,
    String date,
    String sourceClient,
    long timestamp) {}
