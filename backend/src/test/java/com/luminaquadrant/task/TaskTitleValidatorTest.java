package com.luminaquadrant.task;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.luminaquadrant.common.api.ApiException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class TaskTitleValidatorTest {

  @ParameterizedTest
  @ValueSource(strings = {"", "   ", "a", "1", "吃", "。", "...", "???", "!!!", "aa", "111", "AAAA"})
  void rejectsBlankSingleCharPunctuationOrMeaninglessRepeats(String invalid) {
    assertThatThrownBy(() -> TaskTitleValidator.validateAndNormalize(invalid))
        .isInstanceOf(ApiException.class)
        .hasMessageContaining("任务标题");
  }

  @Test
  void acceptsValidChineseAndEnglishTitlesAndCollapsesWhitespace() {
    assertThat(TaskTitleValidator.validateAndNormalize("  买菜   ")).isEqualTo("买菜");
    assertThat(TaskTitleValidator.validateAndNormalize("  学习   HTML   基础 "))
        .isEqualTo("学习 HTML 基础");
    assertThat(TaskTitleValidator.validateAndNormalize("PR 评审")).isEqualTo("PR 评审");
    assertThat(TaskTitleValidator.validateAndNormalize("v2")).isEqualTo("v2");
  }
}
