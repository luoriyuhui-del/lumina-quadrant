package com.luminaquadrant.review;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.luminaquadrant.statistics.DailyStatistics;
import com.luminaquadrant.statistics.DailyStatisticsService;
import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class ReviewServiceTest {

  private static final LocalDate DATE = LocalDate.of(2026, 10, 28);
  @Mock private DailyReviewMapper reviewMapper;
  @Mock private DailyStatisticsService statisticsService;
  @InjectMocks private ReviewService reviewService;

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
}
