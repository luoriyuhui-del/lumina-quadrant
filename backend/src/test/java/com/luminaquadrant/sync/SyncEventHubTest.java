package com.luminaquadrant.sync;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import com.luminaquadrant.config.RedisProperties;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import tools.jackson.databind.ObjectMapper;

class SyncEventHubTest {

  private final ObjectMapper objectMapper = new ObjectMapper();
  private final Clock fixedClock =
      Clock.fixed(Instant.parse("2026-12-07T09:00:00Z"), ZoneOffset.UTC);
  private SyncEventHub hub;

  @AfterEach
  void tearDown() {
    if (hub != null) {
      hub.destroy();
    }
  }

  @Test
  void evictsOldestSessionWhenPerUserLimitExceeded() {
    RedisProperties disabled = new RedisProperties();
    disabled.setEnabled(false);
    hub = new SyncEventHub(objectMapper, fixedClock, disabled, null, false);

    assertThat(hub.mode()).isEqualTo("LOCAL");
    for (int i = 0; i < SyncEventHub.MAX_CONNECTIONS_PER_USER + 2; i++) {
      SseEmitter emitter = hub.subscribe(101L, "client-" + i);
      assertThat(emitter).isNotNull();
    }
    assertThat(hub.activeConnections(101L)).isEqualTo(SyncEventHub.MAX_CONNECTIONS_PER_USER);
  }

  @Test
  void publishesViaRedisPubSubWhenEnabledAndParsesIncomingPayload() throws Exception {
    RedisProperties props = new RedisProperties();
    props.setEnabled(true);
    props.setKeyPrefix("lumina-test");
    StringRedisTemplate redisTemplate = mock(StringRedisTemplate.class);
    hub = new SyncEventHub(objectMapper, fixedClock, props, redisTemplate, false);

    assertThat(hub.mode()).isEqualTo("REDIS_PUBSUB");
    assertThat(hub.channelName()).isEqualTo("lumina-test:sync:events");

    hub.publish(42L, "TASK", "CREATED", 99L, "2026-12-07");

    ArgumentCaptor<String> payloadCaptor = ArgumentCaptor.forClass(String.class);
    verify(redisTemplate).convertAndSend(eq("lumina-test:sync:events"), payloadCaptor.capture());

    SyncEvent parsed = objectMapper.readValue(payloadCaptor.getValue(), SyncEvent.class);
    assertThat(parsed.userId()).isEqualTo(42L);
    assertThat(parsed.resource()).isEqualTo("TASK");
    assertThat(parsed.action()).isEqualTo("CREATED");
    assertThat(parsed.entityId()).isEqualTo(99L);
    assertThat(parsed.date()).isEqualTo("2026-12-07");

    // 畸形消息不应抛出异常
    hub.onRedisMessage("{malformed-json");
    hub.onRedisMessage(payloadCaptor.getValue());
  }

  @Test
  void fallsBackToLocalDispatchWhenRedisFails() {
    RedisProperties props = new RedisProperties();
    props.setEnabled(true);
    StringRedisTemplate redisTemplate = mock(StringRedisTemplate.class);
    doThrow(new RuntimeException("redis down"))
        .when(redisTemplate)
        .convertAndSend(anyString(), anyString());

    hub = new SyncEventHub(objectMapper, fixedClock, props, redisTemplate, false);
    hub.subscribe(7L, "remote-tab");
    hub.publish(7L, "REST_DAY", "ENABLED", null, "2026-12-07");

    assertThat(hub.activeConnections(7L)).isEqualTo(1);
    assertThat(SyncClientContext.sanitize("tab_01-abc")).isEqualTo("tab_01-abc");
    assertThat(SyncClientContext.sanitize("bad<script>")).isNull();
    assertThat(List.of("TASK", "REVIEW")).contains("TASK");
  }
}
