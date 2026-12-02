package com.luminaquadrant.auth;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record LoginRequest(
    @NotBlank(message = "用户名不能为空") @Size(max = 50, message = "用户名不能超过 50 个字符") String username,
    @NotBlank(message = "密码不能为空") @Size(max = 200, message = "密码不能超过 200 个字符") String password) {}
