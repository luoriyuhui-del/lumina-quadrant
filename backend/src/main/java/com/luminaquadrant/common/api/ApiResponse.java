package com.luminaquadrant.common.api;

import java.time.Instant;

/**
 * 全站标准 REST 响应信封：所有普通 JSON 接口无论成功或失败均返回一致结构， 并附带 {@code timestamp} 与 {@code traceId} 便于前后端日志秒级联查。
 */
public record ApiResponse<T>(
    int code, String message, T data, Object details, Instant timestamp, String traceId) {

  public static <T> ApiResponse<T> ok(T data) {
    return new ApiResponse<>(
        ErrorCode.OK.code(),
        ErrorCode.OK.defaultMessage(),
        data,
        null,
        Instant.now(),
        TraceIdFilter.currentTraceId());
  }

  public static ApiResponse<Void> ok() {
    return ok(null);
  }

  public static ApiResponse<Void> error(int code, String message, Object details) {
    return new ApiResponse<>(
        code, message, null, details, Instant.now(), TraceIdFilter.currentTraceId());
  }

  public static ApiResponse<Void> error(ErrorCode errorCode, String message, Object details) {
    return error(errorCode.code(), message != null ? message : errorCode.defaultMessage(), details);
  }

  public static ApiResponse<Void> error(ErrorCode errorCode) {
    return error(errorCode, errorCode.defaultMessage(), null);
  }
}
