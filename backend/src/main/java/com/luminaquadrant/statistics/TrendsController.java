package com.luminaquadrant.statistics;

import com.luminaquadrant.auth.OwnerPrincipal;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/statistics")
public class TrendsController {

  private final TrendsService trendsService;

  public TrendsController(TrendsService trendsService) {
    this.trendsService = trendsService;
  }

  @GetMapping("/trends")
  public ResponseEntity<TrendsResponse> trends(
      @AuthenticationPrincipal OwnerPrincipal principal,
      @RequestParam(defaultValue = "7") int days) {
    return ResponseEntity.ok(trendsService.get(principal.getId(), days));
  }

  @GetMapping("/heatmap")
  public ResponseEntity<HeatmapResponse> heatmap(
      @AuthenticationPrincipal OwnerPrincipal principal,
      @RequestParam(defaultValue = "365") int days) {
    return ResponseEntity.ok(trendsService.heatmap(principal.getId(), days));
  }
}
