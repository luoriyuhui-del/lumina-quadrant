package com.luminaquadrant.common.api;

import org.springframework.http.HttpStatus;

public class ApiException extends RuntimeException {

  private final HttpStatus status;
  private final int responseCode;
  private final String code;
  private final Object details;

  public ApiException(ErrorCode errorCode) {
    this(errorCode.status(), errorCode.code(), errorCode.name(), errorCode.defaultMessage(), null);
  }

  public ApiException(ErrorCode errorCode, String message) {
    this(
        errorCode.status(),
        errorCode.code(),
        errorCode.name(),
        message != null ? message : errorCode.defaultMessage(),
        null);
  }

  public ApiException(ErrorCode errorCode, String message, Object details) {
    this(
        errorCode.status(),
        errorCode.code(),
        errorCode.name(),
        message != null ? message : errorCode.defaultMessage(),
        details);
  }

  public ApiException(HttpStatus status, String code, String message) {
    this(status, status.value(), code, message, null);
  }

  public ApiException(HttpStatus status, String code, String message, Object details) {
    this(status, status.value(), code, message, details);
  }

  private ApiException(
      HttpStatus status, int responseCode, String code, String message, Object details) {
    super(message);
    this.status = status;
    this.responseCode = responseCode;
    this.code = code;
    this.details = details;
  }

  public HttpStatus getStatus() {
    return status;
  }

  public int getResponseCode() {
    return responseCode;
  }

  public String getCode() {
    return code;
  }

  public Object getDetails() {
    return details;
  }
}
