package com.luminaquadrant.common.api;

import com.luminaquadrant.config.RedisProperties;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

/**
 * 写操作短时幂等防重服务：
 *
 * <p>配合前端自动携带的 {@code Idempotency-Key} 请求头，防止网络抖动或高速连点造成重复创建任务/专注记录。优先使用 Redis {@code SET NX EX}
 * 存储首次成功响应，Redis 未启用或异常时自动降级为有界本地内存缓存。
 */
@Service
public class IdempotencyService {

  public static final String HEADER_NAME = "Idempotency-Key";
  private static final Duration DEFAULT_TTL = Duration.ofSeconds(60);
  private static final String PENDING_MARKER = "__PENDING__";
  private static final int MAX_LOCAL_ENTRIES = 1024;
  private static final Logger log = LoggerFactory.getLogger(IdempotencyService.class);

  private final RedisProperties redisProperties;
  private final StringRedisTemplate redisTemplate;
  private final ObjectMapper objectMapper;
  private final ConcurrentHashMap<String, LocalRecord> localCache = new ConcurrentHashMap<>();

  @Autowired
  public IdempotencyService(
      RedisProperties redisProperties,
      ObjectProvider<StringRedisTemplate> redisTemplateProvider,
      ObjectMapper objectMapper) {
    this(redisProperties, redisTemplateProvider.getIfAvailable(), objectMapper);
  }

  IdempotencyService(
      RedisProperties redisProperties,
      StringRedisTemplate redisTemplate,
      ObjectMapper objectMapper) {
    this.redisProperties = redisProperties;
    this.redisTemplate = redisTemplate;
    this.objectMapper = objectMapper;
  }

  public <T> T execute(
      Long userId, String scope, String rawKey, Class<T> resultType, Supplier<T> action) {
    return executeInternal(
        userId, scope, rawKey, json -> objectMapper.readValue(json, resultType), action);
  }

  public <T> T execute(
      Long userId, String scope, String rawKey, TypeReference<T> typeRef, Supplier<T> action) {
    return executeInternal(
        userId, scope, rawKey, json -> objectMapper.readValue(json, typeRef), action);
  }

  private <T> T executeInternal(
      Long userId, String scope, String rawKey, Deserializer<T> deserializer, Supplier<T> action) {
    String key = normalizeKey(rawKey);
    if (key == null || userId == null) {
      return action.get();
    }
    String cacheKey = buildCacheKey(userId, scope, key);

    if (useRedis()) {
      try {
        return executeWithRedis(cacheKey, deserializer, action);
      } catch (RedisPreExecutionException ex) {
        log.debug("Redis idempotency fallback to local memory: {}", ex.getCause().getMessage());
      }
    }
    return executeWithLocal(cacheKey, deserializer, action);
  }

  private <T> T executeWithRedis(
      String cacheKey, Deserializer<T> deserializer, Supplier<T> action) {
    Boolean acquired;
    try {
      acquired = redisTemplate.opsForValue().setIfAbsent(cacheKey, PENDING_MARKER, DEFAULT_TTL);
      if (!Boolean.TRUE.equals(acquired)) {
        String existing = redisTemplate.opsForValue().get(cacheKey);
        if (existing == null || PENDING_MARKER.equals(existing)) {
          throw duplicateInFlight();
        }
        return deserializeSafely(existing, deserializer);
      }
    } catch (ApiException apiException) {
      throw apiException;
    } catch (RuntimeException ex) {
      // 业务动作尚未执行，可安全回落到本地内存幂等通道
      throw new RedisPreExecutionException(ex);
    }

    // 业务动作执行阶段：一旦进入此阶段，绝不再回落到本地内存重跑
    T result;
    try {
      result = action.get();
    } catch (RuntimeException businessEx) {
      safeDeleteRedisKey(cacheKey);
      throw businessEx;
    }

    // 业务已成功：缓存回写若遇 Redis 抖动或序列化异常仅记告警并直接返回结果，杜绝二次写库
    try {
      String serialized = objectMapper.writeValueAsString(result);
      redisTemplate.opsForValue().set(cacheKey, serialized, DEFAULT_TTL);
    } catch (RuntimeException cacheEx) {
      log.warn(
          "Idempotency cache write failed after action succeeded (key={}), returning result without retry: {}",
          cacheKey,
          cacheEx.getMessage());
      safeDeleteRedisKey(cacheKey);
    }
    return result;
  }

  private void safeDeleteRedisKey(String cacheKey) {
    try {
      redisTemplate.delete(cacheKey);
    } catch (RuntimeException ignored) {
      log.debug("Failed to cleanup pending idempotency key {}", cacheKey);
    }
  }

  private <T> T executeWithLocal(
      String cacheKey, Deserializer<T> deserializer, Supplier<T> action) {
    long now = System.currentTimeMillis();
    evictExpiredLocal(now);

    LocalRecord pending = new LocalRecord(PENDING_MARKER, now + DEFAULT_TTL.toMillis());
    LocalRecord existing = localCache.putIfAbsent(cacheKey, pending);
    if (existing != null) {
      if (existing.expiresAtMs() > now) {
        if (PENDING_MARKER.equals(existing.payload())) {
          throw duplicateInFlight();
        }
        return deserializeSafely(existing.payload(), deserializer);
      }
      // 已过期，尝试替换为新的 pending 占位
      if (!localCache.replace(cacheKey, existing, pending)) {
        throw duplicateInFlight();
      }
    }

    T result;
    try {
      result = action.get();
    } catch (RuntimeException businessEx) {
      localCache.remove(cacheKey, pending);
      throw businessEx;
    }

    try {
      String serialized = objectMapper.writeValueAsString(result);
      localCache.put(
          cacheKey,
          new LocalRecord(serialized, System.currentTimeMillis() + DEFAULT_TTL.toMillis()));
    } catch (RuntimeException cacheEx) {
      log.warn(
          "Local idempotency serialization failed after action succeeded (key={}): {}",
          cacheKey,
          cacheEx.getMessage());
      localCache.remove(cacheKey, pending);
    }
    return result;
  }

  private <T> T deserializeSafely(String payload, Deserializer<T> deserializer) {
    try {
      return deserializer.read(payload);
    } catch (RuntimeException ex) {
      log.warn("Failed to deserialize cached idempotency payload: {}", ex.getMessage());
      throw duplicateInFlight();
    }
  }

  private void evictExpiredLocal(long now) {
    if (localCache.size() < MAX_LOCAL_ENTRIES) {
      return;
    }
    for (Map.Entry<String, LocalRecord> entry : localCache.entrySet()) {
      if (entry.getValue().expiresAtMs() <= now) {
        localCache.remove(entry.getKey(), entry.getValue());
      }
    }
    if (localCache.size() >= MAX_LOCAL_ENTRIES) {
      localCache.clear();
    }
  }

  private String buildCacheKey(Long userId, String scope, String key) {
    String prefix = redisProperties != null ? redisProperties.resolvedKeyPrefix() : "lumina";
    return prefix + ":idem:" + userId + ":" + scope + ":" + key;
  }

  private boolean useRedis() {
    return redisProperties != null && redisProperties.isEnabled() && redisTemplate != null;
  }

  private static String normalizeKey(String rawKey) {
    if (!StringUtils.hasText(rawKey)) {
      return null;
    }
    String trimmed = rawKey.trim();
    if (trimmed.length() > 128) {
      return trimmed.substring(0, 128);
    }
    return trimmed;
  }

  private static ApiException duplicateInFlight() {
    return new ApiException(HttpStatus.CONFLICT, "DUPLICATE_SUBMIT", "请求正在处理中，请勿重复提交");
  }

  @FunctionalInterface
  private interface Deserializer<T> {
    T read(String json);
  }

  private record LocalRecord(String payload, long expiresAtMs) {}

  private static final class RedisPreExecutionException extends RuntimeException {
    RedisPreExecutionException(RuntimeException cause) {
      super(cause);
    }
  }
}
