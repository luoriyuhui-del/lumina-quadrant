package com.luminaquadrant.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.luminaquadrant.config.RedisProperties;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;

class AuthTokenServiceRedisTest {

  private static final Clock FIXED_CLOCK =
      Clock.fixed(Instant.parse("2026-12-02T12:00:00Z"), ZoneOffset.UTC);

  @Test
  @SuppressWarnings("unchecked")
  void issuesResolvesAndRevokesTokenInRedisWhenEnabled() {
    StringRedisTemplate redisTemplate = mock(StringRedisTemplate.class);
    ValueOperations<String, String> valueOps = mock(ValueOperations.class);
    when(redisTemplate.opsForValue()).thenReturn(valueOps);

    RedisProperties props = new RedisProperties();
    props.setEnabled(true);
    props.setKeyPrefix("lumina");

    AuthTokenService service = new AuthTokenService(FIXED_CLOCK, props, redisTemplate);
    String token = service.issue(42L);
    String expectedKey = "lumina:auth:token:" + token;

    verify(valueOps).set(eq(expectedKey), eq("42"), eq(Duration.ofDays(7)));

    when(valueOps.get(expectedKey)).thenReturn("42");
    assertThat(service.resolveUserId(token)).isEqualTo(42L);

    service.revoke(token);
    verify(redisTemplate).delete(expectedKey);
  }

  @Test
  @SuppressWarnings("unchecked")
  void issuesAndResolvesZeroDbPrincipalSnapshotInRedis() {
    StringRedisTemplate redisTemplate = mock(StringRedisTemplate.class);
    ValueOperations<String, String> valueOps = mock(ValueOperations.class);
    when(redisTemplate.opsForValue()).thenReturn(valueOps);

    RedisProperties props = new RedisProperties();
    props.setEnabled(true);
    props.setKeyPrefix("lumina");

    AuthTokenService service = new AuthTokenService(FIXED_CLOCK, props, redisTemplate);
    OwnerPrincipal principal = new OwnerPrincipal(88L, "demo_01", "体验访客", "", true);
    String token = service.issue(principal);
    String expectedKey = "lumina:auth:token:" + token;

    when(valueOps.get(expectedKey))
        .thenReturn(
            "{\"userId\":88,\"username\":\"demo_01\",\"displayName\":\"体验访客\",\"demo\":true}");

    OwnerPrincipal resolved = service.resolvePrincipal(token);
    assertThat(resolved).isNotNull();
    assertThat(resolved.getId()).isEqualTo(88L);
    assertThat(resolved.getUsername()).isEqualTo("demo_01");
    assertThat(resolved.isDemo()).isTrue();
  }

  @Test
  @SuppressWarnings("unchecked")
  void gracefullyFallsBackToMemoryWhenRedisIsUnavailable() {
    StringRedisTemplate redisTemplate = mock(StringRedisTemplate.class);
    ValueOperations<String, String> valueOps = mock(ValueOperations.class);
    when(redisTemplate.opsForValue()).thenReturn(valueOps);
    doThrow(new RedisConnectionFailureException("connection refused"))
        .when(valueOps)
        .set(any(), any(), any(Duration.class));
    when(valueOps.get(any())).thenThrow(new RedisConnectionFailureException("connection refused"));

    RedisProperties props = new RedisProperties();
    props.setEnabled(true);

    AuthTokenService service = new AuthTokenService(FIXED_CLOCK, props, redisTemplate);
    String token = service.issue(99L);

    assertThat(service.resolveUserId(token)).isEqualTo(99L);

    service.revoke(token);
    assertThat(service.resolveUserId(token)).isNull();
  }

  @Test
  @SuppressWarnings("unchecked")
  void capsDemoTokenTtlAt24HoursRejectsExpiredDemoAndRevokesAllForUser() {
    StringRedisTemplate redisTemplate = mock(StringRedisTemplate.class);
    ValueOperations<String, String> valueOps = mock(ValueOperations.class);
    when(redisTemplate.opsForValue()).thenReturn(valueOps);

    RedisProperties props = new RedisProperties();
    props.setEnabled(true);
    props.setKeyPrefix("lumina");

    AuthTokenService service = new AuthTokenService(FIXED_CLOCK, props, redisTemplate);
    Instant expiresIn12h = FIXED_CLOCK.instant().plus(Duration.ofHours(12));
    OwnerPrincipal demo = new OwnerPrincipal(88L, "demo_02", "体验访客", "", true, expiresIn12h);
    String token = service.issue(demo);
    verify(valueOps).set(eq("lumina:auth:token:" + token), any(), eq(Duration.ofHours(12)));

    // 已过期的 Demo 快照在解析时立刻被拒绝并主动吊销
    when(valueOps.get("lumina:auth:token:expired-demo"))
        .thenReturn(
            "{\"userId\":88,\"username\":\"demo_02\",\"displayName\":\"体验访客\",\"demo\":true,\"demoExpiresAt\":\"2026-12-02T11:59:59Z\"}");
    assertThat(service.resolvePrincipal("expired-demo")).isNull();
    verify(redisTemplate).delete("lumina:auth:token:expired-demo");

    // 内存兜底按用户批量吊销
    AuthTokenService localService = new AuthTokenService(FIXED_CLOCK);
    String t1 = localService.issue(demo);
    String t2 = localService.issue(demo);
    assertThat(localService.resolvePrincipal(t1)).isNotNull();
    localService.revokeAllForUser(88L);
    assertThat(localService.resolvePrincipal(t1)).isNull();
    assertThat(localService.resolvePrincipal(t2)).isNull();
  }
}
