package com.luminaquadrant.ai;

import com.luminaquadrant.ai.dto.MorningBriefingResponse;
import com.luminaquadrant.config.RedisProperties;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

/** 晨间减法简报当日缓存：优先存 Redis（TTL 6 小时）实现 Web / H5 / 小程序跨端共享，Redis 不可用时自动优雅降级为进程内缓存。 */
@Component
public class MorningBriefingCache {

  private static final Logger log = LoggerFactory.getLogger(MorningBriefingCache.class);
  private static final Duration TTL = Duration.ofHours(6);
  static final int MAX_LOCAL_ENTRIES = 512;
  private static final ObjectMapper MAPPER = new ObjectMapper();

  private final StringRedisTemplate redisTemplate;
  private final RedisProperties redisProperties;
  private final Clock clock;
  private final Map<String, LocalEntry> localCache = new ConcurrentHashMap<>();

  @Autowired
  public MorningBriefingCache(
      ObjectProvider<StringRedisTemplate> redisTemplateProvider,
      RedisProperties redisProperties,
      Clock clock) {
    this.redisTemplate = redisTemplateProvider.getIfAvailable();
    this.redisProperties = redisProperties;
    this.clock = clock;
  }

  MorningBriefingCache(Clock clock) {
    this.redisTemplate = null;
    this.redisProperties = null;
    this.clock = clock;
  }

  public MorningBriefingResponse get(Long userId, LocalDate date) {
    String key = cacheKey(userId, date);
    if (useRedis()) {
      try {
        String json = redisTemplate.opsForValue().get(key);
        if (json != null && !json.isBlank()) {
          return MAPPER.readValue(json, MorningBriefingResponse.class);
        }
        return null;
      } catch (Exception error) {
        log.warn(
            "Redis morning briefing read failed, falling back to local cache: {}",
            error.getMessage());
      }
    }
    LocalEntry entry = localCache.get(key);
    if (entry == null) {
      return null;
    }
    if (entry.expiresAt().isBefore(clock.instant())) {
      localCache.remove(key);
      return null;
    }
    return entry.value();
  }

  public void put(Long userId, LocalDate date, MorningBriefingResponse value) {
    if (value == null || !value.exists()) {
      return;
    }
    String key = cacheKey(userId, date);
    if (useRedis()) {
      try {
        redisTemplate.opsForValue().set(key, MAPPER.writeValueAsString(value), TTL);
        return;
      } catch (Exception error) {
        log.warn(
            "Redis morning briefing write failed, falling back to local cache: {}",
            error.getMessage());
      }
    }
    Instant now = clock.instant();
    evictLocalIfNeeded(now);
    localCache.put(key, new LocalEntry(value, now.plus(TTL)));
  }

  private void evictLocalIfNeeded(Instant now) {
    if (localCache.size() < MAX_LOCAL_ENTRIES) {
      return;
    }
    localCache.entrySet().removeIf(entry -> entry.getValue().expiresAt().isBefore(now));
    while (localCache.size() >= MAX_LOCAL_ENTRIES) {
      String firstKey = localCache.keySet().stream().findFirst().orElse(null);
      if (firstKey == null) {
        break;
      }
      localCache.remove(firstKey);
    }
  }

  public void evict(Long userId, LocalDate date) {
    String key = cacheKey(userId, date);
    localCache.remove(key);
    if (useRedis()) {
      try {
        redisTemplate.delete(key);
      } catch (Exception error) {
        log.warn("Redis morning briefing evict failed: {}", error.getMessage());
      }
    }
  }

  private boolean useRedis() {
    return redisTemplate != null && redisProperties != null && redisProperties.isEnabled();
  }

  private String cacheKey(Long userId, LocalDate date) {
    String prefix = redisProperties == null ? "lumina" : redisProperties.resolvedKeyPrefix();
    return prefix + ":ai:briefing:" + userId + ":" + date;
  }

  private record LocalEntry(MorningBriefingResponse value, Instant expiresAt) {}
}
