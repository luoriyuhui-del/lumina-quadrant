package com.luminaquadrant.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.luminaquadrant.focus.FocusSessionMapper;
import com.luminaquadrant.restday.RestDayMapper;
import com.luminaquadrant.review.DailyReviewMapper;
import com.luminaquadrant.review.WeeklyReviewMapper;
import com.luminaquadrant.task.TaskMapper;
import jakarta.servlet.http.Cookie;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.atomic.AtomicLong;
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
import org.springframework.transaction.PlatformTransactionManager;

@SpringBootTest(properties = {"spring.flyway.enabled=false", "management.health.db.enabled=false"})
@AutoConfigureMockMvc
class AuthRegistrationAndDemoTest {

  @Autowired private MockMvc mockMvc;
  @Autowired private PasswordEncoder passwordEncoder;
  @Autowired private DemoAccountCleanupJob cleanupJob;
  @MockitoBean private DataSource dataSource;
  @MockitoBean private PlatformTransactionManager transactionManager;
  @MockitoBean private OwnerAccountInitializer ownerAccountInitializer;
  @MockitoBean private UserMapper userMapper;
  @MockitoBean private TaskMapper taskMapper;
  @MockitoBean private FocusSessionMapper focusSessionMapper;
  @MockitoBean private DailyReviewMapper dailyReviewMapper;
  @MockitoBean private WeeklyReviewMapper weeklyReviewMapper;
  @MockitoBean private RestDayMapper restDayMapper;

  private final AtomicLong ids = new AtomicLong(100L);

  @BeforeEach
  void setUp() {
    doAnswer(
            invocation -> {
              UserEntity entity = invocation.getArgument(0);
              entity.setId(ids.incrementAndGet());
              return 1;
            })
        .when(userMapper)
        .insert(any(UserEntity.class));
  }

  @Test
  void registerCreatesAccountAndLogsInImmediately() throws Exception {
    when(userMapper.selectCount(any())).thenReturn(0L);

    MvcResult result =
        mockMvc
            .perform(
                post("/api/auth/register")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        "{\"username\":\"alice_01\",\"displayName\":\"爱丽丝\",\"password\":\"secret1234\"}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.code").value(200))
            .andExpect(jsonPath("$.data.username").value("alice_01"))
            .andExpect(jsonPath("$.data.displayName").value("爱丽丝"))
            .andExpect(jsonPath("$.data.demo").value(false))
            .andReturn();

    Cookie authCookie = TestAuthCookieHelper.extractAccessCookie(result);
    mockMvc
        .perform(get("/api/auth/me").cookie(authCookie))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.data.username").value("alice_01"));
  }

  @Test
  void registerRejectsDuplicateUsernameAndWeakPassword() throws Exception {
    when(userMapper.selectCount(any())).thenReturn(1L);

    mockMvc
        .perform(
            post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"owner\",\"password\":\"secret1234\"}"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value(409));

    mockMvc
        .perform(
            post("/api/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"username\":\"bob\",\"password\":\"short\"}"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value(400));
  }

  @Test
  void startDemoCreatesIsolatedAccountAndSupportsReset() throws Exception {
    MvcResult result =
        mockMvc
            .perform(post("/api/auth/demo"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.code").value(200))
            .andExpect(jsonPath("$.data.demo").value(true))
            .andExpect(jsonPath("$.data.displayName").value("体验访客"))
            .andReturn();

    Cookie demoCookie = TestAuthCookieHelper.extractAccessCookie(result);
    mockMvc
        .perform(post("/api/auth/demo/reset").cookie(demoCookie))
        .andExpect(status().isNoContent());

    verify(restDayMapper).delete(any());
  }

  @Test
  void regularUserCannotResetDemoData() throws Exception {
    UserEntity regular = new UserEntity();
    regular.setId(7L);
    regular.setUsername("owner");
    regular.setDisplayName("Owner");
    regular.setPasswordHash(passwordEncoder.encode("correct-password"));
    regular.setDemo(false);
    when(userMapper.selectOne(any())).thenReturn(regular);

    MvcResult login =
        mockMvc
            .perform(
                post("/api/auth/login")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"username\":\"owner\",\"password\":\"correct-password\"}"))
            .andExpect(status().isOk())
            .andReturn();

    Cookie authCookie = TestAuthCookieHelper.extractAccessCookie(login);
    mockMvc
        .perform(post("/api/auth/demo/reset").cookie(authCookie))
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.code").value(403));
  }

  @Test
  void cleanupJobRemovesExpiredDemoAccounts() {
    UserEntity expired = new UserEntity();
    expired.setId(501L);
    expired.setUsername("demo_old");
    expired.setDemo(true);
    expired.setDemoExpiresAt(Instant.now().minusSeconds(60));
    when(userMapper.selectList(any())).thenReturn(List.of(expired));

    int removed = cleanupJob.cleanupExpiredDemoAccounts();

    assertThat(removed).isEqualTo(1);
    verify(userMapper).deleteById(501L);
  }
}
