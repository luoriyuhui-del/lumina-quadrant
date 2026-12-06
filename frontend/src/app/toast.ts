export type ToastTone = 'success' | 'ai' | 'info' | 'error'

export interface ToastAction {
  label: string
  onClick: () => void | Promise<void>
}

export interface ToastItem {
  id: number
  tone: ToastTone
  title: string
  detail?: string
  durationMs: number
  action?: ToastAction
}

export interface ToastOptions {
  detail?: string
  durationMs?: number
  action?: ToastAction
}

type Listener = (items: ToastItem[]) => void

const MAX_TOASTS = 3
const DEFAULT_DURATION_MS = 3200

let nextId = 1
let queue: ToastItem[] = []
const listeners = new Set<Listener>()

function emit() {
  const snapshot = [...queue]
  listeners.forEach((listener) => listener(snapshot))
}

export function pushToast(
  tone: ToastTone,
  title: string,
  options: ToastOptions = {},
): number {
  const id = nextId++
  const item: ToastItem = {
    id,
    tone,
    title,
    detail: options.detail,
    durationMs:
      options.durationMs ?? (options.action ? 4800 : DEFAULT_DURATION_MS),
    action: options.action,
  }
  queue = [...queue.slice(-(MAX_TOASTS - 1)), item]
  emit()
  return id
}

export function dismissToast(id: number) {
  const next = queue.filter((item) => item.id !== id)
  if (next.length === queue.length) return
  queue = next
  emit()
}

export function clearToasts() {
  if (queue.length === 0) return
  queue = []
  emit()
}

export function subscribeToasts(listener: Listener): () => void {
  listeners.add(listener)
  listener([...queue])
  return () => {
    listeners.delete(listener)
  }
}

export const toast = {
  success: (title: string, detail?: string, options?: Omit<ToastOptions, 'detail'>) =>
    pushToast('success', title, { ...options, detail }),
  ai: (title: string, detail?: string, options?: Omit<ToastOptions, 'detail'>) =>
    pushToast('ai', title, { ...options, detail }),
  info: (title: string, detail?: string, options?: Omit<ToastOptions, 'detail'>) =>
    pushToast('info', title, { ...options, detail }),
  error: (title: string, detail?: string, options?: Omit<ToastOptions, 'detail'>) =>
    pushToast('error', title, { ...options, detail }),
}
