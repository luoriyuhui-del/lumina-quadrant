package com.luminaquadrant.ai;

import com.luminaquadrant.ai.dto.AiStatusResponse;
import com.luminaquadrant.ai.dto.CaptureParseRequest;
import com.luminaquadrant.ai.dto.CaptureParseResponse;
import com.luminaquadrant.ai.dto.ReviewDraftRequest;
import com.luminaquadrant.ai.dto.UnstuckRequest;
import com.luminaquadrant.ai.dto.UnstuckResponse;
import com.luminaquadrant.auth.OwnerPrincipal;
import jakarta.validation.Valid;
import java.time.LocalDate;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
@RequestMapping("/api/ai")
public class AiController {

  private final AiOrchestrator orchestrator;

  public AiController(AiOrchestrator orchestrator) {
    this.orchestrator = orchestrator;
  }

  @GetMapping("/status")
  public ResponseEntity<AiStatusResponse> status(
      @AuthenticationPrincipal OwnerPrincipal principal) {
    return ResponseEntity.ok(orchestrator.status(principal.getId(), principal.isDemo()));
  }

  @PostMapping("/capture-parse")
  public ResponseEntity<CaptureParseResponse> captureParse(
      @AuthenticationPrincipal OwnerPrincipal principal,
      @Valid @RequestBody CaptureParseRequest request) {
    return ResponseEntity.ok(
        orchestrator.parseCapture(principal.getId(), principal.isDemo(), request));
  }

  @PostMapping("/tasks/{id}/unstuck")
  public ResponseEntity<UnstuckResponse> unstuck(
      @AuthenticationPrincipal OwnerPrincipal principal,
      @PathVariable Long id,
      @Valid @RequestBody(required = false) UnstuckRequest request) {
    return ResponseEntity.ok(
        orchestrator.unstuckTask(principal.getId(), principal.isDemo(), id, request));
  }

  @PostMapping(value = "/reviews/daily/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
  public SseEmitter streamDailyReview(
      @AuthenticationPrincipal OwnerPrincipal principal,
      @RequestBody(required = false) ReviewDraftRequest request) {
    LocalDate date = request == null ? null : request.date();
    return orchestrator.streamDailyReview(principal.getId(), principal.isDemo(), date);
  }

  @PostMapping(value = "/reviews/weekly/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
  public SseEmitter streamWeeklyReview(
      @AuthenticationPrincipal OwnerPrincipal principal,
      @RequestBody(required = false) ReviewDraftRequest request) {
    LocalDate date = request == null ? null : request.date();
    return orchestrator.streamWeeklyReview(principal.getId(), principal.isDemo(), date);
  }
}
