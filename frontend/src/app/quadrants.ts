import type { Quadrant } from '../api/types'

export const quadrantTitles: Record<Quadrant, string> = {
  Q1: '重要且紧急',
  Q2: '重要不紧急',
  Q3: '不重要但紧急',
  Q4: '不重要不紧急',
}

/** 挑「下一件」时的先后：先救火，再排长期，最后才是别人的事。 */
export const quadrantPriority: Record<Quadrant, number> = {
  Q1: 0,
  Q2: 1,
  Q3: 2,
  Q4: 3,
}
