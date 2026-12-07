package com.luminaquadrant.restday;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

@Service
public class RestDayService {

  private final RestDayMapper restDayMapper;
  private final Clock clock;

  public RestDayService(RestDayMapper restDayMapper, Clock clock) {
    this.restDayMapper = restDayMapper;
    this.clock = clock;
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
      return RestDayResponse.from(existing);
    }
    RestDayEntity entity = new RestDayEntity();
    entity.setUserId(userId);
    entity.setRestDate(date);
    entity.setNote(normalized);
    entity.setCreatedAt(clock.instant());
    restDayMapper.insert(entity);
    return RestDayResponse.from(entity);
  }

  public RestDayResponse disable(Long userId, LocalDate date) {
    restDayMapper.delete(
        Wrappers.<RestDayEntity>lambdaQuery()
            .eq(RestDayEntity::getUserId, userId)
            .eq(RestDayEntity::getRestDate, date));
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
