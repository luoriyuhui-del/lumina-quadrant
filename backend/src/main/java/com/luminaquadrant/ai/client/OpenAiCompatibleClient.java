package com.luminaquadrant.ai.client;

import com.luminaquadrant.ai.AiProperties;
import com.luminaquadrant.common.api.ApiException;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;
import java.util.stream.Stream;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Component
public class OpenAiCompatibleClient implements LlmProvider {

  private static final ObjectMapper MAPPER = new ObjectMapper();

  private final AiProperties properties;
  private final HttpClient httpClient;

  public OpenAiCompatibleClient(AiProperties properties) {
    this.properties = properties;
    this.httpClient =
        HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(Math.min(15, properties.resolvedTimeoutSeconds())))
            .build();
  }

  @Override
  public boolean isLive() {
    return properties.isEnabled() && properties.hasLiveCredentials();
  }

  @Override
  public String providerName() {
    return "openai-compatible";
  }

  @Override
  public String modelName() {
    return properties.resolvedModel();
  }

  @Override
  public LlmResult completeJson(String systemPrompt, String userPrompt) {
    HttpResponse<String> response = sendJsonRequest(systemPrompt, userPrompt, true);
    if (response.statusCode() == 400) {
      // 部分兼容端点不支持 response_format=json_object，降级为纯文本 JSON 提示重试一次
      response = sendJsonRequest(systemPrompt, userPrompt, false);
    }
    if (response.statusCode() < 200 || response.statusCode() >= 300) {
      throw upstreamError("AI 服务返回异常状态：" + response.statusCode());
    }
    try {
      JsonNode root = MAPPER.readTree(response.body());
      String content = root.path("choices").path(0).path("message").path("content").asString("");
      if (content == null || content.isBlank()) {
        throw upstreamError("AI 服务返回内容为空");
      }
      JsonNode usage = root.path("usage");
      Integer promptTokens =
          usage.has("prompt_tokens") ? usage.path("prompt_tokens").asInt() : null;
      Integer completionTokens =
          usage.has("completion_tokens") ? usage.path("completion_tokens").asInt() : null;
      String model = root.path("model").asString(modelName());
      return new LlmResult(content, promptTokens, completionTokens, providerName(), model);
    } catch (ApiException exception) {
      throw exception;
    } catch (Exception exception) {
      throw upstreamError("无法解析 AI 服务响应");
    }
  }

  @Override
  public LlmResult streamText(String systemPrompt, String userPrompt, Consumer<String> onDelta) {
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("model", modelName());
    payload.put("temperature", 0.4);
    payload.put("max_tokens", properties.resolvedMaxTokens());
    payload.put("stream", true);
    payload.put(
        "messages",
        List.of(
            Map.of("role", "system", "content", systemPrompt),
            Map.of("role", "user", "content", userPrompt)));

    HttpRequest request = buildRequest(payload);
    StringBuilder full = new StringBuilder();
    Integer promptTokens = null;
    Integer completionTokens = null;

    try {
      HttpResponse<Stream<String>> response =
          httpClient.send(request, HttpResponse.BodyHandlers.ofLines());
      if (response.statusCode() < 200 || response.statusCode() >= 300) {
        throw upstreamError("AI 流式服务返回异常状态：" + response.statusCode());
      }
      try (Stream<String> lines = response.body()) {
        for (String line : (Iterable<String>) lines::iterator) {
          if (line == null || !line.startsWith("data:")) {
            continue;
          }
          String data = line.substring(5).trim();
          if (data.isEmpty()) {
            continue;
          }
          if ("[DONE]".equals(data)) {
            break;
          }
          JsonNode chunk = MAPPER.readTree(data);
          String delta = chunk.path("choices").path(0).path("delta").path("content").asString("");
          if (delta != null && !delta.isEmpty()) {
            full.append(delta);
            onDelta.accept(delta);
          }
          JsonNode usage = chunk.path("usage");
          if (usage.has("prompt_tokens")) {
            promptTokens = usage.path("prompt_tokens").asInt();
          }
          if (usage.has("completion_tokens")) {
            completionTokens = usage.path("completion_tokens").asInt();
          }
        }
      }
      return new LlmResult(
          full.toString(), promptTokens, completionTokens, providerName(), modelName());
    } catch (ApiException exception) {
      throw exception;
    } catch (InterruptedException exception) {
      Thread.currentThread().interrupt();
      throw upstreamError("AI 流式请求被中断");
    } catch (IOException exception) {
      throw upstreamError("连接 AI 服务失败，请检查网络或端点配置");
    } catch (Exception exception) {
      throw upstreamError("解析 AI 流式响应失败");
    }
  }

  private HttpResponse<String> sendJsonRequest(
      String systemPrompt, String userPrompt, boolean enforceJsonObject) {
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("model", modelName());
    payload.put("temperature", 0.3);
    payload.put("max_tokens", properties.resolvedMaxTokens());
    payload.put("stream", false);
    if (enforceJsonObject) {
      payload.put("response_format", Map.of("type", "json_object"));
    }
    payload.put(
        "messages",
        List.of(
            Map.of("role", "system", "content", systemPrompt),
            Map.of("role", "user", "content", userPrompt)));

    HttpRequest request = buildRequest(payload);
    try {
      return httpClient.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
    } catch (InterruptedException exception) {
      Thread.currentThread().interrupt();
      throw upstreamError("AI 请求被中断");
    } catch (IOException exception) {
      throw upstreamError("连接 AI 服务失败，请检查网络或端点配置");
    }
  }

  private HttpRequest buildRequest(Map<String, Object> payload) {
    String body = MAPPER.writeValueAsString(payload);
    return HttpRequest.newBuilder()
        .uri(URI.create(properties.resolvedBaseUrl() + "/chat/completions"))
        .timeout(Duration.ofSeconds(properties.resolvedTimeoutSeconds()))
        .header("Content-Type", "application/json")
        .header("Authorization", "Bearer " + properties.apiKey())
        .POST(HttpRequest.BodyPublishers.ofString(body, StandardCharsets.UTF_8))
        .build();
  }

  private ApiException upstreamError(String message) {
    return new ApiException(HttpStatus.BAD_GATEWAY, "AI_UPSTREAM_ERROR", message);
  }
}
