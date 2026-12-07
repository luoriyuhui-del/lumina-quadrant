package com.luminaquadrant.ai;

import com.luminaquadrant.ai.dto.AiStatusResponse;
import com.luminaquadrant.ai.dto.CaptureParseRequest;
import com.luminaquadrant.ai.dto.CaptureParseResponse;
import com.luminaquadrant.ai.dto.MorningBriefingRequest;
import com.luminaquadrant.ai.dto.MorningBriefingResponse;
import com.luminaquadrant.ai.dto.ReviewDraftRequest;
import com.luminaquadrant.ai.dto.UnstuckRequest;
import com.luminaquadrant.ai.dto.UnstuckResponse;
import com.luminaquadrant.ai.dto.VoiceTranscribeResponse;
import com.luminaquadrant.auth.OwnerPrincipal;
import com.luminaquadrant.common.api.ApiException;
import jakarta.validation.Valid;
import java.io.IOException;
import java.time.LocalDate;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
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

  @GetMapping("/morning-briefing")
  public ResponseEntity<MorningBriefingResponse> getMorningBriefing(
      @AuthenticationPrincipal OwnerPrincipal principal,
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE)
          LocalDate date) {
    return ResponseEntity.ok(orchestrator.getMorningBriefing(principal.getId(), date));
  }

  @PostMapping("/morning-briefing")
  public ResponseEntity<MorningBriefingResponse> generateMorningBriefing(
      @AuthenticationPrincipal OwnerPrincipal principal,
      @RequestBody(required = false) MorningBriefingRequest request) {
    LocalDate date = request == null ? null : request.date();
    boolean forceRefresh = request != null && Boolean.TRUE.equals(request.forceRefresh());
    return ResponseEntity.ok(
        orchestrator.generateMorningBriefing(
            principal.getId(), principal.isDemo(), date, forceRefresh));
  }

  @PostMapping(value = "/transcribe", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  public ResponseEntity<VoiceTranscribeResponse> transcribe(
      @AuthenticationPrincipal OwnerPrincipal principal,
      @RequestParam("audio") MultipartFile audio) {
    byte[] bytes;
    try {
      bytes = audio == null ? null : audio.getBytes();
    } catch (IOException error) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "VOICE_READ_ERROR", "无法读取上传的语音文件");
    }
    return ResponseEntity.ok(
        orchestrator.transcribeVoice(
            principal.getId(),
            principal.isDemo(),
            bytes,
            audio == null ? null : audio.getOriginalFilename(),
            audio == null ? null : audio.getContentType()));
  }
}
