package com.luminaquadrant.task;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record SubtaskDetails(
    @Size(max = 64, message = "子任务 ID 不能超过 64 个字符") String id,
    @NotBlank(message = "子任务标题不能为空") @Size(max = 200, message = "子任务标题不能超过 200 个字符") String title,
    Boolean done,
    Integer order) {}
