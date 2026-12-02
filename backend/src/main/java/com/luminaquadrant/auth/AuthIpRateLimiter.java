package com.luminaquadrant.auth;

import com.luminaquadrant.common.api.ApiException;
import com.luminaquadrant.config.RedisProperties;
import com.luminaquadrant.config.SecurityProperties;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

/**
 * 认证入口 IP 级防刷限流器（保护 /api/auth/demo、/register、/login），防止刷建临时演示账号撑爆数据库或绕过单用户 AI 限流。
 *
 * <p>优先走 Redis ZSET 原子 Lua 滑动窗口，异常或关闭时自动优雅降级为进程内窗口。
 */
@Component
public class AuthIpRateLimiter {

  private static final Logger log = LoggerFactory.getLogger(AuthIpRateLimiter.class);
  private static final DefaultRedisScript<Long> ACQUIRE_SCRIPT =
      new DefaultRedisScript<>(
          """
          local key = KEYS[1]
          local now = tonumber(ARGV[1])
          local windowMs = tonumber(ARGV[2])
          local limit = tonumber(ARGV[3])
          local member = ARGV[4]
          local cutoff = now - windowMs
          redis.call('ZREMRANGEBYSCORE', key, '-inf', cutoff)
          local count = redis.call('ZCARD', key)
          if count >= limit then
            return 0
          end
          redis.call('ZADD', key, now, member)
          redis.call('PEXPIRE', key, windowMs + 60000)
          return 1
          """,
          Long.class);

  private final SecurityProperties securityProperties;
  private final RedisProperties redisProperties;
  private final StringRedisTemplate redisTemplate;
  private final Clock clock;
  private final ConcurrentHashMap<String, Deque<Instant>> fallbackBuckets =
      new ConcurrentHashMap<>();

  @Autowired
  public AuthIpRateLimiter(
      SecurityProperties securityProperties,
      RedisProperties redisProperties,
      ObjectProvider<StringRedisTemplate> redisTemplateProvider,
      Clock clock) {
    this(securityProperties, redisProperties, redisTemplateProvider.getIfAvailable(), clock);
  }

  AuthIpRateLimiter(
      SecurityProperties securityProperties,
      RedisProperties redisProperties,
      StringRedisTemplate redisTemplate,
      Clock clock) {
    this.securityProperties = securityProperties;
    this.redisProperties = redisProperties;
    this.redisTemplate = redisTemplate;
    this.clock = clock;
  }

  public void checkDemo(HttpServletRequest request) {
    check(
        "demo",
        resolveClientIp(request),
        securityProperties.resolvedDemoPerIpPerHour(),
        Duration.ofHours(1),
        "当前 IP 创建演示空间过于频繁，请稍后再试");
  }

  public void checkLogin(HttpServletRequest request) {
    check(
        "login",
        resolveClientIp(request),
        securityProperties.resolvedAuthPerIpPerMinute(),
        Duration.ofMinutes(1),
        "登录尝试过于频繁，请 1 分钟后再试");
  }

  public void checkRegister(HttpServletRequest request) {
    check(
        "register",
        resolveClientIp(request),
        securityProperties.resolvedAuthPerIpPerMinute(),
        Duration.ofMinutes(1),
        "注册请求过于频繁，请稍后再试");
  }

  void check(String action, String ip, int limit, Duration window, String message) {
    if (!securityProperties.isAuthRateLimitEnabled()) {
      return;
    }
    String key = redisProperties.resolvedKeyPrefix() + ":auth:ip:" + action + ":" + ip;
    Instant now = clock.instant();
    if (redisProperties.isEnabled() && redisTemplate != null) {
      try {
        Long allowed =
            redisTemplate.execute(
                ACQUIRE_SCRIPT,
                List.of(key),
                String.valueOf(now.toEpochMilli()),
                String.valueOf(window.toMillis()),
                String.valueOf(limit),
                now.toEpochMilli() + "-" + UUID.randomUUID());
        if (allowed != null) {
          if (allowed == 0L) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "AUTH_RATE_LIMITED", message);
          }
          return;
        }
      } catch (ApiException ex) {
        throw ex;
      } catch (RuntimeException ex) {
        log.warn(
            "Redis unavailable during auth IP rate limit, using fallback: {}", ex.getMessage());
      }
    }

    Instant cutoff = now.minus(window);
    Deque<Instant> bucket = fallbackBuckets.computeIfAbsent(key, ignored -> new ArrayDeque<>());
    synchronized (bucket) {
      while (!bucket.isEmpty() && bucket.peekFirst().isBefore(cutoff)) {
        bucket.removeFirst();
      }
      if (bucket.size() >= limit) {
        throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "AUTH_RATE_LIMITED", message);
      }
      bucket.addLast(now);
    }
  }

  public static String resolveClientIp(HttpServletRequest request) {
    if (request == null) {
      return "unknown";
    }
    String forwarded = request.getHeader("X-Forwarded-For");
    if (StringUtils.hasText(forwarded)) {
      String first = forwarded.split(",")[0].trim();
      if (StringUtils.hasText(first)) {
        return first;
      }
    }
    String realIp = request.getHeader("X-Real-IP");
    if (StringUtils.hasText(realIp)) {
      return realIp.trim();
    }
    return StringUtils.hasText(request.getRemoteAddr()) ? request.getRemoteAddr() : "unknown";
  }
}
