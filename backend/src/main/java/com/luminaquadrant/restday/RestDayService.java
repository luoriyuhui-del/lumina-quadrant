package com.luminaquadrant.restday;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.luminaquadrant.sync.SyncEventHub;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

@Service
public class RestDayService {

  private final RestDayMapper restDayMapper;
  private final Clock clock;
  private final SyncEventHub syncEventHub;

  @Autowired
  public RestDayService(
      RestDayMapper restDayMapper, Clock clock, ObjectProvider<SyncEventHub> syncEventHubProvider) {
    this(restDayMapper, clock, syncEventHubProvider.getIfAvailable());
  }

  public RestDayService(RestDayMapper restDayMapper, Clock clock) {
    this(restDayMapper, clock, (SyncEventHub) null);
  }

  RestDayService(RestDayMapper restDayMapper, Clock clock, SyncEventHub syncEventHub) {
    this.restDayMapper = restDayMapper;
    this.clock = clock;
    this.syncEventHub = syncEventHub;
  }

  public RestDayResponse get(Long userId, LocalDate date) {
    RestDayEntity entity = findOne(userId, date);
    return entity == null ? RestDayResponse.inactive(date) : RestDayResponse.from(entity);
  }

  public boolean isRestDay(Long userId, LocalDate date) {
    return findOne(userId, date) != null;
  }

  public RestDayResponse enable(Long userId, LocalDate date, String note) {
    String normalized = normalizeNote(note);
    RestDayEntity existing = findOne(userId, date);
    if (existing != null) {
      existing.setNote(normalized);
      restDayMapper.update(
          null,
          Wrappers.<RestDayEntity>lambdaUpdate()
              .eq(RestDayEntity::getId, existing.getId())
              .eq(RestDayEntity::getUserId, userId)
              .set(RestDayEntity::getNote, normalized));
      if (syncEventHub != null) {
        syncEventHub.publish(userId, "REST_DAY", "UPDATED", existing.getId(), date.toString());
      }
      return RestDayResponse.from(existing);
    }
    RestDayEntity entity = new RestDayEntity();
    entity.setUserId(userId);
    entity.setRestDate(date);
    entity.setNote(normalized);
    entity.setCreatedAt(clock.instant());
    try {
      restDayMapper.insert(entity);
    } catch (DuplicateKeyException ignored) {
      // 并发双击开启同一日休整：唯一约束 (user_id, rest_date) 兜底后自动转为幂等更新，绝不返回 500
      RestDayEntity concurrent = findOne(userId, date);
      if (concurrent != null) {
        concurrent.setNote(normalized);
        restDayMapper.update(
            null,
            Wrappers.<RestDayEntity>lambdaUpdate()
                .eq(RestDayEntity::getId, concurrent.getId())
                .eq(RestDayEntity::getUserId, userId)
                .set(RestDayEntity::getNote, normalized));
        return RestDayResponse.from(concurrent);
      }
      return RestDayResponse.from(entity);
    }
    if (syncEventHub != null) {
      syncEventHub.publish(userId, "REST_DAY", "ENABLED", entity.getId(), date.toString());
    }
    return RestDayResponse.from(entity);
  }

  public RestDayResponse disable(Long userId, LocalDate date) {
    restDayMapper.delete(
        Wrappers.<RestDayEntity>lambdaQuery()
            .eq(RestDayEntity::getUserId, userId)
            .eq(RestDayEntity::getRestDate, date));
    if (syncEventHub != null) {
      syncEventHub.publish(userId, "REST_DAY", "DISABLED", null, date.toString());
    }
    return RestDayResponse.inactive(date);
  }

  public Set<LocalDate> datesInRange(Long userId, LocalDate startDate, LocalDate endDate) {
    List<RestDayEntity> rows =
        restDayMapper.selectList(
            Wrappers.<RestDayEntity>lambdaQuery()
                .eq(RestDayEntity::getUserId, userId)
                .ge(RestDayEntity::getRestDate, startDate)
                .le(RestDayEntity::getRestDate, endDate));
    if (rows == null || rows.isEmpty()) {
      return Set.of();
    }
    return rows.stream().map(RestDayEntity::getRestDate).collect(Collectors.toSet());
  }

  private RestDayEntity findOne(Long userId, LocalDate date) {
    return restDayMapper.selectOne(
        Wrappers.<RestDayEntity>lambdaQuery()
            .eq(RestDayEntity::getUserId, userId)
            .eq(RestDayEntity::getRestDate, date));
  }

  private static String normalizeNote(String note) {
    if (!StringUtils.hasText(note)) {
      return null;
    }
    String trimmed = note.trim();
    return trimmed.length() > 255 ? trimmed.substring(0, 255) : trimmed;
  }
}
