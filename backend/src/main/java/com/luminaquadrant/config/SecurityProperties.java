package com.luminaquadrant.config;

import java.util.Arrays;
import java.util.List;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.util.StringUtils;

@ConfigurationProperties(prefix = "app.security")
public class SecurityProperties {

  private static final List<String> DEFAULT_CORS_ORIGINS =
      List.of(
          "http://localhost:5174",
          "http://127.0.0.1:5174",
          "http://localhost:5175",
          "http://127.0.0.1:5175");

  private String corsAllowedOrigins = String.join(",", DEFAULT_CORS_ORIGINS);
  private boolean authRateLimitEnabled = true;
  private int demoPerIpPerHour = 10;
  private int authPerIpPerMinute = 20;
  private boolean csrfOriginCheckEnabled = true;
  private boolean trustProxyHeaders = false;

  public String getCorsAllowedOrigins() {
    return corsAllowedOrigins;
  }

  public void setCorsAllowedOrigins(String corsAllowedOrigins) {
    this.corsAllowedOrigins = corsAllowedOrigins;
  }

  public List<String> resolvedCorsAllowedOrigins() {
    if (!StringUtils.hasText(corsAllowedOrigins)) {
      return DEFAULT_CORS_ORIGINS;
    }
    List<String> origins =
        Arrays.stream(corsAllowedOrigins.split(","))
            .map(String::trim)
            .filter(StringUtils::hasText)
            .toList();
    return origins.isEmpty() ? DEFAULT_CORS_ORIGINS : origins;
  }

  public boolean isAuthRateLimitEnabled() {
    return authRateLimitEnabled;
  }

  public void setAuthRateLimitEnabled(boolean authRateLimitEnabled) {
    this.authRateLimitEnabled = authRateLimitEnabled;
  }

  public int getDemoPerIpPerHour() {
    return demoPerIpPerHour;
  }

  public void setDemoPerIpPerHour(int demoPerIpPerHour) {
    this.demoPerIpPerHour = demoPerIpPerHour;
  }

  public int resolvedDemoPerIpPerHour() {
    return demoPerIpPerHour > 0 ? demoPerIpPerHour : 10;
  }

  public int getAuthPerIpPerMinute() {
    return authPerIpPerMinute;
  }

  public void setAuthPerIpPerMinute(int authPerIpPerMinute) {
    this.authPerIpPerMinute = authPerIpPerMinute;
  }

  public int resolvedAuthPerIpPerMinute() {
    return authPerIpPerMinute > 0 ? authPerIpPerMinute : 20;
  }

  public boolean isCsrfOriginCheckEnabled() {
    return csrfOriginCheckEnabled;
  }

  public void setCsrfOriginCheckEnabled(boolean csrfOriginCheckEnabled) {
    this.csrfOriginCheckEnabled = csrfOriginCheckEnabled;
  }

  public boolean isTrustProxyHeaders() {
    return trustProxyHeaders;
  }

  public void setTrustProxyHeaders(boolean trustProxyHeaders) {
    this.trustProxyHeaders = trustProxyHeaders;
  }
}
