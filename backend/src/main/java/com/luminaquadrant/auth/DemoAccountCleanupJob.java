package com.luminaquadrant.auth;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.luminaquadrant.config.RedisProperties;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * 过期演示账号定时回收任务：
 *
 * <p>通过 Redis 分布式锁（SET NX EX + 原子 Lua 释放）避免多实例并发争抢，并以每批 LIMIT 100 分批清理防止积压时锁死主库。
 */
@Component
public class DemoAccountCleanupJob {

  private static final Logger log = LoggerFactory.getLogger(DemoAccountCleanupJob.class);
  private static final int BATCH_SIZE = 100;
  private static final int MAX_BATCHES_PER_RUN = 10;
  private static final Duration LOCK_TTL = Duration.ofMinutes(5);
  private static final DefaultRedisScript<Long> UNLOCK_SCRIPT =
      new DefaultRedisScript<>(
          """
          if redis.call('GET', KEYS[1]) == ARGV[1] then
            return redis.call('DEL', KEYS[1])
          end
          return 0
          """,
          Long.class);

  private final UserMapper userMapper;
  private final DemoDataSeeder demoDataSeeder;
  private final AuthTokenService authTokenService;
  private final Clock clock;
  private final RedisProperties redisProperties;
  private final StringRedisTemplate redisTemplate;

  @Autowired
  public DemoAccountCleanupJob(
      UserMapper userMapper,
      DemoDataSeeder demoDataSeeder,
      ObjectProvider<AuthTokenService> authTokenServiceProvider,
      Clock clock,
      RedisProperties redisProperties,
      ObjectProvider<StringRedisTemplate> redisTemplateProvider) {
    this(
        userMapper,
        demoDataSeeder,
        authTokenServiceProvider.getIfAvailable(),
        clock,
        redisProperties,
        redisTemplateProvider.getIfAvailable());
  }

  public DemoAccountCleanupJob(UserMapper userMapper, DemoDataSeeder demoDataSeeder, Clock clock) {
    this(
        userMapper,
        demoDataSeeder,
        (AuthTokenService) null,
        clock,
        disabledRedis(),
        (StringRedisTemplate) null);
  }

  DemoAccountCleanupJob(
      UserMapper userMapper,
      DemoDataSeeder demoDataSeeder,
      Clock clock,
      RedisProperties redisProperties,
      StringRedisTemplate redisTemplate) {
    this(userMapper, demoDataSeeder, null, clock, redisProperties, redisTemplate);
  }

  DemoAccountCleanupJob(
      UserMapper userMapper,
      DemoDataSeeder demoDataSeeder,
      AuthTokenService authTokenService,
      Clock clock,
      RedisProperties redisProperties,
      StringRedisTemplate redisTemplate) {
    this.userMapper = userMapper;
    this.demoDataSeeder = demoDataSeeder;
    this.authTokenService = authTokenService;
    this.clock = clock;
    this.redisProperties = redisProperties;
    this.redisTemplate = redisTemplate;
  }

  @Scheduled(fixedDelayString = "${app.demo.cleanup-interval-ms:3600000}")
  public int cleanupExpiredDemoAccounts() {
    String lockKey = redisProperties.resolvedKeyPrefix() + ":lock:demo-cleanup";
    String lockValue = UUID.randomUUID().toString();
    boolean locked = acquireDistributedLock(lockKey, lockValue);
    if (!locked) {
      log.debug("Demo cleanup skipped because another instance holds lock {}", lockKey);
      return 0;
    }

    try {
      Instant now = clock.instant();
      int removed = 0;
      for (int batch = 0; batch < MAX_BATCHES_PER_RUN; batch++) {
        List<UserEntity> expired =
            userMapper.selectList(
                Wrappers.<UserEntity>lambdaQuery()
                    .eq(UserEntity::getDemo, true)
                    .isNotNull(UserEntity::getDemoExpiresAt)
                    .lt(UserEntity::getDemoExpiresAt, now)
                    .last("LIMIT " + BATCH_SIZE));
        if (expired == null || expired.isEmpty()) {
          break;
        }
        for (UserEntity user : expired) {
          if (authTokenService != null) {
            authTokenService.revokeAllForUser(user.getId());
          }
          demoDataSeeder.clearUserData(user.getId());
          userMapper.deleteById(user.getId());
          removed++;
        }
        if (expired.size() < BATCH_SIZE) {
          break;
        }
      }
      if (removed > 0) {
        log.info("Cleaned up {} expired demo account(s)", removed);
      }
      return removed;
    } finally {
      releaseDistributedLock(lockKey, lockValue);
    }
  }

  private boolean acquireDistributedLock(String lockKey, String lockValue) {
    if (!useRedis()) {
      return true;
    }
    try {
      return Boolean.TRUE.equals(
          redisTemplate.opsForValue().setIfAbsent(lockKey, lockValue, LOCK_TTL));
    } catch (RuntimeException ex) {
      log.warn("Redis lock unavailable for demo cleanup, proceeding locally: {}", ex.getMessage());
      return true;
    }
  }

  private void releaseDistributedLock(String lockKey, String lockValue) {
    if (!useRedis()) {
      return;
    }
    try {
      redisTemplate.execute(UNLOCK_SCRIPT, List.of(lockKey), lockValue);
    } catch (RuntimeException ex) {
      log.debug("Failed to release demo cleanup lock {}: {}", lockKey, ex.getMessage());
    }
  }

  private boolean useRedis() {
    return redisProperties != null && redisProperties.isEnabled() && redisTemplate != null;
  }

  private static RedisProperties disabledRedis() {
    RedisProperties props = new RedisProperties();
    props.setEnabled(false);
    return props;
  }
}
