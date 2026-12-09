package com.luminaquadrant.auth;

import com.luminaquadrant.ai.AiProperties;

public record AuthUserResponse(
    Long id,
    String username,
    String displayName,
    boolean demo,
    String token,
    AiEngineSummary aiEngine) {

  public AuthUserResponse(
      Long id, String username, String displayName, boolean demo, String token) {
    this(id, username, displayName, demo, token, null);
  }

  public static AuthUserResponse from(OwnerPrincipal principal) {
    return withToken(principal, null, null);
  }

  public static AuthUserResponse from(OwnerPrincipal principal, AiProperties aiProperties) {
    return withToken(principal, null, AiEngineSummary.from(aiProperties));
  }

  public static AuthUserResponse withToken(OwnerPrincipal principal, String token) {
    return withToken(principal, token, null);
  }

  public static AuthUserResponse withToken(
      OwnerPrincipal principal, String token, AiEngineSummary aiEngine) {
    return new AuthUserResponse(
        principal.getId(),
        principal.getUsername(),
        principal.getDisplayName(),
        principal.isDemo(),
        token,
        aiEngine);
  }

  /** 首屏认证响应顺带下发的轻量 AI 引擎摘要（0 DB/Redis 开销，消除首屏冗余 /api/ai/status 请求）。 */
  public record AiEngineSummary(String engineMode, String model, boolean sttConfigured) {

    public static AiEngineSummary from(AiProperties properties) {
      if (properties == null) {
        return null;
      }
      String mode;
      String model;
      if (!properties.isEnabled()) {
        mode = "DISABLED";
        model = "disabled";
      } else if (properties.hasLiveCredentials()) {
        mode = "LIVE";
        model = properties.resolvedModel();
      } else {
        mode = "DEMO_FALLBACK";
        model = "heuristic-demo-v1";
      }
      return new AiEngineSummary(mode, model, properties.hasSttCredentials());
    }
  }
}
