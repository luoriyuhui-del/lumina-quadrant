/**
 * 任务标题有效性校验（与后端 TaskTitleValidator 保持 100% 一致口径）：
 * 拦截空白、单字、纯标点/符号以及无意义重复 ASCII 单字符占位输入。
 */

export const TASK_TITLE_MIN_EFFECTIVE_CHARS = 2
export const TASK_TITLE_MAX_LENGTH = 200
export const AI_CAPTURE_MIN_EFFECTIVE_CHARS = 4

export function normalizeTaskTitle(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ')
}

function countEffectiveChars(text: string): number {
  const matches = text.match(/[\p{L}\p{N}]/gu)
  return matches ? matches.length : 0
}

function isMeaninglessAsciiRepeat(text: string): boolean {
  const compact = text.replace(/\s+/g, '')
  if (compact.length < 2) return false
  const first = compact[0].toLowerCase()
  if (!/^[a-z0-9]$/.test(first)) return false
  for (let i = 1; i < compact.length; i += 1) {
    if (compact[i].toLowerCase() !== first) return false
  }
  return true
}

export function validateTaskTitle(
  raw: string,
  options?: { aiMode?: boolean; emptyMessage?: string },
): string | null {
  const normalized = normalizeTaskTitle(raw)
  if (!normalized) {
    return options?.emptyMessage ?? '先写点什么吧，至少输入 2 个有效字词。'
  }
  const maxLen = options?.aiMode ? 1000 : TASK_TITLE_MAX_LENGTH
  if (normalized.length > maxLen) {
    return `内容不能超过 ${maxLen} 个字符。`
  }
  const effective = countEffectiveChars(normalized)
  const minEffective = options?.aiMode
    ? AI_CAPTURE_MIN_EFFECTIVE_CHARS
    : TASK_TITLE_MIN_EFFECTIVE_CHARS
  if (effective < minEffective) {
    return options?.aiMode
      ? 'AI 拆解至少需要 4 个有效字符，写一句完整待办吧。'
      : '任务标题至少需要 2 个有效文字或数字，请写具体一点。'
  }
  if (isMeaninglessAsciiRepeat(normalized)) {
    return '任务标题不能是无意义的重复字符，请写具体一点。'
  }
  return null
}
