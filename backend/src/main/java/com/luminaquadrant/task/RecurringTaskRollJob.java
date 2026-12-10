package com.luminaquadrant.task;

import com.luminaquadrant.config.RedisProperties;
import java.time.Duration;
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
 * 每日重复任务滚动调度器：
 *
 * <p>配合登录/Demo 初始化触发与显式 {@code POST /api/tasks/recurring/roll}，将重复任务补生成彻底从 GET 读接口中剥离，保持 HTTP
 * 读操作零副作用。多实例通过 Redis 分布式锁防重。
 */
@Component
public class RecurringTaskRollJob {

  private static final Logger log = LoggerFactory.getLogger(RecurringTaskRollJob.class);
  private static final Duration LOCK_TTL = Duration.ofMinutes(5);
  private static final int USER_BATCH_SIZE = 100;
  private static final DefaultRedisScript<Long> RENEW_LOCK_SCRIPT =
      new DefaultRedisScript<>(
          """
          if redis.call('GET', KEYS[1]) == ARGV[1] then
            return redis.call('PEXPIRE', KEYS[1], tonumber(ARGV[2]))
          end
          return 0
          """,
          Long.class);
  private static final DefaultRedisScript<Long> UNLOCK_SCRIPT =
      new DefaultRedisScript<>(
          """
          if redis.call('GET', KEYS[1]) == ARGV[1] then
            return redis.call('DEL', KEYS[1])
          end
          return 0
          """,
          Long.class);

  private final TaskMapper taskMapper;
  private final TaskService taskService;
  private final RedisProperties redisProperties;
  private final StringRedisTemplate redisTemplate;

  @Autowired
  public RecurringTaskRollJob(
      TaskMapper taskMapper,
      TaskService taskService,
      RedisProperties redisProperties,
      ObjectProvider<StringRedisTemplate> redisTemplateProvider) {
    this(taskMapper, taskService, redisProperties, redisTemplateProvider.getIfAvailable());
  }

  RecurringTaskRollJob(
      TaskMapper taskMapper,
      TaskService taskService,
      RedisProperties redisProperties,
      StringRedisTemplate redisTemplate) {
    this.taskMapper = taskMapper;
    this.taskService = taskService;
    this.redisProperties = redisProperties;
    this.redisTemplate = redisTemplate;
  }

  @Scheduled(cron = "${app.recurring.roll-cron:0 2 0 * * *}", zone = "Asia/Shanghai")
  public int rollAllUsers() {
    String lockKey = redisProperties.resolvedKeyPrefix() + ":lock:recurring-roll";
    String lockValue = UUID.randomUUID().toString();
    if (!acquireLock(lockKey, lockValue)) {
      log.debug("Recurring roll job skipped because another instance holds lock {}", lockKey);
      return 0;
    }
    try {
      long lastUserId = 0L;
      int totalUsers = 0;
      int totalSpawned = 0;
      while (true) {
        List<Long> userIds =
            taskMapper.selectDistinctRecurringUserIdsAfter(lastUserId, USER_BATCH_SIZE);
        if (userIds == null || userIds.isEmpty()) {
          break;
        }
        if (totalUsers > 0 && !renewLock(lockKey, lockValue)) {
          log.warn(
              "Lost distributed lock {} during recurring roll, aborting remaining batches",
              lockKey);
          break;
        }
        long batchMaxId = lastUserId;
        for (Long userId : userIds) {
          if (userId == null || userId <= 0) {
            continue;
          }
          if (userId > batchMaxId) {
            batchMaxId = userId;
          }
          try {
            totalSpawned += taskService.rollRecurringTasksForUser(userId);
          } catch (RuntimeException ex) {
            log.warn("Failed to roll recurring tasks for user {}: {}", userId, ex.getMessage());
          }
        }
        totalUsers += userIds.size();
        if (userIds.size() < USER_BATCH_SIZE || batchMaxId <= lastUserId) {
          break;
        }
        lastUserId = batchMaxId;
      }
      if (totalUsers == 0) {
        return 0;
      }
      if (totalSpawned > 0) {
        log.info(
            "Rolled {} recurring task instance(s) across {} user(s)", totalSpawned, totalUsers);
      }
      return totalSpawned;
    } finally {
      releaseLock(lockKey, lockValue);
    }
  }

  private boolean acquireLock(String lockKey, String lockValue) {
    if (!useRedis()) {
      return true;
    }
    try {
      return Boolean.TRUE.equals(
          redisTemplate.opsForValue().setIfAbsent(lockKey, lockValue, LOCK_TTL));
    } catch (RuntimeException ex) {
      log.warn(
          "Redis lock unavailable for recurring roll job, proceeding locally: {}", ex.getMessage());
      return true;
    }
  }

  private boolean renewLock(String lockKey, String lockValue) {
    if (!useRedis()) {
      return true;
    }
    try {
      Long renewed =
          redisTemplate.execute(
              RENEW_LOCK_SCRIPT, List.of(lockKey), lockValue, String.valueOf(LOCK_TTL.toMillis()));
      return Long.valueOf(1L).equals(renewed);
    } catch (RuntimeException ex) {
      log.warn("Failed to renew recurring roll lock {}, aborting: {}", lockKey, ex.getMessage());
      return false;
    }
  }

  private void releaseLock(String lockKey, String lockValue) {
    if (!useRedis()) {
      return;
    }
    try {
      redisTemplate.execute(UNLOCK_SCRIPT, List.of(lockKey), lockValue);
    } catch (RuntimeException ex) {
      log.debug("Failed to release recurring roll lock {}: {}", lockKey, ex.getMessage());
    }
  }

  private boolean useRedis() {
    return redisProperties != null && redisProperties.isEnabled() && redisTemplate != null;
  }
}
