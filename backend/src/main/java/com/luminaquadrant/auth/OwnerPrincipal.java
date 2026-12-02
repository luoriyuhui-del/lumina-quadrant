package com.luminaquadrant.auth;

import java.util.Collection;
import java.util.List;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.userdetails.UserDetails;

public final class OwnerPrincipal implements UserDetails {

  private final Long id;
  private final String username;
  private final String password;

  public OwnerPrincipal(Long id, String username, String password) {
    this.id = id;
    this.username = username;
    this.password = password;
  }

  public static OwnerPrincipal from(UserEntity user) {
    return new OwnerPrincipal(user.getId(), user.getUsername(), user.getPasswordHash());
  }

  public Long getId() {
    return id;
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
