package com.luminaquadrant.common.api;

import jakarta.validation.ConstraintViolationException;
import java.util.LinkedHashMap;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.validation.BindException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

@RestControllerAdvice
public class GlobalExceptionHandler {

  private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

  @ExceptionHandler(Exception.class)
  public ResponseEntity<ApiError> handle(Exception exception) {
    if (exception instanceof ApiException apiException) {
      return response(
          apiException.getStatus(),
          apiException.getCode(),
          apiException.getMessage(),
          apiException.getDetails());
    }
    if (exception instanceof BadCredentialsException) {
      return response(HttpStatus.UNAUTHORIZED, "INVALID_CREDENTIALS", "用户名或密码错误", null);
    }
    if (exception instanceof AccessDeniedException) {
      return response(HttpStatus.FORBIDDEN, "FORBIDDEN", "没有执行此操作的权限", null);
    }
    if (exception instanceof NoResourceFoundException) {
      return response(HttpStatus.NOT_FOUND, "NOT_FOUND", "请求的资源不存在", null);
    }
    if (exception instanceof BindException bindException) {
      Map<String, String> fields = new LinkedHashMap<>();
      bindException
          .getFieldErrors()
          .forEach(error -> fields.putIfAbsent(error.getField(), error.getDefaultMessage()));
      return response(HttpStatus.BAD_REQUEST, "VALIDATION_FAILED", "请求参数校验失败", fields);
    }
    if (exception instanceof ConstraintViolationException
        || exception instanceof HttpMessageNotReadableException
        || exception instanceof MissingServletRequestParameterException
        || exception instanceof MethodArgumentTypeMismatchException) {
      return response(HttpStatus.BAD_REQUEST, "INVALID_REQUEST", "请求格式或参数不正确", null);
    }

    log.error("Unhandled request exception", exception);
    return response(HttpStatus.INTERNAL_SERVER_ERROR, "INTERNAL_ERROR", "服务器处理请求时发生错误", null);
  }

  private ResponseEntity<ApiError> response(
      HttpStatus status, String code, String message, Object details) {
    return ResponseEntity.status(status).body(new ApiError(code, message, details));
  }
}
