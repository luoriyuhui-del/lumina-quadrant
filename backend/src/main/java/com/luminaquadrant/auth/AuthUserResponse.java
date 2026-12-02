package com.luminaquadrant.auth;

public record AuthUserResponse(Long id, String username) {

  public static AuthUserResponse from(OwnerPrincipal principal) {
    return new AuthUserResponse(principal.getId(), principal.getUsername());
  }
}
