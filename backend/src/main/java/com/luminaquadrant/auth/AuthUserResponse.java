package com.luminaquadrant.auth;

public record AuthUserResponse(
    Long id, String username, String displayName, boolean demo, String token) {

  public static AuthUserResponse from(OwnerPrincipal principal) {
    return withToken(principal, null);
  }

  public static AuthUserResponse withToken(OwnerPrincipal principal, String token) {
    return new AuthUserResponse(
        principal.getId(),
        principal.getUsername(),
        principal.getDisplayName(),
        principal.isDemo(),
        token);
  }
}
