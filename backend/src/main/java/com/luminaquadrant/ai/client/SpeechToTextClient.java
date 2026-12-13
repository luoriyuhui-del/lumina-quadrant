package com.luminaquadrant.ai.client;

import com.luminaquadrant.ai.AiProperties;
import com.luminaquadrant.common.api.ApiException;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/** OpenAI Whisper 协议兼容语音转文字客户端（支持 SiliconFlow SenseVoice / Groq / OpenAI / 本地 Faster-Whisper）。 */
@Component
public class SpeechToTextClient {

  private static final ObjectMapper MAPPER = new ObjectMapper();
  private static final byte[] CRLF = "\r\n".getBytes(StandardCharsets.UTF_8);

  private final AiProperties properties;
  private final HttpClient httpClient;

  public SpeechToTextClient(AiProperties properties) {
    this.properties = properties;
    this.httpClient =
        HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(Math.min(15, properties.resolvedTimeoutSeconds())))
            .build();
  }

  public boolean isConfigured() {
    return properties.isEnabled() && properties.hasSttCredentials();
  }

  public String providerName() {
    return "openai-stt-compatible";
  }

  public String modelName() {
    return properties.resolvedSttModel();
  }

  public String transcribe(byte[] audioBytes, String filename, String contentType) {
    if (!isConfigured()) {
      throw new ApiException(
          HttpStatus.SERVICE_UNAVAILABLE,
          "STT_NOT_CONFIGURED",
          "云端语音转写暂未配置，请配置 LUMINA_STT_BASE_URL 与 LUMINA_STT_API_KEY，或在支持的桌面浏览器使用原生语音输入。");
    }

    String boundary = "----LuminaVoiceBoundary" + UUID.randomUUID().toString().replace("-", "");
    String safeFilename = sanitizeFilename(filename);
    String safeMime = sanitizeMimeType(contentType);
    byte[] multipartBody = buildMultipartBody(boundary, audioBytes, safeFilename, safeMime);

    HttpRequest request =
        HttpRequest.newBuilder()
            .uri(URI.create(properties.resolvedSttBaseUrl() + "/audio/transcriptions"))
            .timeout(Duration.ofSeconds(properties.resolvedTimeoutSeconds()))
            .header("Authorization", "Bearer " + properties.sttApiKey())
            .header("Content-Type", "multipart/form-data; boundary=" + boundary)
            .POST(HttpRequest.BodyPublishers.ofByteArray(multipartBody))
            .build();

    try {
      HttpResponse<String> response =
          httpClient.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
      if (response.statusCode() < 200 || response.statusCode() >= 300) {
        throw new ApiException(
            HttpStatus.BAD_GATEWAY, "STT_UPSTREAM_ERROR", "语音转写服务返回异常状态：" + response.statusCode());
      }
      JsonNode root = MAPPER.readTree(response.body());
      String text = root.path("text").asString("").trim();
      if (!StringUtils.hasText(text)) {
        throw new ApiException(HttpStatus.BAD_REQUEST, "STT_EMPTY_RESULT", "未识别到清晰语音，请靠近麦克风重试");
      }
      return text;
    } catch (ApiException exception) {
      throw exception;
    } catch (InterruptedException exception) {
      Thread.currentThread().interrupt();
      throw new ApiException(HttpStatus.BAD_GATEWAY, "STT_UPSTREAM_ERROR", "语音转写请求被中断");
    } catch (IOException exception) {
      throw new ApiException(HttpStatus.BAD_GATEWAY, "STT_UPSTREAM_ERROR", "连接语音转写服务失败，请检查网络或配置");
    } catch (Exception exception) {
      throw new ApiException(HttpStatus.BAD_GATEWAY, "STT_UPSTREAM_ERROR", "解析语音转写结果失败");
    }
  }

  byte[] buildMultipartBody(String boundary, byte[] audioBytes, String filename, String mimeType) {
    try {
      ByteArrayOutputStream out = new ByteArrayOutputStream(audioBytes.length + 512);
      writeField(out, boundary, "model", modelName());
      writeField(out, boundary, "language", "zh");
      writeField(out, boundary, "response_format", "json");

      out.write(("--" + boundary).getBytes(StandardCharsets.UTF_8));
      out.write(CRLF);
      out.write(
          ("Content-Disposition: form-data; name=\"file\"; filename=\"" + filename + "\"")
              .getBytes(StandardCharsets.UTF_8));
      out.write(CRLF);
      out.write(("Content-Type: " + mimeType).getBytes(StandardCharsets.UTF_8));
      out.write(CRLF);
      out.write(CRLF);
      out.write(audioBytes);
      out.write(CRLF);

      out.write(("--" + boundary + "--").getBytes(StandardCharsets.UTF_8));
      out.write(CRLF);
      return out.toByteArray();
    } catch (IOException exception) {
      throw new IllegalStateException("Failed to build multipart payload", exception);
    }
  }

  private void writeField(ByteArrayOutputStream out, String boundary, String name, String value)
      throws IOException {
    out.write(("--" + boundary).getBytes(StandardCharsets.UTF_8));
    out.write(CRLF);
    out.write(
        ("Content-Disposition: form-data; name=\"" + name + "\"").getBytes(StandardCharsets.UTF_8));
    out.write(CRLF);
    out.write(CRLF);
    out.write(value.getBytes(StandardCharsets.UTF_8));
    out.write(CRLF);
  }

  private static String sanitizeFilename(String raw) {
    if (!StringUtils.hasText(raw)) {
      return "voice.webm";
    }
    String clean = raw.replaceAll("[^a-zA-Z0-9._-]", "_");
    return clean.isBlank() ? "voice.webm" : clean;
  }

  public static String sanitizeMimeType(String raw) {
    if (!StringUtils.hasText(raw)) {
      return "audio/webm";
    }
    // 阻断 CRLF / 控制字符引起的 Multipart 头注入：仅保留主类型/子类型并做严格白名单校验
    if (raw.indexOf('\r') >= 0 || raw.indexOf('\n') >= 0) {
      return "audio/webm";
    }
    String base = raw.split(";", 2)[0].trim().toLowerCase();
    if (!base.matches("^[a-z0-9.+/-]{1,64}$")) {
      return "audio/webm";
    }
    if (base.startsWith("audio/") || "video/webm".equals(base)) {
      return base;
    }
    return "audio/webm";
  }
}
