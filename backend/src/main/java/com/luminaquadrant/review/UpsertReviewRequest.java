package com.luminaquadrant.review;

import jakarta.validation.constraints.Size;

public record UpsertReviewRequest(
    @Size(max = 5000, message = "做得好内容不能超过 5000 个字符") String wentWell,
    @Size(max = 5000, message = "问题或阻碍不能超过 5000 个字符") String obstacles,
    @Size(max = 5000, message = "明日改进不能超过 5000 个字符") String tomorrowImprovement) {}
