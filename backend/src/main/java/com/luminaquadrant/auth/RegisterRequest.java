package com.luminaquadrant.auth;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.nio.charset.StandardCharsets;

public record RegisterRequest(
    @NotBlank(message = "用户名不能为空")
        @Pattern(regexp = "^[a-zA-Z0-9_]{3,32}$", message = "用户名需为 3-32 位字母、数字或下划线")
        String username,
    @Size(max = 64, message = "昵称不能超过 64 个字符") String displayName,
    @NotBlank(message = "密码不能为空") @Size(min = 8, max = 64, message = "密码长度需在 8-64 位之间")
        String password) {

  public static final int MAX_BCRYPT_UTF8_BYTES = 72;

  @JsonIgnore
  @AssertTrue(message = "密码 UTF-8 编码不能超过 72 字节（中文约 24 字以内）")
  public boolean isPasswordWithinBcryptLimit() {
    return password == null
        || password.getBytes(StandardCharsets.UTF_8).length <= MAX_BCRYPT_UTF8_BYTES;
  }
}
