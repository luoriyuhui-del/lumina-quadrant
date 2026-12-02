package com.luminaquadrant.ai.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record CaptureParseRequest(
    @NotBlank(message = "请先输入想要拆解的任务内容") @Size(max = 1000, message = "输入内容请控制在 1000 字以内")
        String input) {}
