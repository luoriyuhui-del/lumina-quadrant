package com.luminaquadrant.ai.dto;

import java.util.List;

public record CaptureParseResponse(
    List<ParsedTaskDraft> items, String engineMode, String model, String disclaimer) {}
