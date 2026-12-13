package com.luminaquadrant.review;

import com.luminaquadrant.auth.OwnerPrincipal;
import jakarta.validation.Valid;
import java.time.LocalDate;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/reviews/weekly")
public class WeeklyReviewController {

  private final WeeklyReviewService weeklyReviewService;

  public WeeklyReviewController(WeeklyReviewService weeklyReviewService) {
    this.weeklyReviewService = weeklyReviewService;
  }

  @GetMapping("/{weekStart}")
  public ResponseEntity<WeeklyReviewResponse> get(
      @AuthenticationPrincipal OwnerPrincipal principal,
      @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate weekStart) {
    return ResponseEntity.ok(weeklyReviewService.get(principal.getId(), weekStart));
  }

  @PutMapping("/{weekStart}")
  public ResponseEntity<WeeklyReviewResponse> put(
      @AuthenticationPrincipal OwnerPrincipal principal,
      @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate weekStart,
      @Valid @RequestBody UpsertWeeklyReviewRequest request) {
    return ResponseEntity.ok(weeklyReviewService.put(principal.getId(), weekStart, request));
  }
}
