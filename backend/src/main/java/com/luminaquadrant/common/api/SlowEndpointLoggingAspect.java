package com.luminaquadrant.common.api;

import org.aspectj.lang.ProceedingJoinPoint;
import org.aspectj.lang.annotation.Around;
import org.aspectj.lang.annotation.Aspect;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;

/**
 * 控制器慢请求监控切面：
 *
 * <p>替代原反模式 {@code ControllerExceptionAspect}（不再吞异常强转响应类型，避免 SSE 场景 ClassCastException）；仅负责记录超过
 * 500ms 的慢接口告警与异常耗时，所有异常均正常向上抛出交由 {@link GlobalExceptionHandler} 统一转换为标准 {@link ApiResponse}。
 */
@Aspect
@Component
public class SlowEndpointLoggingAspect {

  private static final Logger log = LoggerFactory.getLogger(SlowEndpointLoggingAspect.class);
  private static final long SLOW_THRESHOLD_MS = 500L;

  @Around("within(@org.springframework.web.bind.annotation.RestController *)")
  public Object monitorExecutionTime(ProceedingJoinPoint joinPoint) throws Throwable {
    long startNanos = System.nanoTime();
    try {
      Object result = joinPoint.proceed();
      long elapsedMs = (System.nanoTime() - startNanos) / 1_000_000L;
      if (elapsedMs >= SLOW_THRESHOLD_MS) {
        log.warn(
            "Slow endpoint detected: {} took {}ms (traceId={})",
            joinPoint.getSignature().toShortString(),
            elapsedMs,
            TraceIdFilter.currentTraceId());
      }
      return result;
    } catch (Throwable ex) {
      long elapsedMs = (System.nanoTime() - startNanos) / 1_000_000L;
      log.debug(
          "Endpoint {} failed after {}ms with {} (traceId={})",
          joinPoint.getSignature().toShortString(),
          elapsedMs,
          ex.getClass().getSimpleName(),
          TraceIdFilter.currentTraceId());
      throw ex;
    }
  }
}
