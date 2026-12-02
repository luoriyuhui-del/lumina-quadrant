package com.luminaquadrant.task;

import java.util.List;

public record TodayTasksResponse(
    List<TaskResponse> overdue, List<TaskResponse> today, List<TaskResponse> completedToday) {}
