package com.luminaquadrant.focus;

import com.luminaquadrant.auth.OwnerPrincipal;
import com.luminaquadrant.common.api.IdempotencyService;
import jakarta.validation.Valid;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/focus-sessions")
public class FocusSessionController {

  private final FocusSessionService focusSessionService;
  private final IdempotencyService idempotencyService;

  @Autowired
  public FocusSessionController(
      FocusSessionService focusSessionService,
      ObjectProvider<IdempotencyService> idempotencyServiceProvider) {
    this(focusSessionService, idempotencyServiceProvider.getIfAvailable());
  }

  public FocusSessionController(FocusSessionService focusSessionService) {
    this(focusSessionService, (IdempotencyService) null);
  }

  FocusSessionController(
      FocusSessionService focusSessionService, IdempotencyService idempotencyService) {
    this.focusSessionService = focusSessionService;
    this.idempotencyService = idempotencyService;
  }

  @PostMapping
  public ResponseEntity<FocusSessionResponse> record(
      @AuthenticationPrincipal OwnerPrincipal principal,
      @RequestHeader(value = IdempotencyService.HEADER_NAME, required = false)
          String idempotencyKey,
      @Valid @RequestBody CreateFocusSessionRequest request) {
    FocusSessionResponse recorded =
        idempotencyService == null
            ? focusSessionService.record(principal.getId(), request)
            : idempotencyService.execute(
                principal.getId(),
                "focus:record",
                idempotencyKey,
                FocusSessionResponse.class,
                () -> focusSessionService.record(principal.getId(), request));
    return ResponseEntity.status(HttpStatus.CREATED).body(recorded);
  }

  @GetMapping("/summary")
  public ResponseEntity<FocusSummaryResponse> summary(
      @AuthenticationPrincipal OwnerPrincipal principal,
      @RequestParam(defaultValue = "7") int days) {
    return ResponseEntity.ok(focusSessionService.summary(principal.getId(), days));
  }
}
