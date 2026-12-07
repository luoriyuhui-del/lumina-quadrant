package com.luminaquadrant.restday;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import org.junit.jupiter.api.Test;

class RestDayServiceTest {

  private final RestDayMapper mapper = mock(RestDayMapper.class);
  private final Clock clock =
      Clock.fixed(Instant.parse("2026-12-07T03:00:00Z"), ZoneId.of("Asia/Shanghai"));
  private final RestDayService service = new RestDayService(mapper, clock);

  @Test
  void enableCreatesNewRestDayAndTrimNote() {
    LocalDate today = LocalDate.of(2026, 12, 7);
    when(mapper.selectOne(any())).thenReturn(null);

    RestDayResponse res = service.enable(1L, today, "  护眼早睡  ");

    assertThat(res.active()).isTrue();
    assertThat(res.date()).isEqualTo(today);
    assertThat(res.note()).isEqualTo("护眼早睡");
    verify(mapper).insert(any(RestDayEntity.class));
  }

  @Test
  void disableRemovesRestDayAndReturnsInactive() {
    LocalDate today = LocalDate.of(2026, 12, 7);
    RestDayResponse res = service.disable(1L, today);

    assertThat(res.active()).isFalse();
    assertThat(res.note()).isNull();
    verify(mapper).delete(any());
  }

  @Test
  void datesInRangeCollectsRestDates() {
    RestDayEntity row = new RestDayEntity();
    row.setRestDate(LocalDate.of(2026, 12, 6));
    when(mapper.selectList(any())).thenReturn(List.of(row));

    var dates = service.datesInRange(1L, LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 7));

    assertThat(dates).containsExactly(LocalDate.of(2026, 12, 6));
  }
}
