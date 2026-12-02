package com.luminaquadrant.ai.client;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.luminaquadrant.ai.AiProperties;
import com.luminaquadrant.common.api.ApiException;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

class OpenAiCompatibleClientTest {

  private HttpServer server;

  @AfterEach
  void tearDown() {
    if (server != null) {
      server.stop(0);
    }
  }

  @Test
  void completesJsonStripsCodeFenceAndExtractsUsage() throws Exception {
    server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.createContext(
        "/v1/chat/completions",
        exchange -> {
          String auth = exchange.getRequestHeaders().getFirst("Authorization");
          assertThat(auth).isEqualTo("Bearer test-secret");
          String responseJson =
              """
              {
                "model": "mock-deepseek",
                "choices": [{
                  "message": {
                    "content": "```json\\n{\\"items\\":[{\\"title\\":\\"完成架构评审\\",\\"quadrant\\":\\"Q1\\",\\"rationale\\":\\"明晚截止\\",\\"plannedDate\\":\\"2026-12-03\\",\\"estimateMinutes\\":45,\\"firstStep\\":\\"打开 PPT 模板\\",\\"subtasks\\":[\\"画架构图\\"],\\"tags\\":[\\"架构\\"]}]}\\n```"
                  }
                }],
                "usage": { "prompt_tokens": 120, "completion_tokens": 85 }
              }
              """;
          byte[] bytes = responseJson.getBytes(StandardCharsets.UTF_8);
          exchange.getResponseHeaders().set("Content-Type", "application/json");
          exchange.sendResponseHeaders(200, bytes.length);
          try (OutputStream out = exchange.getResponseBody()) {
            out.write(bytes);
          }
        });
    server.start();

    OpenAiCompatibleClient client = new OpenAiCompatibleClient(propertiesFor(server));
    LlmResult result = client.completeJson("sys", "user");

    assertThat(result.model()).isEqualTo("mock-deepseek");
    assertThat(result.promptTokens()).isEqualTo(120);
    assertThat(result.completionTokens()).isEqualTo(85);
    var drafts = AiResponseParsers.parseCaptureDrafts(result.content(), LocalDate.of(2026, 12, 2));
    assertThat(drafts).hasSize(1);
    assertThat(drafts.getFirst().title()).isEqualTo("完成架构评审");
    assertThat(drafts.getFirst().firstStep()).isEqualTo("打开 PPT 模板");
  }

  @Test
  void retriesWithoutResponseFormatWhenUpstreamRejectsWith400() throws Exception {
    AtomicInteger calls = new AtomicInteger();
    server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.createContext(
        "/v1/chat/completions",
        exchange -> {
          int attempt = calls.incrementAndGet();
          String body =
              new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
          if (attempt == 1) {
            assertThat(body).contains("response_format");
            exchange.sendResponseHeaders(400, -1);
            exchange.close();
            return;
          }
          assertThat(body).doesNotContain("response_format");
          byte[] ok =
              "{\"choices\":[{\"message\":{\"content\":\"{\\\"items\\\":[]}\"}}]}"
                  .getBytes(StandardCharsets.UTF_8);
          exchange.sendResponseHeaders(200, ok.length);
          try (OutputStream out = exchange.getResponseBody()) {
            out.write(ok);
          }
        });
    server.start();

    OpenAiCompatibleClient client = new OpenAiCompatibleClient(propertiesFor(server));
    LlmResult result = client.completeJson("sys", "user");

    assertThat(calls.get()).isEqualTo(2);
    assertThat(result.content()).isEqualTo("{\"items\":[]}");
  }

  @Test
  void streamsSseDeltasAndRoutesIntoReviewSections() throws Exception {
    server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.createContext(
        "/v1/chat/completions",
        exchange -> {
          String sse =
              """
              data: {"choices":[{"delta":{"content":"[SECTION:wentWell]\\n上午完成"}}]}

              data: {"choices":[{"delta":{"content":"核心重构。\\n[SECTION:obstacles]\\n下午被打断。\\n[SECTION:tomorrowImprovement]\\n锁定专注块。\\n[SECTION:actions]\\n[{\\"title\\":\\"补单测\\",\\"quadrant\\":\\"Q2\\",\\"firstStep\\":\\"新建测试类\\",\\"estimateMinutes\\":25}]"}}]}

              data: [DONE]

              """;
          byte[] bytes = sse.getBytes(StandardCharsets.UTF_8);
          exchange.getResponseHeaders().set("Content-Type", "text/event-stream");
          exchange.sendResponseHeaders(200, bytes.length);
          try (OutputStream out = exchange.getResponseBody()) {
            out.write(bytes);
          }
        });
    server.start();

    OpenAiCompatibleClient client = new OpenAiCompatibleClient(propertiesFor(server));
    Map<String, StringBuilder> streamed = new LinkedHashMap<>();
    List<String> sectionOrder = List.of("wentWell", "obstacles", "tomorrowImprovement");
    AiResponseParsers.SectionStreamRouter router =
        new AiResponseParsers.SectionStreamRouter(
            sectionOrder,
            (sec, delta) -> streamed.computeIfAbsent(sec, k -> new StringBuilder()).append(delta));

    LlmResult result = client.streamText("sys", "user", router::accept);
    router.finish();

    assertThat(streamed.get("wentWell").toString()).contains("上午完成核心重构");
    assertThat(streamed.get("obstacles").toString()).contains("下午被打断");
    assertThat(streamed.get("tomorrowImprovement").toString()).contains("锁定专注块");
    var parsed = AiResponseParsers.parseStructuredReview(result.content(), sectionOrder);
    assertThat(parsed.suggestedTasks()).hasSize(1);
    assertThat(parsed.suggestedTasks().getFirst().title()).isEqualTo("补单测");
  }

  @Test
  void mapsUpstreamServerErrorTo502() throws IOException {
    server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    server.createContext(
        "/v1/chat/completions",
        exchange -> {
          exchange.sendResponseHeaders(500, -1);
          exchange.close();
        });
    server.start();

    OpenAiCompatibleClient client = new OpenAiCompatibleClient(propertiesFor(server));
    List<String> chunks = new ArrayList<>();

    assertThatThrownBy(() -> client.completeJson("sys", "user"))
        .isInstanceOfSatisfying(
            ApiException.class, error -> assertThat(error.getStatus().value()).isEqualTo(502));
    assertThatThrownBy(() -> client.streamText("sys", "user", chunks::add))
        .isInstanceOfSatisfying(
            ApiException.class, error -> assertThat(error.getStatus().value()).isEqualTo(502));
  }

  private AiProperties propertiesFor(HttpServer httpServer) {
    String baseUrl = "http://127.0.0.1:" + httpServer.getAddress().getPort() + "/v1";
    return new AiProperties(true, baseUrl, "test-secret", "mock-model", 10, 30, true);
  }
}
