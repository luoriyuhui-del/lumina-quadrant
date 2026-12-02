package com.luminaquadrant.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.luminaquadrant.common.api.ApiException;
import com.luminaquadrant.config.RedisProperties;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.http.HttpStatus;

class AiRateLimiterRedisTest {

  private static final Clock FIXED_CLOCK =
      Clock.fixed(Instant.parse("2026-12-02T12:00:00Z"), ZoneOffset.UTC);

  @Test
  @SuppressWarnings("unchecked")
  void usesAtomicRedisLuaScriptForAcquireAndRemaining() {
    StringRedisTemplate redisTemplate = mock(StringRedisTemplate.class);
    AiProperties aiProps = new AiProperties(true, null, null, null, 30, 2, true);
    RedisProperties redisProps = new RedisProperties();
    redisProps.setEnabled(true);

    when(redisTemplate.execute(any(RedisScript.class), anyList(), any(), any(), any(), any()))
        .thenReturn(1L, 0L);
    when(redisTemplate.execute(any(RedisScript.class), anyList(), any())).thenReturn(1L);

    AiRateLimiter limiter = new AiRateLimiter(aiProps, FIXED_CLOCK, redisProps, redisTemplate);

    limiter.checkAndAcquire(7L);
    assertThat(limiter.remaining(7L)).isEqualTo(1);
    assertThatThrownBy(() -> limiter.checkAndAcquire(7L))
        .isInstanceOf(ApiException.class)
        .satisfies(
            ex -> {
              ApiException apiEx = (ApiException) ex;
              assertThat(apiEx.getStatus()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
              assertThat(apiEx.getCode()).isEqualTo("AI_RATE_LIMITED");
            });
  }

  @Test
  @SuppressWarnings("unchecked")
  void fallsBackToInMemorySlidingWindowWhenRedisThrows() {
    StringRedisTemplate redisTemplate = mock(StringRedisTemplate.class);
    when(redisTemplate.execute(any(RedisScript.class), anyList(), any(Object[].class)))
        .thenThrow(new RedisConnectionFailureException("timeout"));

    AiProperties aiProps = new AiProperties(true, null, null, null, 30, 2, true);
    RedisProperties redisProps = new RedisProperties();
    redisProps.setEnabled(true);

    AiRateLimiter limiter = new AiRateLimiter(aiProps, FIXED_CLOCK, redisProps, redisTemplate);

    limiter.checkAndAcquire(8L);
    limiter.checkAndAcquire(8L);
    assertThat(limiter.remaining(8L)).isZero();
    assertThatThrownBy(() -> limiter.checkAndAcquire(8L))
        .isInstanceOf(ApiException.class)
        .satisfies(
            ex ->
                assertThat(((ApiException) ex).getStatus())
                    .isEqualTo(HttpStatus.TOO_MANY_REQUESTS));
  }
}
