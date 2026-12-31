import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import type { Prompt } from '../../src/cli/prompt.js'
import type { Session } from '../../src/cli/session.js'
import { selectRepositories } from '../../src/cli/repositories.js'
import { scheduledApi } from '../../src/collect/requests.js'
import { collect, collectScheduled } from '../../src/collect/run.js'
import type { Repository } from '../../src/providers/discovery.js'
import { type api, ApiError } from '../../src/providers/process.js'

const session: Session = {
  mode: 'generate', year: 2025, platforms: ['github', 'gitee'], timezone: 'UTC',
  cutoff: '2026-01-01T00:00:00Z', output: '.', repos: [], orgs: [], exclude: [],
  refresh: false, noOpen: true, exportJson: false,
  accounts: [{ platform: 'github', id: '7', login: 'fern' }, { platform: 'gitee', id: '8', login: 'snow' }],
}
const repo: Repository = { platform: 'github', id: '9', fullName: 'team/one', defaultBranch: 'main' }
const pull = { number: 3, user: { id: 7 }, created_at: '2025-01-01T01:00:00Z', state: 'open' }
const sha = (index: number) => index.toString(16).padStart(40, '0')
const history = (count: number) => Array.from({ length: count }, (_, i) => ({
  sha: sha(i), parents: i + 1 < count ? [{ sha: sha(i + 1) }] : [],
  author: { id: 7 }, commit: { author: { date: i < 100 ? '2025-08-01T12:00:00Z' : '2025-01-01T12:00:00Z' }, message: 'subject' },
}))

function setup(t: TestContext, ...answers: string[]) {
  const dir = mkdtempSync(join(tmpdir(), 'odyssey failure '))
  const key = process.platform === 'win32' ? 'USERPROFILE' : 'HOME'
  const old = process.env[key]
  process.env[key] = dir
  t.after(() => {
    if (old === undefined) delete process.env[key]
    else process.env[key] = old
    rmSync(dir, { recursive: true, force: true })
  })
  assert.equal(homedir(), dir)
  const log: string[] = []
  const prompt: Prompt = {
    signal: new AbortController().signal,
    write: message => { log.push(message) },
    async ask(question) {
      log.push(question)
      const answer = answers.shift()
      assert.ok(answer, 'unexpected prompt: ' + question)
      return answer
    },
  }
  return { log, prompt }
}

function fake(fn: (...args: Parameters<typeof api>) => unknown): typeof api {
  return async <T>(...args: Parameters<typeof api>) => await fn(...args) as T
}

test('D4 discards partial commit pages and keeps complete PR activity', async t => {
  const { prompt, log } = setup(t, 'k')
  const rows = history(110)
  const [source] = await collect(session, [repo], prompt, fake((_, path) => {
    if (path.includes('/issues?')) return []
    if (path.includes('/branches?')) return [{ name: 'main', commit: { sha: sha(0) } }]
    if (path.includes('/pulls?')) return [pull]
    if (path.endsWith('&page=1')) return rows.slice(0, 100)
    if (path.endsWith('&page=2')) throw new ApiError('oversize')
    assert.fail(path)
  }))
  assert.equal(source.commits, undefined)
  assert.equal(source.pulls?.length, 1)
  assert.deepEqual(source.reviews, [])
  assert.match(log.join(' '), /提交列表/)
})

test('D4 keeps 1000 commits when only 950 pairs are observable', async t => {
  const { prompt, log } = setup(t, 'k')
  const rows = history(1000)
  const [source] = await collect(session, [repo], prompt, fake((_, path, options) => {
    if (path.includes('/issues?')) return []
    if (path.includes('/branches?')) return [{ name: 'main', commit: { sha: sha(0) } }]
    if (path.includes('/pulls?')) return []
    if (path === 'graphql') {
      const fields = [...options!.query!.matchAll(/(c\d+):object\(oid:"([a-f0-9]+)"\)/g)]
      const repository = Object.fromEntries(fields.map(([, key, oid]) => [
        key, parseInt(oid, 16) >= 950 ? null : { oid, additions: 0, deletions: 1 },
      ]))
      return { data: { repository } }
    }
    const page = Number(new URL(path, 'https://example.invalid').searchParams.get('page'))
    return rows.slice((page - 1) * 100, page * 100)
  }))
  assert.equal(source.commits?.length, 1000)
  assert.equal(source.commits?.filter(commit => commit.stats).length, 950)
  assert.match(log.join(' '), /增删 950\/1000/)
  assert.match(log.join(' '), /缺少 50 条/)
})

test('manual retry addresses failed lists only, skip removes all data for that repo and keeps input order', async t => {
  const { prompt, log } = setup(t, 'r', 's')
  const repos = ['slow', 'skip', 'fast'].map((name, i) => ({ ...repo, id: String(10 + i), fullName: 'team/' + name }))
  let attempts = 0
  let pulls = 0
  const sources = await collect(session, repos, prompt, fake(async (_, path) => {
    if (path.includes('/pulls?')) {
      pulls++
      return [pull]
    }
    if (path.includes('/skip/')) throw new ApiError('forbidden')
    if (path.includes('/issues?')) return []
    if (path.includes('/branches?')) {
      if (path.includes('/slow/') && ++attempts === 1) {
        await new Promise(resolve => setImmediate(resolve))
        throw new ApiError('oversize')
      }
      return [{ name: 'main', commit: { sha: sha(0) } }]
    }
    return [{ ...history(1)[0], author: null }]
  }))
  assert.equal(attempts, 2)
  assert.equal(pulls, 3)
  assert.deepEqual(sources.map(s => s.repo.id), ['10', '12'])
  assert.deepEqual(sources[0].commits, [])
  assert.match(log.join(' '), /已跳过 github:team\/skip/)
})

test('login expiry stops just the affected platform and cannot offer a false recovery', async t => {
  const { prompt, log } = setup(t, 's', 's', 's', 's', 's')
  const repos = Array.from({ length: 5 }, (_, i) => ({ ...repo, id: String(i + 1), fullName: 'team/r' + i }))
  const paths: string[] = []
  const result = await collect(session, [...repos, { ...repo, platform: 'gitee' }], prompt, fake((platform, path) => {
    if (platform === 'github') {
      paths.push(path)
      throw new ApiError('auth')
    }
    if (path.includes('/pulls?')) return [{ ...pull, user: { id: 8 } }]
    if (path.includes('/issues?')) return []
    if (path.includes('/branches?')) return [{ name: 'main', commit: { sha: sha(0) } }]
    return history(1)
  }))
  assert.equal(result.length, 1)
  assert.equal(result[0].repo.platform, 'gitee')
  assert.ok(paths.length <= 5)
  assert.ok(paths.every(path => !path.includes('/r4/')))
  assert.doesNotMatch(log.join(' '), /\[r\]|\[k\]/)
})

test('no contribution differs from unknown coverage and user cancellation', async t => {
  const { prompt, log } = setup(t, 's', 'q')
  const none = fake((_, path) => {
    if (path.includes('/issues?')) return []
    if (path.includes('/branches?')) return [{ name: 'main', commit: { sha: sha(0) } }]
    return path.includes('/pulls?') ? [] : [{ ...history(1)[0], author: null }]
  })
  await assert.rejects(collect(session, [repo], prompt, none), /未发现有效贡献/)
  const inaccessible = fake(() => { throw new ApiError('not-found') })
  await assert.rejects(collect(session, [repo], prompt, inaccessible), /采集未完成/)
  await assert.rejects(collect(session, [repo], prompt, inaccessible), { code: 'cancelled' })
  assert.doesNotMatch(log.join(' '), /\[k\]/)
})

test('partial collaboration preserves independently complete categories', async t => {
  const { prompt } = setup(t, 'k')
  const [source] = await collect(session, [repo], prompt, fake((_, path) => {
    if (path.includes('/issues?')) return []
    if (path.includes('/branches?')) return [{ name: 'main', commit: { sha: sha(0) } }]
    if (path.includes('/pulls?')) return [pull, { ...pull, number: 4, user: { id: 2 } }]
    if (path.includes('/reviews?')) throw new ApiError('forbidden')
    if (path.includes('/comments?')) return [{ id: 9, user: pull.user, created_at: pull.created_at, line: 3, path: 'demo.ts' }]
    return [{ ...history(1)[0], author: null }]
  }))
  assert.equal(source.pulls?.length, 1)
  assert.equal(source.reviews, undefined)
  assert.equal(source.comments?.length, 1)
})

test('unconfirmed repository identity prevents starting the batch', async t => {
  const { prompt } = setup(t)
  let requests = 0
  await assert.rejects(collect(session, [repo, { ...repo, id: '' }], prompt, fake(() => { requests++ })), { code: 'scope' })
  assert.equal(requests, 0)
})

test('after a failed refresh only failed details are retried, preserving known zero values', async t => {
  const { prompt } = setup(t, 'r')
  const queries: string[][] = []
  const [result] = await collect({ ...session, refresh: true }, [repo], prompt, fake((_, path, options) => {
    if (path.includes('/issues?')) return []
    if (path.includes('/branches?')) return [{ name: 'main', commit: { sha: sha(0) } }]
    if (path.includes('/pulls?')) return []
    if (path !== 'graphql') return history(2)
    const fields = [...options!.query!.matchAll(/(c\d+):object\(oid:"([a-f0-9]+)"\)/g)]
    queries.push(fields.map(match => match[2]))
    const repository = Object.fromEntries(fields.map(([, key, oid]) => [
      key, oid === sha(1) && queries.length <= 2 ? null : { oid, additions: 0, deletions: 0 },
    ]))
    return { data: { repository } }
  }))
  assert.deepEqual(queries, [[sha(0), sha(1)], [sha(1)], [sha(1)]])
  assert.equal(result.commits?.filter(c => c.stats?.additions === 0).length, 2)
})

test('login expiry during a second batch keeps the completed detail pairs', async t => {
  const { prompt, log } = setup(t, 'k')
  let complete!: () => void
  const ready = new Promise<void>(resolve => { complete = resolve })
  const write = prompt.write
  prompt.write = message => {
    write(message)
    if (message.includes('详情 40/41')) complete()
  }
  const [source] = await collect(session, [repo], prompt, fake(async (_, path, options) => {
    if (path.includes('/issues?')) return []
    if (path.includes('/branches?')) return [{ name: 'main', commit: { sha: sha(0) } }]
    if (path.includes('/pulls?')) return []
    if (path !== 'graphql') return history(41)
    const fields = [...options!.query!.matchAll(/(c\d+):object\(oid:"([a-f0-9]+)"\)/g)]
    if (fields.length === 1) {
      await ready
      throw new ApiError('auth')
    }
    const repository = Object.fromEntries(fields.map(([, key, oid]) => [key, { oid, additions: 2, deletions: 0 }]))
    return { data: { repository } }
  }))
  assert.equal(source.commits?.length, 41)
  assert.equal(source.commits?.filter(c => c.stats).length, 40)
  assert.equal(source.commits?.at(-1)?.stats, undefined)
  assert.match(log.join(' '), /增删 40\/41/)
  assert.doesNotMatch(log.join(' '), /\[r\]/)
})

test('Gitee interception after enumeration keeps complete PR and review data without retry', async t => {
  const { prompt, log } = setup(t, 'k')
  const dispatch = scheduledApi(fake(async (platform, path) => {
    if (path.includes('/issues?')) return []
    if (path.includes('/branches?')) return [{ name: 'main', commit: { sha: sha(0) } }]
    if (platform === 'github') return path.includes('/pulls?') ? [pull] : [{ ...history(1)[0], author: null }]
    if (path.includes('/pulls?')) return [{ ...pull, user: { id: 8 } }, { ...pull, number: 4 }]
    if (path.includes('/operate_logs')) {
      return [{ id: 52, user: { id: 8 }, action_type: 'check_pass', created_at: pull.created_at }]
    }
    if (path.includes('/comments?')) {
      await new Promise(resolve => setImmediate(resolve))
      throw new ApiError('blocked')
    }
    return history(1)
  }), prompt.write, { giteeIntervalMs: 0 })
  const sources = await collectScheduled(session, [{ ...repo, platform: 'gitee' }, repo], prompt, dispatch)
  assert.equal(sources.length, 2)
  assert.equal(sources[0].pulls?.length, 1)
  assert.equal(sources[0].reviews?.length, 1)
  assert.equal(sources[0].comments, undefined)
  assert.equal(sources[1].pulls?.length, 1)
  assert.match(log.join(' '), /安全策略.*拦截/)
  assert.doesNotMatch(log.join(' '), /\[r\]/)
})

test('Gitee block during discovery does not continue activity probing or prevent GitHub selection', async t => {
  const { prompt, log } = setup(t, 'add gitee:team/old', 'done', 'y')
  const calls: string[] = []
  const repos = await selectRepositories({
    ...session, accounts: [...session.accounts].reverse(), orgs: ['gitee:team'], repos: ['github:team/one', 'gitee:team/two'],
  }, prompt, fake((platform, path) => {
    calls.push(platform + path)
    if (platform === 'gitee') throw new ApiError('blocked')
    return { id: 9, full_name: 'team/one', default_branch: 'main' }
  }))
  assert.deepEqual(calls, ['gitee/user/repos?per_page=100&page=1', 'github/repos/team/one'])
  assert.deepEqual(repos.map(r => r.platform), ['github'])
  assert.match(log.join(' '), /gitee 仓库选择已停止/)
})

test('retrying only missing tasks keeps the completed PR lists and allows a task-only source', async t => {
  const { prompt, log } = setup(t, 'r')
  let issues = 0
  let pulls = 0
  const [source] = await collect(session, [repo], prompt, fake((_, path) => {
    if (path.includes('/branches?')) return [{ name: 'main', commit: { sha: sha(0) } }]
    if (path.includes('/commits?')) return [{ ...history(1)[0], author: null }]
    if (path.includes('/issues?')) {
      if (++issues === 1) throw new ApiError('forbidden')
      return [{ number: 8, user: pull.user, created_at: pull.created_at }]
    }
    if (path.includes('/pulls?')) {
      pulls++
      return []
    }
    assert.fail(path)
  }))
  assert.equal(issues, 2)
  assert.equal(pulls, 1)
  assert.equal(source.issues?.[0].number, 8)
  assert.deepEqual(source.merges, [])
  assert.match(log.join(' '), /创建任务未知.*创建任务 1/)
})

test('retry one failed Gitee comment page without repeating verified PR details from this run', async t => {
  const { prompt, log } = setup(t, 'r')
  const calls = new Map<number, number>()
  const [source] = await collectScheduled(session, [{ ...repo, platform: 'gitee' }], prompt, fake((_, path) => {
    if (path.includes('/branches?')) return [{ name: 'main', commit: { sha: sha(0) } }]
    if (path.includes('/commits?')) return history(1)
    if (path.includes('/issues?')) return []
    if (path.includes('/pulls?')) return Array.from({ length: 12 }, (_, i) => ({ ...pull, number: i + 1 }))
    if (path.endsWith('/operate_logs')) return []
    const n = Number(path.match(/pulls\/(\d+)\/comments/)?.[1])
    assert(n > 0)
    calls.set(n, (calls.get(n) ?? 0) + 1)
    if (n === 11 && calls.get(n) === 1) throw new ApiError('timeout')
    return [{ id: n, user: { id: 8 }, comment_type: 'diff_comment', created_at: pull.created_at }]
  }))
  assert.equal(source.comments?.length, 12)
  assert.equal(calls.get(11), 2)
  for (const [n, count] of calls) if (n !== 11) assert.equal(count, 1)
  assert.ok(log.some(line => line.includes('协作明细')))
  assert.ok(!log.some(line => line.includes('采集进度') && line.includes('预计剩余')))
})

test('unattended recovery retries a transient category once and keeps other verified PR details in memory', async t => {
  const { prompt } = setup(t)
  const called = new Map<number, number>()
  const [source] = await collectScheduled({ ...session, auto: true }, [{ ...repo, platform: 'gitee' }], prompt, fake((_, path) => {
    if (path.includes('/branches?')) return [{ name: 'main', commit: { sha: sha(0) } }]
    if (path.includes('/commits?')) return history(1)
    if (path.includes('/issues?')) return []
    if (path.includes('/pulls?')) return [pull, { ...pull, number: 5 }]
    if (path.endsWith('/operate_logs')) return []
    const n = Number(path.match(/pulls\/(\d+)\/comments/)?.[1])
    called.set(n, (called.get(n) ?? 0) + 1)
    if (n === 5 && called.get(n) === 1) throw new ApiError('transient')
    return [{ id: n, user: { id: 8 }, comment_type: 'diff_comment', created_at: pull.created_at }]
  }))
  assert.equal(source.comments?.length, 2)
  assert.deepEqual([...called], [[3, 1], [5, 2]])
})
