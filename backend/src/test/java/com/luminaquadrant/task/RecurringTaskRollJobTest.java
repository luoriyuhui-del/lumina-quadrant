package com.luminaquadrant.task;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.luminaquadrant.config.RedisProperties;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import org.springframework.data.redis.core.script.DefaultRedisScript;

class RecurringTaskRollJobTest {

  @Test
  @SuppressWarnings("unchecked")
  void rollsUsersInCursorBatchesAndRenewsAndReleasesRedisLock() {
    TaskMapper taskMapper = mock(TaskMapper.class);
    TaskService taskService = mock(TaskService.class);
    StringRedisTemplate redisTemplate = mock(StringRedisTemplate.class);
    ValueOperations<String, String> valueOps = mock(ValueOperations.class);
    when(redisTemplate.opsForValue()).thenReturn(valueOps);
    when(valueOps.setIfAbsent(eq("lumina:lock:recurring-roll"), anyString(), any(Duration.class)))
        .thenReturn(true);

    List<Long> firstBatch = new ArrayList<>();
    for (long id = 1; id <= 100; id++) {
      firstBatch.add(id);
    }
    List<Long> secondBatch = List.of(101L, 102L);
    when(taskMapper.selectDistinctRecurringUserIdsAfter(0L, 100)).thenReturn(firstBatch);
    when(taskMapper.selectDistinctRecurringUserIdsAfter(100L, 100)).thenReturn(secondBatch);
    when(taskService.rollRecurringTasksForUser(any())).thenReturn(1);

    RedisProperties props = new RedisProperties();
    props.setEnabled(true);
    props.setKeyPrefix("lumina");

    RecurringTaskRollJob job =
        new RecurringTaskRollJob(taskMapper, taskService, props, redisTemplate);
    int spawned = job.rollAllUsers();

    assertThat(spawned).isEqualTo(102);
    verify(taskMapper).selectDistinctRecurringUserIdsAfter(0L, 100);
    verify(taskMapper).selectDistinctRecurringUserIdsAfter(100L, 100);
    // 第 2 批执行前续期 1 次（带 300000ms TTL）+ finally 释放 1 次
    verify(redisTemplate, times(1))
        .execute(
            any(DefaultRedisScript.class),
            eq(List.of("lumina:lock:recurring-roll")),
            anyString(),
            eq("300000"));
    verify(redisTemplate, times(1))
        .execute(
            any(DefaultRedisScript.class), eq(List.of("lumina:lock:recurring-roll")), anyString());
  }
}
