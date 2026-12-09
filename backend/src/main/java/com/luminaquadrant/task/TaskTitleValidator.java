package com.luminaquadrant.task;

import com.luminaquadrant.common.api.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.util.StringUtils;

/**
 * 任务标题有效性校验器：
 *
 * <p>与前端 {@code taskValidation.ts} 保持 100% 一致口径，拦截空白、单字、纯标点/符号以及无意义单字符重复刷屏。
 */
public final class TaskTitleValidator {

  public static final int MIN_EFFECTIVE_CHARS = 2;
  public static final int MAX_LENGTH = 200;

  private TaskTitleValidator() {}

  public static String validateAndNormalize(String raw) {
    if (!StringUtils.hasText(raw)) {
      throw badRequest("任务标题不能为空");
    }
    String normalized = raw.trim().replaceAll("\\s+", " ");
    if (normalized.length() > MAX_LENGTH) {
      throw badRequest("任务标题不能超过 " + MAX_LENGTH + " 个字符");
    }
    int effectiveCount = countEffectiveChars(normalized);
    if (effectiveCount < MIN_EFFECTIVE_CHARS) {
      throw badRequest("任务标题至少需要 2 个有效文字或数字，请写具体一点");
    }
    if (isMeaninglessAsciiRepeat(normalized)) {
      throw badRequest("任务标题不能是无意义的重复单字符，请写具体一点");
    }
    return normalized;
  }

  private static int countEffectiveChars(String text) {
    int count = 0;
    for (int i = 0; i < text.length(); ) {
      int cp = text.codePointAt(i);
      if (Character.isLetterOrDigit(cp)) {
        count++;
      }
      i += Character.charCount(cp);
    }
    return count;
  }

  /** 拦截形如 "aa"、"111"、"aaaa" 等全由单一 ASCII 字母或数字构成的占位输入。 */
  private static boolean isMeaninglessAsciiRepeat(String text) {
    String compact = text.replace(" ", "");
    if (compact.length() < 2) {
      return false;
    }
    char first = Character.toLowerCase(compact.charAt(0));
    if (first > 127 || !Character.isLetterOrDigit(first)) {
      return false;
    }
    for (int i = 1; i < compact.length(); i++) {
      if (Character.toLowerCase(compact.charAt(i)) != first) {
        return false;
      }
    }
    return true;
  }

  private static ApiException badRequest(String message) {
    return new ApiException(HttpStatus.BAD_REQUEST, "VALIDATION_FAILED", message);
  }
}
