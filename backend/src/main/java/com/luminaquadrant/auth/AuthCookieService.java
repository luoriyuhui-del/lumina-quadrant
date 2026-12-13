package com.luminaquadrant.auth;

import com.luminaquadrant.config.SecurityProperties;
import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.time.Duration;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

/**
 * Web 端纯 HttpOnly Cookie 令牌载体管理：
 *
 * <p>以 {@code HttpOnly; SameSite=Lax; Path=/} 承载统一 Redis Token，免疫 XSS 窃取且后端重启/多实例扩容零掉线，彻底替代单机 JVM
 * 内存 HttpSession（JSESSIONID）。
 */
@Component
public class AuthCookieService {

  public static final String ACCESS_TOKEN_COOKIE = "lumina_access_token";
  public static final String CLIENT_TYPE_HEADER = "X-Lumina-Client-Type";
  private static final Duration COOKIE_MAX_AGE = Duration.ofDays(7);

  private final SecurityProperties securityProperties;

  @Autowired
  public AuthCookieService(ObjectProvider<SecurityProperties> securityPropertiesProvider) {
    this(
        securityPropertiesProvider != null
            ? securityPropertiesProvider.getIfAvailable(SecurityProperties::new)
            : new SecurityProperties());
  }

  public AuthCookieService() {
    this(new SecurityProperties());
  }

  public AuthCookieService(SecurityProperties securityProperties) {
    this.securityProperties =
        securityProperties != null ? securityProperties : new SecurityProperties();
  }

  public void writeAccessCookie(
      HttpServletRequest request, HttpServletResponse response, String token) {
    writeAccessCookie(request, response, token, COOKIE_MAX_AGE);
  }

  public void writeAccessCookie(
      HttpServletRequest request, HttpServletResponse response, String token, Duration maxAge) {
    Duration resolvedMaxAge =
        maxAge != null && !maxAge.isNegative() && !maxAge.isZero() ? maxAge : COOKIE_MAX_AGE;
    ResponseCookie cookie =
        ResponseCookie.from(ACCESS_TOKEN_COOKIE, token)
            .httpOnly(true)
            .secure(isSecureRequest(request))
            .sameSite("Lax")
            .path("/")
            .maxAge(resolvedMaxAge)
            .build();
    response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
  }

  public void clearAccessCookie(HttpServletRequest request, HttpServletResponse response) {
    ResponseCookie cookie =
        ResponseCookie.from(ACCESS_TOKEN_COOKIE, "")
            .httpOnly(true)
            .secure(isSecureRequest(request))
            .sameSite("Lax")
            .path("/")
            .maxAge(Duration.ZERO)
            .build();
    response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
  }

  public static String extractCookieToken(HttpServletRequest request) {
    Cookie[] cookies = request.getCookies();
    if (cookies == null) {
      return null;
    }
    for (Cookie cookie : cookies) {
      if (ACCESS_TOKEN_COOKIE.equals(cookie.getName()) && StringUtils.hasText(cookie.getValue())) {
        return cookie.getValue().trim();
      }
    }
    return null;
  }

  /** 判断是否需要在响应体中返回 Bearer Token（仅微信小程序/显式 API 客户端下发，Web 浏览器仅走 HttpOnly Cookie 杜绝暴露与僵尸 Token）。 */
  public static boolean shouldExposeBodyToken(HttpServletRequest request) {
    String clientType = request.getHeader(CLIENT_TYPE_HEADER);
    if (StringUtils.hasText(clientType)) {
      String normalized = clientType.trim().toLowerCase();
      return "miniprogram".equals(normalized) || "bearer".equals(normalized);
    }
    // 兼容微信小程序未带自定义头但带官方 Referer 的场景
    String referer = request.getHeader(HttpHeaders.REFERER);
    if (StringUtils.hasText(referer)
        && referer.trim().toLowerCase().startsWith("https://servicewechat.com/")) {
      return true;
    }
    // 若明确标记为 web 浏览器请求，则绝不下发 body token
    String origin = request.getHeader(HttpHeaders.ORIGIN);
    if (StringUtils.hasText(origin) || StringUtils.hasText(referer)) {
      return false;
    }
    // 无 Origin/Referer 的纯 API 工具（curl/k6/后端集成测试）默认兼容返回 body token
    return true;
  }

  private boolean isSecureRequest(HttpServletRequest request) {
    if (request == null) {
      return false;
    }
    if (request.isSecure()) {
      return true;
    }
    if (!securityProperties.isTrustProxyHeaders()) {
      return false;
    }
    String forwardedProto = request.getHeader("X-Forwarded-Proto");
    return StringUtils.hasText(forwardedProto)
        && "https".equalsIgnoreCase(forwardedProto.split(",")[0].trim());
  }
}
