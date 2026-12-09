export type AuthSyncEventType = 'login' | 'logout' | 'demo-reset'

export interface AuthSyncMessage {
  type: AuthSyncEventType
  at: number
}

const CHANNEL_NAME = 'lumina-auth'

function createChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null
  try {
    return new BroadcastChannel(CHANNEL_NAME)
  } catch {
    return null
  }
}

export function broadcastAuthEvent(type: AuthSyncEventType): void {
  const channel = createChannel()
  if (!channel) return
  try {
    const payload: AuthSyncMessage = { type, at: Date.now() }
    channel.postMessage(payload)
  } finally {
    channel.close()
  }
}

export function subscribeAuthEvents(
  listener: (message: AuthSyncMessage) => void,
): () => void {
  const channel = createChannel()
  if (!channel) return () => {}

  const handleMessage = (event: MessageEvent<unknown>) => {
    const data = event.data as Partial<AuthSyncMessage> | null
    if (
      !data ||
      (data.type !== 'login' &&
        data.type !== 'logout' &&
        data.type !== 'demo-reset')
    ) {
      return
    }
    listener({
      type: data.type,
      at: typeof data.at === 'number' ? data.at : Date.now(),
    })
  }

  channel.addEventListener('message', handleMessage)
  return () => {
    channel.removeEventListener('message', handleMessage)
    channel.close()
  }
}
