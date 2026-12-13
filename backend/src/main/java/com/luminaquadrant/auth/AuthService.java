package com.luminaquadrant.auth;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.luminaquadrant.ai.AiProperties;
import com.luminaquadrant.common.api.ApiException;
import com.luminaquadrant.common.api.ErrorCode;
import com.luminaquadrant.task.TaskService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

@Service
public class AuthService {

  private static final Logger log = LoggerFactory.getLogger(AuthService.class);
  private static final Duration DEMO_TTL = Duration.ofHours(24);

  private final AuthenticationManager authenticationManager;
  private final UserMapper userMapper;
  private final PasswordEncoder passwordEncoder;
  private final DemoDataSeeder demoDataSeeder;
  private final AuthTokenService tokenService;
  private final AuthCookieService authCookieService;
  private final AiProperties aiProperties;
  private final TaskService taskService;
  private final Clock clock;

  @Autowired
  public AuthService(
      AuthenticationManager authenticationManager,
      UserMapper userMapper,
      PasswordEncoder passwordEncoder,
      DemoDataSeeder demoDataSeeder,
      AuthTokenService tokenService,
      AuthCookieService authCookieService,
      ObjectProvider<AiProperties> aiPropertiesProvider,
      ObjectProvider<TaskService> taskServiceProvider,
      Clock clock) {
    this(
        authenticationManager,
        userMapper,
        passwordEncoder,
        demoDataSeeder,
        tokenService,
        authCookieService,
        aiPropertiesProvider != null ? aiPropertiesProvider.getIfAvailable() : null,
        taskServiceProvider != null ? taskServiceProvider.getIfAvailable() : null,
        clock);
  }

  public AuthService(
      AuthenticationManager authenticationManager,
      UserMapper userMapper,
      PasswordEncoder passwordEncoder,
      DemoDataSeeder demoDataSeeder,
      AuthTokenService tokenService,
      Clock clock) {
    this(
        authenticationManager,
        userMapper,
        passwordEncoder,
        demoDataSeeder,
        tokenService,
        new AuthCookieService(),
        (AiProperties) null,
        (TaskService) null,
        clock);
  }

  AuthService(
      AuthenticationManager authenticationManager,
      UserMapper userMapper,
      PasswordEncoder passwordEncoder,
      DemoDataSeeder demoDataSeeder,
      AuthTokenService tokenService,
      AuthCookieService authCookieService,
      AiProperties aiProperties,
      Clock clock) {
    this(
        authenticationManager,
        userMapper,
        passwordEncoder,
        demoDataSeeder,
        tokenService,
        authCookieService,
        aiProperties,
        null,
        clock);
  }

  AuthService(
      AuthenticationManager authenticationManager,
      UserMapper userMapper,
      PasswordEncoder passwordEncoder,
      DemoDataSeeder demoDataSeeder,
      AuthTokenService tokenService,
      AuthCookieService authCookieService,
      AiProperties aiProperties,
      TaskService taskService,
      Clock clock) {
    this.authenticationManager = authenticationManager;
    this.userMapper = userMapper;
    this.passwordEncoder = passwordEncoder;
    this.demoDataSeeder = demoDataSeeder;
    this.tokenService = tokenService;
    this.authCookieService = authCookieService;
    this.aiProperties = aiProperties;
    this.taskService = taskService;
    this.clock = clock;
  }

  public AuthUserResponse login(
      LoginRequest request,
      HttpServletRequest servletRequest,
      HttpServletResponse servletResponse) {
    if (request.password() != null
        && request.password().getBytes(StandardCharsets.UTF_8).length
            > RegisterRequest.MAX_BCRYPT_UTF8_BYTES) {
      throw new BadCredentialsException("Invalid credentials");
    }
    Authentication authentication =
        authenticationManager.authenticate(
            UsernamePasswordAuthenticationToken.unauthenticated(
                request.username(), request.password()));
    return establishStatelessAuth(authentication, servletRequest, servletResponse);
  }

  public AuthUserResponse register(
      RegisterRequest request,
      HttpServletRequest servletRequest,
      HttpServletResponse servletResponse) {
    if (request.password() != null
        && request.password().getBytes(StandardCharsets.UTF_8).length
            > RegisterRequest.MAX_BCRYPT_UTF8_BYTES) {
      throw new ApiException(ErrorCode.VALIDATION_FAILED, "密码 UTF-8 编码不能超过 72 字节（中文约 24 字以内）");
    }
    String username = request.username().trim();
    Long count =
        userMapper.selectCount(
            Wrappers.<UserEntity>lambdaQuery().eq(UserEntity::getUsername, username));
    if (count != null && count > 0) {
      throw new ApiException(ErrorCode.USERNAME_TAKEN);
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
      throw new ApiException(ErrorCode.USERNAME_TAKEN);
    }

    OwnerPrincipal principal = OwnerPrincipal.from(user);
    Authentication authentication =
        UsernamePasswordAuthenticationToken.authenticated(
            principal, null, principal.getAuthorities());
    return establishStatelessAuth(authentication, servletRequest, servletResponse);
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
    return establishStatelessAuth(authentication, servletRequest, servletResponse);
  }

  public void resetDemo(OwnerPrincipal principal) {
    if (!principal.isDemo()) {
      throw new ApiException(ErrorCode.FORBIDDEN, "仅演示账号支持重置演示数据");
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
    String cookieToken = AuthCookieService.extractCookieToken(request);
    if (cookieToken != null && !cookieToken.equals(bearer)) {
      tokenService.revoke(cookieToken);
    }
    authCookieService.clearAccessCookie(request, response);
    SecurityContextHolder.clearContext();
  }

  private AuthUserResponse establishStatelessAuth(
      Authentication authentication,
      HttpServletRequest servletRequest,
      HttpServletResponse servletResponse) {
    // 吊销同一浏览器或客户端之前持有的旧令牌，杜绝切换账号/重复登录残留僵尸 Token
    String oldCookieToken = AuthCookieService.extractCookieToken(servletRequest);
    if (oldCookieToken != null) {
      tokenService.revoke(oldCookieToken);
    }
    String oldBearer = BearerTokenAuthenticationFilter.extractBearerToken(servletRequest);
    if (oldBearer != null && !oldBearer.equals(oldCookieToken)) {
      tokenService.revoke(oldBearer);
    }

    OwnerPrincipal principal = (OwnerPrincipal) authentication.getPrincipal();
    rollRecurringSafely(principal.getId());
    String token = tokenService.issue(principal);
    authCookieService.writeAccessCookie(
        servletRequest, servletResponse, token, tokenService.resolveTtl(principal));

    String bodyToken = AuthCookieService.shouldExposeBodyToken(servletRequest) ? token : null;
    return AuthUserResponse.withToken(
        principal, bodyToken, AuthUserResponse.AiEngineSummary.from(aiProperties));
  }

  private void rollRecurringSafely(Long userId) {
    if (taskService == null || userId == null) {
      return;
    }
    try {
      taskService.rollRecurringTasksForUser(userId);
    } catch (RuntimeException ex) {
      log.warn(
          "Failed to roll recurring tasks during login for user {}: {}", userId, ex.getMessage());
    }
  }
}
