package com.luminaquadrant.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.asyncDispatch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.luminaquadrant.auth.OwnerAccountInitializer;
import com.luminaquadrant.auth.TestAuthCookieHelper;
import com.luminaquadrant.auth.UserEntity;
import com.luminaquadrant.auth.UserMapper;
import com.luminaquadrant.focus.FocusSessionMapper;
import com.luminaquadrant.restday.RestDayMapper;
import com.luminaquadrant.review.DailyReviewMapper;
import com.luminaquadrant.review.WeeklyReviewMapper;
import com.luminaquadrant.task.TaskEntity;
import com.luminaquadrant.task.TaskMapper;
import jakarta.servlet.http.Cookie;
import java.time.Instant;
import java.util.List;
import javax.sql.DataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(
    properties = {
      "spring.flyway.enabled=false",
      "management.health.db.enabled=false",
      "app.ai.api-key=",
      "app.ai.demo-fallback=true"
    })
@AutoConfigureMockMvc
class AiControllerIntegrationTest {

  @Autowired private MockMvc mockMvc;
  @Autowired private PasswordEncoder passwordEncoder;
  @MockitoBean private DataSource dataSource;
  @MockitoBean private OwnerAccountInitializer ownerAccountInitializer;
  @MockitoBean private UserMapper userMapper;
  @MockitoBean private TaskMapper taskMapper;
  @MockitoBean private FocusSessionMapper focusSessionMapper;
  @MockitoBean private DailyReviewMapper dailyReviewMapper;
  @MockitoBean private WeeklyReviewMapper weeklyReviewMapper;
  @MockitoBean private RestDayMapper restDayMapper;
  @MockitoBean private AiInvocationMapper aiInvocationMapper;

  @BeforeEach
  void setUp() {
    UserEntity user = new UserEntity();
    user.setId(7L);
    user.setUsername("owner");
    user.setDisplayName("Owner");
    user.setPasswordHash(passwordEncoder.encode("correct-password"));
    user.setDemo(false);
    when(userMapper.selectOne(any())).thenReturn(user);
    when(userMapper.selectById(7L)).thenReturn(user);
    when(taskMapper.selectList(any())).thenReturn(List.of());
    when(focusSessionMapper.selectList(any())).thenReturn(List.of());
    when(dailyReviewMapper.selectList(any())).thenReturn(List.of());
    when(weeklyReviewMapper.selectOne(any())).thenReturn(null);
    when(restDayMapper.selectOne(any())).thenReturn(null);
    when(restDayMapper.selectList(any())).thenReturn(List.of());
  }

  @Test
  void requiresAuthenticationForAiEndpoints() throws Exception {
    mockMvc.perform(get("/api/ai/status")).andExpect(status().isUnauthorized());
    mockMvc
        .perform(
            post("/api/ai/capture-parse")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"input\":\"测试\"}"))
        .andExpect(status().isUnauthorized());
  }

  @Test
  void statusCaptureAndUnstuckWorkEndToEnd() throws Exception {
    Cookie authCookie = loginCookie();

    mockMvc
        .perform(get("/api/ai/status").cookie(authCookie))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.code").value(200))
        .andExpect(jsonPath("$.data.enabled").value(true))
        .andExpect(jsonPath("$.data.engineMode").value("DEMO_FALLBACK"));

    mockMvc
        .perform(
            post("/api/ai/capture-parse")
                .cookie(authCookie)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"input\":\"今晚前把评审稿发出去，另外这周学一下 Redis\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.data.items.length()").value(2))
        .andExpect(jsonPath("$.data.items[0].quadrant").value("Q1"))
        .andExpect(jsonPath("$.data.items[1].quadrant").value("Q2"));

    TaskEntity stuck = new TaskEntity();
    stuck.setId(33L);
    stuck.setUserId(7L);
    stuck.setTitle("重构核心测试链路");
    stuck.setImportant(true);
    stuck.setUrgent(false);
    stuck.setPostponeCount(2);
    stuck.setCreatedAt(Instant.now().minusSeconds(4 * 86400L));
    when(taskMapper.selectOne(any())).thenReturn(stuck);

    mockMvc
        .perform(
            post("/api/ai/tasks/33/unstuck")
                .cookie(authCookie)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"userNote\":\"不知道先改哪个文件\"}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.data.microSteps.length()").value(3))
        .andExpect(jsonPath("$.data.strategicAction").value("KEEP"));

    mockMvc
        .perform(get("/api/ai/morning-briefing?date=2026-12-07").cookie(authCookie))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.data.exists").value(false));

    mockMvc
        .perform(
            post("/api/ai/morning-briefing")
                .cookie(authCookie)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"date\":\"2026-12-07\",\"forceRefresh\":true}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.data.exists").value(true))
        .andExpect(jsonPath("$.data.tier").value("QUIET_YESTERDAY"));
  }

  @Test
  void streamsDailyAndWeeklyReviewEventsOverSse() throws Exception {
    Cookie authCookie = loginCookie();

    MvcResult dailyAsync =
        mockMvc
            .perform(
                post("/api/ai/reviews/daily/stream")
                    .cookie(authCookie)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"date\":\"2026-12-02\"}"))
            .andExpect(request().asyncStarted())
            .andReturn();
    dailyAsync.getAsyncResult(5000);
    String dailyBody =
        mockMvc
            .perform(asyncDispatch(dailyAsync))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(dailyBody).contains("event:meta", "event:delta", "event:done", "wentWell");

    MvcResult weeklyAsync =
        mockMvc
            .perform(
                post("/api/ai/reviews/weekly/stream")
                    .cookie(authCookie)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"date\":\"2026-12-02\"}"))
            .andExpect(request().asyncStarted())
            .andReturn();
    weeklyAsync.getAsyncResult(5000);
    String weeklyBody =
        mockMvc
            .perform(asyncDispatch(weeklyAsync))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(weeklyBody).contains("event:meta", "event:delta", "event:done", "highlights");
  }

  @Test
  void streamDailyReviewWorksWithStatelessBearerTokenWithoutCookie() throws Exception {
    MvcResult loginResult =
        mockMvc
            .perform(
                post("/api/auth/login")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"username\":\"owner\",\"password\":\"correct-password\"}"))
            .andExpect(status().isOk())
            .andReturn();
    String token =
        new ObjectMapper()
            .readTree(loginResult.getResponse().getContentAsString())
            .path("data")
            .path("token")
            .asString();
    assertThat(token).isNotBlank();

    // 不携带任何 Session Cookie，模拟真实微信小程序纯 Bearer Token 调用异步 SSE 接口
    MvcResult dailyAsync =
        mockMvc
            .perform(
                post("/api/ai/reviews/daily/stream")
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"date\":\"2026-12-02\"}"))
            .andExpect(request().asyncStarted())
            .andReturn();
    dailyAsync.getAsyncResult(5000);
    String dailyBody =
        mockMvc
            .perform(asyncDispatch(dailyAsync))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString();
    assertThat(dailyBody).contains("event:meta", "event:delta", "event:done", "wentWell");
  }

  private Cookie loginCookie() throws Exception {
    MvcResult result =
        mockMvc
            .perform(
                post("/api/auth/login")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"username\":\"owner\",\"password\":\"correct-password\"}"))
            .andExpect(status().isOk())
            .andReturn();
    return TestAuthCookieHelper.extractAccessCookie(result);
  }
}
