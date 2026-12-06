import type { Review, Trends } from '../api/types'
import { formatDate, shiftDate } from '../app/dates'

const dailyQuotes = [
  '先做那件让明天轻松一点的事。',
  '今天只赢一小局，就够了。',
  '重要的事通常不催你，所以更容易被忘掉。',
  '把“等一下”换成“现在用五分钟”。',
  '你不是没时间，是时间被切碎了。',
  '不必做完所有事，只要推进一件。',
  '重复的小事，最后会长成能力。',
  '允许自己只完成 60%，也别交白卷。',
  '疲惫的时候，先睡，再判断。',
  '看得见进步，比看得见任务更重要。',
  '把手机放远一点，世界不会因此停电。',
  '慢一点，但要一直往前。',
]

function dayNumber(dateKey: string) {
  const time = Date.parse(`${dateKey}T00:00:00Z`)
  return Number.isNaN(time) ? 0 : Math.floor(time / 86_400_000)
}

function excerpt(text: string, max = 76) {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length > max ? `${clean.slice(0, max)}…` : clean
}

/** 昨天复盘里最值得被今天看见的一句：先看“做得好”，再看“明日改进”。 */
function echoOf(review: Review | null) {
  if (!review || !review.exists) return null
  const candidates: [string, string | null][] = [
    ['做得好', review.wentWell],
    ['明日改进', review.tomorrowImprovement],
    ['问题或阻碍', review.obstacles],
  ]
  const found = candidates.find(([, value]) => value && value.trim().length > 0)
  if (!found) return null
  return { label: found[0], text: excerpt(found[1] as string) }
}

export function TodayAside({
  trends,
  review,
  todayKey,
}: {
  trends: Trends | null
  review: Review | null
  todayKey: string
}) {
  const yesterday = shiftDate(todayKey, -1)
  const echo = echoOf(review)
  const quote = dailyQuotes[dayNumber(todayKey) % dailyQuotes.length]

  const items = trends?.items.slice(-7) ?? []
  const totalCompleted = items.reduce(
    (sum, item) => sum + item.completedCount,
    0,
  )
  const reviewedDays = items.filter((item) => item.reviewed).length
  const hasHistory =
    items.length > 0 && (totalCompleted > 0 || reviewedDays > 0)
  const max = Math.max(1, ...items.map((item) => item.completedCount))

  return (
    <aside className="today-aside" aria-label="今日回顾">
      <section className="aside-card aside-card--quote">
        <p className="aside-card__eyebrow">
          {echo ? '昨天的你写的' : '今日一句'}
        </p>
        <blockquote className="aside-quote">
          {echo ? echo.text : quote}
        </blockquote>
        <p className="aside-cite">
          {echo
            ? `${formatDate(yesterday)} · ${echo.label}`
            : '一天一句，明天换'}
        </p>
      </section>

      {hasHistory && (
        <section className="aside-card">
          <p className="aside-card__eyebrow">近七日</p>
          <div className="week-strip">
            {items.map((item) => {
              const isToday = item.date === todayKey
              return (
                <div
                  className={`week-strip__col has-tooltip${isToday ? ' week-strip__col--today' : ''}`}
                  key={item.date}
                  data-tooltip={`${item.date}：完成 ${item.completedCount} 项${item.reviewed ? '，已复盘' : ''}`}
                  data-tooltip-pos="top"
                  data-tooltip-align="end"
                >
                  <span
                    className="week-strip__bar"
                    style={{
                      height: `${Math.max(3, (item.completedCount / max) * 46)}px`,
                    }}
                  />
                  <span className="week-strip__day">
                    {item.date.slice(8, 10)}
                  </span>
                </div>
              )
            })}
          </div>
          <p className="aside-meta">
            <span>完成 {totalCompleted} 项</span>
            <span>复盘 {reviewedDays} 天</span>
          </p>
        </section>
      )}
    </aside>
  )
}
