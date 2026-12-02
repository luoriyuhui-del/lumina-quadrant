package com.luminaquadrant.ai;

import org.springframework.stereotype.Component;

/** AI 调用审计落库服务（独立封装，审计写入失败绝不阻断用户主链路）。 */
@Component
public class AiAuditService {

  private final AiInvocationMapper invocationMapper;

  public AiAuditService(AiInvocationMapper invocationMapper) {
    this.invocationMapper = invocationMapper;
  }

  public void record(
      Long userId,
      String feature,
      String provider,
      String model,
      String status,
      Integer promptTokens,
      Integer completionTokens,
      int latencyMs,
      String errorCode) {
    try {
      AiInvocationEntity entity = new AiInvocationEntity();
      entity.setUserId(userId);
      entity.setFeature(feature);
      entity.setProvider(provider);
      entity.setModel(model);
      entity.setStatus(status);
      entity.setPromptTokens(promptTokens);
      entity.setCompletionTokens(completionTokens);
      entity.setLatencyMs(latencyMs);
      entity.setErrorCode(errorCode);
      invocationMapper.insert(entity);
    } catch (Exception ignored) {
      // 审计写入失败不阻断用户主流程
    }
  }
}
