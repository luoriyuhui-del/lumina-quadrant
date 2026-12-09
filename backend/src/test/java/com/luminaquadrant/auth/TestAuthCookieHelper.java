package com.luminaquadrant.auth;

import static org.assertj.core.api.Assertions.assertThat;

import jakarta.servlet.http.Cookie;
import java.util.List;
import org.springframework.http.HttpHeaders;
import org.springframework.test.web.servlet.MvcResult;

public final class TestAuthCookieHelper {

  private TestAuthCookieHelper() {}

  public static Cookie extractAccessCookie(MvcResult result) {
    // 严格断言已彻底无状态：不再创建任何 JVM HttpSession
    assertThat(result.getRequest().getSession(false)).isNull();
    List<String> setCookies = result.getResponse().getHeaders(HttpHeaders.SET_COOKIE);
    String matched =
        setCookies.stream()
            .filter(header -> header.startsWith(AuthCookieService.ACCESS_TOKEN_COOKIE + "="))
            .findFirst()
            .orElseThrow(() -> new AssertionError("Missing Set-Cookie for lumina_access_token"));
    assertThat(matched).contains("HttpOnly").contains("SameSite=Lax");
    String rawPair = matched.split(";", 2)[0];
    String value = rawPair.substring((AuthCookieService.ACCESS_TOKEN_COOKIE + "=").length());
    assertThat(value).isNotBlank();
    return new Cookie(AuthCookieService.ACCESS_TOKEN_COOKIE, value);
  }
}
