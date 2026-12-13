package com.luminaquadrant.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.luminaquadrant.auth.AuthIpRateLimiter;
import com.luminaquadrant.auth.OwnerAccountInitializer;
import com.luminaquadrant.auth.UserEntity;
import com.luminaquadrant.auth.UserMapper;
import com.luminaquadrant.common.api.ApiException;
import com.luminaquadrant.task.TaskEntity;
import com.luminaquadrant.task.TaskMapper;
import com.luminaquadrant.task.TaskStatus;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import javax.sql.DataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(properties = {"spring.flyway.enabled=false", "management.health.db.enabled=false"})
@AutoConfigureMockMvc
class SecurityHardeningTest {

  private static final ObjectMapper MAPPER = new ObjectMapper();

  @Autowired private MockMvc mockMvc;
  @Autowired private PasswordEncoder passwordEncoder;
  @MockitoBean private DataSource dataSource;
  @MockitoBean private OwnerAccountInitializer ownerAccountInitializer;
  @MockitoBean private UserMapper userMapper;
  @MockitoBean private TaskMapper taskMapper;

  private String bearerToken;

  @BeforeEach
  void setUp() throws Exception {
    UserEntity owner = new UserEntity();
    owner.setId(7L);
    owner.setUsername("owner");
    owner.setDisplayName("Owner");
    owner.setPasswordHash(passwordEncoder.encode("correct-password"));
    owner.setDemo(false);
    when(userMapper.selectOne(any())).thenReturn(owner);
    when(userMapper.selectById(7L)).thenReturn(owner);

    MvcResult login =
        mockMvc
            .perform(
                post("/api/auth/login")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"username\":\"owner\",\"password\":\"correct-password\"}"))
            .andExpect(status().isOk())
            .andReturn();
    bearerToken =
        MAPPER
            .readTree(login.getResponse().getContentAsString())
            .path("data")
            .path("token")
            .asString();
  }

  @Test
  void rejectsCrossOriginCookieWriteButAllowsBearerAndSameOrigin() throws Exception {
    // 1. 跨站恶意外源 Origin 被 CORS 过滤链直接 403 拦截
    mockMvc
        .perform(
            post("/api/auth/logout").header(HttpHeaders.ORIGIN, "https://evil.attacker.example"))
        .andExpect(status().isForbidden());

    // 2. 伪造跨站 Referer（即使同时伪造 X-Forwarded-Host）写请求也被 SameOriginWriteFilter 精准拦截
    mockMvc
        .perform(
            post("/api/auth/logout")
                .header(HttpHeaders.REFERER, "https://evil.attacker.example/csrf.html")
                .header("X-Forwarded-Host", "evil.attacker.example"))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value(403));

    // 2.5 沙箱 iframe Origin: null 跨站写请求被精准拦截
    mockMvc
        .perform(post("/api/auth/logout").header(HttpHeaders.ORIGIN, "null"))
        .andExpect(status().isForbidden());

    // 3. 合法白名单 Origin 放行
    mockMvc
        .perform(
            post("/api/auth/login")
                .header(HttpHeaders.ORIGIN, "http://localhost:5174")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"owner\",\"password\":\"correct-password\"}"))
        .andExpect(status().isOk());

    // 4. 微信小程序官方 Referer（无 Origin）放行
    mockMvc
        .perform(
            post("/api/auth/login")
                .header(
                    HttpHeaders.REFERER,
                    "https://servicewechat.com/wx83367cdef9c28a43/devtools/page-frame.html")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"owner\",\"password\":\"correct-password\"}"))
        .andExpect(status().isOk());
  }

  @Test
  void taskEndpointSupportsPutForMiniProgramAndPaginatedListing() throws Exception {
    TaskEntity existing = new TaskEntity();
    existing.setId(101L);
    existing.setUserId(7L);
    existing.setTitle("旧标题");
    existing.setImportant(true);
    existing.setUrgent(false);
    existing.setStatus(TaskStatus.TODO);
    existing.setRepeatFreq("never");
    when(taskMapper.selectOne(any())).thenReturn(existing);
    when(taskMapper.selectCount(any())).thenReturn(1L);
    when(taskMapper.selectList(any())).thenReturn(List.of(existing));

    // 小程序 PUT 更新兼容
    mockMvc
        .perform(
            put("/api/tasks/101")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + bearerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\"微信端PUT更新\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.code").value(200))
        .andExpect(jsonPath("$.data.title").value("微信端PUT更新"));

    // 标准分页端点
    mockMvc
        .perform(
            get("/api/tasks/page?page=0&size=20")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + bearerToken))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.code").value(200))
        .andExpect(jsonPath("$.data.page").value(0))
        .andExpect(jsonPath("$.data.size").value(20))
        .andExpect(jsonPath("$.data.total").value(1))
        .andExpect(jsonPath("$.data.hasMore").value(false));
  }

  @Test
  void authIpRateLimiterBlocksDemoFloodFromSameIp() {
    SecurityProperties secProps = new SecurityProperties();
    secProps.setAuthRateLimitEnabled(true);
    secProps.setDemoPerIpPerHour(2);
    RedisProperties redisProps = new RedisProperties();
    redisProps.setEnabled(false);

    AuthIpRateLimiter limiter =
        new AuthIpRateLimiter(
            secProps,
            redisProps,
            new org.springframework.beans.factory.ObjectProvider<>() {
              @Override
              public org.springframework.data.redis.core.StringRedisTemplate getIfAvailable() {
                return null;
              }
            },
            Clock.fixed(Instant.parse("2026-12-02T12:00:00Z"), ZoneOffset.UTC));

    MockHttpServletRequest req = new MockHttpServletRequest();
    req.addHeader("X-Forwarded-For", "203.0.113.9, 10.0.0.1");

    limiter.checkDemo(req);
    limiter.checkDemo(req);
    assertThatThrownBy(() -> limiter.checkDemo(req))
        .isInstanceOf(ApiException.class)
        .satisfies(
            ex -> {
              ApiException apiEx = (ApiException) ex;
              assertThat(apiEx.getStatus()).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
              assertThat(apiEx.getCode()).isEqualTo("AUTH_RATE_LIMITED");
            });

    // 默认不信任代理头时忽略客户端伪造的 X-Forwarded-For
    MockHttpServletRequest spoofed = new MockHttpServletRequest();
    spoofed.setRemoteAddr("198.51.100.7");
    spoofed.addHeader("X-Forwarded-For", "1.2.3.4, 5.6.7.8");
    assertThat(AuthIpRateLimiter.resolveClientIp(spoofed, false)).isEqualTo("198.51.100.7");
    // 开启代理信任后取最右端代理追加的真实 IP（防左端伪造）
    assertThat(AuthIpRateLimiter.resolveClientIp(spoofed, true)).isEqualTo("5.6.7.8");
  }

  @Test
  void rejectsOversizedTaskNotesWith400ValidationFailed() throws Exception {
    String hugeNotes = "a".repeat(5001);
    String body =
        "{\"title\":\"校验超长备注\",\"notes\":\""
            + hugeNotes
            + "\",\"important\":true,\"urgent\":false}";
    mockMvc
        .perform(
            post("/api/tasks")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + bearerToken)
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value(400));
  }
}
