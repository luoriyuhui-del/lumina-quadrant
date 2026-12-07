package com.luminaquadrant.review;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.luminaquadrant.statistics.DailyStatisticsService;
import com.luminaquadrant.sync.SyncEventHub;
import java.time.LocalDate;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

@Service
public class ReviewService {

  private final DailyReviewMapper reviewMapper;
  private final DailyStatisticsService statisticsService;
  private final SyncEventHub syncEventHub;

  @Autowired
  public ReviewService(
      DailyReviewMapper reviewMapper,
      DailyStatisticsService statisticsService,
      ObjectProvider<SyncEventHub> syncEventHubProvider) {
    this(reviewMapper, statisticsService, syncEventHubProvider.getIfAvailable());
  }

  public ReviewService(DailyReviewMapper reviewMapper, DailyStatisticsService statisticsService) {
    this(reviewMapper, statisticsService, (SyncEventHub) null);
  }

  ReviewService(
      DailyReviewMapper reviewMapper,
      DailyStatisticsService statisticsService,
      SyncEventHub syncEventHub) {
    this.reviewMapper = reviewMapper;
    this.statisticsService = statisticsService;
    this.syncEventHub = syncEventHub;
  }

  public DailyReviewResponse get(Long userId, LocalDate date) {
    return DailyReviewResponse.of(
        date, find(userId, date), statisticsService.forDate(userId, date));
  }

  public DailyReviewResponse put(Long userId, LocalDate date, UpsertReviewRequest request) {
    DailyReviewEntity existing = find(userId, date);
    if (existing == null) {
      DailyReviewEntity review = new DailyReviewEntity();
      review.setUserId(userId);
      review.setReviewDate(date);
      review.setWentWell(normalize(request.wentWell()));
      review.setObstacles(normalize(request.obstacles()));
      review.setTomorrowImprovement(normalize(request.tomorrowImprovement()));
      reviewMapper.insert(review);
    } else {
      reviewMapper.update(
          null,
          Wrappers.<DailyReviewEntity>lambdaUpdate()
              .eq(DailyReviewEntity::getId, existing.getId())
              .eq(DailyReviewEntity::getUserId, userId)
              .set(DailyReviewEntity::getWentWell, normalize(request.wentWell()))
              .set(DailyReviewEntity::getObstacles, normalize(request.obstacles()))
              .set(
                  DailyReviewEntity::getTomorrowImprovement,
                  normalize(request.tomorrowImprovement())));
    }
    if (syncEventHub != null) {
      syncEventHub.publish(userId, "REVIEW", "UPDATED", null, date.toString());
    }
    return get(userId, date);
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
