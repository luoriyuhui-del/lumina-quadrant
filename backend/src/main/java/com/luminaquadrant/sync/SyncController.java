package com.luminaquadrant.sync;

import com.luminaquadrant.auth.OwnerPrincipal;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

@RestController
@RequestMapping("/api/sync")
public class SyncController {

  private final SyncEventHub syncEventHub;

  public SyncController(SyncEventHub syncEventHub) {
    this.syncEventHub = syncEventHub;
  }

  @GetMapping(value = "/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
  public SseEmitter events(
      @AuthenticationPrincipal OwnerPrincipal principal,
      @RequestHeader(value = SyncClientContext.CLIENT_ID_HEADER, required = false)
          String headerClientId,
      @RequestParam(value = "clientId", required = false) String queryClientId) {
    String clientId = headerClientId != null ? headerClientId : queryClientId;
    return syncEventHub.subscribe(principal.getId(), clientId);
  }

  @GetMapping("/status")
  public ResponseEntity<SyncStatusResponse> status(
      @AuthenticationPrincipal OwnerPrincipal principal) {
    return ResponseEntity.ok(
        new SyncStatusResponse(
            syncEventHub.mode(), syncEventHub.activeConnections(principal.getId())));
  }
}
