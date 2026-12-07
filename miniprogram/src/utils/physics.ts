/**
 * 物理手势与弹簧动力学内核
 * 借鉴 iOS UIScrollView / SmartRefreshLayout / pmndrs/react-spring / Swiper Cards 算法，
 * 零外部运行时依赖，兼容微信小程序与 H5 双端 60fps 手势计算。
 */

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/**
 * 经典 iOS 橡皮筋阻尼方程（BetterScroll / SmartRefreshLayout / use-gesture 同源公式）：
 * f(x) = (x * d * c) / (d + c * x)
 * 拉得越远阻力呈渐近增长，永远柔和自然不撞硬墙。
 */
export function rubberBand(
  distance: number,
  dimension = 260,
  constant = 0.55,
): number {
  if (distance <= 0) return 0
  return (distance * dimension * constant) / (dimension + constant * distance)
}

/**
 * 滑动速度追踪器（60ms 滑动窗口），用于惯性甩牌与快拉二楼判定。
 */
export interface VelocitySample {
  x: number
  y: number
  t: number
}

export class VelocityTracker {
  private samples: VelocitySample[] = []

  reset(x: number, y: number, now = Date.now()): void {
    this.samples = [{ x, y, t: now }]
  }

  push(x: number, y: number, now = Date.now()): void {
    this.samples.push({ x, y, t: now })
    const cutoff = now - 90
    while (this.samples.length > 2 && this.samples[0].t < cutoff) {
      this.samples.shift()
    }
  }

  /** 返回当前瞬时速度，单位 px/ms */
  velocity(): { vx: number; vy: number } {
    if (this.samples.length < 2) return { vx: 0, vy: 0 }
    const first = this.samples[0]
    const last = this.samples[this.samples.length - 1]
    const dt = Math.max(8, last.t - first.t)
    return {
      vx: (last.x - first.x) / dt,
      vy: (last.y - first.y) / dt,
    }
  }
}

/**
 * 基于惯性初速度的衰减投影位置（仿 iOS UIScrollView deceleration），
 * 用于判定轻快甩手是否应当直接切牌/进二楼。
 */
export function projectVelocity(
  offset: number,
  velocityPxPerMs: number,
  deceleration = 0.992,
): number {
  const rate = Math.max(0.001, 1 - deceleration)
  return offset + (velocityPxPerMs * 16) / rate * 0.08
}

/**
 * 计算扇形叠卡（Swiper Cards / Tinder Deck）每一层的空间变换参数。
 */
export interface FanLayerStyle {
  translateX: number
  translateY: number
  rotateDeg: number
  scale: number
  opacity: number
  zIndex: number
}

export function computeFanLayer(
  depth: number,
  dragX: number,
  dragY: number,
  dragProgress: number,
): FanLayerStyle {
  const p = clamp(dragProgress, 0, 1)
  if (depth === 0) {
    return {
      translateX: dragX,
      translateY: dragY * 0.28,
      rotateDeg: clamp(dragX * 0.055, -14, 14),
      scale: 1,
      opacity: 1,
      zIndex: 30,
    }
  }
  if (depth === 1) {
    return {
      translateX: -6 * (1 - p),
      translateY: 9 * (1 - p),
      rotateDeg: -3.2 * (1 - p),
      scale: 0.955 + 0.045 * p,
      opacity: 0.92 + 0.08 * p,
      zIndex: 20,
    }
  }
  return {
    translateX: 7 * (1 - p),
    translateY: 17 * (1 - p),
    rotateDeg: 3.6 * (1 - p),
    scale: 0.91 + 0.045 * p,
    opacity: 0.78 + 0.14 * p,
    zIndex: 10,
  }
}

export function triggerHaptic(type: 'light' | 'medium' = 'light'): void {
  try {
    uni.vibrateShort({ type })
  } catch {
    /* 部分 H5 桌面浏览器不支持震动，静默忽略 */
  }
}
