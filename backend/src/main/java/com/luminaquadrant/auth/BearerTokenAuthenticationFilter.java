package com.luminaquadrant.auth;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.http.HttpHeaders;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.util.StringUtils;
import org.springframework.web.filter.OncePerRequestFilter;

public class BearerTokenAuthenticationFilter extends OncePerRequestFilter {

  public static final String BEARER_PREFIX = "Bearer ";

  private final AuthTokenService tokenService;
  private final UserMapper userMapper;

  public BearerTokenAuthenticationFilter(AuthTokenService tokenService, UserMapper userMapper) {
    this.tokenService = tokenService;
    this.userMapper = userMapper;
  }

  @Override
  protected boolean shouldNotFilterAsyncDispatch() {
    // 允许 SSE (SseEmitter) 二次 ASYNC 派发时继续校验 Bearer Token，避免无 Cookie 场景 401
    return false;
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
      throws ServletException, IOException {
    if (SecurityContextHolder.getContext().getAuthentication() == null) {
      String token = extractBearerToken(request);
      OwnerPrincipal principal = tokenService.resolvePrincipal(token);
      if (principal == null) {
        Long userId = tokenService.resolveUserId(token);
        if (userId != null) {
          UserEntity user = userMapper.selectById(userId);
          if (user != null) {
            principal = OwnerPrincipal.from(user);
          }
        }
      }
      if (principal != null) {
        UsernamePasswordAuthenticationToken authentication =
            UsernamePasswordAuthenticationToken.authenticated(
                principal, null, principal.getAuthorities());
        SecurityContextHolder.getContext().setAuthentication(authentication);
      }
    }
    filterChain.doFilter(request, response);
  }

  public static String extractBearerToken(HttpServletRequest request) {
    String header = request.getHeader(HttpHeaders.AUTHORIZATION);
    if (StringUtils.hasText(header) && header.startsWith(BEARER_PREFIX)) {
      String token = header.substring(BEARER_PREFIX.length()).trim();
      return StringUtils.hasText(token) ? token : null;
    }
    return null;
  }
}
