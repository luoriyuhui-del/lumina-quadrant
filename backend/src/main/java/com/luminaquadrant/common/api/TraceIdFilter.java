package com.luminaquadrant.common.api;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.UUID;
import org.slf4j.MDC;
import org.springframework.util.StringUtils;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * 全链路请求追踪过滤器：
 *
 * <p>优先透传上游安全格式的 {@code X-Trace-Id}，否则生成 12 位短链路 ID，写入 SLF4J MDC 与响应头 {@code
 * X-Trace-Id}，并在请求结束时严格清理 MDC 防止线程复用污染。
 */
public class TraceIdFilter extends OncePerRequestFilter {

  public static final String HEADER_NAME = "X-Trace-Id";
  public static final String MDC_KEY = "traceId";
  private static final String SAFE_TRACE_PATTERN = "^[A-Za-z0-9._-]{4,64}$";

  @Override
  protected boolean shouldNotFilterAsyncDispatch() {
    return false;
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
      throws ServletException, IOException {
    String incoming = request.getHeader(HEADER_NAME);
    String traceId =
        StringUtils.hasText(incoming) && incoming.trim().matches(SAFE_TRACE_PATTERN)
            ? incoming.trim()
            : generateTraceId();
    MDC.put(MDC_KEY, traceId);
    response.setHeader(HEADER_NAME, traceId);
    try {
      filterChain.doFilter(request, response);
    } finally {
      MDC.remove(MDC_KEY);
    }
  }

  public static String currentTraceId() {
    String existing = MDC.get(MDC_KEY);
    return StringUtils.hasText(existing) ? existing : generateTraceId();
  }

  private static String generateTraceId() {
    return UUID.randomUUID().toString().replace("-", "").substring(0, 12);
  }
}
