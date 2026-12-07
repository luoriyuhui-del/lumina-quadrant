package com.luminaquadrant.ai.dto;

import java.time.LocalDate;

public record MorningBriefingRequest(LocalDate date, Boolean forceRefresh) {}
