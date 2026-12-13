package com.luminaquadrant.auth;

import com.luminaquadrant.config.RedisProperties;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.Set;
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
  private static final Duration DEMO_TOKEN_TTL = Duration.ofHours(24);
  private static final SecureRandom RANDOM = new SecureRandom();
  private static final ObjectMapper MAPPER = new ObjectMapper();

  private final Clock clock;
  private final RedisProperties redisProperties;
  private final StringRedisTemplate redisTemplate;
  private final ConcurrentHashMap<String, TokenEntry> fallbackStore = new ConcurrentHashMap<>();
  private final ConcurrentHashMap<Long, Set<String>> fallbackUserTokens = new ConcurrentHashMap<>();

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
    Instant demoExpiresAt = principal.getDemoExpiresAt();
    if (principal.isDemo() && demoExpiresAt == null) {
      demoExpiresAt = clock.instant().plus(DEMO_TOKEN_TTL);
    }
    TokenSnapshot snapshot =
        new TokenSnapshot(
            principal.getId(),
            principal.getUsername(),
            principal.getDisplayName(),
            principal.isDemo(),
            demoExpiresAt);
    return issueSnapshot(snapshot, resolveTtl(principal));
  }

  public String issue(Long userId) {
    return issueSnapshot(new TokenSnapshot(userId, null, null, false, null), TOKEN_TTL);
  }

  public Duration resolveTtl(OwnerPrincipal principal) {
    if (principal == null || !principal.isDemo()) {
      return TOKEN_TTL;
    }
    Instant expiresAt = principal.getDemoExpiresAt();
    if (expiresAt == null) {
      return DEMO_TOKEN_TTL;
    }
    Duration remaining = Duration.between(clock.instant(), expiresAt);
    if (remaining.isNegative() || remaining.isZero()) {
      return Duration.ofSeconds(1);
    }
    return remaining.compareTo(DEMO_TOKEN_TTL) > 0 ? DEMO_TOKEN_TTL : remaining;
  }

  private String issueSnapshot(TokenSnapshot snapshot, Duration ttl) {
    byte[] bytes = new byte[32];
    RANDOM.nextBytes(bytes);
    String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    String serialized = serialize(snapshot);
    if (useRedis()) {
      try {
        redisTemplate.opsForValue().set(tokenKey(token), serialized, ttl);
        if (snapshot.userId() != null) {
          var setOps = redisTemplate.opsForSet();
          if (setOps != null) {
            String userSetKey = userTokensKey(snapshot.userId());
            setOps.add(userSetKey, token);
            redisTemplate.expire(userSetKey, ttl);
          }
        }
        return token;
      } catch (RuntimeException ex) {
        log.warn(
            "Redis unavailable while issuing Bearer token, falling back to memory: {}",
            ex.getMessage());
      }
    }
    fallbackStore.put(token, new TokenEntry(snapshot, clock.instant().plus(ttl)));
    if (snapshot.userId() != null) {
      fallbackUserTokens
          .computeIfAbsent(snapshot.userId(), ignored -> ConcurrentHashMap.newKeySet())
          .add(token);
    }
    return token;
  }

  /** 零 DB 查询优先解析完整 Principal 快照；旧格式仅含 userId 时返回 null，由过滤器兜底查库。 */
  public OwnerPrincipal resolvePrincipal(String token) {
    TokenSnapshot snapshot = resolveSnapshot(token);
    if (snapshot == null || !StringUtils.hasText(snapshot.username())) {
      return null;
    }
    return new OwnerPrincipal(
        snapshot.userId(),
        snapshot.username(),
        snapshot.displayName(),
        "",
        snapshot.demo(),
        snapshot.demoExpiresAt());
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
    TokenSnapshot snapshot = null;
    if (useRedis()) {
      try {
        String raw = redisTemplate.opsForValue().get(tokenKey(normalized));
        if (StringUtils.hasText(raw)) {
          snapshot = deserialize(raw.trim());
        }
      } catch (RuntimeException ex) {
        log.warn(
            "Redis unavailable while resolving Bearer token, checking fallback memory: {}",
            ex.getMessage());
      }
    }
    if (snapshot == null) {
      snapshot = resolveFromFallback(normalized);
    }
    if (snapshot != null && isDemoExpired(snapshot)) {
      revoke(normalized);
      return null;
    }
    return snapshot;
  }

  private boolean isDemoExpired(TokenSnapshot snapshot) {
    return snapshot.demo()
        && snapshot.demoExpiresAt() != null
        && !snapshot.demoExpiresAt().isAfter(clock.instant());
  }

  public void revoke(String token) {
    if (!StringUtils.hasText(token)) {
      return;
    }
    String normalized = token.trim();
    TokenEntry removed = fallbackStore.remove(normalized);
    if (removed != null && removed.snapshot().userId() != null) {
      Set<String> set = fallbackUserTokens.get(removed.snapshot().userId());
      if (set != null) {
        set.remove(normalized);
      }
    }
    if (useRedis()) {
      try {
        String key = tokenKey(normalized);
        Long userId = removed != null ? removed.snapshot().userId() : null;
        if (userId == null) {
          var valueOps = redisTemplate.opsForValue();
          if (valueOps != null) {
            String raw = valueOps.get(key);
            if (StringUtils.hasText(raw)) {
              TokenSnapshot parsed = deserialize(raw.trim());
              if (parsed != null) {
                userId = parsed.userId();
              }
            }
          }
        }
        redisTemplate.delete(key);
        if (userId != null) {
          var setOps = redisTemplate.opsForSet();
          if (setOps != null) {
            setOps.remove(userTokensKey(userId), normalized);
          }
        }
      } catch (RuntimeException ex) {
        log.warn("Redis unavailable while revoking Bearer token: {}", ex.getMessage());
      }
    }
  }

  /** 按用户批量吊销所有活跃令牌（用于过期 Demo 账号回收或安全注销）。 */
  public void revokeAllForUser(Long userId) {
    if (userId == null) {
      return;
    }
    Set<String> localTokens = fallbackUserTokens.remove(userId);
    if (localTokens != null) {
      for (String token : localTokens) {
        fallbackStore.remove(token);
      }
    }
    fallbackStore.entrySet().removeIf(entry -> userId.equals(entry.getValue().snapshot().userId()));

    if (useRedis()) {
      try {
        var setOps = redisTemplate.opsForSet();
        String userSetKey = userTokensKey(userId);
        if (setOps != null) {
          Set<String> tokens = setOps.members(userSetKey);
          if (tokens != null && !tokens.isEmpty()) {
            List<String> keys = tokens.stream().map(this::tokenKey).toList();
            redisTemplate.delete(keys);
          }
        }
        redisTemplate.delete(userSetKey);
      } catch (RuntimeException ex) {
        log.warn(
            "Redis unavailable while revoking all tokens for user {}: {}", userId, ex.getMessage());
      }
    }
  }

  @Scheduled(fixedDelay = 3_600_000L)
  public void evictExpired() {
    Instant now = clock.instant();
    fallbackStore.entrySet().removeIf(entry -> entry.getValue().expiresAt().isBefore(now));
    fallbackUserTokens
        .entrySet()
        .removeIf(
            entry -> {
              entry.getValue().removeIf(token -> !fallbackStore.containsKey(token));
              return entry.getValue().isEmpty();
            });
  }

  String tokenKey(String token) {
    return redisProperties.resolvedKeyPrefix() + ":auth:token:" + token;
  }

  String userTokensKey(Long userId) {
    return redisProperties.resolvedKeyPrefix() + ":auth:user-tokens:" + userId;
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
          String expText = node.path("demoExpiresAt").asString(null);
          Instant demoExpiresAt = null;
          if (StringUtils.hasText(expText)) {
            try {
              demoExpiresAt = Instant.parse(expText);
            } catch (Exception ignored) {
              demoExpiresAt = null;
            }
          }
          return new TokenSnapshot(
              node.path("userId").asLong(),
              node.path("username").asString(null),
              node.path("displayName").asString(null),
              node.path("demo").asBoolean(false),
              demoExpiresAt);
        }
      } catch (Exception ignored) {
        return null;
      }
    }
    try {
      return new TokenSnapshot(Long.parseLong(raw), null, null, false, null);
    } catch (NumberFormatException ignored) {
      return null;
    }
  }

  private static RedisProperties disabledRedis() {
    RedisProperties props = new RedisProperties();
    props.setEnabled(false);
    return props;
  }

  record TokenSnapshot(
      Long userId, String username, String displayName, boolean demo, Instant demoExpiresAt) {}

  private record TokenEntry(TokenSnapshot snapshot, Instant expiresAt) {}
}
