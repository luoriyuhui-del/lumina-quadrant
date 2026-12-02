package com.luminaquadrant.task;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.luminaquadrant.auth.OwnerAccountInitializer;
import com.luminaquadrant.auth.UserEntity;
import com.luminaquadrant.auth.UserMapper;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import javax.sql.DataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

@SpringBootTest(properties = {"spring.flyway.enabled=false", "management.health.db.enabled=false"})
@AutoConfigureMockMvc
class TaskIntegrationTest {

  @Autowired private MockMvc mockMvc;
  @Autowired private PasswordEncoder passwordEncoder;
  @MockitoBean private DataSource dataSource;
  @MockitoBean private OwnerAccountInitializer ownerAccountInitializer;
  @MockitoBean private UserMapper userMapper;
  @MockitoBean private TaskMapper taskMapper;
  private TaskEntity existing;

  @org.junit.jupiter.api.BeforeAll
  static void initializeTableInfo() {
    com.baomidou.mybatisplus.core.metadata.TableInfoHelper.initTableInfo(
        new org.apache.ibatis.builder.MapperBuilderAssistant(
            new com.baomidou.mybatisplus.core.MybatisConfiguration(), ""),
        TaskEntity.class);
  }

  @BeforeEach
  void setUp() {
    UserEntity user = new UserEntity();
    user.setId(7L);
    user.setUsername("owner");
    user.setPasswordHash(passwordEncoder.encode("correct-password"));
    when(userMapper.selectOne(any())).thenReturn(user);

    existing = new TaskEntity();
    existing.setId(42L);
    existing.setUserId(7L);
    existing.setTitle("Existing task");
    existing.setImportant(true);
    existing.setUrgent(false);
    existing.setStatus(TaskStatus.TODO);
    existing.setPlannedDate(LocalDate.of(2026, 10, 28));
    existing.setCreatedAt(Instant.parse("2026-10-27T16:30:00Z"));
    existing.setUpdatedAt(Instant.parse("2026-10-27T16:30:00Z"));
  }

  @Test
  void tasksRequireAuthentication() throws Exception {
    mockMvc
        .perform(get("/api/tasks"))
        .andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
  }

  @Test
  void createsAndListsTasksWithQuadrant() throws Exception {
    MockHttpSession session = login();
    when(taskMapper.insert(any(TaskEntity.class)))
        .thenAnswer(
            invocation -> {
              TaskEntity task = invocation.getArgument(0);
              task.setId(43L);
              task.setCreatedAt(Instant.parse("2026-10-27T16:30:00Z"));
              task.setUpdatedAt(Instant.parse("2026-10-27T16:30:00Z"));
              return 1;
            });
    when(taskMapper.selectList(any())).thenReturn(new ArrayList<>(List.of(existing)));

    mockMvc
        .perform(
            post("/api/tasks")
                .session(session)
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"title\":\"  New task  \",\"notes\":null,\"important\":true,\"urgent\":true,\"plannedDate\":null}"))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.id").value(43))
        .andExpect(jsonPath("$.title").value("New task"))
        .andExpect(jsonPath("$.status").value("TODO"))
        .andExpect(jsonPath("$.quadrant").value("Q1"));

    mockMvc
        .perform(get("/api/tasks").session(session).param("quadrant", "Q2"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[0].id").value(42))
        .andExpect(jsonPath("$[0].quadrant").value("Q2"));
  }

  @Test
  void updatesAndDeletesOwnedTask() throws Exception {
    MockHttpSession session = login();
    when(taskMapper.selectOne(any())).thenReturn(existing);
    when(taskMapper.update(any(), any())).thenReturn(1);
    when(taskMapper.delete(any())).thenReturn(1);

    mockMvc
        .perform(
            patch("/api/tasks/42")
                .session(session)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"notes\":null,\"plannedDate\":null,\"urgent\":true}"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.id").value(42));

    mockMvc.perform(delete("/api/tasks/42").session(session)).andExpect(status().isNoContent());
  }

  @Test
  void returnsValidationErrorsAndNotFound() throws Exception {
    MockHttpSession session = login();

    mockMvc
        .perform(
            post("/api/tasks")
                .session(session)
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\":\" \",\"important\":null,\"urgent\":true}"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
        .andExpect(jsonPath("$.details.title").exists())
        .andExpect(jsonPath("$.details.important").exists());

    mockMvc
        .perform(get("/api/tasks").session(session).param("quadrant", "INVALID"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.code").value("INVALID_REQUEST"));

    when(taskMapper.selectOne(any())).thenReturn(null);
    mockMvc
        .perform(get("/api/tasks/999").session(session))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.code").value("TASK_NOT_FOUND"));
  }

  @Test
  void executesActionsAndRejectsInvalidState() throws Exception {
    MockHttpSession session = login();
    when(taskMapper.selectOne(any())).thenReturn(existing);
    when(taskMapper.update(any(), any())).thenReturn(1);

    mockMvc
        .perform(post("/api/tasks/42/start").session(session))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.id").value(42));

    existing.setStatus(TaskStatus.COMPLETED);
    mockMvc
        .perform(post("/api/tasks/42/complete").session(session))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("INVALID_TASK_STATE"));
  }

  @Test
  void createsAndReturnsCompleteTaskDetails() throws Exception {
    MockHttpSession session = login();
    when(taskMapper.insert(any(TaskEntity.class)))
        .thenAnswer(
            invocation -> {
              TaskEntity task = invocation.getArgument(0);
              task.setId(43L);
              task.setCreatedAt(Instant.parse("2026-10-27T16:30:00Z"));
              task.setUpdatedAt(Instant.parse("2026-10-27T16:30:00Z"));
              return 1;
            });
    when(taskMapper.selectList(any())).thenReturn(new ArrayList<>());

    mockMvc
        .perform(
            post("/api/tasks")
                .session(session)
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"title\":\"Full\",\"notes\":null,\"important\":true,\"urgent\":false,"
                        + "\"repeat\":{\"freq\":\"weekly\",\"rrule\":null},"
                        + "\"subtasks\":[{\"id\":null,\"title\":\"Step\",\"done\":false,\"order\":0}],"
                        + "\"estimateMinutes\":45,\"reminder\":{\"preset\":\"30m\"},"
                        + "\"due\":{\"preset\":\"exact\",\"date\":\"2026-10-29\",\"at\":\"12:00\"},"
                        + "\"tags\":[\"笔记\"],\"dependsOn\":[]}"))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.repeat.freq").value("weekly"))
        .andExpect(jsonPath("$.subtasks[0].id").isNotEmpty())
        .andExpect(jsonPath("$.estimateMinutes").value(45))
        .andExpect(jsonPath("$.reminder.minutesBefore").value(30))
        .andExpect(jsonPath("$.reminder.notifyAt").value("2026-10-29T03:30:00Z"))
        .andExpect(jsonPath("$.due.at").value("12:00"))
        .andExpect(jsonPath("$.tags[0]").value("笔记"))
        .andExpect(jsonPath("$.order").value(1024));
  }

  private MockHttpSession login() throws Exception {
    MvcResult result =
        mockMvc
            .perform(
                post("/api/auth/login")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"username\":\"owner\",\"password\":\"correct-password\"}"))
            .andExpect(status().isOk())
            .andReturn();
    return (MockHttpSession) result.getRequest().getSession(false);
  }

  @TestConfiguration
  static class FixedClockConfiguration {
    @Bean
    @Primary
    Clock fixedClock() {
      return Clock.fixed(Instant.parse("2026-10-27T16:30:00Z"), ZoneOffset.UTC);
    }
  }
}
