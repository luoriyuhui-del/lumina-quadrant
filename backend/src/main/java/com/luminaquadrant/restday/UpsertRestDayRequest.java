package com.luminaquadrant.restday;

import jakarta.validation.constraints.Size;

public record UpsertRestDayRequest(@Size(max = 255, message = "休整备注最多 255 个字符") String note) {}
