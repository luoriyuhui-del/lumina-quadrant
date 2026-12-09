package com.luminaquadrant.auth;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.Instant;
import org.springframework.http.HttpHeaders;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.util.StringUtils;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * 统一无状态令牌认证过滤器：
 *
 * <p>依次从 {@code Authorization: Bearer <token>} 请求头（小程序/API 客户端）与纯 {@code HttpOnly} Cookie（{@code
 * lumina_access_token}，Web 浏览器）提取令牌，统一通过 {@link AuthTokenService} 零 DB 查 Redis 恢复 {@link
 * OwnerPrincipal}。
 */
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
    // 允许 SSE (SseEmitter) 二次 ASYNC 派发时继续校验令牌，避免无 Session 场景 401
    return false;
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
      throws ServletException, IOException {
    if (SecurityContextHolder.getContext().getAuthentication() == null) {
      String token = extractAnyToken(request);
      OwnerPrincipal principal = tokenService.resolvePrincipal(token);
      if (principal == null) {
        Long userId = tokenService.resolveUserId(token);
        if (userId != null) {
          UserEntity user = userMapper.selectById(userId);
          if (user != null) {
            boolean expiredDemo =
                Boolean.TRUE.equals(user.getDemo())
                    && user.getDemoExpiresAt() != null
                    && !user.getDemoExpiresAt().isAfter(Instant.now());
            if (expiredDemo) {
              tokenService.revoke(token);
            } else {
              principal = OwnerPrincipal.from(user);
            }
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

  public static String extractAnyToken(HttpServletRequest request) {
    String bearer = extractBearerToken(request);
    if (bearer != null) {
      return bearer;
    }
    return AuthCookieService.extractCookieToken(request);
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
