import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setImmediate } from 'node:timers/promises'
import { scheduledApi } from '../../src/collect/requests.js'
import type { Platform } from '../../src/cli/args.js'
import { type api, ApiError } from '../../src/providers/process.js'

function fake(run: (platform: Platform, path: string, signal: AbortSignal) => unknown): typeof api {
  return async <T>(...args: Parameters<typeof api>) => await run(args[0], args[1], args[2]!.signal!) as T
}

test('limits concurrency independently across callers, and removes a cancelled queued request', async () => {
  const active = { github: 0, gitee: 0 }
  const peak = { ...active }
  const request = scheduledApi(fake(async (platform, path) => {
    assert.notEqual(path, '/cancel')
    peak[platform] = Math.max(peak[platform], ++active[platform])
    await setImmediate()
    active[platform]--
    return path
  }), () => {}, { giteeIntervalMs: 0 })
  const pending = Array.from({ length: 30 }, (_, i) => request(i % 2 ? 'github' : 'gitee', '/' + i))
  const controller = new AbortController()
  const cancelled = request('github', '/cancel', { signal: controller.signal })
  controller.abort()
  await assert.rejects(cancelled, { code: 'cancelled' })
  assert.equal((await Promise.all(pending)).length, 30)
  assert.deepEqual(peak, { github: 5, gitee: 3 })
})

test('provider failures abort in-flight requests and reject queued and future calls with the same cause', async () => {
  for (const code of ['auth', 'missing', 'blocked', 'graphql'] as const) {
    let started = 0
    let cancelled = 0
    const request = scheduledApi(fake(async (platform, path, signal) => {
      if (platform === 'gitee') return 'ok'
      started++
      if (path === '/0') {
        await setImmediate()
        if (code === 'graphql') return { errors: [{ type: 'UNAUTHENTICATED' }], data: {} }
        throw new ApiError(code)
      }
      return new Promise((_, reject) => {
        signal.addEventListener('abort', () => {
          cancelled++
          reject(new ApiError('cancelled'))
        }, { once: true })
      })
    }), () => {})
    const expected = { code: code === 'graphql' ? 'auth' : code }
    const calls = Array.from({ length: 12 }, (_, i) =>
      assert.rejects(request('github', '/' + i, { query: 'query { viewer { login } }' }), expected))
    await Promise.all(calls)
    await assert.rejects(request('github', '/future'), expected)
    assert.equal(started, 5)
    assert.equal(cancelled, 4)
    assert.equal(await request('gitee', '/safe'), 'ok')
  }
})

test('two retries for transient failures, no automatic retry for permanent failures', async () => {
  for (const code of ['timeout', 'transient', 'rate', 'oversize', 'invalid', 'forbidden', 'not-found'] as const) {
    let calls = 0
    const request = scheduledApi(fake(() => {
      calls++
      throw new ApiError(code)
    }), () => {}, { retryMs: 1, rateMs: 2, giteeIntervalMs: 0 })
    await assert.rejects(request('gitee', '/repos/secret'), { code })
    assert.equal(calls, ['timeout', 'transient', 'rate'].includes(code) ? 3 : 1)
  }
})

test('partial GraphQL rate warning preserves data and paces subsequent calls on that platform only', async () => {
  const partial = { data: { repository: { c0: {} } }, errors: [{ type: 'RATE_LIMITED' }] }
  const order: string[] = []
  const request = scheduledApi(fake((platform, path) => {
    order.push(platform)
    return path === 'graphql' ? partial : 'ok'
  }), text => {
    assert.match(text, /限流.*等待/)
    assert.doesNotMatch(text, /secret/)
  }, { rateMs: 30 })
  const start = performance.now()
  assert.equal(await request('github', 'graphql', { query: 'secret' }), partial)
  await Promise.all([request('github', '/next'), request('gitee', '/other')])
  assert.deepEqual(order, ['github', 'gitee', 'github'])
  assert.ok(performance.now() - start >= 28)
})

test('cancellation interrupts rate waits and prevents retries', async () => {
  const controller = new AbortController()
  let calls = 0
  const request = scheduledApi(fake(() => {
    calls++
    throw new ApiError('rate')
  }), () => controller.abort(), { rateMs: 10000 })
  await assert.rejects(request('gitee', '/a', { signal: controller.signal }), { code: 'cancelled' })
  assert.equal(calls, 1)
})

test('Gitee shares its three-starts-per-second limit across concurrent workers', async () => {
  const times: number[] = []
  const request = scheduledApi(fake(platform => {
    if (platform === 'gitee') times.push(performance.now())
    return 'ok'
  }), () => {})
  const batch = Array.from({ length: 4 }, (_, i) => request('gitee', '/r' + i))
  await request('github', '/other')
  assert.equal(times.length, 1)
  await Promise.all(batch)
  assert.ok(times[3] - times[0] >= 1000)
})

test('a Gitee block cancels delayed and queued starts, not GitHub', async () => {
  let started = 0
  const log: string[] = []
  const request = scheduledApi(fake(platform => {
    if (platform === 'github') return 'ok'
    started++
    throw new ApiError('blocked')
  }), message => log.push(message), { giteeIntervalMs: 25 })
  const batch = Array.from({ length: 8 }, (_, i) => assert.rejects(request('gitee', '/r' + i), { code: 'blocked' }))
  await Promise.all(batch)
  await assert.rejects(request('gitee', '/future'), { code: 'blocked' })
  assert.equal(started, 1)
  assert.equal(log.length, 1)
  assert.equal(await request('github', '/other'), 'ok')
})

test('the dependent Gitee activity cursor takes the next free slot without changing the platform cap', async () => {
  const order: string[] = []
  let active = 0
  let peak = 0
  const request = scheduledApi(fake(async (_, path) => {
    order.push(path)
    peak = Math.max(peak, ++active)
    await setImmediate()
    active--
  }), () => {}, { giteeIntervalMs: 0 })
  const cursor = '/users/fern/events?limit=100&prev_id=21'
  const paths = ['/1', '/2', '/3', '/4', '/5', cursor, '/6']
  await Promise.all(paths.map(path => request('gitee', path)))
  assert.equal(peak, 3)
  assert.deepEqual(order, ['/1', '/2', '/3', cursor, '/4', '/5', '/6'])
})
