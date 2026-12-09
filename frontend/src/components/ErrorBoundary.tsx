import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Button } from './Button'
import styles from './ErrorBoundary.module.css'

interface ErrorBoundaryProps {
  children: ReactNode
  scope?: 'app' | 'route'
  resetKey?: string
}

interface ErrorBoundaryState {
  error: Error | null
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[ErrorBoundary]', error, info.componentStack)
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (
      this.state.error &&
      prevProps.resetKey !== undefined &&
      prevProps.resetKey !== this.props.resetKey
    ) {
      this.setState({ error: null })
    }
  }

  handleRetry = () => {
    this.setState({ error: null })
  }

  handleReload = () => {
    window.location.reload()
  }

  render() {
    const { error } = this.state
    const { children, scope = 'route' } = this.props

    if (!error) return children

    const isAppScope = scope === 'app'

    return (
      <section
        className={`${styles['error-boundary']} ${styles[`error-boundary--${scope}`]}`}
        role="alert"
        aria-live="assertive"
      >
        <div className={styles['error-boundary__card']}>
          <p className={styles['error-boundary__eyebrow']}>
            {isAppScope ? '页面暂不可用' : '当前视图遇到异常'}
          </p>
          <h1 className={styles['error-boundary__title']}>
            {isAppScope
              ? '工作台意外中断了。'
              : '这一页暂时没能顺利展开。'}
          </h1>
          <p className={styles['error-boundary__detail']}>
            {isAppScope
              ? '可能是刚发布新版本或遇到了意外数据异常。你可以先尝试重新渲染，或刷新页面载入最新资源。'
              : '其它页面和侧栏不受影响，你可以重试当前视图、刷新页面，或直接切换左侧导航继续工作。'}
          </p>
          {error.message && (
            <p className={styles['error-boundary__reason']}>{error.message}</p>
          )}
          <div className={styles['error-boundary__actions']}>
            <Button variant="primary" onClick={this.handleRetry}>
              重试当前视图
            </Button>
            <Button variant="secondary" onClick={this.handleReload}>
              刷新页面
            </Button>
          </div>
        </div>
      </section>
    )
  }
}
