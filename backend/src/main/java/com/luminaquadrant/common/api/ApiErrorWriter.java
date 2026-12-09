package com.luminaquadrant.common.api;

import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;

/** Filter 层统一异常响应输出器：与 {@link GlobalExceptionHandler} 100% 共用 {@link ApiResponse} 标准信封格式。 */
@Component
public class ApiErrorWriter {

  private final ObjectMapper objectMapper;

  public ApiErrorWriter(ObjectMapper objectMapper) {
    this.objectMapper = objectMapper;
  }

  public void write(HttpServletResponse response, ErrorCode errorCode) throws IOException {
    write(response, errorCode.status().value(), errorCode.code(), errorCode.defaultMessage());
  }

  public void write(HttpServletResponse response, int status, int code, String message)
      throws IOException {
    response.setStatus(status);
    response.setContentType(MediaType.APPLICATION_JSON_VALUE);
    response.setCharacterEncoding("UTF-8");
    ApiResponse<Void> payload = ApiResponse.error(code, message, null);
    if (!response.containsHeader(TraceIdFilter.HEADER_NAME) && payload.traceId() != null) {
      response.setHeader(TraceIdFilter.HEADER_NAME, payload.traceId());
    }
    objectMapper.writeValue(response.getWriter(), payload);
  }
}
