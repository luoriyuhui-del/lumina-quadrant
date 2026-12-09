package com.luminaquadrant.sync;

import com.luminaquadrant.config.RedisProperties;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.connection.MessageListener;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.listener.ChannelTopic;
import org.springframework.data.redis.listener.RedisMessageListenerContainer;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;
import tools.jackson.databind.ObjectMapper;

/** 跨端实时同步中枢（Java 21 虚拟线程 SSE + Redis Pub/Sub 双模，支持单机自动优雅降级）。 */
@Component
public class SyncEventHub implements DisposableBean {

  private static final Logger log = LoggerFactory.getLogger(SyncEventHub.class);
  static final int MAX_CONNECTIONS_PER_USER = 6;
  static final int MAX_TOTAL_CONNECTIONS = 256;
  private static final long EMITTER_TIMEOUT_MS = 15 * 60 * 1000L;
  private static final long HEARTBEAT_SECONDS = 25L;

  private final ObjectMapper objectMapper;
  private final Clock clock;
  private final RedisProperties redisProperties;
  private final StringRedisTemplate redisTemplate;
  private final RedisMessageListenerContainer listenerContainer;
  private final boolean redisPubSubReady;
  private final ConcurrentHashMap<Long, CopyOnWriteArrayList<ClientSession>> sessions =
      new ConcurrentHashMap<>();
  private final Object sessionLock = new Object();
  private final AtomicInteger totalConnections = new AtomicInteger(0);
  private final ExecutorService dispatchExecutor = Executors.newVirtualThreadPerTaskExecutor();
  private final ScheduledExecutorService heartbeatScheduler =
      Executors.newSingleThreadScheduledExecutor(
          runnable -> {
            Thread thread = new Thread(runnable, "lumina-sync-heartbeat");
            thread.setDaemon(true);
            return thread;
          });

  @Autowired
  public SyncEventHub(
      ObjectMapper objectMapper,
      Clock clock,
      RedisProperties redisProperties,
      ObjectProvider<StringRedisTemplate> redisTemplateProvider,
      ObjectProvider<RedisConnectionFactory> connectionFactoryProvider) {
    this(
        objectMapper,
        clock,
        redisProperties,
        redisTemplateProvider.getIfAvailable(),
        connectionFactoryProvider.getIfAvailable(),
        true);
  }

  SyncEventHub(
      ObjectMapper objectMapper,
      Clock clock,
      RedisProperties redisProperties,
      StringRedisTemplate redisTemplate,
      boolean startHeartbeat) {
    this(objectMapper, clock, redisProperties, redisTemplate, null, startHeartbeat);
  }

  private SyncEventHub(
      ObjectMapper objectMapper,
      Clock clock,
      RedisProperties redisProperties,
      StringRedisTemplate redisTemplate,
      RedisConnectionFactory connectionFactory,
      boolean startHeartbeat) {
    this.objectMapper = objectMapper;
    this.clock = clock;
    this.redisProperties = redisProperties;
    this.redisTemplate = redisTemplate;

    RedisMessageListenerContainer container = null;
    boolean ready = false;
    if (redisProperties != null && redisProperties.isEnabled() && redisTemplate != null) {
      if (connectionFactory != null) {
        try {
          container = new RedisMessageListenerContainer();
          container.setConnectionFactory(connectionFactory);
          MessageListener listener =
              (message, pattern) ->
                  onRedisMessage(new String(message.getBody(), StandardCharsets.UTF_8));
          container.addMessageListener(listener, new ChannelTopic(channelName()));
          container.afterPropertiesSet();
          container.start();
          ready = true;
          log.info("Lumina sync subscribed to Redis Pub/Sub channel: {}", channelName());
        } catch (RuntimeException ex) {
          log.warn(
              "Failed to start Redis Pub/Sub listener, falling back to local sync: {}",
              ex.getMessage());
          stopContainerQuietly(container);
          container = null;
        }
      } else {
        // 单元测试场景：仅传入 mock StringRedisTemplate 而无真实 RedisConnectionFactory
        ready = true;
      }
    }
    this.listenerContainer = container;
    this.redisPubSubReady = ready;

    if (startHeartbeat) {
      this.heartbeatScheduler.scheduleAtFixedRate(
          this::broadcastHeartbeats, HEARTBEAT_SECONDS, HEARTBEAT_SECONDS, TimeUnit.SECONDS);
    }
  }

  public String channelName() {
    String prefix = redisProperties == null ? "lumina" : redisProperties.resolvedKeyPrefix();
    return prefix + ":sync:events";
  }

  public String mode() {
    return isRedisActive() ? "REDIS_PUBSUB" : "LOCAL";
  }

  public int activeConnections(Long userId) {
    if (userId == null) {
      return 0;
    }
    CopyOnWriteArrayList<ClientSession> list = sessions.get(userId);
    return list == null ? 0 : list.size();
  }

  public SseEmitter subscribe(Long userId, String clientId) {
    SseEmitter emitter = new SseEmitter(EMITTER_TIMEOUT_MS);
    ClientSession session =
        new ClientSession(
            UUID.randomUUID().toString().substring(0, 8),
            userId,
            SyncClientContext.sanitize(clientId),
            emitter);

    java.util.List<SseEmitter> evictedEmitters = new java.util.ArrayList<>();
    int currentUserConnections;
    synchronized (sessionLock) {
      CopyOnWriteArrayList<ClientSession> userSessions =
          sessions.computeIfAbsent(userId, ignored -> new CopyOnWriteArrayList<>());

      while (userSessions.size() >= MAX_CONNECTIONS_PER_USER) {
        ClientSession oldest = userSessions.removeFirst();
        totalConnections.decrementAndGet();
        evictedEmitters.add(oldest.emitter());
      }

      while (totalConnections.get() >= MAX_TOTAL_CONNECTIONS) {
        SseEmitter evicted = evictAnyOldestSessionLocked();
        if (evicted == null) {
          break;
        }
        evictedEmitters.add(evicted);
      }

      userSessions.add(session);
      totalConnections.incrementAndGet();
      currentUserConnections = userSessions.size();
    }

    for (SseEmitter evicted : evictedEmitters) {
      completeQuietly(evicted);
    }

    Runnable cleanup = () -> removeSession(session);
    emitter.onCompletion(cleanup);
    emitter.onTimeout(
        () -> {
          cleanup.run();
          completeQuietly(emitter);
        });
    emitter.onError(ignored -> cleanup.run());

    try {
      emitter.send(
          SseEmitter.event()
              .name("connected")
              .data(
                  Map.of(
                      "mode",
                      mode(),
                      "serverTime",
                      clock.millis(),
                      "activeConnections",
                      currentUserConnections)));
    } catch (IOException | IllegalStateException ex) {
      removeSession(session);
      completeQuietly(emitter);
    }
    return emitter;
  }

  public void publish(Long userId, String resource, String action) {
    publish(userId, resource, action, null, null);
  }

  public void publish(Long userId, String resource, String action, Long entityId, String date) {
    if (userId == null || !StringUtils.hasText(resource) || !StringUtils.hasText(action)) {
      return;
    }
    SyncEvent event =
        new SyncEvent(
            UUID.randomUUID().toString().replace("-", "").substring(0, 12),
            userId,
            resource,
            action,
            entityId,
            date,
            SyncClientContext.currentClientId(),
            clock.millis());

    if (isRedisActive()) {
      try {
        String payload = objectMapper.writeValueAsString(event);
        redisTemplate.convertAndSend(channelName(), payload);
        return;
      } catch (RuntimeException ex) {
        log.warn(
            "Redis Pub/Sub publish failed, falling back to local dispatch: {}", ex.getMessage());
      }
    }
    dispatchLocal(event);
  }

  public void onRedisMessage(String rawJson) {
    if (!StringUtils.hasText(rawJson)) {
      return;
    }
    try {
      SyncEvent event = objectMapper.readValue(rawJson, SyncEvent.class);
      if (event != null && event.userId() != null) {
        dispatchLocal(event);
      }
    } catch (RuntimeException ex) {
      log.warn("Ignored malformed sync Pub/Sub payload: {}", ex.getMessage());
    }
  }

  void dispatchLocal(SyncEvent event) {
    CopyOnWriteArrayList<ClientSession> userSessions = sessions.get(event.userId());
    if (userSessions == null || userSessions.isEmpty()) {
      return;
    }
    for (ClientSession session : userSessions) {
      if (event.sourceClient() != null && event.sourceClient().equals(session.clientId())) {
        continue;
      }
      dispatchExecutor.execute(() -> sendToSession(session, event));
    }
  }

  private void sendToSession(ClientSession session, SyncEvent event) {
    try {
      session.emitter().send(SseEmitter.event().id(event.eventId()).name("sync").data(event));
    } catch (IOException | IllegalStateException ex) {
      removeSession(session);
      completeQuietly(session.emitter());
    }
  }

  private void broadcastHeartbeats() {
    sessions.forEach(
        (userId, userSessions) -> {
          for (ClientSession session : userSessions) {
            dispatchExecutor.execute(
                () -> {
                  try {
                    session.emitter().send(SseEmitter.event().comment("ping"));
                  } catch (IOException | IllegalStateException ex) {
                    removeSession(session);
                    completeQuietly(session.emitter());
                  }
                });
          }
        });
  }

  private void removeSession(ClientSession session) {
    synchronized (sessionLock) {
      CopyOnWriteArrayList<ClientSession> list = sessions.get(session.userId());
      if (list != null && list.remove(session)) {
        totalConnections.decrementAndGet();
        if (list.isEmpty()) {
          sessions.remove(session.userId(), list);
        }
      }
    }
  }

  private SseEmitter evictAnyOldestSessionLocked() {
    for (Map.Entry<Long, CopyOnWriteArrayList<ClientSession>> entry : sessions.entrySet()) {
      CopyOnWriteArrayList<ClientSession> list = entry.getValue();
      if (list != null && !list.isEmpty()) {
        ClientSession evicted = list.removeFirst();
        totalConnections.decrementAndGet();
        if (list.isEmpty()) {
          sessions.remove(entry.getKey(), list);
        }
        return evicted.emitter();
      }
    }
    return null;
  }

  private boolean isRedisActive() {
    return redisPubSubReady
        && redisProperties != null
        && redisProperties.isEnabled()
        && redisTemplate != null;
  }

  private static void stopContainerQuietly(RedisMessageListenerContainer container) {
    if (container == null) return;
    try {
      container.stop();
      container.destroy();
    } catch (Exception ignored) {
      // ignore shutdown errors
    }
  }

  private static void completeQuietly(SseEmitter emitter) {
    try {
      emitter.complete();
    } catch (RuntimeException ignored) {
      // ignore already completed emitter
    }
  }

  @Override
  public void destroy() {
    stopContainerQuietly(listenerContainer);
    heartbeatScheduler.shutdownNow();
    dispatchExecutor.shutdownNow();
    sessions.forEach(
        (ignored, list) -> {
          for (ClientSession session : list) {
            completeQuietly(session.emitter());
          }
        });
    sessions.clear();
    totalConnections.set(0);
  }

  private record ClientSession(String id, Long userId, String clientId, SseEmitter emitter) {}
}
