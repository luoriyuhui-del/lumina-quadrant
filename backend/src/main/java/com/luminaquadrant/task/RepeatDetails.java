package com.luminaquadrant.task;

import jakarta.validation.constraints.Pattern;

public record RepeatDetails(
    @Pattern(regexp = "never|daily|weekly|monthly", message = "不支持的重复频率") String freq,
    String rrule) {}
