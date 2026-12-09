package com.luminaquadrant.common.api;

import org.springframework.core.MethodParameter;
import org.springframework.core.io.Resource;
import org.springframework.http.MediaType;
import org.springframework.http.converter.HttpMessageConverter;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.http.server.ServletServerHttpResponse;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.servlet.mvc.method.annotation.ResponseBodyAdvice;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import org.springframework.web.servlet.mvc.method.annotation.StreamingResponseBody;

/**
 * 业务 REST 统一响应信封包装器：
 *
 * <p>仅作用于 {@code com.luminaquadrant} 包下的业务控制器，自动将成功返回值统一包装为 {@link ApiResponse}；自动放行 SSE
 * 流、二进制资源、204 No Content 与已包装的 {@link ApiResponse}。
 */
@RestControllerAdvice(basePackages = "com.luminaquadrant")
public class ApiResponseAdvice implements ResponseBodyAdvice<Object> {

  @Override
  public boolean supports(
      MethodParameter returnType, Class<? extends HttpMessageConverter<?>> converterType) {
    Class<?> rawType = returnType.getParameterType();
    if (ApiResponse.class.isAssignableFrom(rawType)
        || SseEmitter.class.isAssignableFrom(rawType)
        || StreamingResponseBody.class.isAssignableFrom(rawType)
        || Resource.class.isAssignableFrom(rawType)
        || byte[].class.equals(rawType)
        || String.class.equals(rawType)) {
      return false;
    }
    return true;
  }

  @Override
  public Object beforeBodyWrite(
      Object body,
      MethodParameter returnType,
      MediaType selectedContentType,
      Class<? extends HttpMessageConverter<?>> selectedConverterType,
      ServerHttpRequest request,
      ServerHttpResponse response) {
    if (body instanceof ApiResponse<?>) {
      return body;
    }
    if (selectedContentType != null
        && MediaType.TEXT_EVENT_STREAM.isCompatibleWith(selectedContentType)) {
      return body;
    }
    if (response instanceof ServletServerHttpResponse servletResponse) {
      int status = servletResponse.getServletResponse().getStatus();
      if (status == 204 || status >= 400) {
        return body;
      }
    }
    return ApiResponse.ok(body);
  }
}
