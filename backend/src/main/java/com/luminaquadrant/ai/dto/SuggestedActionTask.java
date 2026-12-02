package com.luminaquadrant.ai.dto;

import com.luminaquadrant.task.Quadrant;

public record SuggestedActionTask(
    String title, Quadrant quadrant, String firstStep, Integer estimateMinutes) {}
