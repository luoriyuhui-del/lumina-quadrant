package com.luminaquadrant.ai.dto;

import com.luminaquadrant.task.Quadrant;
import java.time.LocalDate;
import java.util.List;

public record ParsedTaskDraft(
    String title,
    Quadrant quadrant,
    String rationale,
    LocalDate plannedDate,
    Integer estimateMinutes,
    String firstStep,
    List<String> subtasks,
    List<String> tags) {}
