package com.luminaquadrant.restday;

import java.time.Instant;
import java.time.LocalDate;

public record RestDayResponse(LocalDate date, boolean active, String note, Instant createdAt) {

  public static RestDayResponse inactive(LocalDate date) {
    return new RestDayResponse(date, false, null, null);
  }

  public static RestDayResponse from(RestDayEntity entity) {
    return new RestDayResponse(entity.getRestDate(), true, entity.getNote(), entity.getCreatedAt());
  }
}
