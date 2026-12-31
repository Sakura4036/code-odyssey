import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import type { Platform } from '../../src/cli/args.js'
import type { Session } from '../../src/cli/session.js'
import { collectDetails } from '../../src/collect/queue.js'
import { type api, ApiError } from '../../src/providers/process.js'

const stats = { additions: 0, deletions: 1 }

function fixture(t: TestContext, count: number, platform: Platform = 'gitee') {
  const home = mkdtempSync(join(tmpdir(), 'odyssey resume '))
  const key = process.platform === 'win32' ? 'USERPROFILE' : 'HOME'
  const original = process.env[key]
  process.env[key] = home
  t.after(() => {
    if (original === undefined) delete process.env[key]
    else process.env[key] = original
    rmSync(home, { recursive: true, force: true })
  })
  assert.equal(homedir(), home)
  const repo = { platform, id: '12', fullName: 'team/demo', defaultBranch: 'main' }
  const account = { platform, id: '7', login: 'fern' }
  const session: Session = {
    mode: 'generate', platforms: [platform], accounts: [account], timezone: 'UTC', year: 2026,
    cutoff: '2026-12-29T00:00:00Z', repos: [], orgs: [], exclude: [], output: '.',
    exportJson: false, noOpen: true, refresh: false,
  }
  const commits = Array.from({ length: count }, (_, i) => ({
    sha: (i + 1).toString(16).padStart(40, '0'), authorId: account.id, authoredAt: '2026-01-01T00:00:00Z',
    title: 'subject', url: '', parentCount: 1,
  }))
  return { repo, account, session, commits }
}

function gitee(fetch: (sha: string, signal?: AbortSignal) => unknown): typeof api {
  return async <T>(...args: Parameters<typeof api>) => {
    assert.equal(args[0], 'gitee')
    const sha = args[1].split('/').at(-1)!
    return { sha, stats: await fetch(sha, args[2]?.signal) } as T
  }
}

test('warm runs skip successes, retry only missing pairs, refresh never reuses failed values', async t => {
  const { repo, account, session, commits } = fixture(t, 4)
  const first = await collectDetails(repo, account, session, commits, gitee(sha => {
    if (sha === commits[1].sha) throw new ApiError('timeout')
    return stats
  }))
  assert.equal(first.hits, 0)
  assert.equal(first.failures.get(commits[1].sha), 'timeout')
  assert.equal(first.commits[1].stats, undefined)
  const calls: string[] = []
  const second = await collectDetails(repo, account, session, commits, gitee(sha => {
    calls.push(sha)
    return stats
  }))
  assert.deepEqual(calls, [commits[1].sha])
  assert.equal(second.hits, 3)
  assert.deepEqual(second.commits.map(c => c.stats), Array(4).fill(stats))
  const refresh = await collectDetails(repo, account, { ...session, refresh: true }, second.commits, gitee(() => {
    throw new ApiError('oversize')
  }))
  assert.equal(refresh.hits, 0)
  assert.equal(refresh.failures.size, 4)
  assert.ok(refresh.commits.every(c => !c.stats))
  assert.ok(second.commits.every(c => c.stats))
})

test('GitHub batches are bounded and progress ends with an estimate in input order', async t => {
  const { repo, account, session, commits } = fixture(t, 121, 'github')
  const sizes: number[] = []
  const updates: string[] = []
  let active = 0
  let peak = 0
  const request: typeof api = async <T>(...args: Parameters<typeof api>) => {
    const [platform, path, options] = args
    assert.equal(platform, 'github')
    assert.equal(path, 'graphql')
    const matches = [...options!.query!.matchAll(/(c\d+):object\(oid:"([a-f0-9]+)"\)/g)]
    sizes.push(matches.length)
    peak = Math.max(peak, ++active)
    await new Promise(resolve => setImmediate(resolve))
    active--
    const repository = Object.fromEntries(matches.map(([, alias, oid]) => [alias, { oid, ...stats }]))
    return { data: { repository } } as T
  }
  const input = [...commits, commits[0]]
  const result = await collectDetails(repo, account, session, input, request, undefined, text => updates.push(text))
  assert.deepEqual(sizes, [40, 40, 40, 1])
  assert.equal(peak, 2)
  assert.deepEqual(result.commits, input.map(commit => ({ ...commit, stats })))
  assert.ok(updates.length > 1 && updates.length <= 12)
  assert.match(updates.at(-1)!, /121\/121.*预计剩余 0 秒/)
})

test('interruption aborts active Gitee requests, then only unfinished SHAs are requested', async t => {
  const { repo, account, session, commits } = fixture(t, 15)
  const controller = new AbortController()
  const requested: string[] = []
  let aborted = 0
  const interrupt = gitee((sha, signal) => {
    requested.push(sha)
    if (requested.length === 1) return stats
    return new Promise((_, reject) => signal!.addEventListener('abort', () => {
      aborted++
      reject(new ApiError('cancelled'))
    }, { once: true }))
  })
  await assert.rejects(collectDetails(repo, account, session, commits, interrupt, controller.signal, text => {
    if (text.includes(' 1/15')) controller.abort()
  }), { code: 'cancelled' })
  assert.equal(requested.length, 6)
  assert.equal(aborted, 5)
  const resumed: string[] = []
  const result = await collectDetails(repo, account, session, commits, gitee(sha => {
    resumed.push(sha)
    return stats
  }))
  assert.deepEqual(resumed, commits.slice(1).map(c => c.sha))
  assert.equal(result.hits, 1)
  assert.equal(result.failures.size, 0)
})

test('concurrent warmup cannot lose cache entries and rerun ignores unreachable commits', async t => {
  const { repo, account, session, commits } = fixture(t, 12)
  const request = gitee(() => stats)
  await Promise.all([commits.slice(0, 9), commits.slice(3)].map(part =>
    collectDetails(repo, account, session, part, request)))
  const reachable = commits.filter((_, i) => i !== 4)
  const result = await collectDetails(repo, account, session, reachable, gitee(() => assert.fail('unexpected miss')))
  assert.equal(result.hits, reachable.length)
  assert.deepEqual(result.commits, reachable.map(commit => ({ ...commit, stats })))
})

test('merge commits remain visible without requesting or counting line details', async t => {
  const { repo, account, session, commits } = fixture(t, 2)
  commits[0].parentCount = 2
  commits[1].parentCount = 0
  const calls: string[] = []
  const result = await collectDetails(repo, account, session, commits, gitee(sha => {
    calls.push(sha)
    return stats
  }))
  assert.deepEqual(calls, [commits[1].sha])
  assert.equal(result.commits.length, 2)
  assert.equal(result.commits[0].stats, undefined)
  assert.deepEqual(result.commits[1].stats, stats)
  assert.equal(result.failures.size, 0)
})

test('fast Gitee uses verified pairs, never scales a sample or schedules thousands of detail calls', async t => {
  const { repo, account, session, commits } = fixture(t, 7517)
  await collectDetails(repo, account, session, commits.slice(0, 1), gitee(() => stats))
  const cached = await collectDetails(repo, account, { ...session, fast: true }, commits, gitee(() => assert.fail('unexpected remote detail')))
  assert.equal(cached.hits, 1)
  assert.equal(cached.failures.size, 0)
  assert.equal(cached.commits.filter(c => c.stats).length, 1)
  const fresh = await collectDetails(repo, account, { ...session, fast: true, refresh: true }, commits,
    gitee(() => assert.fail('unexpected remote detail')))
  assert.equal(fresh.hits, 0)
  assert.ok(fresh.commits.every(c => !c.stats))
})
