package com.luminaquadrant.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;

import com.luminaquadrant.ai.client.HeuristicDemoProvider;
import com.luminaquadrant.ai.client.OpenAiCompatibleClient;
import com.luminaquadrant.ai.client.SpeechToTextClient;
import com.luminaquadrant.ai.dto.VoiceTranscribeResponse;
import com.luminaquadrant.ai.prompt.PromptRegistry;
import com.luminaquadrant.common.api.ApiException;
import com.luminaquadrant.review.DailyReviewMapper;
import com.luminaquadrant.review.WeeklyReviewService;
import com.luminaquadrant.statistics.DailyStatisticsService;
import com.luminaquadrant.task.TaskMapper;
import com.sun.net.httpserver.HttpServer;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

class VoiceTranscribeTest {

  private static final Clock FIXED_CLOCK =
      Clock.fixed(Instant.parse("2026-12-07T02:00:00Z"), ZoneId.of("Asia/Shanghai"));

  @Test
  void validatesEmptyOversizedUnsupportedAndUnconfiguredRequests() {
    AiProperties props = new AiProperties(true, null, null, "deepseek-chat", 30, 30, true);
    AiOrchestrator orchestrator = buildOrchestrator(props);

    assertThat(orchestrator.status(7L, false).sttConfigured()).isFalse();

    assertThatThrownBy(
            () -> orchestrator.transcribeVoice(7L, false, new byte[0], "a.webm", "audio/webm"))
        .isInstanceOf(ApiException.class)
        .extracting("code")
        .isEqualTo("VOICE_AUDIO_REQUIRED");

    assertThatThrownBy(
            () ->
                orchestrator.transcribeVoice(
                    7L, false, new byte[3 * 1024 * 1024 + 1], "a.webm", "audio/webm"))
        .isInstanceOf(ApiException.class)
        .extracting("status")
        .isEqualTo(HttpStatus.valueOf(413));

    assertThatThrownBy(
            () ->
                orchestrator.transcribeVoice(
                    7L, false, "hello".getBytes(), "note.txt", "text/plain"))
        .isInstanceOf(ApiException.class)
        .extracting("code")
        .isEqualTo("VOICE_AUDIO_UNSUPPORTED");

    assertThatThrownBy(
            () ->
                orchestrator.transcribeVoice(
                    7L, false, "fake-audio".getBytes(), "a.webm", "audio/webm\r\nX-Injected: evil"))
        .isInstanceOf(ApiException.class)
        .extracting("code")
        .isEqualTo("VOICE_AUDIO_UNSUPPORTED");

    assertThat(SpeechToTextClient.sanitizeMimeType("audio/webm\r\nX-Injected: evil"))
        .isEqualTo("audio/webm");
    assertThat(SpeechToTextClient.sanitizeMimeType("audio/mp4; codecs=mp4a.40.2"))
        .isEqualTo("audio/mp4");

    assertThatThrownBy(
            () ->
                orchestrator.transcribeVoice(
                    7L, false, "fake-audio".getBytes(), "a.webm", "audio/webm"))
        .isInstanceOf(ApiException.class)
        .extracting("code")
        .isEqualTo("STT_NOT_CONFIGURED");
  }

  @Test
  void transcribesAudioViaOpenAiCompatibleWhisperEndpoint() throws Exception {
    HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.createContext(
        "/v1/audio/transcriptions",
        exchange -> {
          String auth = exchange.getRequestHeaders().getFirst("Authorization");
          String contentType = exchange.getRequestHeaders().getFirst("Content-Type");
          byte[] reqBody = exchange.getRequestBody().readAllBytes();
          String bodyStr = new String(reqBody, StandardCharsets.UTF_8);

          String responseJson =
              ("Bearer test-stt-key".equals(auth)
                      && contentType != null
                      && contentType.startsWith("multipart/form-data")
                      && bodyStr.contains("SenseVoiceSmall"))
                  ? "{\"text\":\"今晚前把评审稿发出去，顺便取个快递\"}"
                  : "{\"text\":\"\"}";
          byte[] resp = responseJson.getBytes(StandardCharsets.UTF_8);
          exchange.getResponseHeaders().add("Content-Type", "application/json");
          exchange.sendResponseHeaders(200, resp.length);
          try (OutputStream os = exchange.getResponseBody()) {
            os.write(resp);
          }
        });
    server.start();
    try {
      String baseUrl = "http://127.0.0.1:" + server.getAddress().getPort() + "/v1";
      AiProperties props =
          new AiProperties(
              true,
              null,
              null,
              "deepseek-chat",
              15,
              30,
              true,
              10,
              300,
              1500,
              50,
              baseUrl,
              "test-stt-key",
              "FunAudioLLM/SenseVoiceSmall");
      AiOrchestrator orchestrator = buildOrchestrator(props);
      assertThat(orchestrator.status(7L, false).sttConfigured()).isTrue();

      VoiceTranscribeResponse result =
          orchestrator.transcribeVoice(
              7L,
              false,
              "fake-webm-bytes".getBytes(StandardCharsets.UTF_8),
              "clip.webm",
              "audio/webm");
      assertThat(result.text()).isEqualTo("今晚前把评审稿发出去，顺便取个快递");
      assertThat(result.model()).isEqualTo("FunAudioLLM/SenseVoiceSmall");
    } finally {
      server.stop(0);
    }
  }

  private AiOrchestrator buildOrchestrator(AiProperties props) {
    return new AiOrchestrator(
        props,
        new AiRateLimiter(props, FIXED_CLOCK),
        new AiCircuitBreaker(FIXED_CLOCK),
        new PromptRegistry(),
        new OpenAiCompatibleClient(props),
        new SpeechToTextClient(props),
        new HeuristicDemoProvider(),
        new AiAuditService(mock(AiInvocationMapper.class)),
        new AiContextAssembler(
            mock(TaskMapper.class),
            mock(DailyStatisticsService.class),
            mock(DailyReviewMapper.class),
            mock(WeeklyReviewService.class)),
        new MorningBriefingCache(FIXED_CLOCK),
        mock(TaskMapper.class),
        FIXED_CLOCK);
  }
}
