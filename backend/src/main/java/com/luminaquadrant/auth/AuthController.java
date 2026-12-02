package com.luminaquadrant.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
public class AuthController {

  private final AuthService authService;
  private final AuthIpRateLimiter ipRateLimiter;

  public AuthController(AuthService authService, AuthIpRateLimiter ipRateLimiter) {
    this.authService = authService;
    this.ipRateLimiter = ipRateLimiter;
  }

  @PostMapping("/login")
  public ResponseEntity<AuthUserResponse> login(
      @Valid @RequestBody LoginRequest request,
      HttpServletRequest servletRequest,
      HttpServletResponse servletResponse) {
    ipRateLimiter.checkLogin(servletRequest);
    return ResponseEntity.ok(authService.login(request, servletRequest, servletResponse));
  }

  @PostMapping("/register")
  public ResponseEntity<AuthUserResponse> register(
      @Valid @RequestBody RegisterRequest request,
      HttpServletRequest servletRequest,
      HttpServletResponse servletResponse) {
    ipRateLimiter.checkRegister(servletRequest);
    return ResponseEntity.status(HttpStatus.CREATED)
        .body(authService.register(request, servletRequest, servletResponse));
  }

  @PostMapping("/demo")
  public ResponseEntity<AuthUserResponse> startDemo(
      HttpServletRequest servletRequest, HttpServletResponse servletResponse) {
    ipRateLimiter.checkDemo(servletRequest);
    return ResponseEntity.status(HttpStatus.CREATED)
        .body(authService.startDemo(servletRequest, servletResponse));
  }

  @PostMapping("/demo/reset")
  public ResponseEntity<Void> resetDemo(@AuthenticationPrincipal OwnerPrincipal principal) {
    authService.resetDemo(principal);
    return ResponseEntity.noContent().build();
  }

  @PostMapping("/logout")
  public ResponseEntity<Void> logout(
      HttpServletRequest request, HttpServletResponse response, Authentication authentication) {
    authService.logout(request, response, authentication);
    return ResponseEntity.noContent().build();
  }

  @GetMapping("/me")
  public ResponseEntity<AuthUserResponse> me(@AuthenticationPrincipal OwnerPrincipal principal) {
    return ResponseEntity.ok(AuthUserResponse.from(principal));
  }
}
