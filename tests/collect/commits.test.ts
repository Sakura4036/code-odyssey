import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Session } from '../../src/cli/session.js'
import { collectCommits } from '../../src/collect/commits.js'
import { inYear } from '../../src/collect/window.js'
import type { api } from '../../src/providers/process.js'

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

function fake(head: number, pages: unknown[]) {
  const calls: string[] = []
  const request: typeof api = async <T>(_platform: string, path: string) => {
    calls.push(path)
    const index = calls.length - 2
    assert.ok(index < pages.length, 'unexpected request')
    return (index < 0 ? { commit: { sha: sha(head) } } : pages[index]) as T
  }
  return { request, calls }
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
    '/repos/owl/forest/branches/stable%2Fv1',
    '/repos/owl/forest/commits?sha=' + sha(102) + '&per_page=100&page=1',
    '/repos/owl/forest/commits?sha=' + sha(102) + '&per_page=100&page=2',
  ])
  assert.equal(result.head, sha(102))
  assert.equal(result.pages, 2)
  assert.deepEqual(result.commits.map(c => c.sha), [sha(102), sha(2), sha(1)])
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
  const fresh = fake(1, [[row(1, '2026-01-02T00:00:00Z')]])
  const changed = await collectCommits({ ...github, defaultBranch: 'main' }, owner, session, fresh.request)
  assert.equal(fresh.calls[0], '/repos/owl/forest/branches/main')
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
