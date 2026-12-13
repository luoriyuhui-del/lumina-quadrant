package com.luminaquadrant.config;

import com.luminaquadrant.auth.BearerTokenAuthenticationFilter;
import com.luminaquadrant.common.api.ApiErrorWriter;
import com.luminaquadrant.common.api.ErrorCode;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.net.URI;
import java.util.Set;
import org.springframework.http.HttpHeaders;
import org.springframework.util.StringUtils;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * 双轨精准 CSRF 源站校验过滤器：
 *
 * <p>对携带 Authorization: Bearer 的无状态小程序请求直接放行；对依赖 Cookie 会话的浏览器写请求（POST/PUT/PATCH/DELETE）， 若携带
 * Origin 或 Referer，则强制校验其来源必须匹配当前服务同源或 CORS 白名单，阻断跨站 / 同父域子域 CSRF 攻击。
 */
public class SameOriginWriteFilter extends OncePerRequestFilter {

  private static final Set<String> SAFE_METHODS = Set.of("GET", "HEAD", "OPTIONS", "TRACE");

  private final SecurityProperties securityProperties;
  private final ApiErrorWriter errorWriter;

  public SameOriginWriteFilter(SecurityProperties securityProperties, ApiErrorWriter errorWriter) {
    this.securityProperties = securityProperties;
    this.errorWriter = errorWriter;
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
      throws ServletException, IOException {
    if (!securityProperties.isCsrfOriginCheckEnabled()
        || SAFE_METHODS.contains(request.getMethod())
        || BearerTokenAuthenticationFilter.extractBearerToken(request) != null
        || isWeChatMiniProgramRequest(request)) {
      filterChain.doFilter(request, response);
      return;
    }

    String rawOrigin = request.getHeader(HttpHeaders.ORIGIN);
    if (StringUtils.hasText(rawOrigin) && "null".equalsIgnoreCase(rawOrigin.trim())) {
      errorWriter.write(response, ErrorCode.CSRF_ORIGIN_MISMATCH);
      return;
    }

    String sourceOrigin = extractSourceOrigin(request);
    if (sourceOrigin != null && !isAllowedOrigin(sourceOrigin, request)) {
      errorWriter.write(response, ErrorCode.CSRF_ORIGIN_MISMATCH);
      return;
    }
    filterChain.doFilter(request, response);
  }

  private boolean isAllowedOrigin(String sourceOrigin, HttpServletRequest request) {
    if (securityProperties.resolvedCorsAllowedOrigins().contains(sourceOrigin)) {
      return true;
    }
    String expected = buildRequestOrigin(request);
    return sourceOrigin.equalsIgnoreCase(expected);
  }

  /**
   * 微信小程序 wx.request 不会发送 Origin，且由微信客户端强制注入
   * https://servicewechat.com/<appId>/<ver>/page-frame.html 作为 Referer；普通浏览器因 Forbidden Header
   * 规范无法伪造此 Referer，因此可安全放行。
   */
  private static boolean isWeChatMiniProgramRequest(HttpServletRequest request) {
    String origin = request.getHeader(HttpHeaders.ORIGIN);
    String referer = request.getHeader(HttpHeaders.REFERER);
    return !StringUtils.hasText(origin)
        && StringUtils.hasText(referer)
        && referer.trim().toLowerCase().startsWith("https://servicewechat.com/");
  }

  private static String extractSourceOrigin(HttpServletRequest request) {
    String origin = request.getHeader(HttpHeaders.ORIGIN);
    if (StringUtils.hasText(origin) && !"null".equalsIgnoreCase(origin.trim())) {
      return normalizeOrigin(origin.trim());
    }
    String referer = request.getHeader(HttpHeaders.REFERER);
    if (StringUtils.hasText(referer)) {
      return normalizeOrigin(referer.trim());
    }
    return null;
  }

  private static String normalizeOrigin(String rawUrl) {
    try {
      URI uri = URI.create(rawUrl);
      if (!StringUtils.hasText(uri.getScheme()) || !StringUtils.hasText(uri.getHost())) {
        return rawUrl;
      }
      int port = uri.getPort();
      boolean defaultPort =
          port == -1
              || ("http".equalsIgnoreCase(uri.getScheme()) && port == 80)
              || ("https".equalsIgnoreCase(uri.getScheme()) && port == 443);
      return defaultPort
          ? uri.getScheme().toLowerCase() + "://" + uri.getHost().toLowerCase()
          : uri.getScheme().toLowerCase() + "://" + uri.getHost().toLowerCase() + ":" + port;
    } catch (IllegalArgumentException ex) {
      return rawUrl;
    }
  }

  private String buildRequestOrigin(HttpServletRequest request) {
    String scheme = request.getScheme();
    if (securityProperties.isTrustProxyHeaders()) {
      String proto = request.getHeader("X-Forwarded-Proto");
      if (StringUtils.hasText(proto)) {
        scheme = proto.split(",")[0].trim();
      }
    }
    // 绝不盲信客户端可自由伪造的 X-Forwarded-Host（Nginx 仅强制覆写 Host）
    String hostHeader = request.getHeader(HttpHeaders.HOST);
    if (StringUtils.hasText(hostHeader)) {
      return normalizeOrigin(scheme + "://" + hostHeader.trim());
    }
    int port = request.getServerPort();
    boolean defaultPort =
        ("http".equalsIgnoreCase(scheme) && port == 80)
            || ("https".equalsIgnoreCase(scheme) && port == 443);
    return defaultPort
        ? scheme.toLowerCase() + "://" + request.getServerName().toLowerCase()
        : scheme.toLowerCase() + "://" + request.getServerName().toLowerCase() + ":" + port;
  }
}
