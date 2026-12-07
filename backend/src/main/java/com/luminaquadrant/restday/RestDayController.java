package com.luminaquadrant.restday;

import com.luminaquadrant.auth.OwnerPrincipal;
import jakarta.validation.Valid;
import java.time.LocalDate;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/rest-days")
public class RestDayController {

  private final RestDayService restDayService;

  public RestDayController(RestDayService restDayService) {
    this.restDayService = restDayService;
  }

  @GetMapping("/{date}")
  public ResponseEntity<RestDayResponse> get(
      @AuthenticationPrincipal OwnerPrincipal principal,
      @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
    return ResponseEntity.ok(restDayService.get(principal.getId(), date));
  }

  @PutMapping("/{date}")
  public ResponseEntity<RestDayResponse> enable(
      @AuthenticationPrincipal OwnerPrincipal principal,
      @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
      @Valid @RequestBody(required = false) UpsertRestDayRequest request) {
    String note = request == null ? null : request.note();
    return ResponseEntity.ok(restDayService.enable(principal.getId(), date, note));
  }

  @DeleteMapping("/{date}")
  public ResponseEntity<RestDayResponse> disable(
      @AuthenticationPrincipal OwnerPrincipal principal,
      @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
    return ResponseEntity.ok(restDayService.disable(principal.getId(), date));
  }
}
