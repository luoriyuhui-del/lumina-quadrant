package com.luminaquadrant.ai.dto;

import com.luminaquadrant.task.Quadrant;

public record MorningDeferItem(
    Long taskId, String title, Quadrant quadrant, String action, String reason) {}
