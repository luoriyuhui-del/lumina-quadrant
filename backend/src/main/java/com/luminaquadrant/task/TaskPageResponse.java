package com.luminaquadrant.task;

import java.util.List;

public record TaskPageResponse(
    List<TaskResponse> items, int page, int size, long total, boolean hasMore) {}
