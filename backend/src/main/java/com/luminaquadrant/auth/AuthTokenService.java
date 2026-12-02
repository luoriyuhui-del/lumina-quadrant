package com.luminaquadrant.auth;

import com.luminaquadrant.config.RedisProperties;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * 面向微信小程序等无 Cookie 客户端的轻量 Bearer Token 服务，与 Web 端 Session Cookie 并行互不干扰。
 *
 * <p>优先将 Principal 轻量快照写入 Redis（带 7 天 TTL 与主动吊销），实现后端重启不掉线、多实例共享且热路径 0 次 MySQL 查询；当 Redis
 * 关闭或短时异常时自动优雅降级为本地内存存储。
 */
@Service
public class AuthTokenService {

  private static final Logger log = LoggerFactory.getLogger(AuthTokenService.class);
  private static final Duration TOKEN_TTL = Duration.ofDays(7);
  private static final SecureRandom RANDOM = new SecureRandom();
  private static final ObjectMapper MAPPER = new ObjectMapper();

  private final Clock clock;
  private final RedisProperties redisProperties;
  private final StringRedisTemplate redisTemplate;
  private final ConcurrentHashMap<String, TokenEntry> fallbackStore = new ConcurrentHashMap<>();

  @Autowired
  public AuthTokenService(
      Clock clock,
      RedisProperties redisProperties,
      ObjectProvider<StringRedisTemplate> redisTemplateProvider) {
    this(clock, redisProperties, redisTemplateProvider.getIfAvailable());
  }

  public AuthTokenService(Clock clock) {
    this(clock, disabledRedis(), (StringRedisTemplate) null);
  }

  AuthTokenService(
      Clock clock, RedisProperties redisProperties, StringRedisTemplate redisTemplate) {
    this.clock = clock;
    this.redisProperties = redisProperties;
    this.redisTemplate = redisTemplate;
  }

  public String issue(OwnerPrincipal principal) {
    TokenSnapshot snapshot =
        new TokenSnapshot(
            principal.getId(),
            principal.getUsername(),
            principal.getDisplayName(),
            principal.isDemo());
    return issueSnapshot(snapshot);
  }

  public String issue(Long userId) {
    return issueSnapshot(new TokenSnapshot(userId, null, null, false));
  }

  private String issueSnapshot(TokenSnapshot snapshot) {
    byte[] bytes = new byte[32];
    RANDOM.nextBytes(bytes);
    String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    String serialized = serialize(snapshot);
    if (useRedis()) {
      try {
        redisTemplate.opsForValue().set(tokenKey(token), serialized, TOKEN_TTL);
        return token;
      } catch (RuntimeException ex) {
        log.warn(
            "Redis unavailable while issuing Bearer token, falling back to memory: {}",
            ex.getMessage());
      }
    }
    fallbackStore.put(token, new TokenEntry(snapshot, clock.instant().plus(TOKEN_TTL)));
    return token;
  }

  /** 零 DB 查询优先解析完整 Principal 快照；旧格式仅含 userId 时返回 null，由过滤器兜底查库。 */
  public OwnerPrincipal resolvePrincipal(String token) {
    TokenSnapshot snapshot = resolveSnapshot(token);
    if (snapshot == null || !StringUtils.hasText(snapshot.username())) {
      return null;
    }
    return new OwnerPrincipal(
        snapshot.userId(), snapshot.username(), snapshot.displayName(), "", snapshot.demo());
  }

  public Long resolveUserId(String token) {
    TokenSnapshot snapshot = resolveSnapshot(token);
    return snapshot == null ? null : snapshot.userId();
  }

  private TokenSnapshot resolveSnapshot(String token) {
    if (!StringUtils.hasText(token)) {
      return null;
    }
    String normalized = token.trim();
    if (useRedis()) {
      try {
        String raw = redisTemplate.opsForValue().get(tokenKey(normalized));
        if (StringUtils.hasText(raw)) {
          return deserialize(raw.trim());
        }
      } catch (RuntimeException ex) {
        log.warn(
            "Redis unavailable while resolving Bearer token, checking fallback memory: {}",
            ex.getMessage());
      }
    }
    return resolveFromFallback(normalized);
  }

  public void revoke(String token) {
    if (!StringUtils.hasText(token)) {
      return;
    }
    String normalized = token.trim();
    fallbackStore.remove(normalized);
    if (useRedis()) {
      try {
        redisTemplate.delete(tokenKey(normalized));
      } catch (RuntimeException ex) {
        log.warn("Redis unavailable while revoking Bearer token: {}", ex.getMessage());
      }
    }
  }

  @Scheduled(fixedDelay = 3_600_000L)
  public void evictExpired() {
    Instant now = clock.instant();
    fallbackStore.entrySet().removeIf(entry -> entry.getValue().expiresAt().isBefore(now));
  }

  String tokenKey(String token) {
    return redisProperties.resolvedKeyPrefix() + ":auth:token:" + token;
  }

  private boolean useRedis() {
    return redisProperties != null && redisProperties.isEnabled() && redisTemplate != null;
  }

  private TokenSnapshot resolveFromFallback(String token) {
    TokenEntry entry = fallbackStore.get(token);
    if (entry == null) {
      return null;
    }
    if (entry.expiresAt().isBefore(clock.instant())) {
      fallbackStore.remove(token);
      return null;
    }
    return entry.snapshot();
  }

  private static String serialize(TokenSnapshot snapshot) {
    if (!StringUtils.hasText(snapshot.username())) {
      return String.valueOf(snapshot.userId());
    }
    try {
      return MAPPER.writeValueAsString(snapshot);
    } catch (Exception ex) {
      return String.valueOf(snapshot.userId());
    }
  }

  private static TokenSnapshot deserialize(String raw) {
    if (raw.startsWith("{")) {
      try {
        JsonNode node = MAPPER.readTree(raw);
        if (node.has("userId")) {
          return new TokenSnapshot(
              node.path("userId").asLong(),
              node.path("username").asString(null),
              node.path("displayName").asString(null),
              node.path("demo").asBoolean(false));
        }
      } catch (Exception ignored) {
        return null;
      }
    }
    try {
      return new TokenSnapshot(Long.parseLong(raw), null, null, false);
    } catch (NumberFormatException ignored) {
      return null;
    }
  }

  private static RedisProperties disabledRedis() {
    RedisProperties props = new RedisProperties();
    props.setEnabled(false);
    return props;
  }

  record TokenSnapshot(Long userId, String username, String displayName, boolean demo) {}

  private record TokenEntry(TokenSnapshot snapshot, Instant expiresAt) {}
}
