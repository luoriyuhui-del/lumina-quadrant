import type { Quadrant } from '../api/types'

export type AmbientTone = Quadrant | 'focus' | 'ai' | 'neutral'

type Listener = (tone: AmbientTone) => void

let currentTone: AmbientTone = 'neutral'
const listeners = new Set<Listener>()

export function setAmbientTone(tone: AmbientTone) {
  if (currentTone === tone) return
  currentTone = tone
  listeners.forEach((fn) => fn(currentTone))
}

export function getAmbientTone(): AmbientTone {
  return currentTone
}

export function subscribeAmbient(listener: Listener): () => void {
  listeners.add(listener)
  listener(currentTone)
  return () => {
    listeners.delete(listener)
  }
}
