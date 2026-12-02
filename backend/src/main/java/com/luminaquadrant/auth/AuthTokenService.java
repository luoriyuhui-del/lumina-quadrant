package com.luminaquadrant.auth;

import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

/** 面向微信小程序等无 Cookie 客户端的轻量 Bearer Token 服务，与 Web 端 Session Cookie 并行互不干扰。 */
@Service
public class AuthTokenService {

  private static final Duration TOKEN_TTL = Duration.ofDays(7);
  private static final SecureRandom RANDOM = new SecureRandom();

  private final Clock clock;
  private final ConcurrentHashMap<String, TokenEntry> store = new ConcurrentHashMap<>();

  public AuthTokenService(Clock clock) {
    this.clock = clock;
  }

  public String issue(Long userId) {
    byte[] bytes = new byte[32];
    RANDOM.nextBytes(bytes);
    String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    store.put(token, new TokenEntry(userId, clock.instant().plus(TOKEN_TTL)));
    return token;
  }

  public Long resolveUserId(String token) {
    if (!StringUtils.hasText(token)) {
      return null;
    }
    TokenEntry entry = store.get(token.trim());
    if (entry == null) {
      return null;
    }
    if (entry.expiresAt().isBefore(clock.instant())) {
      store.remove(token.trim());
      return null;
    }
    return entry.userId();
  }

  public void revoke(String token) {
    if (StringUtils.hasText(token)) {
      store.remove(token.trim());
    }
  }

  @Scheduled(fixedDelay = 3_600_000L)
  public void evictExpired() {
    Instant now = clock.instant();
    store.entrySet().removeIf(entry -> entry.getValue().expiresAt().isBefore(now));
  }

  private record TokenEntry(Long userId, Instant expiresAt) {}
}
