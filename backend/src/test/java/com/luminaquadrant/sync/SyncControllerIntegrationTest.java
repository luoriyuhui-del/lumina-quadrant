package com.luminaquadrant.sync;

import static org.hamcrest.Matchers.containsString;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.luminaquadrant.ai.AiInvocationMapper;
import com.luminaquadrant.auth.OwnerAccountInitializer;
import com.luminaquadrant.auth.UserEntity;
import com.luminaquadrant.auth.UserMapper;
import com.luminaquadrant.focus.FocusSessionMapper;
import com.luminaquadrant.restday.RestDayMapper;
import com.luminaquadrant.review.DailyReviewMapper;
import com.luminaquadrant.review.WeeklyReviewMapper;
import com.luminaquadrant.task.TaskMapper;
import java.time.Instant;
import javax.sql.DataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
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
      "app.redis.enabled=false",
      "app.ai.api-key=",
      "app.ai.demo-fallback=true"
    })
@AutoConfigureMockMvc
class SyncControllerIntegrationTest {

  @Autowired private MockMvc mockMvc;
  @Autowired private PasswordEncoder passwordEncoder;
  @Autowired private ObjectMapper objectMapper;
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
  void setUpUser() {
    UserEntity user = new UserEntity();
    user.setId(77L);
    user.setUsername("sync_owner");
    user.setDisplayName("Sync Owner");
    user.setPasswordHash(passwordEncoder.encode("secret1234"));
    user.setDemo(false);
    user.setCreatedAt(Instant.now());
    when(userMapper.selectOne(any())).thenReturn(user);
    when(userMapper.selectById(77L)).thenReturn(user);
  }

  @Test
  void requiresAuthenticationForSyncEndpoints() throws Exception {
    mockMvc.perform(get("/api/sync/status")).andExpect(status().isUnauthorized());
    mockMvc.perform(get("/api/sync/events")).andExpect(status().isUnauthorized());
  }

  @Test
  void connectsToSseStreamAndReportsStatusWithBearerToken() throws Exception {
    MvcResult loginResult =
        mockMvc
            .perform(
                post("/api/auth/login")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"username\":\"sync_owner\",\"password\":\"secret1234\"}"))
            .andExpect(status().isOk())
            .andReturn();
    String token =
        objectMapper
            .readTree(loginResult.getResponse().getContentAsString())
            .path("data")
            .path("token")
            .asString();

    mockMvc
        .perform(
            get("/api/sync/events")
                .header("Authorization", "Bearer " + token)
                .header("X-Lumina-Client-Id", "web-tab-1"))
        .andExpect(status().isOk())
        .andExpect(content().string(containsString("event:connected")));

    mockMvc
        .perform(get("/api/sync/status").header("Authorization", "Bearer " + token))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.code").value(200))
        .andExpect(jsonPath("$.data.mode").value("LOCAL"));
  }
}
