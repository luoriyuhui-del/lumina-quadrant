package com.luminaquadrant.review;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.luminaquadrant.restday.RestDayResponse;
import com.luminaquadrant.restday.RestDayService;
import com.luminaquadrant.statistics.DailyStatisticsService;
import com.luminaquadrant.sync.SyncEventHub;
import java.time.LocalDate;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

@Service
public class ReviewService {

  private final DailyReviewMapper reviewMapper;
  private final DailyStatisticsService statisticsService;
  private final RestDayService restDayService;
  private final SyncEventHub syncEventHub;

  @Autowired
  public ReviewService(
      DailyReviewMapper reviewMapper,
      DailyStatisticsService statisticsService,
      ObjectProvider<RestDayService> restDayServiceProvider,
      ObjectProvider<SyncEventHub> syncEventHubProvider) {
    this(
        reviewMapper,
        statisticsService,
        restDayServiceProvider != null ? restDayServiceProvider.getIfAvailable() : null,
        syncEventHubProvider != null ? syncEventHubProvider.getIfAvailable() : null);
  }

  public ReviewService(DailyReviewMapper reviewMapper, DailyStatisticsService statisticsService) {
    this(reviewMapper, statisticsService, (RestDayService) null, (SyncEventHub) null);
  }

  ReviewService(
      DailyReviewMapper reviewMapper,
      DailyStatisticsService statisticsService,
      SyncEventHub syncEventHub) {
    this(reviewMapper, statisticsService, (RestDayService) null, syncEventHub);
  }

  ReviewService(
      DailyReviewMapper reviewMapper,
      DailyStatisticsService statisticsService,
      RestDayService restDayService,
      SyncEventHub syncEventHub) {
    this.reviewMapper = reviewMapper;
    this.statisticsService = statisticsService;
    this.restDayService = restDayService;
    this.syncEventHub = syncEventHub;
  }

  public DailyReviewResponse get(Long userId, LocalDate date) {
    RestDayResponse restDay = restDayService != null ? restDayService.get(userId, date) : null;
    return DailyReviewResponse.of(
        date, find(userId, date), statisticsService.forDate(userId, date), restDay);
  }

  public DailyReviewResponse put(Long userId, LocalDate date, UpsertReviewRequest request) {
    String wentWell = normalize(request.wentWell());
    String obstacles = normalize(request.obstacles());
    String tomorrowImprovement = normalize(request.tomorrowImprovement());
    DailyReviewEntity existing = find(userId, date);
    if (existing == null) {
      DailyReviewEntity review = new DailyReviewEntity();
      review.setUserId(userId);
      review.setReviewDate(date);
      review.setWentWell(wentWell);
      review.setObstacles(obstacles);
      review.setTomorrowImprovement(tomorrowImprovement);
      try {
        reviewMapper.insert(review);
      } catch (DuplicateKeyException ignored) {
        // 并发双击首次保存同一日复盘：唯一键兜底后自动转为幂等更新，避免 409/500
        DailyReviewEntity concurrent = find(userId, date);
        if (concurrent != null) {
          updateExisting(concurrent.getId(), userId, wentWell, obstacles, tomorrowImprovement);
        }
      }
    } else {
      updateExisting(existing.getId(), userId, wentWell, obstacles, tomorrowImprovement);
    }
    if (syncEventHub != null) {
      syncEventHub.publish(userId, "REVIEW", "UPDATED", null, date.toString());
    }
    return get(userId, date);
  }

  private void updateExisting(
      Long id, Long userId, String wentWell, String obstacles, String tomorrowImprovement) {
    reviewMapper.update(
        null,
        Wrappers.<DailyReviewEntity>lambdaUpdate()
            .eq(DailyReviewEntity::getId, id)
            .eq(DailyReviewEntity::getUserId, userId)
            .set(DailyReviewEntity::getWentWell, wentWell)
            .set(DailyReviewEntity::getObstacles, obstacles)
            .set(DailyReviewEntity::getTomorrowImprovement, tomorrowImprovement));
  }

  private DailyReviewEntity find(Long userId, LocalDate date) {
    return reviewMapper.selectOne(
        Wrappers.<DailyReviewEntity>lambdaQuery()
            .eq(DailyReviewEntity::getUserId, userId)
            .eq(DailyReviewEntity::getReviewDate, date));
  }

  private String normalize(String value) {
    return StringUtils.hasText(value) ? value.trim() : null;
  }
}
