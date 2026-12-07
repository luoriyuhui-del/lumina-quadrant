package com.luminaquadrant.ai.dto;

public record VoiceTranscribeResponse(
    String text, String provider, String model, long durationMs) {}
