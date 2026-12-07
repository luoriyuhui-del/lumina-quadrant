package com.luminaquadrant.sync;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.regex.Pattern;
import org.springframework.util.StringUtils;
import org.springframework.web.filter.OncePerRequestFilter;

public class SyncClientContext extends OncePerRequestFilter {

  public static final String CLIENT_ID_HEADER = "X-Lumina-Client-Id";
  private static final Pattern VALID_CLIENT_ID = Pattern.compile("^[A-Za-z0-9._-]{1,64}$");
  private static final ThreadLocal<String> CURRENT_CLIENT = new ThreadLocal<>();

  public static String currentClientId() {
    return CURRENT_CLIENT.get();
  }

  public static String sanitize(String raw) {
    if (!StringUtils.hasText(raw)) {
      return null;
    }
    String trimmed = raw.trim();
    return VALID_CLIENT_ID.matcher(trimmed).matches() ? trimmed : null;
  }

  @Override
  protected boolean shouldNotFilterAsyncDispatch() {
    return false;
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
      throws ServletException, IOException {
    String clientId = sanitize(request.getHeader(CLIENT_ID_HEADER));
    if (clientId != null) {
      CURRENT_CLIENT.set(clientId);
    } else {
      CURRENT_CLIENT.remove();
    }
    try {
      filterChain.doFilter(request, response);
    } finally {
      CURRENT_CLIENT.remove();
    }
  }
}
