import { CaretRight, House } from '@phosphor-icons/react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import styles from './EditorialBreadcrumb.module.css'

interface Crumb {
  label: string
  to?: string
}

const STATUS_LABELS: Record<string, string> = {
  TODO: '待开始',
  IN_PROGRESS: '进行中',
  COMPLETED: '已完成',
  CANCELLED: '已取消',
}

export function EditorialBreadcrumb() {
  const location = useLocation()
  const [params] = useSearchParams()

  const crumbs: Crumb[] = [{ label: '工作台', to: '/today' }]

  if (location.pathname === '/today') {
    crumbs.push({ label: '今日聚焦' })
  } else if (location.pathname === '/tasks') {
    const status = params.get('status')
    const plannedDate = params.get('plannedDate')
    crumbs.push({
      label: '任务看板',
      to: status || plannedDate ? '/tasks' : undefined,
    })
    if (status && STATUS_LABELS[status]) {
      crumbs.push({ label: `状态 · ${STATUS_LABELS[status]}` })
    } else if (plannedDate === 'all') {
      crumbs.push({ label: '全部日期' })
    } else if (plannedDate) {
      crumbs.push({ label: `日期 · ${plannedDate}` })
    }
  } else if (location.pathname === '/review') {
    const mode = params.get('mode') === 'weekly' ? 'weekly' : 'daily'
    const date = params.get('date')
    crumbs.push({ label: '复盘档案', to: '/review' })
    crumbs.push({
      label: mode === 'weekly' ? '周复盘' : '日复盘',
      to: date ? `/review?mode=${mode}` : undefined,
    })
    if (date) {
      crumbs.push({ label: date })
    }
  } else if (location.pathname === '/trends') {
    crumbs.push({ label: '趋势与专注' })
  }

  return (
    <nav className={styles.breadcrumb} aria-label="当前位置">
      <ol className={styles['breadcrumb__list']}>
        {crumbs.map((crumb, index) => {
          const isLast = index === crumbs.length - 1
          return (
            <li
              key={`${crumb.label}-${index}`}
              className={styles['breadcrumb__item']}
            >
              {index > 0 && (
                <CaretRight
                  size={11}
                  className={styles['breadcrumb__sep']}
                  aria-hidden="true"
                />
              )}
              {crumb.to && !isLast ? (
                <Link to={crumb.to} className={styles['breadcrumb__link']}>
                  {index === 0 && <House size={12} aria-hidden="true" />}
                  <span>{crumb.label}</span>
                </Link>
              ) : (
                <span
                  className={styles['breadcrumb__current']}
                  aria-current="page"
                >
                  <span>{crumb.label}</span>
                  <span
                    className={styles['breadcrumb__underline']}
                    aria-hidden="true"
                  />
                </span>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
