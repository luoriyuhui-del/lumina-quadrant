package com.luminaquadrant.review;

import jakarta.validation.constraints.Size;

public record UpsertWeeklyReviewRequest(
    @Size(max = 5000, message = "本周亮点不能超过 5000 个字符") String highlights,
    @Size(max = 5000, message = "主要阻碍不能超过 5000 个字符") String blockers,
    @Size(max = 5000, message = "下周聚焦不能超过 5000 个字符") String nextWeekFocus) {}
