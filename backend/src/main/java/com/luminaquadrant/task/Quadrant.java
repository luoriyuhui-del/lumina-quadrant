package com.luminaquadrant.task;

public enum Quadrant {
  Q1,
  Q2,
  Q3,
  Q4;

  public static Quadrant from(boolean important, boolean urgent) {
    if (important) {
      return urgent ? Q1 : Q2;
    }
    return urgent ? Q3 : Q4;
  }

  public boolean important() {
    return this == Q1 || this == Q2;
  }

  public boolean urgent() {
    return this == Q1 || this == Q3;
  }
}
