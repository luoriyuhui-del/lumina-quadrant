package com.luminaquadrant.auth;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.util.StringUtils;

public final class OwnerPrincipal implements UserDetails {

  private final Long id;
  private final String username;
  private final String displayName;
  private final String password;
  private final boolean demo;
  private final Instant demoExpiresAt;

  public OwnerPrincipal(Long id, String username, String password) {
    this(id, username, username, password, false, null);
  }

  public OwnerPrincipal(
      Long id, String username, String displayName, String password, boolean demo) {
    this(id, username, displayName, password, demo, null);
  }

  public OwnerPrincipal(
      Long id,
      String username,
      String displayName,
      String password,
      boolean demo,
      Instant demoExpiresAt) {
    this.id = id;
    this.username = username;
    this.displayName = StringUtils.hasText(displayName) ? displayName : username;
    this.password = password;
    this.demo = demo;
    this.demoExpiresAt = demoExpiresAt;
  }

  public static OwnerPrincipal from(UserEntity user) {
    return new OwnerPrincipal(
        user.getId(),
        user.getUsername(),
        user.getDisplayName(),
        user.getPasswordHash(),
        Boolean.TRUE.equals(user.getDemo()),
        user.getDemoExpiresAt());
  }

  public Long getId() {
    return id;
  }

  public String getDisplayName() {
    return displayName;
  }

  public boolean isDemo() {
    return demo;
  }

  public Instant getDemoExpiresAt() {
    return demoExpiresAt;
  }

  @Override
  public String getUsername() {
    return username;
  }

  @Override
  public String getPassword() {
    return password;
  }

  @Override
  public Collection<? extends GrantedAuthority> getAuthorities() {
    return List.of();
  }
}
