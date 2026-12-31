import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { analyze } from '../../src/analysis/facts.js'
import type { Session } from '../../src/cli/session.js'
import { prepareFast } from '../../src/collect/fast.js'
import { confirmedAuthors } from '../../src/collect/gitee-history.js'
import { collectScheduled } from '../../src/collect/run.js'
import type { Repository } from '../../src/providers/discovery.js'
import { ApiError, type api } from '../../src/providers/process.js'

const account = { id: '8', login: 'rowan', platform: 'gitee' } as const
const start = '2026-04-10T12:30:00Z'
const repo = {
  platform: 'gitee' as const, id: '2', fullName: 'team/sky', defaultBranch: 'main',
  createdAt: '2025-01-01T00:00:00Z', updatedAt: start, pushedAt: start, openIssues: 0,
}
const sha = (n: number) => n.toString(16).padStart(40, '0')

function setup(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(), 'odyssey fast '))
  const key = process.platform === 'win32' ? 'USERPROFILE' : 'HOME'
  const previous = process.env[key]
  process.env[key] = home
  t.after(() => {
    if (previous === undefined) delete process.env[key]
    else process.env[key] = previous
    rmSync(home, { recursive: true, force: true })
  })
  const session: Session = {
    mode: 'generate', auto: true, fast: true, year: 2026, timezone: 'UTC', cutoff: '2026-06-03T00:00:00Z',
    platforms: ['gitee'], accounts: [account], repos: [], orgs: [], exclude: [],
    output: home, exportJson: false, noOpen: true, refresh: false,
  }
  const paths: string[] = [], lines: string[] = []
  const prompt = {
    signal: new AbortController().signal, write: (x: string) => lines.push(x),
    ask: async () => assert.fail('unexpected prompt'),
  }
  const state = { head: 20, opened: false, fail: '', cause: 'invalid' as ApiError['code'] }
  const request: typeof api = async <T>(platform: string, path: string) => {
    paths.push(path)
    if (state.fail && path.includes(state.fail)) throw new ApiError(state.cause)
    const changed = '2026-06-03T01:00:00Z'
    const number = state.opened ? 15 : 1
    if (path.startsWith('/users/rowan/events?')) return [{
      type: 'PullRequestEvent', repo: { id: 2 }, actor: { id: 8 }, id: '327',
      created_at: state.opened ? changed : start, payload: { action: 'merged', number, user: { id: 7 } },
    }] as T
    if (path.includes('/branches?')) return [{ name: 'main', commit: { sha: sha(state.head) } }] as T
    if (path.includes('/commits?')) return Array.from({ length: state.head }, (_, j) => {
      const n = state.head - j
      return { sha: sha(n), parents: n === 1 ? [] : [{ sha: sha(n - 1) }], author: { id: 8 },
        commit: { message: 'feat: check\nPRIVATE_BODY', author: { date: start } } }
    }) as T
    if (path.includes('/issues?')) return [] as T
    if (path.includes('/pulls?')) return Array.from({ length: 20 }, (_, j) => ({
      number: j + 1, user: { id: 7 }, created_at: start, state: 'merged',
      merged_at: j === 14 && state.opened ? changed : start, body: 'PRIVATE_BODY',
    })) as T
    if (path.includes('operate_logs')) {
      const id = Number(path.split('/').at(-2))
      const user = { id: id === 1 || id === 15 && state.opened ? 8 : 7 }
      const created_at = id === 15 ? changed : start
      return ['merged_pr', 'check_pass'].map((action_type, i) => ({ id: 10 * id + i, action_type, created_at, user })) as T
    }
    if (path.includes('/comments?')) return [] as T
    if (path.includes('/commits/')) return { sha: path.split('/').at(-1), stats: { additions: 0, deletions: 1 } } as T
    return assert.fail(path)
  }
  async function run(scope: Repository = repo) {
    paths.length = 0
    const result = await collectScheduled(session, [scope], prompt, request)
    return analyze(result, session).display
  }
  return { session, state, paths, lines, run, request, prompt, dir: join(home, '.code-odyssey', 'cache') }
}

function smallPulls(t: TestContext) {
  const { session, state, paths, request, prompt, dir } = setup(t)
  const rows = Array.from({ length: 4 }, (_, j) => ({
    number: j + 1, user: { id: 7 }, created_at: start, state: 'merged', merged_at: start as string | null,
    merged_by: { id: j === 0 ? 8 : 7 }, updated_at: start as string | undefined, review_comments: 0, body: 'PRIVATE_PR',
  }))
  const apiCall: typeof api = async <T>(...args: Parameters<typeof api>) => {
    const value = await request(...args)
    if (args[1].includes('/pulls/1/comments?') && rows[0].review_comments) {
      return [{ id: 17, user: { id: 8 }, comment_type: 'diff_comment', created_at: start, body: 'PRIVATE_COMMENT' }] as T
    }
    return (args[1].includes('/pulls?') ? rows : value) as T
  }
  const details = () => paths.filter(p => p.includes('/operate_logs') || p.includes('/comments?')).length
  async function run() {
    paths.length = 0
    const [data] = await collectScheduled(session, [{ ...repo, updatedAt: undefined }], prompt, apiCall)
    return data
  }
  return { session, state, rows, paths, details, run, dir }
}

test('stable small closed lists recheck issues, PR metadata and overlapping activity before reusing verified details', async t => {
  const { session, state, rows, paths, details, run, dir } = smallPulls(t)
  rows[0].review_comments = 1
  const cold = await run()
  assert.equal(details(), 8)
  assert.equal(cold.merges?.length, 1)
  assert.equal(cold.reviews?.length, 1)
  assert.equal(cold.comments?.length, 1)
  session.cutoff = '2026-06-04T00:00:00Z'
  assert.deepEqual(await run(), cold)
  for (const path of ['/branches?', '/issues?', '/pulls?', '/events?']) assert(paths.some(p => p.includes(path)))
  assert.equal(details(), 0)
  for (const name of readdirSync(dir)) assert.doesNotMatch(readFileSync(join(dir, name), 'utf8'), /PRIVATE_/)
  state.opened = true
  assert.deepEqual(await run(), cold)
  assert.equal(details(), 8)
  session.refresh = true
  await run()
  assert.equal(details(), 8)
})

test('changing a closed list refetches removed line comments, with no reuse after a failed update', async t => {
  const { state, rows, details, run } = smallPulls(t)
  rows[0].review_comments = 1
  assert.equal((await run()).comments?.length, 1)
  rows[0].review_comments = 0
  state.fail = '/comments?'
  await assert.rejects(run(), { code: 'incomplete' })
  state.fail = ''
  assert.deepEqual((await run()).comments, [])
  assert.equal(details(), 8)
  assert.deepEqual((await run()).comments, [])
  assert.equal(details(), 0)
})

test('a recently closed PR or a boundary merge still requires the original evidence', async t => {
  const { rows, details, run } = smallPulls(t)
  for (const at of ['2026-06-02T20:00:00Z', '2026-01-01T00:00:10Z']) {
    rows[0].created_at = rows[0].updated_at = rows[0].merged_at = at
    await run()
    await run()
    assert.equal(details(), 8)
  }
})

test('PR list changes, missing update times and open PRs never validate old detail results', async t => {
  const { rows, details, run } = smallPulls(t)
  await run()
  const row = rows[0]
  for (const change of [
    { review_comments: 1 }, { merged_by: { id: 7 } }, { updated_at: '2026-05-01T00:00:00Z' },
    { updated_at: undefined }, { updated_at: undefined }, { updated_at: start, state: 'open', merged_at: null },
    { state: 'open' },
  ]) {
    Object.assign(row, change)
    await run()
    assert(details() >= 8)
  }
})

test('a small unchanged PR list cannot restore old actions after branch access is lost', async t => {
  const { session, state, run } = smallPulls(t)
  await run()
  session.allowPartial = true
  state.fail = '/branches?'
  state.cause = 'forbidden'
  await assert.rejects(run(), { code: 'empty' })
})

test('fast cold collection preserves core facts, and warm collection rechecks tips without replaying stable work', async t => {
  const { run, paths, dir, state, session } = setup(t)
  const cold = await run()
  assert.deepEqual([cold.commits, cold.merges, cold.reviewedPulls, cold.contributions], [20, 1, 1, 21])
  assert.deepEqual(cold.lineCoverage, { known: 0, eligible: 20 })
  assert.equal(paths.filter(p => p.includes('operate_logs')).length, 1)
  assert.ok(paths.some(p => p.includes('/events?')))
  for (const name of readdirSync(dir)) assert.doesNotMatch(readFileSync(join(dir, name), 'utf8'), /PRIVATE_/)
  assert.deepEqual(await run(), cold)
  assert.ok(paths.some(p => p.includes('/branches?')))
  assert.ok(!paths.some(p => p.includes('operate_logs') || p.includes('/commits?')))
  state.head++
  state.opened = true
  session.cutoff = '2026-06-03T03:00:00Z'
  const advanced = await run({ ...repo, updatedAt: '2026-06-03T01:00:00Z' })
  assert.deepEqual([advanced.commits, advanced.merges, advanced.reviewedPulls], [21, 2, 2])
  assert.deepEqual(paths.filter(p => p.includes('operate_logs')), ['/repos/team/sky/pulls/15/operate_logs'])
})

test('new collaboration triggers a refresh even if the repo stamp and all branch heads are unchanged', async t => {
  const { run, paths, state, session } = setup(t)
  await run()
  state.opened = true
  session.cutoff = '2026-06-03T01:00:03Z'
  const current = await run()
  assert.deepEqual([current.merges, current.reviewedPulls], [2, 2])
  assert.ok(paths.some(p => p.includes('/pulls?')))
  assert.ok(!paths.some(p => p.includes('/commits?')))
  assert.equal(paths.filter(p => p.includes('operate_logs')).length, 1)
  session.cutoff = '2026-06-03T01:01:00Z'
  await run()
  assert.ok(!paths.some(p => p.includes('/pulls?')))
})

test('rechecking stale collaboration does not extend the maximum history lifetime', async t => {
  const { run, paths, session } = setup(t)
  await run()
  session.cutoff = '2026-06-04T03:00:00Z'
  await run()
  assert.ok(!paths.some(p => p.includes('/commits?')))
  assert.ok(paths.some(p => p.includes('/pulls?')))
  session.cutoff = '2026-06-04T03:02:00Z'
  await run()
  assert.ok(!paths.some(p => p.includes('/pulls?')))
  session.cutoff = '2026-06-10T00:00:00Z'
  await run()
  assert.ok(paths.some(p => p.includes('/commits?')))
  assert.ok(paths.some(p => p.includes('/pulls?')))
})

test('refresh, time travel, timezone, or missing metadata never reuse unchecked results', async t => {
  const { run, paths, session } = setup(t)
  const cold = await run()
  await run({ ...repo, updatedAt: undefined })
  assert.ok(paths.some(p => p.includes('/pulls?')))
  session.refresh = true
  assert.deepEqual(await run(), cold)
  assert.ok(paths.some(p => p.includes('/commits?')))
  session.refresh = false
  session.cutoff = '2026-06-02T12:00:00Z'
  await run()
  assert.ok(paths.some(p => p.includes('/commits?')))
  session.timezone = 'America/Los_Angeles'
  await run()
  assert.ok(paths.some(p => p.includes('/commits?')))
})

test('a failed update cannot overwrite verified per-repository history and collaboration', async t => {
  const { run, paths, state, session } = setup(t)
  const cold = await run()
  session.refresh = true
  state.fail = 'operate_logs'
  await assert.rejects(run(), { code: 'incomplete' })
  session.refresh = false
  state.fail = ''
  assert.deepEqual(await run(), cold)
  assert.ok(!paths.some(p => p.includes('operate_logs') || p.includes('/commits?')))
})

test('an inaccessible branch list cannot be replaced by cached collaboration under allow-partial', async t => {
  const { run, session, state, lines } = setup(t)
  assert.ok((await run()).merges)
  session.allowPartial = true
  state.fail = '/branches?'
  for (const cause of ['invalid', 'not-found', 'forbidden', 'auth', 'blocked'] as const) {
    state.cause = cause
    await assert.rejects(run(), { code: 'empty' })
  }
  assert.ok(lines.some(line => line.includes('已跳过 gitee:team/sky')))
})

test('a new repository does not invalidate incremental activity for warm ones, but can still read the year', async t => {
  const { run, session } = setup(t)
  await run()
  const added = { ...repo, id: '3', fullName: 'team/new' }
  const paths: string[] = []
  const request: typeof api = async <T>(platform: string, path: string) => {
    paths.push(path)
    return (path.includes('prev_id=1') ? [] : Array.from({ length: 100 }, (_, i) => ({
      type: 'PushEvent', repo: { id: 3 }, created_at: start, actor: { id: 8 }, id: String(100 - i),
      payload: { after: sha(i + 1) },
    }))) as T
  }
  const plan = await prepareFast(session, [repo, added], request, new AbortController().signal, () => {})
  assert.ok(await plan.get('2')!.unchanged())
  assert.equal(paths.length, 1)
  assert.equal((await plan.get('3')!.activity()).pushed.size, 100)
  assert.equal(paths.filter(p => p.includes('prev_id=1')).length, 1)
})

test('only bounded confirmed aliases can be used, and login or policy failures still stop collection', async () => {
  const aliases = (data: unknown) => confirmedAuthors(async <T>(platform: string, path: string) => {
    assert.equal(platform, 'gitee')
    assert.equal(path, '/emails')
    if (data instanceof Error) throw data
    return data as T
  }, new AbortController().signal)
  const valid = { email: 'Tree+one@Example.test', state: 'confirmed' }
  assert.deepEqual(await aliases([valid, valid, { email: 'fake@example.test', state: 'pending' }]), ['tree+one@example.test'])
  for (const input of [null, [valid, { ...valid, email: 'invalid' }], Array(4).fill(valid),
    new ApiError('not-found'), new ApiError('forbidden')]) assert.deepEqual(await aliases(input), [])
  for (const code of ['auth', 'blocked', 'rate', 'timeout'] as const) {
    await assert.rejects(aliases(new ApiError(code)), { code })
  }
})
