package com.luminaquadrant.review;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.luminaquadrant.restday.RestDayResponse;
import com.luminaquadrant.restday.RestDayService;
import com.luminaquadrant.statistics.DailyStatistics;
import com.luminaquadrant.statistics.DailyStatisticsService;
import java.time.Instant;
import java.time.LocalDate;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.dao.DuplicateKeyException;

@ExtendWith(MockitoExtension.class)
class ReviewServiceTest {

  private static final LocalDate DATE = LocalDate.of(2026, 10, 28);
  @Mock private DailyReviewMapper reviewMapper;
  @Mock private DailyStatisticsService statisticsService;
  @Mock private RestDayService restDayService;
  private ReviewService reviewService;

  @BeforeEach
  void setUp() {
    reviewService = new ReviewService(reviewMapper, statisticsService, restDayService, null);
  }

  @Test
  void missingReviewIsAnEmptySuccessfulResponse() {
    when(reviewMapper.selectOne(any())).thenReturn(null);
    when(statisticsService.forDate(7L, DATE)).thenReturn(new DailyStatistics(0, 0, null, 0, 0));

    DailyReviewResponse response = reviewService.get(7L, DATE);

    assertThat(response.exists()).isFalse();
    assertThat(response.date()).isEqualTo(DATE);
    assertThat(response.wentWell()).isNull();
    assertThat(response.statistics().completionRate()).isNull();
  }

  @Test
  void createsReviewAndNormalizesWhitespace() {
    when(reviewMapper.selectOne(any())).thenReturn(null, new DailyReviewEntity());
    when(statisticsService.forDate(7L, DATE)).thenReturn(new DailyStatistics(0, 0, null, 0, 0));

    reviewService.put(7L, DATE, new UpsertReviewRequest("  Good work  ", " ", null));

    ArgumentCaptor<DailyReviewEntity> captor = ArgumentCaptor.forClass(DailyReviewEntity.class);
    verify(reviewMapper).insert(captor.capture());
    assertThat(captor.getValue().getUserId()).isEqualTo(7L);
    assertThat(captor.getValue().getReviewDate()).isEqualTo(DATE);
    assertThat(captor.getValue().getWentWell()).isEqualTo("Good work");
    assertThat(captor.getValue().getObstacles()).isNull();
  }

  @Test
  void existingReviewIsUpdatedRatherThanDuplicated() {
    DailyReviewEntity existing = new DailyReviewEntity();
    existing.setId(9L);
    existing.setUserId(7L);
    existing.setReviewDate(DATE);
    when(reviewMapper.selectOne(any())).thenReturn(existing);
    when(statisticsService.forDate(7L, DATE)).thenReturn(new DailyStatistics(0, 0, null, 0, 0));

    DailyReviewResponse response =
        reviewService.put(7L, DATE, new UpsertReviewRequest("Updated", null, null));

    verify(reviewMapper).update(isNull(), any());
    assertThat(response.exists()).isTrue();
  }

  @Test
  void embedsRestDayStatusIntoDailyReviewResponse() {
    when(reviewMapper.selectOne(any())).thenReturn(null);
    when(statisticsService.forDate(7L, DATE)).thenReturn(new DailyStatistics(0, 0, null, 0, 0));
    RestDayResponse restDay =
        new RestDayResponse(DATE, true, "护眼休息", Instant.parse("2026-10-28T01:00:00Z"));
    when(restDayService.get(7L, DATE)).thenReturn(restDay);

    ReviewService serviceWithRest =
        new ReviewService(reviewMapper, statisticsService, restDayService, null);
    DailyReviewResponse response = serviceWithRest.get(7L, DATE);

    assertThat(response.restDay()).isEqualTo(restDay);
    assertThat(response.restDay().active()).isTrue();
    assertThat(response.restDay().note()).isEqualTo("护眼休息");
  }

  @Test
  void recoversFromConcurrentDuplicateInsertByUpdatingExistingReview() {
    DailyReviewEntity concurrent = new DailyReviewEntity();
    concurrent.setId(15L);
    concurrent.setUserId(7L);
    concurrent.setReviewDate(DATE);
    concurrent.setWentWell("并发更新后");

    when(reviewMapper.selectOne(any())).thenReturn(null, concurrent, concurrent);
    when(reviewMapper.insert(any(DailyReviewEntity.class)))
        .thenThrow(new DuplicateKeyException("duplicate key"));
    when(statisticsService.forDate(7L, DATE)).thenReturn(new DailyStatistics(0, 0, null, 0, 0));

    DailyReviewResponse response =
        reviewService.put(7L, DATE, new UpsertReviewRequest("并发更新后", null, null));

    verify(reviewMapper).update(isNull(), any());
    assertThat(response.exists()).isTrue();
    assertThat(response.wentWell()).isEqualTo("并发更新后");
  }
}
