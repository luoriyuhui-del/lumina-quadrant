import { ApiError, apiBaseUrl, getToken } from './http'
import type { ReviewDraftResult, ReviewStreamMeta } from './types'

export interface StreamCallbacks {
  onMeta?: (meta: ReviewStreamMeta) => void
  onDelta?: (section: string, text: string) => void
  onDone?: (result: ReviewDraftResult) => void
}

function parseSseBuffer(buffer: string, callbacks: StreamCallbacks): string {
  const blocks = buffer.split(/\r?\n\r?\n/)
  const rest = blocks.pop() ?? ''
  for (const block of blocks) {
    if (!block.trim()) continue
    let eventName = 'message'
    const dataLines: string[] = []
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim()
      else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
    }
    if (dataLines.length === 0) continue
    const parsed = JSON.parse(dataLines.join('\n'))
    if (eventName === 'meta') callbacks.onMeta?.(parsed as ReviewStreamMeta)
    else if (eventName === 'delta')
      callbacks.onDelta?.(String(parsed.section ?? ''), String(parsed.text ?? ''))
    else if (eventName === 'done') callbacks.onDone?.(parsed as ReviewDraftResult)
    else if (eventName === 'error') {
      throw new ApiError(
        502,
        String(parsed.code ?? 'AI_STREAM_ERROR'),
        String(parsed.message ?? 'AI 流式生成中断'),
      )
    }
  }
  return rest
}

/**
 * 跨分片 UTF-8 安全解码器：
 * 即使微信小程序 onChunkReceived 将 3/4 字节中文汉字劈在两个 ArrayBuffer 之间，
 * 也能通过残余字节缓存完整拼出，不会抛出 URIError 或出现乱码。
 */
class Utf8ChunkDecoder {
  private nativeDecoder = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null
  private pending: number[] = []

  decode(buffer: ArrayBuffer, flush = false): string {
    const incoming = new Uint8Array(buffer)
    if (this.nativeDecoder) {
      return this.nativeDecoder.decode(incoming, { stream: !flush })
    }
    const bytes = this.pending.length > 0 ? new Uint8Array(this.pending.length + incoming.length) : incoming
    if (this.pending.length > 0) {
      bytes.set(this.pending, 0)
      bytes.set(incoming, this.pending.length)
      this.pending = []
    }

    let out = ''
    let i = 0
    while (i < bytes.length) {
      const b0 = bytes[i]
      if (b0 < 0x80) {
        out += String.fromCharCode(b0)
        i += 1
      } else if ((b0 & 0xe0) === 0xc0) {
        if (i + 1 >= bytes.length) {
          if (!flush) this.pending = Array.from(bytes.slice(i))
          break
        }
        const cp = ((b0 & 0x1f) << 6) | (bytes[i + 1] & 0x3f)
        out += String.fromCharCode(cp)
        i += 2
      } else if ((b0 & 0xf0) === 0xe0) {
        if (i + 2 >= bytes.length) {
          if (!flush) this.pending = Array.from(bytes.slice(i))
          break
        }
        const cp = ((b0 & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f)
        out += String.fromCharCode(cp)
        i += 3
      } else if ((b0 & 0xf8) === 0xf0) {
        if (i + 3 >= bytes.length) {
          if (!flush) this.pending = Array.from(bytes.slice(i))
          break
        }
        let cp =
          ((b0 & 0x07) << 18) |
          ((bytes[i + 1] & 0x3f) << 12) |
          ((bytes[i + 2] & 0x3f) << 6) |
          (bytes[i + 3] & 0x3f)
        cp -= 0x10000
        out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff))
        i += 4
      } else {
        i += 1
      }
    }
    return out
  }
}

/** 跨端 SSE 流式读取器：H5 走 fetch ReadableStream，微信小程序走 enableChunked + onChunkReceived。 */
export function streamReviewSse(
  path: string,
  date: string,
  callbacks: StreamCallbacks,
): { promise: Promise<void>; abort: () => void } {
  const token = getToken()
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
  }
  if (token) headers.Authorization = `Bearer ${token}`

  // #ifdef H5
  const controller = new AbortController()
  const h5Promise = (async () => {
    const res = await fetch(`${apiBaseUrl()}${path}`, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({ date }),
    })
    if (!res.ok) {
      let err = { code: 'REQUEST_FAILED', message: 'AI 复盘生成失败' }
      try {
        err = await res.json()
      } catch {
        // ignore
      }
      throw new ApiError(res.status, err.code, err.message)
    }
    const reader = res.body?.getReader()
    if (!reader) throw new ApiError(500, 'STREAM_UNSUPPORTED', '当前环境不支持流式读取')
    const decoder = new TextDecoder()
    let buffer = ''
    try {
      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        buffer = parseSseBuffer(buffer + decoder.decode(value, { stream: true }), callbacks)
      }
      if (buffer.trim()) parseSseBuffer(`${buffer}\n\n`, callbacks)
    } catch (reason) {
      if (reason instanceof DOMException && reason.name === 'AbortError') return
      throw reason
    } finally {
      reader.releaseLock()
    }
  })()
  return { promise: h5Promise, abort: () => controller.abort() }
  // #endif

  // #ifndef H5
  let requestTask: UniApp.RequestTask | null = null
  const mpPromise = new Promise<void>((resolve, reject) => {
    let buffer = ''
    const chunkDecoder = new Utf8ChunkDecoder()
    requestTask = uni.request({
      url: `${apiBaseUrl()}${path}`,
      method: 'POST',
      header: headers,
      data: { date },
      enableChunked: true,
      success: (res) => {
        if (res.statusCode >= 200 && res.statusCode < 300) {
          try {
            const tail = chunkDecoder.decode(new ArrayBuffer(0), true)
            if (tail) buffer += tail
            if (buffer.trim()) parseSseBuffer(`${buffer}\n\n`, callbacks)
            resolve()
          } catch (error) {
            reject(error)
          }
          return
        }
        reject(new ApiError(res.statusCode, 'REQUEST_FAILED', 'AI 复盘生成失败'))
      },
      fail: () => reject(new ApiError(0, 'NETWORK_ERROR', '连接 AI 流式服务失败')),
    })
    const chunkedTask = requestTask as UniApp.RequestTask & {
      onChunkReceived?: (cb: (res: { data: ArrayBuffer }) => void) => void
    }
    chunkedTask?.onChunkReceived?.((chunk) => {
      try {
        buffer = parseSseBuffer(buffer + chunkDecoder.decode(chunk.data), callbacks)
      } catch (error) {
        reject(error)
      }
    })
  })
  return { promise: mpPromise, abort: () => requestTask?.abort() }
  // #endif
}
