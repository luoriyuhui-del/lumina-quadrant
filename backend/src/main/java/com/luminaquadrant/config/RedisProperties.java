package com.luminaquadrant.config;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.util.StringUtils;

@ConfigurationProperties(prefix = "app.redis")
public class RedisProperties {

  private boolean enabled = true;
  private String keyPrefix = "lumina";

  public boolean isEnabled() {
    return enabled;
  }

  public void setEnabled(boolean enabled) {
    this.enabled = enabled;
  }

  public String getKeyPrefix() {
    return keyPrefix;
  }

  public void setKeyPrefix(String keyPrefix) {
    this.keyPrefix = keyPrefix;
  }

  public String resolvedKeyPrefix() {
    return StringUtils.hasText(keyPrefix) ? keyPrefix.trim() : "lumina";
  }
}
