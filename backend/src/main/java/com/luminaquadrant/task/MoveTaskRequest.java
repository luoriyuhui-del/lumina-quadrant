package com.luminaquadrant.task;

import jakarta.validation.constraints.NotNull;

public record MoveTaskRequest(
    @NotNull(message = "必须指定目标象限") Quadrant quadrant, Long beforeTaskId, Long afterTaskId) {}
