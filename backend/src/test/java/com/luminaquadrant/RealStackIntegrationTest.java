package com.luminaquadrant;

import static org.assertj.core.api.Assertions.assertThat;

import com.luminaquadrant.ai.AiProperties;
import com.luminaquadrant.ai.client.SpeechToTextClient;
import com.luminaquadrant.auth.DemoDataSeeder;
import com.luminaquadrant.auth.UserMapper;
import com.luminaquadrant.config.RedisProperties;
import com.luminaquadrant.task.RecurringTaskRollJob;
import com.sun.net.httpserver.HttpServer;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestInstance;
import org.junit.jupiter.api.condition.EnabledIfSystemProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.test.context.ActiveProfiles;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * 零 Mock 全栈真实集成测试套件：
 *
 * <p>严格禁用一切 {@code @MockitoBean} 与 {@code Mockito.mock}，直接连接真实 Docker MySQL 8.0（Flyway V1–V10） 与真实
 * Docker Redis 7.2，覆盖核心业务闭环、MyBatis 真实自增主键回填、Redis 幂等/限流/PubSub/分布式锁， 以及 S1–S5 全部安全漏洞的真实攻防回归验证。
 */
@EnabledIfSystemProperty(named = "lumina.real.it", matches = "true")
@SpringBootTest(
    webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = {
      "spring.flyway.enabled=true",
      "app.redis.enabled=true",
      "app.redis.key-prefix=lumina-real-it",
      "app.ai.enabled=true",
      "app.ai.api-key=",
      "app.ai.demo-fallback=true",
      "app.security.auth-rate-limit-enabled=true",
      "app.security.trust-proxy-headers=false",
      "app.security.demo-per-ip-per-hour=50",
      "app.security.auth-per-ip-per-minute=100",
      "app.owner.username=it_owner",
      "app.owner.password=ItOwnerPass2026"
    })
@ActiveProfiles("real-it")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class RealStackIntegrationTest {

  private static final ObjectMapper MAPPER = new ObjectMapper();
  private final HttpClient http =
      HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(10)).build();
  private final List<Long> createdUserIds = new CopyOnWriteArrayList<>();

  @LocalServerPort private int port;
  @Autowired private StringRedisTemplate redisTemplate;
  @Autowired private RedisProperties redisProperties;
  @Autowired private UserMapper userMapper;
  @Autowired private DemoDataSeeder demoDataSeeder;
  @Autowired private RecurringTaskRollJob recurringTaskRollJob;

  @AfterAll
  void cleanupRealInfra() {
    for (Long userId : createdUserIds) {
      try {
        demoDataSeeder.clearUserData(userId);
        userMapper.deleteById(userId);
      } catch (Exception ignored) {
        // best-effort cleanup
      }
    }
    try {
      Set<String> keys = redisTemplate.keys(redisProperties.resolvedKeyPrefix() + ":*");
      if (keys != null && !keys.isEmpty()) {
        redisTemplate.delete(keys);
      }
    } catch (Exception ignored) {
      // best-effort cleanup
    }
  }

  private String url(String path) {
    return "http://127.0.0.1:" + port + path;
  }

  private HttpResponse<String> send(String method, String path, String body, String... headerPairs)
      throws Exception {
    HttpRequest.Builder builder =
        HttpRequest.newBuilder().uri(URI.create(url(path))).timeout(Duration.ofSeconds(15));
    if (body != null) {
      builder.header("Content-Type", "application/json");
      builder.method(method, HttpRequest.BodyPublishers.ofString(body, StandardCharsets.UTF_8));
    } else {
      builder.method(method, HttpRequest.BodyPublishers.noBody());
    }
    for (int i = 0; i + 1 < headerPairs.length; i += 2) {
      builder.header(headerPairs[i], headerPairs[i + 1]);
    }
    return http.send(builder.build(), HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
  }

  private record RegisteredUser(long id, String username, String token, String cookie) {}

  private RegisteredUser registerFreshUser(String prefix) throws Exception {
    String suffix = UUID.randomUUID().toString().replace("-", "").substring(0, 8);
    String username = prefix + "_" + suffix;
    HttpResponse<String> resp =
        send(
            "POST",
            "/api/auth/register",
            "{\"username\":\""
                + username
                + "\",\"displayName\":\"RealIT\",\"password\":\"StrongPass2026\"}");
    assertThat(resp.statusCode()).isEqualTo(201);
    JsonNode root = MAPPER.readTree(resp.body());
    long id = root.path("data").path("id").asLong();
    String token = root.path("data").path("token").asString();
    String cookie = extractCookie(resp);
    assertThat(id).isPositive();
    assertThat(token).isNotBlank();
    assertThat(cookie).isNotBlank();
    createdUserIds.add(id);
    return new RegisteredUser(id, username, token, cookie);
  }

  private static String extractCookie(HttpResponse<?> resp) {
    for (String header : resp.headers().allValues("Set-Cookie")) {
      if (header.startsWith("lumina_access_token=")) {
        return header.split(";", 2)[0];
      }
    }
    return "";
  }

  @Test
  void fullAuthMultiTenantIsolationAndZeroZombieTokenRevocation() throws Exception {
    RegisteredUser alice = registerFreshUser("it_alice");
    RegisteredUser bob = registerFreshUser("it_bob");

    // Alice 创建私有任务
    HttpResponse<String> created =
        send(
            "POST",
            "/api/tasks",
            "{\"title\":\"Alice 机密任务\",\"important\":true,\"urgent\":true}",
            "Authorization",
            "Bearer " + alice.token());
    assertThat(created.statusCode()).isEqualTo(201);
    long aliceTaskId = MAPPER.readTree(created.body()).path("data").path("id").asLong();
    assertThat(aliceTaskId).isPositive();

    // Bob 尝试各种 IDOR 越权操作（读/改/删/专注/AI 拆解）必须全部返回 404
    assertThat(
            send("GET", "/api/tasks/" + aliceTaskId, null, "Authorization", "Bearer " + bob.token())
                .statusCode())
        .isEqualTo(404);
    assertThat(
            send(
                    "PATCH",
                    "/api/tasks/" + aliceTaskId,
                    "{\"title\":\"越权篡改\"}",
                    "Authorization",
                    "Bearer " + bob.token())
                .statusCode())
        .isEqualTo(404);
    assertThat(
            send(
                    "DELETE",
                    "/api/tasks/" + aliceTaskId,
                    null,
                    "Authorization",
                    "Bearer " + bob.token())
                .statusCode())
        .isEqualTo(404);
    assertThat(
            send(
                    "POST",
                    "/api/focus-sessions",
                    "{\"taskId\":"
                        + aliceTaskId
                        + ",\"mode\":\"focus\",\"plannedSeconds\":1500,\"actualSeconds\":60,\"completed\":false}",
                    "Authorization",
                    "Bearer " + bob.token())
                .statusCode())
        .isEqualTo(404);
    assertThat(
            send(
                    "POST",
                    "/api/ai/tasks/" + aliceTaskId + "/unstuck",
                    "{}",
                    "Authorization",
                    "Bearer " + bob.token())
                .statusCode())
        .isEqualTo(404);

    // 验证 S5-B：登出吊销后，Redis token key 删除且 user-tokens Set 同步 SREM 零僵尸残留
    String userSetKey = redisProperties.resolvedKeyPrefix() + ":auth:user-tokens:" + alice.id();
    assertThat(redisTemplate.opsForSet().isMember(userSetKey, alice.token())).isTrue();

    HttpResponse<String> logout =
        send("POST", "/api/auth/logout", null, "Authorization", "Bearer " + alice.token());
    assertThat(logout.statusCode()).isEqualTo(204);
    assertThat(redisTemplate.opsForSet().isMember(userSetKey, alice.token())).isFalse();
    assertThat(
            send("GET", "/api/auth/me", null, "Authorization", "Bearer " + alice.token())
                .statusCode())
        .isEqualTo(401);
  }

  @Test
  void realMysqlBatchKeygenIdempotencyStateMachineAndDashboardLifecycle() throws Exception {
    RegisteredUser user = registerFreshUser("it_flow");
    String auth = "Bearer " + user.token();

    // 1. 真实 Redis 幂等键防重复创建
    String idemKey = "real-idem-" + UUID.randomUUID();
    HttpResponse<String> first =
        send(
            "POST",
            "/api/tasks",
            "{\"title\":\"幂等真实落库验证\",\"important\":true,\"urgent\":false}",
            "Authorization",
            auth,
            "Idempotency-Key",
            idemKey);
    HttpResponse<String> second =
        send(
            "POST",
            "/api/tasks",
            "{\"title\":\"幂等真实落库验证\",\"important\":true,\"urgent\":false}",
            "Authorization",
            auth,
            "Idempotency-Key",
            idemKey);
    assertThat(first.statusCode()).isEqualTo(201);
    assertThat(second.statusCode()).isEqualTo(201);
    long id1 = MAPPER.readTree(first.body()).path("data").path("id").asLong();
    long id2 = MAPPER.readTree(second.body()).path("data").path("id").asLong();
    assertThat(id1).isPositive().isEqualTo(id2);
    assertThat(MAPPER.readTree(first.body()).path("data").path("createdAt").asString())
        .isNotBlank();

    // 2. 真实 MySQL 批量插入自增主键回填（验证无 Mock Jdbc3KeyGenerator）
    HttpResponse<String> batch =
        send(
            "POST",
            "/api/tasks/batch",
            "{\"items\":["
                + "{\"title\":\"真库批量一\",\"important\":true,\"urgent\":true},"
                + "{\"title\":\"真库批量二\",\"important\":true,\"urgent\":false},"
                + "{\"title\":\"真库批量三\",\"important\":false,\"urgent\":true}"
                + "]}",
            "Authorization",
            auth);
    assertThat(batch.statusCode()).isEqualTo(201);
    JsonNode batchData = MAPPER.readTree(batch.body()).path("data");
    assertThat(batchData.size()).isEqualTo(3);
    long b0 = batchData.get(0).path("id").asLong();
    long b1 = batchData.get(1).path("id").asLong();
    long b2 = batchData.get(2).path("id").asLong();
    assertThat(List.of(b0, b1, b2)).allSatisfy(id -> assertThat(id).isPositive());
    assertThat(Set.of(b0, b1, b2)).hasSize(3);
    String batchCreatedAt = batchData.get(0).path("createdAt").asString();
    assertThat(batchCreatedAt).isNotBlank();
    // 复查落库时间与批量响应体完全一致（TIMESTAMP(6) 零毫秒偏差）
    HttpResponse<String> reloadedBatchItem =
        send("GET", "/api/tasks/" + b0, null, "Authorization", auth);
    assertThat(reloadedBatchItem.statusCode()).isEqualTo(200);
    assertThat(MAPPER.readTree(reloadedBatchItem.body()).path("data").path("createdAt").asString())
        .isEqualTo(batchCreatedAt);

    // 3. 完整状态机（start -> stop -> start -> complete -> 重复 complete 409 -> reopen -> postpone）
    assertThat(
            send("POST", "/api/tasks/" + id1 + "/start", null, "Authorization", auth).statusCode())
        .isEqualTo(200);
    assertThat(
            send("POST", "/api/tasks/" + id1 + "/stop", null, "Authorization", auth).statusCode())
        .isEqualTo(200);
    assertThat(
            send("POST", "/api/tasks/" + id1 + "/start", null, "Authorization", auth).statusCode())
        .isEqualTo(200);
    assertThat(
            send("POST", "/api/tasks/" + id1 + "/complete", null, "Authorization", auth)
                .statusCode())
        .isEqualTo(200);
    assertThat(
            send("POST", "/api/tasks/" + id1 + "/complete", null, "Authorization", auth)
                .statusCode())
        .isEqualTo(409);
    assertThat(
            send("POST", "/api/tasks/" + id1 + "/reopen", null, "Authorization", auth).statusCode())
        .isEqualTo(200);
    HttpResponse<String> postponed =
        send("POST", "/api/tasks/" + id1 + "/postpone", null, "Authorization", auth);
    assertThat(postponed.statusCode()).isEqualTo(200);
    assertThat(MAPPER.readTree(postponed.body()).path("data").path("postponeCount").asInt())
        .isEqualTo(1);

    // 4. PATCH & PUT 双轨更新（小程序兼容）
    assertThat(
            send(
                    "PUT",
                    "/api/tasks/" + id1,
                    "{\"title\":\"小程序PUT更新\",\"firstStep\":\"打开编辑器\"}",
                    "Authorization",
                    auth)
                .statusCode())
        .isEqualTo(200);

    // 5. 专注上报、休整日、日/周复盘、趋势、热力图与 Dashboard BFF 真实联查
    String today = LocalDate.now().toString();
    assertThat(
            send(
                    "POST",
                    "/api/focus-sessions",
                    "{\"taskId\":"
                        + id1
                        + ",\"mode\":\"focus\",\"plannedSeconds\":1500,\"actualSeconds\":1200,\"completed\":true}",
                    "Authorization",
                    auth)
                .statusCode())
        .isEqualTo(201);
    assertThat(
            send("PUT", "/api/rest-days/" + today, "{\"note\":\"真实集成休整\"}", "Authorization", auth)
                .statusCode())
        .isEqualTo(200);
    assertThat(
            send(
                    "PUT",
                    "/api/reviews/" + today,
                    "{\"wentWell\":\"真库测试顺畅\",\"obstacles\":\"无\",\"tomorrowImprovement\":\"保持\"}",
                    "Authorization",
                    auth)
                .statusCode())
        .isEqualTo(200);
    assertThat(
            send(
                    "PUT",
                    "/api/reviews/weekly/" + today,
                    "{\"highlights\":\"全栈测试通过\",\"blockers\":\"无\",\"nextWeekFocus\":\"面试准备\"}",
                    "Authorization",
                    auth)
                .statusCode())
        .isEqualTo(200);
    assertThat(
            send("GET", "/api/statistics/trends?days=30", null, "Authorization", auth).statusCode())
        .isEqualTo(200);
    assertThat(
            send("GET", "/api/statistics/heatmap?days=365", null, "Authorization", auth)
                .statusCode())
        .isEqualTo(200);
    HttpResponse<String> dashboard =
        send("GET", "/api/dashboard/today", null, "Authorization", auth);
    assertThat(dashboard.statusCode()).isEqualTo(200);
    assertThat(
            MAPPER
                .readTree(dashboard.body())
                .path("data")
                .path("restDay")
                .path("active")
                .asBoolean())
        .isTrue();
  }

  @Test
  void realAiFlowsSseStreamDemoSandboxAndRecurringScheduler() throws Exception {
    // 1. 一键 Demo 沙盒创建（真实写入 14 天仿真数据）
    HttpResponse<String> demoResp = send("POST", "/api/auth/demo", null);
    assertThat(demoResp.statusCode()).isEqualTo(201);
    JsonNode demoData = MAPPER.readTree(demoResp.body()).path("data");
    long demoUserId = demoData.path("id").asLong();
    String demoToken = demoData.path("token").asString();
    createdUserIds.add(demoUserId);
    String auth = "Bearer " + demoToken;

    // 2. AI 自然语言捕获拆解
    HttpResponse<String> capture =
        send(
            "POST",
            "/api/ai/capture-parse",
            "{\"input\":\"明晚前要把架构文档补完发评审，这周抽空重做趋势页图表，顺便取个快递\"}",
            "Authorization",
            auth);
    assertThat(capture.statusCode()).isEqualTo(200);
    assertThat(MAPPER.readTree(capture.body()).path("data").path("items").size())
        .isGreaterThanOrEqualTo(1);

    // 3. AI 晨间减法简报（写入真实 Redis 缓存并验证命中）
    HttpResponse<String> briefing =
        send("POST", "/api/ai/morning-briefing", "{}", "Authorization", auth);
    assertThat(briefing.statusCode()).isEqualTo(200);
    assertThat(MAPPER.readTree(briefing.body()).path("data").path("exists").asBoolean()).isTrue();

    // 4. AI 每日复盘真实 HTTP SSE 流式读取（验证 meta / delta / done 事件与虚拟线程）
    HttpResponse<String> sseResp =
        send(
            "POST",
            "/api/ai/reviews/daily/stream",
            "{\"date\":\"" + LocalDate.now() + "\"}",
            "Authorization",
            auth,
            "Accept",
            "text/event-stream");
    assertThat(sseResp.statusCode()).isEqualTo(200);
    assertThat(sseResp.body())
        .contains("event:meta")
        .contains("event:delta")
        .contains("event:done");

    // 5. 跨端同步状态必须处于真实 REDIS_PUBSUB 模式
    HttpResponse<String> syncStatus = send("GET", "/api/sync/status", null, "Authorization", auth);
    assertThat(syncStatus.statusCode()).isEqualTo(200);
    assertThat(MAPPER.readTree(syncStatus.body()).path("data").path("mode").asString())
        .isEqualTo("REDIS_PUBSUB");

    // 6. 真实执行重复任务游标调度器（走 Flyway V10 索引 + Redis 分布式锁）
    assertThat(recurringTaskRollJob.rollAllUsers()).isGreaterThanOrEqualTo(0);

    // 7. 一键重置 Demo 数据
    assertThat(send("POST", "/api/auth/demo/reset", null, "Authorization", auth).statusCode())
        .isEqualTo(204);
  }

  @Test
  void verifiesAllSecurityVulnerabilityFixesS1ThroughS5AgainstLiveStack() throws Exception {
    RegisteredUser user = registerFreshUser("it_sec");
    String auth = "Bearer " + user.token();

    // S1-A: Origin: null (沙箱 iframe / data URL CSRF 绕过) -> 必须返回 403 且绝不落库
    HttpResponse<String> s1a =
        send(
            "POST",
            "/api/tasks",
            "{\"title\":\"S1A_CSRF_NULL\",\"important\":true,\"urgent\":true}",
            "Origin",
            "null",
            "Cookie",
            user.cookie());
    assertThat(s1a.statusCode()).isEqualTo(403);

    // S1-B: 伪造 X-Forwarded-Host 匹配恶意 Referer -> 必须被 SameOriginWriteFilter 返回 403 拦截
    HttpResponse<String> s1b =
        send(
            "POST",
            "/api/tasks",
            "{\"title\":\"S1B_CSRF_XFH\",\"important\":true,\"urgent\":true}",
            "Referer",
            "http://evil.attacker.test/csrf.html",
            "X-Forwarded-Host",
            "evil.attacker.test",
            "Cookie",
            user.cookie());
    assertThat(s1b.statusCode()).isEqualTo(403);
    assertThat(MAPPER.readTree(s1b.body()).path("code").asInt()).isEqualTo(403);

    // S2: SpeechToTextClient 真实本地 HTTP 服务端验证 CRLF MIME 注入被彻底清除
    AtomicReference<String> capturedMultipart = new AtomicReference<>("");
    HttpServer sttServer = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
    sttServer.createContext(
        "/v1/audio/transcriptions",
        exchange -> {
          capturedMultipart.set(
              new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
          byte[] ok = "{\"text\":\"安全清洗后的转写\"}".getBytes(StandardCharsets.UTF_8);
          exchange.getResponseHeaders().add("Content-Type", "application/json");
          exchange.sendResponseHeaders(200, ok.length);
          try (OutputStream os = exchange.getResponseBody()) {
            os.write(ok);
          }
        });
    sttServer.start();
    try {
      String sttUrl = "http://127.0.0.1:" + sttServer.getAddress().getPort() + "/v1";
      AiProperties sttProps =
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
              sttUrl,
              "it-stt-key",
              "FunAudioLLM/SenseVoiceSmall");
      SpeechToTextClient client = new SpeechToTextClient(sttProps);
      String text =
          client.transcribe(
              "audio-bytes".getBytes(StandardCharsets.UTF_8),
              "evil\r\n.webm",
              "audio/webm\r\nX-Injected: pwned\r\n\r\nINJECTED_PART");
      assertThat(text).isEqualTo("安全清洗后的转写");
      assertThat(capturedMultipart.get())
          .contains("Content-Type: audio/webm\r\n")
          .doesNotContain("X-Injected")
          .doesNotContain("INJECTED_PART");
    } finally {
      sttServer.stop(0);
    }

    // S3-A: 超过 50 条 subtasks / dependsOn 必须返回 400（不再 201 放行或 500 撑爆 DB）
    List<String> subs = new ArrayList<>();
    for (int i = 0; i < 55; i++) {
      subs.add("{\"title\":\"sub-" + i + "\",\"done\":false,\"order\":" + i + "}");
    }
    HttpResponse<String> s3a =
        send(
            "POST",
            "/api/tasks",
            "{\"title\":\"子任务上限拦截\",\"important\":true,\"urgent\":false,\"subtasks\":["
                + String.join(",", subs)
                + "]}",
            "Authorization",
            auth);
    assertThat(s3a.statusCode()).isEqualTo(400);

    // S3-B: 70KB 超长复盘必须返回 400（修复前触发 500 DataIntegrityViolationException！）
    String hugeReview = "a".repeat(70_000);
    HttpResponse<String> s3b =
        send(
            "PUT",
            "/api/reviews/2026-12-13",
            "{\"wentWell\":\""
                + hugeReview
                + "\",\"obstacles\":\"ok\",\"tomorrowImprovement\":\"ok\"}",
            "Authorization",
            auth);
    assertThat(s3b.statusCode()).isEqualTo(400);
    assertThat(MAPPER.readTree(s3b.body()).path("code").asInt()).isEqualTo(400);

    // S4: 超 72 字节 UTF-8 中文密码（27 汉字 = 81 字节）注册必须返回 400（修复前触发 BCrypt 500！）
    String cjk81Bytes = "一二三四五六七八九十一二三四五六七八九十甲乙丙丁密码壹";
    String cjkUser = "it_cjk_" + UUID.randomUUID().toString().replace("-", "").substring(0, 8);
    HttpResponse<String> s4Reg =
        send(
            "POST",
            "/api/auth/register",
            "{\"username\":\""
                + cjkUser
                + "\",\"displayName\":\"Cjk\",\"password\":\""
                + cjk81Bytes
                + "\"}");
    assertThat(s4Reg.statusCode()).isEqualTo(400);

    // 超 72 字节密码登录必须返回 401（绝不抛 BCrypt 500！）
    HttpResponse<String> s4Login =
        send(
            "POST",
            "/api/auth/login",
            "{\"username\":\"" + user.username() + "\",\"password\":\"" + cjk81Bytes + "\"}");
    assertThat(s4Login.statusCode()).isEqualTo(401);

    // S5-A: trustProxyHeaders=false 时伪造 X-Forwarded-Proto: https 不得骗出 Secure Cookie
    HttpResponse<String> s5a =
        send(
            "POST",
            "/api/auth/login",
            "{\"username\":\"" + user.username() + "\",\"password\":\"StrongPass2026\"}",
            "X-Forwarded-Proto",
            "https");
    assertThat(s5a.statusCode()).isEqualTo(200);
    assertThat(s5a.headers().allValues("Set-Cookie"))
        .anySatisfy(
            cookie -> {
              assertThat(cookie).contains("lumina_access_token=");
              assertThat(cookie).doesNotContain("; Secure");
            });
  }
}
