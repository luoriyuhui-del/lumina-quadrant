package com.luminaquadrant.auth;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.luminaquadrant.common.api.ApiException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.time.Clock;
import java.time.Duration;
import java.util.UUID;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.authentication.logout.SecurityContextLogoutHandler;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

@Service
public class AuthService {

  private static final Duration DEMO_TTL = Duration.ofHours(24);

  private final AuthenticationManager authenticationManager;
  private final UserMapper userMapper;
  private final PasswordEncoder passwordEncoder;
  private final DemoDataSeeder demoDataSeeder;
  private final AuthTokenService tokenService;
  private final Clock clock;
  private final SecurityContextRepository securityContextRepository =
      new HttpSessionSecurityContextRepository();
  private final SecurityContextLogoutHandler logoutHandler = new SecurityContextLogoutHandler();

  public AuthService(
      AuthenticationManager authenticationManager,
      UserMapper userMapper,
      PasswordEncoder passwordEncoder,
      DemoDataSeeder demoDataSeeder,
      AuthTokenService tokenService,
      Clock clock) {
    this.authenticationManager = authenticationManager;
    this.userMapper = userMapper;
    this.passwordEncoder = passwordEncoder;
    this.demoDataSeeder = demoDataSeeder;
    this.tokenService = tokenService;
    this.clock = clock;
  }

  public AuthUserResponse login(
      LoginRequest request,
      HttpServletRequest servletRequest,
      HttpServletResponse servletResponse) {
    Authentication authentication =
        authenticationManager.authenticate(
            UsernamePasswordAuthenticationToken.unauthenticated(
                request.username(), request.password()));
    return establishSession(authentication, servletRequest, servletResponse);
  }

  public AuthUserResponse register(
      RegisterRequest request,
      HttpServletRequest servletRequest,
      HttpServletResponse servletResponse) {
    String username = request.username().trim();
    Long count =
        userMapper.selectCount(
            Wrappers.<UserEntity>lambdaQuery().eq(UserEntity::getUsername, username));
    if (count != null && count > 0) {
      throw new ApiException(HttpStatus.CONFLICT, "USERNAME_TAKEN", "该用户名已被注册");
    }

    UserEntity user = new UserEntity();
    user.setUsername(username);
    user.setDisplayName(
        StringUtils.hasText(request.displayName()) ? request.displayName().trim() : username);
    user.setPasswordHash(passwordEncoder.encode(request.password()));
    user.setDemo(false);
    try {
      userMapper.insert(user);
    } catch (DuplicateKeyException exception) {
      throw new ApiException(HttpStatus.CONFLICT, "USERNAME_TAKEN", "该用户名已被注册");
    }

    OwnerPrincipal principal = OwnerPrincipal.from(user);
    Authentication authentication =
        UsernamePasswordAuthenticationToken.authenticated(
            principal, null, principal.getAuthorities());
    return establishSession(authentication, servletRequest, servletResponse);
  }

  public AuthUserResponse startDemo(
      HttpServletRequest servletRequest, HttpServletResponse servletResponse) {
    String suffix = UUID.randomUUID().toString().replace("-", "").substring(0, 8);
    String username = "demo_" + suffix;
    UserEntity user = new UserEntity();
    user.setUsername(username);
    user.setDisplayName("体验访客");
    user.setPasswordHash(passwordEncoder.encode(UUID.randomUUID().toString()));
    user.setDemo(true);
    user.setDemoExpiresAt(clock.instant().plus(DEMO_TTL));
    userMapper.insert(user);
    demoDataSeeder.seed(user.getId());

    OwnerPrincipal principal = OwnerPrincipal.from(user);
    Authentication authentication =
        UsernamePasswordAuthenticationToken.authenticated(
            principal, null, principal.getAuthorities());
    return establishSession(authentication, servletRequest, servletResponse);
  }

  public void resetDemo(OwnerPrincipal principal) {
    if (!principal.isDemo()) {
      throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN", "仅演示账号支持重置演示数据");
    }
    demoDataSeeder.clearUserData(principal.getId());
    demoDataSeeder.seed(principal.getId());
  }

  public void logout(
      HttpServletRequest request, HttpServletResponse response, Authentication authentication) {
    String bearer = BearerTokenAuthenticationFilter.extractBearerToken(request);
    if (bearer != null) {
      tokenService.revoke(bearer);
    }
    logoutHandler.logout(request, response, authentication);
    SecurityContextHolder.clearContext();
  }

  private AuthUserResponse establishSession(
      Authentication authentication,
      HttpServletRequest servletRequest,
      HttpServletResponse servletResponse) {
    HttpSession existingSession = servletRequest.getSession(false);
    if (existingSession != null) {
      existingSession.invalidate();
    }
    servletRequest.getSession(true);

    SecurityContext context = SecurityContextHolder.createEmptyContext();
    context.setAuthentication(authentication);
    SecurityContextHolder.setContext(context);
    securityContextRepository.saveContext(context, servletRequest, servletResponse);
    OwnerPrincipal principal = (OwnerPrincipal) authentication.getPrincipal();
    String token = tokenService.issue(principal.getId());
    return AuthUserResponse.withToken(principal, token);
  }
}
