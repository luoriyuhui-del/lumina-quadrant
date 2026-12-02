package com.luminaquadrant.ai;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.util.StringUtils;

@ConfigurationProperties(prefix = "app.ai")
public record AiProperties(
    Boolean enabled,
    String baseUrl,
    String apiKey,
    String model,
    Integer timeoutSeconds,
    Integer rateLimitPerHour,
    Boolean demoFallback) {

  public boolean isEnabled() {
    return enabled == null || enabled;
  }

  public String resolvedBaseUrl() {
    String url = StringUtils.hasText(baseUrl) ? baseUrl.trim() : "https://api.deepseek.com/v1";
    return url.endsWith("/") ? url.substring(0, url.length() - 1) : url;
  }

  public boolean hasLiveCredentials() {
    return StringUtils.hasText(apiKey);
  }

  public String resolvedModel() {
    return StringUtils.hasText(model) ? model.trim() : "deepseek-chat";
  }

  public int resolvedTimeoutSeconds() {
    return timeoutSeconds == null || timeoutSeconds <= 0 ? 45 : timeoutSeconds;
  }

  public int resolvedRateLimitPerHour() {
    return rateLimitPerHour == null || rateLimitPerHour <= 0 ? 30 : rateLimitPerHour;
  }

  public boolean isDemoFallbackEnabled() {
    return demoFallback == null || demoFallback;
  }
}
