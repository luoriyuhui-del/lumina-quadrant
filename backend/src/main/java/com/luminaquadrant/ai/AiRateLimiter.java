package com.luminaquadrant.ai;

import com.luminaquadrant.common.api.ApiException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

@Component
public class AiRateLimiter {

  private static final Duration WINDOW = Duration.ofHours(1);

  private final AiProperties properties;
  private final Clock clock;
  private final ConcurrentHashMap<Long, Deque<Instant>> buckets = new ConcurrentHashMap<>();

  public AiRateLimiter(AiProperties properties, Clock clock) {
    this.properties = properties;
    this.clock = clock;
  }

  public void checkAndAcquire(Long userId) {
    int limit = properties.resolvedRateLimitPerHour();
    Instant now = clock.instant();
    Instant cutoff = now.minus(WINDOW);
    Deque<Instant> deque = buckets.computeIfAbsent(userId, key -> new ArrayDeque<>());
    synchronized (deque) {
      prune(deque, cutoff);
      if (deque.size() >= limit) {
        throw new ApiException(
            HttpStatus.TOO_MANY_REQUESTS,
            "AI_RATE_LIMITED",
            "本小时 AI 调用次数已达上限（" + limit + " 次），请稍后再试");
      }
      deque.addLast(now);
    }
  }

  public int remaining(Long userId) {
    int limit = properties.resolvedRateLimitPerHour();
    Deque<Instant> deque = buckets.get(userId);
    if (deque == null) {
      return limit;
    }
    Instant cutoff = clock.instant().minus(WINDOW);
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
}
