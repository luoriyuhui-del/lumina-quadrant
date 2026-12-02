package com.luminaquadrant.focus;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;

public record CreateFocusSessionRequest(
    Long taskId,
    @NotBlank(message = "专注模式不能为空") String mode,
    @NotNull(message = "计划时长不能为空")
        @Min(value = 30, message = "计划时长不能少于 30 秒")
        @Max(value = 14400, message = "计划时长不能超过 4 小时")
        Integer plannedSeconds,
    @NotNull(message = "实际时长不能为空")
        @Min(value = 1, message = "实际时长不能少于 1 秒")
        @Max(value = 14400, message = "实际时长不能超过 4 小时")
        Integer actualSeconds,
    boolean completed,
    Instant startedAt,
    Instant endedAt) {}
