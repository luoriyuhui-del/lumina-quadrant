package com.luminaquadrant.ai.dto;

import java.util.List;

public record UnstuckResponse(
    String diagnosis,
    List<String> microSteps,
    List<String> suggestedSubtasks,
    String strategicAction,
    String strategicReason,
    String engineMode,
    String model) {}
