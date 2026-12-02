package com.luminaquadrant.task;

import com.fasterxml.jackson.annotation.JsonFormat;
import jakarta.validation.constraints.Pattern;
import java.time.LocalDate;
import java.time.LocalTime;

public record DueDetails(
    @Pattern(regexp = "none|today|this_week|next_week|exact", message = "不支持的截止日期预设") String preset,
    LocalDate date,
    @JsonFormat(pattern = "HH:mm") LocalTime at) {}
