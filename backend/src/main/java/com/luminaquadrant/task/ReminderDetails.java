package com.luminaquadrant.task;

import jakarta.validation.constraints.Pattern;
import java.time.Instant;

public record ReminderDetails(
    @Pattern(regexp = "off|15m|30m|1h|2h|1d", message = "不支持的提醒预设") String preset,
    Integer minutesBefore,
    Instant notifyAt) {}
