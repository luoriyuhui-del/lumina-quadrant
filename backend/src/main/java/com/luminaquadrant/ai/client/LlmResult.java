package com.luminaquadrant.ai.client;

public record LlmResult(
    String content,
    Integer promptTokens,
    Integer completionTokens,
    String provider,
    String model) {}
