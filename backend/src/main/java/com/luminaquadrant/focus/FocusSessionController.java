package com.luminaquadrant.focus;

import com.luminaquadrant.auth.OwnerPrincipal;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/focus-sessions")
public class FocusSessionController {

  private final FocusSessionService focusSessionService;

  public FocusSessionController(FocusSessionService focusSessionService) {
    this.focusSessionService = focusSessionService;
  }

  @PostMapping
  public ResponseEntity<FocusSessionResponse> record(
      @AuthenticationPrincipal OwnerPrincipal principal,
      @Valid @RequestBody CreateFocusSessionRequest request) {
    return ResponseEntity.status(HttpStatus.CREATED)
        .body(focusSessionService.record(principal.getId(), request));
  }

  @GetMapping("/summary")
  public ResponseEntity<FocusSummaryResponse> summary(
      @AuthenticationPrincipal OwnerPrincipal principal,
      @RequestParam(defaultValue = "7") int days) {
    return ResponseEntity.ok(focusSessionService.summary(principal.getId(), days));
  }
}
