package com.luminaquadrant.ai.dto;

import jakarta.validation.constraints.Size;

public record UnstuckRequest(@Size(max = 400, message = "卡点说明请控制在 400 字以内") String userNote) {}
