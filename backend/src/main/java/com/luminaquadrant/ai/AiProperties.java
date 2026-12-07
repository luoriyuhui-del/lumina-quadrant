package com.luminaquadrant.ai;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.ConstructorBinding;
import org.springframework.util.StringUtils;

@ConfigurationProperties(prefix = "app.ai")
public record AiProperties(
    Boolean enabled,
    String baseUrl,
    String apiKey,
    String model,
    Integer timeoutSeconds,
    Integer rateLimitPerHour,
    Boolean demoFallback,
    Integer demoRateLimitPerHour,
    Integer globalDailyLiveLimit,
    Integer maxTokens,
    Integer maxConcurrentStreams,
    String sttBaseUrl,
    String sttApiKey,
    String sttModel) {

  @ConstructorBinding
  public AiProperties {}

  public AiProperties(
      Boolean enabled,
      String baseUrl,
      String apiKey,
      String model,
      Integer timeoutSeconds,
      Integer rateLimitPerHour,
      Boolean demoFallback,
      Integer demoRateLimitPerHour,
      Integer globalDailyLiveLimit,
      Integer maxTokens,
      Integer maxConcurrentStreams) {
    this(
        enabled,
        baseUrl,
        apiKey,
        model,
        timeoutSeconds,
        rateLimitPerHour,
        demoFallback,
        demoRateLimitPerHour,
        globalDailyLiveLimit,
        maxTokens,
        maxConcurrentStreams,
        null,
        null,
        null);
  }

  public AiProperties(
      Boolean enabled,
      String baseUrl,
      String apiKey,
      String model,
      Integer timeoutSeconds,
      Integer rateLimitPerHour,
      Boolean demoFallback) {
    this(
        enabled,
        baseUrl,
        apiKey,
        model,
        timeoutSeconds,
        rateLimitPerHour,
        demoFallback,
        null,
        null,
        null,
        null,
        null,
        null,
        null);
  }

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
    return timeoutSeconds != null && timeoutSeconds > 0 ? timeoutSeconds : 45;
  }

  public int resolvedRateLimitPerHour() {
    return rateLimitPerHour != null && rateLimitPerHour > 0 ? rateLimitPerHour : 30;
  }

  public int resolvedDemoRateLimitPerHour() {
    int normal = resolvedRateLimitPerHour();
    if (demoRateLimitPerHour != null && demoRateLimitPerHour > 0) {
      return Math.min(demoRateLimitPerHour, normal);
    }
    return Math.min(10, normal);
  }

  public int resolvedRateLimitPerHour(boolean demo) {
    return demo ? resolvedDemoRateLimitPerHour() : resolvedRateLimitPerHour();
  }

  public int resolvedGlobalDailyLiveLimit() {
    return globalDailyLiveLimit != null && globalDailyLiveLimit > 0 ? globalDailyLiveLimit : 300;
  }

  public int resolvedMaxTokens() {
    return maxTokens != null && maxTokens >= 256 ? Math.min(maxTokens, 4096) : 1500;
  }

  public int resolvedMaxConcurrentStreams() {
    return maxConcurrentStreams != null && maxConcurrentStreams > 0 ? maxConcurrentStreams : 50;
  }

  public boolean isDemoFallbackEnabled() {
    return demoFallback == null || demoFallback;
  }

  public boolean hasSttCredentials() {
    return StringUtils.hasText(sttBaseUrl) && StringUtils.hasText(sttApiKey);
  }

  public String resolvedSttBaseUrl() {
    if (!StringUtils.hasText(sttBaseUrl)) {
      return "";
    }
    String url = sttBaseUrl.trim();
    return url.endsWith("/") ? url.substring(0, url.length() - 1) : url;
  }

  public String resolvedSttModel() {
    return StringUtils.hasText(sttModel) ? sttModel.trim() : "FunAudioLLM/SenseVoiceSmall";
  }
}
