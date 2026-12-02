package com.luminaquadrant.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.logout.SecurityContextLogoutHandler;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.stereotype.Service;

@Service
public class AuthService {

  private final AuthenticationManager authenticationManager;
  private final SecurityContextRepository securityContextRepository =
      new HttpSessionSecurityContextRepository();
  private final SecurityContextLogoutHandler logoutHandler = new SecurityContextLogoutHandler();

  public AuthService(AuthenticationManager authenticationManager) {
    this.authenticationManager = authenticationManager;
  }

  public AuthUserResponse login(
      LoginRequest request,
      HttpServletRequest servletRequest,
      HttpServletResponse servletResponse) {
    Authentication authentication =
        authenticationManager.authenticate(
            UsernamePasswordAuthenticationToken.unauthenticated(
                request.username(), request.password()));

    HttpSession existingSession = servletRequest.getSession(false);
    if (existingSession != null) {
      existingSession.invalidate();
    }
    servletRequest.getSession(true);

    SecurityContext context = SecurityContextHolder.createEmptyContext();
    context.setAuthentication(authentication);
    SecurityContextHolder.setContext(context);
    securityContextRepository.saveContext(context, servletRequest, servletResponse);
    return AuthUserResponse.from((OwnerPrincipal) authentication.getPrincipal());
  }

  public void logout(
      HttpServletRequest request, HttpServletResponse response, Authentication authentication) {
    logoutHandler.logout(request, response, authentication);
    SecurityContextHolder.clearContext();
  }
}
