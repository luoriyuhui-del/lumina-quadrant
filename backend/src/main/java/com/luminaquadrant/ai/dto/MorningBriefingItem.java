package com.luminaquadrant.ai.dto;

import com.luminaquadrant.task.Quadrant;

public record MorningBriefingItem(
    Long taskId, String title, Quadrant quadrant, String firstStep, String reason) {}
