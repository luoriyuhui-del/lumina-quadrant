package com.luminaquadrant.common.api;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;

class GlobalExceptionHandlerTest {

  private final GlobalExceptionHandler handler = new GlobalExceptionHandler();

  @Test
  void mapsDomainAndFrameworkExceptionsToStandardApiResponse() {
    ResponseEntity<ApiResponse<Void>> methodNotAllowed =
        handler.handleMethodNotAllowed(new HttpRequestMethodNotSupportedException("TRACE"));
    assertThat(methodNotAllowed.getStatusCode()).isEqualTo(HttpStatus.METHOD_NOT_ALLOWED);
    assertThat(methodNotAllowed.getBody().code()).isEqualTo(405);
    assertThat(methodNotAllowed.getBody().traceId()).isNotBlank();

    ResponseEntity<ApiResponse<Void>> duplicate =
        handler.handleDuplicateKey(new DuplicateKeyException("dup"));
    assertThat(duplicate.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
    assertThat(duplicate.getBody().code()).isEqualTo(409);

    ResponseEntity<ApiResponse<Void>> integrity =
        handler.handleDataIntegrityViolation(
            new DataIntegrityViolationException("Data too long for column"));
    assertThat(integrity.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
    assertThat(integrity.getBody().code()).isEqualTo(400);

    ResponseEntity<ApiResponse<Void>> tooLarge =
        handler.handleMaxUploadSize(new MaxUploadSizeExceededException(3 * 1024 * 1024));
    assertThat(tooLarge.getStatusCode()).isEqualTo(ErrorCode.PAYLOAD_TOO_LARGE.status());
    assertThat(tooLarge.getBody().code()).isEqualTo(413);

    ResponseEntity<ApiResponse<Void>> unhandled =
        handler.handleUnhandled(new RuntimeException("unexpected"));
    assertThat(unhandled.getStatusCode()).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);
    assertThat(unhandled.getBody().code()).isEqualTo(500);
    assertThat(unhandled.getBody().timestamp()).isNotNull();
  }
}
