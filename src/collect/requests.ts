import { setTimeout as delay } from 'node:timers/promises'
import type { Platform } from '../cli/args.js'
import { type api, ApiError } from '../providers/process.js'

class Pool {
  private active = 0
  private readonly pending = new Set<() => void>()
  private readonly cursors = new Set<() => void>()
  readonly stop = new AbortController()

  constructor(private limit: number, private spacing = 0) {}

  cancelled(): ApiError {
    return this.stop.signal.reason ?? new ApiError('cancelled')
  }

  async acquire(signal: AbortSignal, cursor: boolean) {
    if (signal.aborted) throw this.cancelled()
    if (this.active < this.limit) {
      this.active++
      return
    }
    const queue = cursor ? this.cursors : this.pending
    await new Promise<void>((resolve, reject) => {
      const start = () => {
        queue.delete(start)
        signal.removeEventListener('abort', cancel)
        this.active++
        resolve()
      }
      const cancel = () => {
        queue.delete(start)
        reject(this.cancelled())
      }
      queue.add(start)
      signal.addEventListener('abort', cancel, { once: true })
    })
  }

  private next = 0

  slowDown(ms: number) {
    this.limit = Math.max(1, Math.floor(this.limit / 2))
    this.next = Math.max(this.next, performance.now() + ms)
    this.spacing = Math.max(this.spacing, ms / 10)
  }

  async pace(signal: AbortSignal) {
    while (this.next > performance.now()) {
      await delay(Math.ceil(this.next - performance.now()), undefined, { signal })
    }
    this.next = performance.now() + this.spacing
  }

  release() {
    this.active--
    const queue = this.cursors.size ? this.cursors : this.pending
    if (this.active < this.limit) queue.values().next().value?.()
  }
}

export function scheduledApi(
  request: typeof api, progress: (message: string) => void,
  { retryMs = 250, rateMs = 2000, giteeIntervalMs = 334 } = {},
): typeof api {
  const pools = { github: new Pool(5), gitee: new Pool(3, giteeIntervalMs) }
  return async function<T>(platform: Platform, path: string, options: Parameters<typeof api>[2] = {}): Promise<T> {
    const pool = pools[platform]
    const signal = AbortSignal.any([pool.stop.signal, ...(options.signal ? [options.signal] : [])])
    function limited(ms: number) {
      pool.slowDown(ms)
      progress(`${platform} 请求受到限流，降低并发并等待 ${Math.ceil(ms / 1000)} 秒。`)
    }
    await pool.acquire(signal, platform === 'gitee' && path.includes('/events?limit=100'))
    try {
      for (let attempt = 0; ; attempt++) {
        await pool.pace(signal)
        if (signal.aborted) throw pool.cancelled()
        try {
          const result = await request<T>(platform, path, { ...options, signal })
          if (signal.aborted) throw pool.cancelled()
          const errors = (result as { errors?: { type?: string }[] } | null)?.errors
          if (options.query && Array.isArray(errors)) {
            if (errors.some(e => e?.type === 'UNAUTHENTICATED')) throw new ApiError('auth')
            if (errors.some(e => e?.type === 'RATE_LIMITED')) limited(rateMs)
          }
          return result
        } catch (error) {
          if (!(error instanceof ApiError) || signal.aborted) throw error
          if (error.stopsPlatform) {
            pool.stop.abort(error)
            if (error.code === 'blocked') progress(platform + ' ' + error.message)
          }
          if (error.code === 'rate') limited(rateMs * 2 ** attempt)
          if (attempt >= 2 || !['rate', 'transient', 'timeout'].includes(error.code)) throw error
          if (error.code !== 'rate') await delay(retryMs * 2 ** attempt, undefined, { signal })
        }
      }
    } catch (error) {
      if (signal.aborted) throw pool.cancelled()
      throw error
    } finally {
      pool.release()
    }
  }
}
