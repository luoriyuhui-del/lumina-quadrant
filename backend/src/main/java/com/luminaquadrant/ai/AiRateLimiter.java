package com.luminaquadrant.ai;

import com.luminaquadrant.common.api.ApiException;
import com.luminaquadrant.config.RedisProperties;
import com.luminaquadrant.task.TaskService;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/**
 * 用户级 AI 分层小时滑动窗口限流器 + 全局每日 LIVE 预算熔断器。
 *
 * <p>优先使用 Redis ZSET + 原子 Lua 脚本保证分布式并发下的精确限流与重启不丢计数；Demo 演示账号适用更严格配额，且全站 LIVE 调用受每日全局预算封顶保护。
 */
@Component
public class AiRateLimiter {

  private static final Logger log = LoggerFactory.getLogger(AiRateLimiter.class);
  private static final Duration WINDOW = Duration.ofHours(1);
  private static final long WINDOW_MILLIS = WINDOW.toMillis();
  private static final long BUDGET_TTL_SECONDS = Duration.ofHours(26).toSeconds();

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

  private static final DefaultRedisScript<Long> COUNT_SCRIPT =
      new DefaultRedisScript<>(
          """
          local key = KEYS[1]
          local cutoff = tonumber(ARGV[1])
          redis.call('ZREMRANGEBYSCORE', key, '-inf', cutoff)
          return redis.call('ZCARD', key)
          """,
          Long.class);

  private static final DefaultRedisScript<Long> GLOBAL_BUDGET_SCRIPT =
      new DefaultRedisScript<>(
          """
          local key = KEYS[1]
          local limit = tonumber(ARGV[1])
          local ttlSec = tonumber(ARGV[2])
          local current = tonumber(redis.call('GET', key) or '0')
          if current >= limit then
            return 0
          end
          local nextVal = redis.call('INCR', key)
          if nextVal == 1 then
            redis.call('EXPIRE', key, ttlSec)
          end
          return 1
          """,
          Long.class);

  private final AiProperties properties;
  private final Clock clock;
  private final RedisProperties redisProperties;
  private final StringRedisTemplate redisTemplate;
  private final ConcurrentHashMap<Long, Deque<Instant>> fallbackBuckets = new ConcurrentHashMap<>();
  private final ConcurrentHashMap<LocalDate, AtomicInteger> fallbackDailyBudget =
      new ConcurrentHashMap<>();

  @Autowired
  public AiRateLimiter(
      AiProperties properties,
      Clock clock,
      RedisProperties redisProperties,
      ObjectProvider<StringRedisTemplate> redisTemplateProvider) {
    this(properties, clock, redisProperties, redisTemplateProvider.getIfAvailable());
  }

  public AiRateLimiter(AiProperties properties, Clock clock) {
    this(properties, clock, disabledRedis(), (StringRedisTemplate) null);
  }

  AiRateLimiter(
      AiProperties properties,
      Clock clock,
      RedisProperties redisProperties,
      StringRedisTemplate redisTemplate) {
    this.properties = properties;
    this.clock = clock;
    this.redisProperties = redisProperties;
    this.redisTemplate = redisTemplate;
  }

  public void checkAndAcquire(Long userId) {
    checkAndAcquire(userId, false);
  }

  public void checkAndAcquire(Long userId, boolean demo) {
    int limit = properties.resolvedRateLimitPerHour(demo);
    Instant now = clock.instant();
    if (useRedis()) {
      try {
        String member = now.toEpochMilli() + "-" + UUID.randomUUID();
        Long allowed =
            redisTemplate.execute(
                ACQUIRE_SCRIPT,
                List.of(rateLimitKey(userId)),
                String.valueOf(now.toEpochMilli()),
                String.valueOf(WINDOW_MILLIS),
                String.valueOf(limit),
                member);
        if (allowed != null) {
          if (allowed == 0L) {
            throw rateLimitedException(limit);
          }
          return;
        }
      } catch (ApiException ex) {
        throw ex;
      } catch (RuntimeException ex) {
        log.warn(
            "Redis unavailable during AI rate limit check, falling back to memory: {}",
            ex.getMessage());
      }
    }
    acquireFromFallback(userId, limit, now);
  }

  public int remaining(Long userId) {
    return remaining(userId, false);
  }

  public int remaining(Long userId, boolean demo) {
    int limit = properties.resolvedRateLimitPerHour(demo);
    Instant now = clock.instant();
    if (useRedis()) {
      try {
        long cutoffMs = now.minus(WINDOW).toEpochMilli();
        Long used =
            redisTemplate.execute(
                COUNT_SCRIPT, List.of(rateLimitKey(userId)), String.valueOf(cutoffMs));
        if (used != null) {
          return Math.max(0, limit - used.intValue());
        }
      } catch (RuntimeException ex) {
        log.warn(
            "Redis unavailable while reading AI quota, falling back to memory: {}",
            ex.getMessage());
      }
    }
    return remainingFromFallback(userId, limit, now);
  }

  /** 尝试申请 1 次全站当日 LIVE 大模型预算；达到每日上限后返回 false，由上层平滑降级为演示引擎以保护账单。 */
  public boolean tryAcquireGlobalDailyLiveBudget() {
    int dailyLimit = properties.resolvedGlobalDailyLiveLimit();
    LocalDate today = LocalDate.now(clock.withZone(TaskService.BUSINESS_ZONE));
    if (useRedis()) {
      try {
        Long allowed =
            redisTemplate.execute(
                GLOBAL_BUDGET_SCRIPT,
                List.of(globalBudgetKey(today)),
                String.valueOf(dailyLimit),
                String.valueOf(BUDGET_TTL_SECONDS));
        if (allowed != null) {
          return allowed == 1L;
        }
      } catch (RuntimeException ex) {
        log.warn(
            "Redis unavailable while checking global AI budget, falling back to memory: {}",
            ex.getMessage());
      }
    }
    fallbackDailyBudget.keySet().removeIf(day -> day.isBefore(today));
    AtomicInteger counter =
        fallbackDailyBudget.computeIfAbsent(today, ignored -> new AtomicInteger(0));
    while (true) {
      int current = counter.get();
      if (current >= dailyLimit) {
        return false;
      }
      if (counter.compareAndSet(current, current + 1)) {
        return true;
      }
    }
  }

  String rateLimitKey(Long userId) {
    return redisProperties.resolvedKeyPrefix() + ":ai:rl:" + userId;
  }

  String globalBudgetKey(LocalDate today) {
    return redisProperties.resolvedKeyPrefix() + ":ai:budget:" + today;
  }

  private boolean useRedis() {
    return redisProperties != null && redisProperties.isEnabled() && redisTemplate != null;
  }

  private void acquireFromFallback(Long userId, int limit, Instant now) {
    Instant cutoff = now.minus(WINDOW);
    Deque<Instant> deque = fallbackBuckets.computeIfAbsent(userId, key -> new ArrayDeque<>());
    synchronized (deque) {
      prune(deque, cutoff);
      if (deque.size() >= limit) {
        throw rateLimitedException(limit);
      }
      deque.addLast(now);
    }
  }

  private int remainingFromFallback(Long userId, int limit, Instant now) {
    Deque<Instant> deque = fallbackBuckets.get(userId);
    if (deque == null) {
      return limit;
    }
    Instant cutoff = now.minus(WINDOW);
    synchronized (deque) {
      prune(deque, cutoff);
      return Math.max(0, limit - deque.size());
    }
  }

  private void prune(Deque<Instant> deque, Instant cutoff) {
    while (!deque.isEmpty() && deque.peekFirst().isBefore(cutoff)) {
      deque.removeFirst();
    }
  }

  private static ApiException rateLimitedException(int limit) {
    return new ApiException(
        HttpStatus.TOO_MANY_REQUESTS, "AI_RATE_LIMITED", "本小时 AI 调用次数已达上限（" + limit + " 次），请稍后再试");
  }

  private static RedisProperties disabledRedis() {
    RedisProperties props = new RedisProperties();
    props.setEnabled(false);
    return props;
  }
}
