package com.luminaquadrant.common.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.luminaquadrant.config.RedisProperties;
import java.time.Duration;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;
import tools.jackson.databind.ObjectMapper;

class IdempotencyServiceTest {

  private final IdempotencyService service;

  IdempotencyServiceTest() {
    RedisProperties props = new RedisProperties();
    props.setEnabled(false);
    this.service = new IdempotencyService(props, (StringRedisTemplate) null, new ObjectMapper());
  }

  record SampleResult(long id, String name) {}

  @Test
  void replaysCachedResultWithoutReExecutingAction() {
    AtomicInteger calls = new AtomicInteger();
    SampleResult first =
        service.execute(
            7L,
            "task:create",
            "key-abc-123",
            SampleResult.class,
            () -> new SampleResult(calls.incrementAndGet(), "测试任务"));
    SampleResult second =
        service.execute(
            7L,
            "task:create",
            "key-abc-123",
            SampleResult.class,
            () -> new SampleResult(calls.incrementAndGet(), "不会执行"));

    assertThat(calls.get()).isEqualTo(1);
    assertThat(second).isEqualTo(first);
  }

  @Test
  void releasesKeyWhenActionThrowsSoRetryCanSucceed() {
    AtomicInteger calls = new AtomicInteger();
    assertThatThrownBy(
            () ->
                service.execute(
                    7L,
                    "task:create",
                    "key-fail-1",
                    SampleResult.class,
                    () -> {
                      calls.incrementAndGet();
                      throw new IllegalStateException("boom");
                    }))
        .isInstanceOf(IllegalStateException.class);

    SampleResult retried =
        service.execute(
            7L,
            "task:create",
            "key-fail-1",
            SampleResult.class,
            () -> new SampleResult(calls.incrementAndGet(), "重试成功"));

    assertThat(calls.get()).isEqualTo(2);
    assertThat(retried.name()).isEqualTo("重试成功");
  }

  @Test
  @SuppressWarnings("unchecked")
  void neverReExecutesActionWhenRedisFailsAfterActionSucceeded() {
    StringRedisTemplate redisTemplate = mock(StringRedisTemplate.class);
    ValueOperations<String, String> valueOps = mock(ValueOperations.class);
    when(redisTemplate.opsForValue()).thenReturn(valueOps);
    when(valueOps.setIfAbsent(any(), eq("__PENDING__"), any(Duration.class))).thenReturn(true);
    doThrow(new RedisConnectionFailureException("redis jitter"))
        .when(valueOps)
        .set(any(), any(), any(Duration.class));

    RedisProperties props = new RedisProperties();
    props.setEnabled(true);
    IdempotencyService redisService =
        new IdempotencyService(props, redisTemplate, new ObjectMapper());

    AtomicInteger calls = new AtomicInteger();
    SampleResult result =
        redisService.execute(
            7L,
            "task:create",
            "key-jitter-1",
            SampleResult.class,
            () -> new SampleResult(calls.incrementAndGet(), "绝不二次执行"));

    assertThat(calls.get()).isEqualTo(1);
    assertThat(result.name()).isEqualTo("绝不二次执行");
    verify(redisTemplate).delete(any(String.class));
  }
}
