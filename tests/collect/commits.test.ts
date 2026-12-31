import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Session } from '../../src/cli/session.js'
import { collectCommits } from '../../src/collect/commits.js'
import { inYear } from '../../src/collect/window.js'
import { ApiError, type api } from '../../src/providers/process.js'

const repo = { id: '55', platform: 'gitee', fullName: 'owl/forest', defaultBranch: 'stable/v1' } as const
const account = { platform: repo.platform, id: '7', login: 'owl' }
const session: Session = {
  mode: 'generate', year: 2026, timezone: 'Asia/Shanghai', cutoff: '2027-01-06T00:00:00Z',
  platforms: [repo.platform], accounts: [account], repos: [], orgs: [], exclude: [],
  output: '.', exportJson: false, refresh: false, noOpen: true,
}

function sha(n: number) {
  return n.toString(16).padStart(40, '0')
}

function row(n: number, date = '2024-01-01T00:00:00Z') {
  return {
    sha: sha(n), parents: n === 1 ? [] : [{ sha: sha(n - 1) }],
    author: { id: 7 }, committer: { id: 7 },
    commit: { author: { date }, committer: { date: '2027-01-05T12:00:00Z' }, message: 'First line\r\nPrivate body' },
  }
}

function branch(n: number, name: string = repo.defaultBranch) {
  return { name, commit: { sha: sha(n) } }
}

function replay(...responses: unknown[]) {
  const calls: string[] = []
  const request: typeof api = async <T>(_platform: string, path: string) => {
    calls.push(path)
    assert.ok(responses.length > 0, 'unexpected request ' + path)
    const value = responses.shift()
    if (value instanceof ApiError) throw value
    return value as T
  }
  return { request, calls }
}

function fake(head: number, pages: unknown[]) {
  return replay([branch(head)], ...pages)
}

test('pins Gitee head, deduplicates overlap, filters by author ID and author time only', async () => {
  const first = Array.from({ length: 100 }, (_, i) => row(102 - i))
  const date = '2026-12-30T13:00:00Z'
  first[0] = row(102, date)
  first[1] = row(101, '2027-01-05T12:00:00Z')
  first[1].commit.committer.date = date
  first[2] = row(100, date)
  first[2].parents.push({ sha: sha(1) })
  first[3] = row(99, date)
  first[3].author.id = 8
  Object.assign(first[4], row(98, date), { author: null })
  first[99] = row(3, '2026-12-31T16:00:00Z')
  const second = [first[99], row(2, date), row(1, '2025-12-31T16:00:00Z')]
  const { request, calls } = fake(102, [first, second])
  const result = await collectCommits(repo, account, session, request)
  assert.deepEqual(calls, [
    '/repos/owl/forest/branches?per_page=100&page=1',
    '/repos/owl/forest/commits?sha=' + sha(102) + '&per_page=100&page=1',
    '/repos/owl/forest/commits?sha=' + sha(102) + '&per_page=100&page=2',
  ])
  assert.equal(result.head, sha(102))
  assert.equal(result.pages, 2)
  assert.deepEqual(result.commits.map(c => c.sha), [sha(102), sha(100), sha(2), sha(1)])
  assert.equal(result.commits[1].parentCount, 2)
  assert.deepEqual(result.commits.at(-1), {
    sha: sha(1), parentCount: 0, authorId: '7', authoredAt: '2025-12-31T16:00:00Z',
    url: 'https://gitee.com/owl/forest/commit/' + sha(1), title: 'First line',
  })
})

test('cutoff is inclusive and frozen even inside the requested year', () => {
  const current = { ...session, cutoff: '2026-08-01T23:59:59Z' }
  assert.ok(inYear(current.cutoff, current))
  assert.ok(!inYear('2026-08-02T00:00:00Z', current))
  assert.ok(!inYear('2025-12-31T15:59:59Z', current))
})

test('GitHub verifies an exact full page against the next empty page and uses a new branch snapshot', async () => {
  const github = { ...repo, platform: 'github' as const }
  const owner = { ...account, platform: github.platform }
  const initial = Array.from({ length: 100 }, (_, i) => row(100 - i))
  initial[0] = row(100, '2026-05-02T00:00:00Z')
  const result = await collectCommits(github, owner, session, fake(100, [initial, []]).request)
  assert.equal(result.termination, 'empty-page')
  assert.equal(result.requests, 3)
  assert.deepEqual(result.commits.map(c => c.sha), [sha(100)])
  const fresh = replay([branch(1, 'main')], [row(1, '2026-01-02T00:00:00Z')])
  const changed = await collectCommits({ ...github, defaultBranch: 'main' }, owner, session, fresh.request)
  assert.equal(fresh.calls[0], '/repos/owl/forest/branches?per_page=100&page=1')
  assert.deepEqual(changed.commits.map(c => c.sha), [sha(1)])
  assert.equal(changed.termination, 'short-page')
})

test('rejects missing head, repeated pages, a truncated chain, cycles and off-branch records', async () => {
  const page = Array.from({ length: 100 }, (_, i) => row(101 - i))
  for (const input of [
    fake(101, [page, page]), fake(101, [page, []]), fake(2, [[row(2)]]), fake(2, [[]]),
    fake(1, [[row(1), row(2)]]), fake(1, [[{ ...row(1), parents: [{ sha: sha(1) }] }]]),
  ]) {
    await assert.rejects(collectCommits(repo, account, session, input.request), { code: 'invalid' })
  }
  await assert.rejects(collectCommits({ ...repo, defaultBranch: '' }, account, session, fake(1, []).request), { code: 'invalid' })
})

test('all branch pages are pinned before history and fully covered heads are never queried twice', async () => {
  const branches = Array.from({ length: 100 }, (_, i) => branch(3, 'feature/' + i))
  const a = row(1, '2025-12-31T16:00:00Z')
  const b = row(2, '2026-01-02T01:00:00Z')
  const merge = row(3, '2026-01-03T01:00:00Z')
  merge.parents.push({ sha: a.sha })
  const replayed = replay(branches, [branch(2), branch(1, 'archive')], [b, a], [merge, b, a])
  const result = await collectCommits(repo, account, session, replayed.request)
  assert.deepEqual(replayed.calls, [
    '/repos/owl/forest/branches?per_page=100&page=1',
    '/repos/owl/forest/branches?per_page=100&page=2',
    '/repos/owl/forest/commits?sha=' + b.sha + '&per_page=100&page=1',
    '/repos/owl/forest/commits?sha=' + merge.sha + '&per_page=100&page=1',
  ])
  assert.equal(result.requests, 4)
  assert.equal(result.pages, 2)
  assert.equal(result.head, b.sha)
  assert.deepEqual(result.commits.map(c => [c.sha, c.parentCount]), [[b.sha, 1], [a.sha, 0], [merge.sha, 2]])
})

test('an extra head stops after one full page only when every parent is proven', async () => {
  const history = Array.from({ length: 199 }, (_, i) => row(199 - i))
  const branches = [branch(199), branch(201, 'topic')]
  const main = [history.slice(0, 100), history.slice(100)]
  const tip = row(201, '2026-01-03T00:00:00Z')
  tip.parents = [{ sha: sha(199) }]
  const first = [tip, ...history.slice(0, 99)]
  const short = replay(branches, ...main, first)
  const result = await collectCommits(repo, account, session, short.request)
  assert.equal(result.requests, 4)
  assert.equal(result.pages, 3)
  assert.deepEqual(result.commits.map(c => c.sha), [tip.sha])

  tip.parents.push({ sha: sha(200) })
  const second = history.slice(99)
  const side = row(200, '2026-01-02T00:00:00Z')
  const full = replay(branches, ...main, first, second, [side])
  const complete = await collectCommits(repo, account, session, full.request)
  assert.equal(complete.requests, 6)
  assert.deepEqual(complete.commits.map(c => [c.sha, c.parentCount]), [[tip.sha, 2], [side.sha, 1]])
  for (const end of [[], second]) {
    const incomplete = replay(branches, ...main, first, second, end)
    await assert.rejects(collectCommits(repo, account, session, incomplete.request), { code: 'invalid' })
  }
})

test('an unreliable branch snapshot or unavailable extra history fails the whole list', async () => {
  const branches = Array.from({ length: 100 }, (_, i) => branch(1, 'b' + i))
  for (const input of [
    replay([]), replay([branch(1, 'topic')]), replay([branch(1, '')]), replay([branch(1), branch(2)]),
    replay([branch(1), { name: 'other', commit: { sha: 'abc' } }]), replay(branches, branches),
  ]) {
    await assert.rejects(collectCommits(repo, account, session, input.request), { code: 'invalid' })
    assert.ok(input.calls.every(path => path.includes('/branches?')))
  }
  for (const input of [
    replay(branches, new ApiError('timeout')),
    replay([branch(1), branch(2, 'topic')], [row(1)], new ApiError('timeout')),
  ]) {
    await assert.rejects(collectCommits(repo, account, session, input.request), { code: 'timeout' })
  }
})

test('many short branches bound traffic and finish in snapshot order even when replies race', async () => {
  const tips = Array.from({ length: 30 }, (_, i) => branch(101 + i, 'branch-' + i))
  const base = Array.from({ length: 99 }, (_, i) => row(99 - i))
  let active = 0, peak = 0, rows = 0
  const request: typeof api = async <T>(_platform: string, path: string) => {
    if (path.includes('/branches?')) return [branch(99), ...tips] as T
    const params = new URL(path, 'https://example.invalid').searchParams
    const n = parseInt(params.get('sha')!, 16)
    if (n === 99) return base as T
    const tip = row(n, '2026-04-03T00:00:00Z')
    tip.parents = [{ sha: sha(99) }]
    peak = Math.max(peak, ++active)
    if (n % 3) await new Promise(resolve => setTimeout(resolve, 2))
    active--
    const page = [tip, ...base].slice(0, Number(params.get('per_page')))
    rows += page.length
    return page as T
  }
  const result = await collectCommits(repo, account, session, request)
  assert.deepEqual(result.commits.map(c => c.sha), tips.map(t => t.commit.sha))
  assert.equal(result.requests, 32)
  assert.ok(rows <= 30 * 10, 'short heads should not download 100 ancestors each')
  assert.ok(peak > 1 && peak <= 3)
})

test('concurrent histories verify a shared tail and expand a long branch without losing its merge parent', async () => {
  const date = '2026-02-01T01:00:00Z'
  const branches = [branch(1), ...Array.from({ length: 12 }, (_, i) => branch(200 + i, 'feature-' + i))]
  const tail = Array.from({ length: 125 }, (_, i) => row(126 - i, date))
  const progress: string[] = []
  const request: typeof api = async <T>(_platform: string, path: string) => {
    if (path.includes('/branches?')) return branches as T
    const query = new URL(path, 'https://example.invalid').searchParams
    const n = parseInt(query.get('sha')!, 16)
    if (n === 1) return [row(1)] as T
    const tip = row(n, date)
    tip.parents = [{ sha: sha(1) }, { sha: sha(126) }]
    const all = [tip, ...tail, row(1)]
    const size = Number(query.get('per_page'))
    const end = size * Number(query.get('page'))
    return all.slice(end - size, end) as T
  }
  const found = await collectCommits(repo, account, session, request, undefined, s => progress.push(s))
  assert.equal(found.commits.length, 137)
  assert.equal(new Set(found.commits.map(c => c.sha)).size, 137)
  assert.equal(found.commits.filter(c => c.parentCount === 2).length, 12)
  assert.match(progress.at(-1)!, /13\/13/)
})

test('one branch failure cancels in-flight siblings and stops the next batch', async () => {
  const calls: number[] = []
  const aborted: number[] = []
  const request: typeof api = async <T>(_platform: string, path: string, options: Parameters<typeof api>[2]) => {
    if (path.includes('/branches?')) return [branch(1), ...[2, 3, 4, 5].map(n => branch(n, 'b' + n))] as T
    const n = parseInt(new URL(path, 'https://example.invalid').searchParams.get('sha')!, 16)
    if (n === 1) return [row(1)] as T
    calls.push(n)
    if (n === 3) throw new ApiError('blocked')
    return new Promise<T>((_, reject) => options!.signal!.addEventListener('abort', () => {
      aborted.push(n)
      reject(new ApiError('cancelled'))
    }))
  }
  await assert.rejects(collectCommits(repo, account, session, request), { code: 'blocked' })
  assert.deepEqual(calls, [2, 3, 4])
  assert.deepEqual(aborted, [2, 4])
})

test('fast Gitee rechecks heads and reuses only reachable history after an advance, deletion or rewind', async () => {
  const at = '2026-02-01T00:00:00Z'
  const raw = [row(3, at), row(2, at), row(1, at)]
  const first = replay([branch(2), branch(3, 'temporary')], raw.slice(1), raw)
  const cache: import('../../src/collect/commits.js').FastHistory = {}
  const fast = { ...session, fast: true }
  const collect = (fixture: ReturnType<typeof replay>) =>
    collectCommits(repo, account, fast, fixture.request, undefined, undefined, cache)
  assert.equal((await collect(first)).commits.length, 3)
  const warm = replay([branch(2)])
  assert.deepEqual((await collect(warm)).commits.map(c => c.sha), [sha(2), sha(1)])
  assert.equal(warm.calls.length, 1)
  const next = row(4, at)
  next.parents = [{ sha: sha(2) }]
  const moved = replay([branch(4)], [next, ...raw.slice(1)])
  assert.deepEqual((await collect(moved)).commits.map(c => c.sha).sort(), [sha(1), sha(2), sha(4)])
  assert.equal(moved.calls.length, 2)
  const rewind = replay([branch(1)])
  assert.deepEqual((await collect(rewind)).commits.map(c => c.sha), [sha(1)])
  assert.equal(rewind.calls.length, 1)
})

test('fast Gitee samples a bulk import only if the first page, branch dates and account activity agree', async () => {
  const origin = { ...repo, createdAt: '2026-10-12T12:10:00Z', pushedAt: '2026-10-12T12:17:00Z' }
  const tips = Array.from({ length: 200 }, (_, i) => ({
    ...branch(i + 1, i === 199 ? repo.defaultBranch : 'archive/' + i),
    commit: { sha: sha(i + 1), commit: { committer: { date: '2026-08-14T07:30:00Z' } } },
  }))
  const rows = Array.from({ length: 200 }, (_, i) => ({ ...row(200 - i), author: { id: 90 } }))
  for (const variant of ['import', 'active', 'new-tip', 'mine', 'missing-clock']) {
    const first = structuredClone(tips)
    if (variant === 'new-tip') first[0].commit.commit.committer.date = '2026-12-01T00:00:00Z'
    if (variant === 'missing-clock') first[0].commit.commit.committer.date = ''
    const page = structuredClone(rows)
    if (variant === 'mine') page[99] = row(101, '2026-05-19T00:00:00Z')
    const log: string[] = []
    const fixture = replay(first.slice(0, 100), first.slice(100), [], page.slice(0, 100), page.slice(100))
    const cache = { inactive: async () => variant !== 'active' }
    const result = await collectCommits(origin, account, { ...session, fast: true }, fixture.request, undefined, x => log.push(x), cache)
    assert.equal(result.pages, variant === 'import' ? 1 : 2)
    assert.equal(result.commits.length, Number(variant === 'mine'))
    assert.equal(log.some(line => line.includes('导入')), variant === 'import')
  }
})

test('a matching branch author prevents treating an apparently inactive import as empty', async () => {
  const date = '2026-08-14T07:30:00Z'
  const email = 'owl@example.test'
  const origin = { ...repo, createdAt: '2026-10-12T12:10:00Z', pushedAt: '2026-10-12T12:17:00Z' }
  const tips = Array.from({ length: 200 }, (_, i) => ({
    name: i === 199 ? repo.defaultBranch : 'archive/' + i,
    commit: { sha: sha(i + 1), commit: { committer: { date }, author: { date, email: i ? 'other@example.test' : email } } },
  }))
  const request: typeof api = async <T>(_: string, path: string) => {
    const params = new URL(path, 'https://example.test').searchParams
    const offset = (Number(params.get('page')) - 1) * 100
    if (path.includes('branches?')) return tips.slice(offset, offset + 100) as T
    if (params.has('author')) return (params.get('sha') === sha(1) ? [row(1, date)] : []) as T
    return Array.from({ length: 100 }, (_, i) => ({ ...row(200 - i), author: { id: 90 } })) as T
  }
  const result = await collectCommits(origin, account, { ...session, fast: true }, request, undefined, undefined,
    { inactive: async () => true, authors: async () => [email] })
  assert.deepEqual(result.commits.map(c => c.sha), [sha(1)])
})

test('the Gitee email index only narrows remote history, enforcing account ID, SHA, time, and side heads', async () => {
  const at = '2026-02-02T00:00:00Z'
  const email = 'owl+test@example.test'
  const head = (n: number, name?: string) => ({
    ...branch(n, name), commit: { sha: sha(n), commit: { author: { email } } },
  })
  const item = (n: number) => {
    const entry = row(n, at)
    return { ...entry, commit: { ...entry.commit, author: { ...entry.commit.author, email } } }
  }
  const alien = { ...item(6), author: { id: 99 } }
  const other = { ...item(8), parents: [{ sha: sha(4) }, { sha: sha(5) }] }
  const initial = replay([head(7), head(8, 'work')], [item(7), alien, item(5), row(1)], [other, item(5), row(1)])
  const cache: import('../../src/collect/commits.js').FastHistory = { authors: async () => [email] }
  const collect = (f: ReturnType<typeof replay>) =>
    collectCommits(repo, account, { ...session, fast: true }, f.request, undefined, undefined, cache)
  const first = await collect(initial)
  assert.deepEqual(first.commits.map(c => c.sha).sort(), [sha(5), sha(7), sha(8)])
  assert.equal(first.commits.find(c => c.sha === sha(8))?.parentCount, 2)
  assert.doesNotMatch(JSON.stringify(cache), /example.test|Private body/)
  for (const path of initial.calls.slice(1)) assert.match(path, /author=owl%2Btest%40example.test/)
  const warm = replay([head(7), head(8, 'work')])
  assert.deepEqual((await collect(warm)).commits, first.commits)
  assert.equal(warm.calls.length, 1)
  const moved = { ...item(9), parents: [{ sha: sha(7) }] }
  const advance = replay([head(9)], [moved, item(7)])
  assert.deepEqual((await collect(advance)).commits.map(c => c.sha).sort(), [sha(5), sha(7), sha(9)])
  assert.ok(!advance.calls[1].includes('author='))
  const rewind = replay([head(5)], [item(5)], [item(5)])
  assert.deepEqual((await collect(rewind)).commits.map(c => c.sha), [sha(5)])
})

test('fast mode abandons an author filter that omits a matching head and never attributes an email alone', async () => {
  const at = '2026-02-02T00:00:00Z'
  const tip = { name: repo.defaultBranch, commit: { sha: sha(2), commit: { author: { email: 'owl@example.test' } } } }
  const f = replay([tip], [], [row(2, at), { ...row(1, at), author: null }])
  const history = { authors: async () => ['owl@example.test'] }
  const result = await collectCommits(repo, account, { ...session, fast: true }, f.request, undefined, undefined, history)
  assert.equal(f.calls.length, 3)
  assert.deepEqual(result.commits.map(c => c.sha), [sha(2)])
})

test('indexed side branches grow page sizes only at aligned offsets, avoiding a repeated 100-row prefix', async () => {
  const at = '2026-07-07T10:10:10Z'
  const email = 'owl@example.test'
  for (const length of [2, 5, 13, 18, 70, 129]) {
    const tips = [branch(100), branch(100 + length, 'release')].map(b =>
      ({ ...b, commit: { ...b.commit, commit: { author: { email } } } }))
    const history = Array.from({ length: 100 + length }, (_, i) => row(i + 1, at)).reverse()
    const received: string[] = []
    const request: typeof api = async <T>(_platform: string, path: string) => {
      if (path.includes('/branches?')) return tips as T
      const params = new URL(path, 'https://example.test').searchParams
      const size = Number(params.get('per_page'))
      const index = size * (Number(params.get('page')) - 1)
      const main = params.get('sha') === sha(100)
      const rows = history.slice(main ? length : 0).slice(index, index + size)
      if (!main) received.push(...rows.map(c => c.sha))
      return rows as T
    }
    const result = await collectCommits(repo, account, { ...session, fast: true }, request, undefined, undefined, {
      authors: async () => [email],
    })
    assert.deepEqual(result.commits.map(c => c.sha).sort(), history.map(c => c.sha).sort())
    assert.equal(received.length, new Set(received).size)
    if (length < 10) assert.ok(received.length <= 12)
  }
})

test('candidate pages allow a month of clock skew and still use local author time, leaving full traversal untouched', async () => {
  const author = 'owl@example.test'
  const head = { name: repo.defaultBranch, commit: { sha: sha(2), commit: { author: { email: author, date: '2026-01-01T00:10:00+08:00' } } } }
  const list = [row(2, '2025-12-31T16:00:00Z'), row(1, '2025-12-31T15:59:59Z')]
  const fixture = replay([head], list)
  const fast = await collectCommits(repo, account, { ...session, fast: true }, fixture.request, undefined, undefined, {
    authors: async () => [author],
  })
  assert.deepEqual(fast.commits.map(c => c.sha), [sha(2)])
  const params = new URL(fixture.calls[1], 'https://example.test').searchParams
  assert.equal(params.get('since'), '2025-12-01T00:00:00.000Z')
  assert.equal(params.get('until'), '2027-02-01T00:00:00.000Z')
  const exact = replay([head], list)
  assert.deepEqual((await collectCommits(repo, account, session, exact.request)).commits, fast.commits)
  assert.doesNotMatch(exact.calls[1], /author=|since=|until=/)
  const old = replay([{ name: repo.defaultBranch, commit: {
    sha: sha(1), commit: { author: { email: author, date: '2024-01-01T00:00:00Z' } },
  } }], [])
  assert.deepEqual((await collectCommits(repo, account, { ...session, fast: true }, old.request,
    undefined, undefined, { authors: async () => [author] })).commits, [])
  assert.equal(old.calls.length, 2)
})

test('a reachable parent is not a verified authored row when it is also a visible branch head', async () => {
  const email = 'owl@example.test'
  const date = '2026-03-01T04:00:00Z'
  const branches = [branch(3), branch(2, 'stable')].map(b =>
    ({ ...b, commit: { ...b.commit, commit: { author: { email, date } } } }))
  const history = [row(3, date), row(2, date), row(1, date)]
  const f = replay(branches, [history[0]], [], history)
  const result = await collectCommits(repo, account, { ...session, fast: true }, f.request, undefined, undefined, {
    authors: async () => [email],
  })
  assert.deepEqual(result.commits.map(c => c.sha), history.map(c => c.sha))
  assert.ok(f.calls.at(-1)?.includes('sha=' + sha(3)) && !f.calls.at(-1)?.includes('author='))
})

test('a current attribution to another ID invalidates that SHA in either kind of history cache', async () => {
  const date = '2026-02-08T00:00:00Z'
  const email = 'owl@example.test'
  for (const indexed of [true, false]) {
    const head = (n: number) => indexed
      ? { ...branch(n), commit: { sha: sha(n), commit: { author: { email, date } } } }
      : branch(n)
    const cache = { authors: async () => [email] }
    const collect = (f: ReturnType<typeof replay>) =>
      collectCommits(repo, account, { ...session, fast: true }, f.request, undefined, undefined, cache)
    assert.equal((await collect(replay([head(1)], [row(1, date)]))).commits.length, 1)
    const next = await collect(replay([head(2)], [row(2, date), { ...row(1, date), author: { id: 8 } }]))
    assert.deepEqual(next.commits.map(c => c.sha), [sha(2)])
  }
})

test('an empty indexed page followed by nonempty data is a gap, not a complete snapshot', async () => {
  const email = 'owl@example.test'
  const date = '2026-02-08T00:00:00Z'
  const head = { name: repo.defaultBranch, commit: { sha: sha(310), commit: { author: { email, date } } } }
  const data = Array.from({ length: 310 }, (_, i) => row(310 - i, date))
  for (const limit of [0, 92]) {
    const f = replay([head], data.slice(0, 100), data.slice(100, 200), data.slice(200, 200 + limit), data.slice(300))
    const cache: import('../../src/collect/commits.js').FastHistory = { authors: async () => [email] }
    await assert.rejects(collectCommits(repo, account, { ...session, fast: true }, f.request, undefined, undefined, cache),
      { code: 'invalid' })
    assert.equal(cache.index, undefined)
  }
})

test('a multi-page fast-forward verifies all parents without rereading the full author history', async () => {
  const date = '2026-02-08T00:00:00Z'
  const email = 'owl@example.test'
  const head = (n: number) => ({ ...branch(n), commit: { sha: sha(n), commit: { author: { email, date } } } })
  const cache = { authors: async () => [email] }
  const collect = (f: ReturnType<typeof replay>) =>
    collectCommits(repo, account, { ...session, fast: true }, f.request, undefined, undefined, cache)
  const all = Array.from({ length: 175 }, (_, i) => row(175 - i, date))
  const initial = replay([head(150)], all.slice(25, 125), all.slice(125))
  assert.equal((await collect(initial)).commits.length, 150)
  const advance = replay([head(175)], all.slice(0, 10), all.slice(10, 20), all.slice(20, 30))
  assert.equal((await collect(advance)).commits.length, 175)
  assert.equal(advance.calls.length, 4)
  for (const [i, path] of advance.calls.slice(1).entries()) {
    const params = new URL(path, 'https://example.test').searchParams
    assert.ok(!params.has('author'))
    assert.equal(params.get('per_page'), '10')
    assert.equal(params.get('page'), String(i + 1))
  }
  const reset = replay([head(2)], all.slice(-2), all.slice(-2))
  assert.deepEqual((await collect(reset)).commits.map(c => c.sha), [sha(2), sha(1)])
})

test('a recently linked old SHA becomes eligible when it is observed again in an advance', async () => {
  const date = '2026-02-08T00:00:00Z'
  const email = 'owl@example.test'
  for (const indexed of [true, false]) {
    const head = (n: number) => indexed
      ? { ...branch(n), commit: { sha: sha(n), commit: { author: { email, date } } } }
      : branch(n)
    const cache = { authors: async () => [email] }
    const collect = (f: ReturnType<typeof replay>) =>
      collectCommits(repo, account, { ...session, fast: true }, f.request, undefined, undefined, cache)
    assert.equal((await collect(replay([head(1)], [{ ...row(1, date), author: null }]))).commits.length, 0)
    const next = await collect(replay([head(2)], [row(2, date), row(1, date)]))
    assert.deepEqual(next.commits.map(c => c.sha).sort(), [sha(1), sha(2)])
  }
})

test('three copies of one indexed commit do not terminate a side branch', async () => {
  const date = '2026-02-08T00:00:00Z'
  const email = 'owl@example.test'
  const tips = [branch(3), branch(5, 'b')].map(b =>
    ({ ...b, commit: { ...b.commit, commit: { author: { email, date } } } }))
  const side = { ...row(5, date), parents: [{ sha: sha(3) }, { sha: sha(4) }] }
  const f = replay(tips, [row(3, date), row(2, date), row(1, date)],
    [side, row(3, date), row(3, date), row(3, date)], [row(4, date), row(2, date), row(1, date)])
  const result = await collectCommits(repo, account, { ...session, fast: true }, f.request, undefined, undefined, {
    authors: async () => [email],
  })
  assert.deepEqual(result.commits.map(c => c.sha).sort(), [1, 2, 3, 4, 5].map(sha))
})

test('a large set of foreign heads is screened only after positive integration evidence and clean probes', async () => {
  const date = '2026-02-01T09:00:00Z'
  const email = 'owl@example.test'
  for (const scenario of ['integrated', 'unmatched-push', 'side-hit', 'my-head', 'opaque-head', 'empty-main']) {
    const branches = Array.from({ length: 81 }, (_, i) => ({
      name: i ? 'topic-' + i : repo.defaultBranch,
      commit: { sha: sha(i + 2), commit: { author: { date, email: i === 53 && scenario === 'my-head' ? email :
        i === 53 && scenario === 'opaque-head' ? '' : 'other@example.test' } } },
    }))
    const cache: import('../../src/collect/commits.js').FastHistory = {
      authors: async () => [email],
      integrated: async main => main.has(sha(1)) && scenario !== 'unmatched-push',
    }
    const log: string[] = []
    const queries: string[] = []
    const request: typeof api = async <T>(_: string, path: string) => {
      if (path.includes('branches?')) return branches as T
      const tip = new URL(path, 'https://example.test').searchParams.get('sha')!
      queries.push(tip)
      const rows = scenario === 'empty-main' ? [] : [row(1, date)]
      if (scenario === 'side-hit' && tip === sha(3) ||
          (scenario === 'my-head' || scenario === 'opaque-head') && tip === sha(55)) {
        rows.unshift(row(tip === sha(55) ? 55 : 88, date))
      }
      return rows as T
    }
    const collect = () => collectCommits(repo, account, { ...session, fast: true }, request, undefined,
      line => log.push(line), cache)
    const cold = await collect()
    if (scenario === 'integrated') {
      assert.ok(queries.includes(sha(3)) && queries.includes(sha(82)))
      assert.ok(queries.length >= 12 && queries.length <= 20)
      assert.ok(log.some(line => line.includes('略过')))
      queries.length = 0
      assert.deepEqual((await collect()).commits, cold.commits)
      assert.equal(queries.length, 0)
      branches[2].commit.sha = sha(100)
      await collect()
      assert.deepEqual(queries, [sha(100)])
    } else {
      assert.equal(new Set(queries).size, branches.length, scenario)
      if (scenario.endsWith('-head') || scenario === 'side-hit') assert.equal(cold.commits.length, 2)
    }
  }
})

test('cache cannot hide a side branch after the sample, size, attribution or push evidence changes', async () => {
  const date = '2026-02-01T09:00:00Z'
  const email = 'owl@example.test'
  for (const scenario of ['shrink', 'remove-probe', 'new-evidence', 'ambiguous-author']) {
    let integrated = true
    const cache: import('../../src/collect/commits.js').FastHistory = {
      authors: async () => [email], integrated: async () => integrated,
    }
    const tips = Array.from({ length: 81 }, (_, i) => ({
      name: i ? 'b' + i : repo.defaultBranch,
      commit: { sha: sha(i + 1), commit: { author: { date, email: i ? 'tree@example.test' : email } } },
    }))
    const request: typeof api = async <T>(_: string, path: string) => {
      if (path.includes('branches?')) return tips as T
      const tip = new URL(path, 'https://example.test').searchParams.get('sha')
      return (tip === sha(3) ? [row(99, date), row(1, date)] : [row(1, date)]) as T
    }
    const run = () => collectCommits(repo, account, { ...session, fast: true }, request, undefined, undefined, cache)
    assert.equal((await run()).commits.length, 1)
    if (scenario === 'shrink') tips.splice(1, 80, tips[2])
    if (scenario === 'remove-probe') tips.splice(1, 1)
    if (scenario === 'new-evidence') integrated = false
    if (scenario === 'ambiguous-author') tips[2].commit.commit.author.email = ''
    assert.deepEqual((await run()).commits.map(c => c.sha), [sha(1), sha(99)], scenario)
  }
})
