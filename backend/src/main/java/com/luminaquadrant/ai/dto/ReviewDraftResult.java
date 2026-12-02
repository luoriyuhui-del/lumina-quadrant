package com.luminaquadrant.ai.dto;

import java.util.List;
import java.util.Map;

public record ReviewDraftResult(
    String mode,
    String periodLabel,
    Map<String, String> sections,
    List<SuggestedActionTask> suggestedTasks,
    String engineMode,
    String model) {}
