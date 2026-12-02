package com.luminaquadrant.ai;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import org.springframework.stereotype.Component;

/** 轻量级上游 LLM 熔断器：连续失败达到阈值后短时进入 OPEN 状态快速降级， 避免上游大模型服务抖动时拖垮连接池或让用户白白等待 45s 超时。 */
@Component
public class AiCircuitBreaker {

  public enum State {
    CLOSED,
    OPEN,
    HALF_OPEN
  }

  private static final int FAILURE_THRESHOLD = 5;
  private static final Duration OPEN_DURATION = Duration.ofSeconds(30);

  private final Clock clock;
  private final AtomicInteger consecutiveFailures = new AtomicInteger(0);
  private final AtomicReference<Instant> openUntil = new AtomicReference<>(null);

  public AiCircuitBreaker(Clock clock) {
    this.clock = clock;
  }

  public boolean allowLiveCall() {
    Instant until = openUntil.get();
    if (until == null) {
      return true;
    }
    return !clock.instant().isBefore(until);
  }

  public void recordSuccess() {
    consecutiveFailures.set(0);
    openUntil.set(null);
  }

  public void recordFailure() {
    if (consecutiveFailures.incrementAndGet() >= FAILURE_THRESHOLD) {
      openUntil.set(clock.instant().plus(OPEN_DURATION));
    }
  }

  public State state() {
    Instant until = openUntil.get();
    if (until == null) {
      return State.CLOSED;
    }
    return clock.instant().isBefore(until) ? State.OPEN : State.HALF_OPEN;
  }
}
