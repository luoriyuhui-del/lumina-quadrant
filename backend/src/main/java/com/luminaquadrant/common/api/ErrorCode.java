package com.luminaquadrant.common.api;

import org.springframework.http.HttpStatus;

/**
 * 后端统一数字响应码枚举：集中收口 (code, httpStatus, defaultMessage)， 遵循标准 HTTP 语义数字码（200 / 400 / 401 / 403 / 404
 * / 405 / 409 / 413 / 415 / 429 / 500）。
 */
public enum ErrorCode {
  OK(200, HttpStatus.OK, "ok"),

  // 400 请求与参数校验
  VALIDATION_FAILED(400, HttpStatus.BAD_REQUEST, "请求参数校验失败"),
  INVALID_REQUEST(400, HttpStatus.BAD_REQUEST, "请求格式或参数不正确"),
  INVALID_TREND_DAYS(400, HttpStatus.BAD_REQUEST, "趋势统计天数参数不合法"),

  // 401 认证
  UNAUTHORIZED(401, HttpStatus.UNAUTHORIZED, "请先登录"),
  INVALID_CREDENTIALS(401, HttpStatus.UNAUTHORIZED, "用户名或密码错误"),

  // 403 权限与安全拦截
  FORBIDDEN(403, HttpStatus.FORBIDDEN, "没有执行此操作的权限"),
  CSRF_ORIGIN_MISMATCH(403, HttpStatus.FORBIDDEN, "跨站写请求已被拒绝"),

  // 404 / 405
  NOT_FOUND(404, HttpStatus.NOT_FOUND, "请求的资源不存在"),
  TASK_NOT_FOUND(404, HttpStatus.NOT_FOUND, "任务不存在"),
  METHOD_NOT_ALLOWED(405, HttpStatus.METHOD_NOT_ALLOWED, "不支持的请求方式"),

  // 409 状态冲突 / 幂等 / 唯一键冲突
  CONFLICT(409, HttpStatus.CONFLICT, "数据状态冲突，请刷新后重试"),
  USERNAME_TAKEN(409, HttpStatus.CONFLICT, "该用户名已被注册"),
  INVALID_TASK_STATE(409, HttpStatus.CONFLICT, "当前任务状态不允许此操作"),
  DUPLICATE_SUBMIT(409, HttpStatus.CONFLICT, "请求正在处理中，请勿重复提交"),

  // 413 / 415
  PAYLOAD_TOO_LARGE(413, HttpStatus.CONTENT_TOO_LARGE, "上传内容超过大小限制"),
  UNSUPPORTED_MEDIA_TYPE(415, HttpStatus.UNSUPPORTED_MEDIA_TYPE, "不支持的请求内容类型"),

  // 429 限流
  RATE_LIMITED(429, HttpStatus.TOO_MANY_REQUESTS, "请求过于频繁，请稍后再试"),
  AI_RATE_LIMITED(429, HttpStatus.TOO_MANY_REQUESTS, "AI 调用配额已达上限，请稍后再试"),

  // 5xx 服务端异常
  INTERNAL_ERROR(500, HttpStatus.INTERNAL_SERVER_ERROR, "服务器处理请求时发生错误"),
  SERVICE_UNAVAILABLE(503, HttpStatus.SERVICE_UNAVAILABLE, "服务暂不可用，请稍后重试");

  private final int code;
  private final HttpStatus status;
  private final String defaultMessage;

  ErrorCode(int code, HttpStatus status, String defaultMessage) {
    this.code = code;
    this.status = status;
    this.defaultMessage = defaultMessage;
  }

  public int code() {
    return code;
  }

  public HttpStatus status() {
    return status;
  }

  public String defaultMessage() {
    return defaultMessage;
  }
}
