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
@RequestMapping("/api/reviews")
public class ReviewController {

  private final ReviewService reviewService;

  public ReviewController(ReviewService reviewService) {
    this.reviewService = reviewService;
  }

  @GetMapping("/{date}")
  public ResponseEntity<DailyReviewResponse> get(
      @AuthenticationPrincipal OwnerPrincipal principal,
      @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date) {
    return ResponseEntity.ok(reviewService.get(principal.getId(), date));
  }

  @PutMapping("/{date}")
  public ResponseEntity<DailyReviewResponse> put(
      @AuthenticationPrincipal OwnerPrincipal principal,
      @PathVariable @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate date,
      @Valid @RequestBody UpsertReviewRequest request) {
    return ResponseEntity.ok(reviewService.put(principal.getId(), date, request));
  }
}
