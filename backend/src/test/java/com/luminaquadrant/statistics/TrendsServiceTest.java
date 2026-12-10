package com.luminaquadrant.statistics;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;

import com.baomidou.mybatisplus.core.MybatisConfiguration;
import com.baomidou.mybatisplus.core.metadata.TableInfoHelper;
import com.luminaquadrant.common.api.ApiException;
import com.luminaquadrant.review.DailyReviewEntity;
import com.luminaquadrant.review.DailyReviewMapper;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.apache.ibatis.builder.MapperBuilderAssistant;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

@ExtendWith(MockitoExtension.class)
class TrendsServiceTest {

  @Mock private DailyStatisticsService statisticsService;
  @Mock private DailyReviewMapper reviewMapper;

  @BeforeAll
  static void initializeTableInfo() {
    TableInfoHelper.initTableInfo(
        new MapperBuilderAssistant(new MybatisConfiguration(), ""), DailyReviewEntity.class);
  }

  @Test
  void returnsCompleteSevenDaySequenceAndReviewMarkers() {
    LocalDate end = LocalDate.of(2026, 10, 28);
    LocalDate start = end.minusDays(6);
    Map<LocalDate, DailyStatistics> statistics = new LinkedHashMap<>();
    for (int i = 0; i < 7; i++) {
      statistics.put(start.plusDays(i), new DailyStatistics(0, 0, null, 0, 0));
    }
    statistics.put(end, new DailyStatistics(2, 1, new BigDecimal("0.5000"), 1, 0));
    when(statisticsService.forRange(7L, start, end)).thenReturn(statistics);
    DailyReviewEntity review = new DailyReviewEntity();
    review.setReviewDate(end);
    when(reviewMapper.selectList(any())).thenReturn(List.of(review));
    TrendsService service = service(end);

    TrendsResponse response = service.get(7L, 7);

    assertThat(response.startDate()).isEqualTo(start);
    assertThat(response.endDate()).isEqualTo(end);
    assertThat(response.items()).hasSize(7);
    assertThat(response.items().getFirst().reviewed()).isFalse();
    assertThat(response.items().getLast().reviewed()).isTrue();
    assertThat(response.items().getLast().importantCompletionRatio())
        .isEqualByComparingTo("1.0000");
  }

  @Test
  void acceptsSupportedWindowsAndRejectsOtherValues() {
    LocalDate end = LocalDate.of(2026, 10, 28);
    LocalDate start = end.minusDays(29);
    when(statisticsService.forRange(eq(7L), eq(start), eq(end))).thenReturn(Map.of());
    when(reviewMapper.selectList(any())).thenReturn(List.of());
    TrendsService service = service(end);

    assertThat(service.get(7L, 30).days()).isEqualTo(30);
    when(statisticsService.forRange(eq(7L), eq(end.minusDays(364)), eq(end))).thenReturn(Map.of());
    assertThat(service.get(7L, 365).days()).isEqualTo(365);
    assertThatThrownBy(() -> service.get(7L, 8))
        .isInstanceOfSatisfying(
            ApiException.class, error -> assertThat(error.getStatus().value()).isEqualTo(400));
    assertThatThrownBy(() -> service.get(7L, 366))
        .isInstanceOfSatisfying(
            ApiException.class, error -> assertThat(error.getStatus().value()).isEqualTo(400));
  }

  private TrendsService service(LocalDate today) {
    Clock clock = Clock.fixed(Instant.parse(today.minusDays(1) + "T16:00:00Z"), ZoneOffset.UTC);
    return new TrendsService(statisticsService, reviewMapper, clock);
  }
}
