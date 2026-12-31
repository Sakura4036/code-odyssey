import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import type { Session } from '../../src/cli/session.js'
import { discover, verifyRepository } from '../../src/providers/discovery.js'

const posix = { skip: process.platform === 'win32' }
const github = { platform: 'github', login: 'owl', id: '42' } as const
const gitee = { ...github, platform: 'gitee' } as const
const session: Session = {
  mode: 'generate', platforms: ['github', 'gitee'], accounts: [github, gitee],
  year: 2025, timezone: 'Asia/Shanghai', cutoff: '2026-03-01T12:00:00Z',
  repos: [], orgs: [], exclude: [], output: '.', noOpen: true, exportJson: false, refresh: false,
}
const signal = new AbortController().signal

function fixture(t: TestContext, routes: Record<string, unknown>) {
  const dir = mkdtempSync(join(tmpdir(), 'odyssey discovery '))
  const previous = process.env.PATH
  process.env.PATH = dir
  t.after(() => {
    process.env.PATH = previous
    rmSync(dir, { recursive: true, force: true })
  })
  const source = `#!${process.execPath}
    const routes = ${JSON.stringify(routes)}
    const key = process.argv[3] === 'graphql' ? 'graphql' : process.argv.at(-1)
    if (key === 'graphql') {
      const query = process.argv.at(-1)
      if (!query.includes('2024-12-31T16:00:00') || !query.includes('2025-12-31T15:59:59')) process.exit(1)
    }
    if (!(key in routes)) process.exit(1)
    console.log(JSON.stringify(routes[key]))
  `
  for (const tool of ['gh', 'gitee']) writeFileSync(join(dir, tool), source, { mode: 0o700 })
}

function repo(id: number) {
  return { id, full_name: 'owl/r' + id, default_branch: 'main' }
}

test('review-only GitHub contribution survives merging two pages of accessible repositories', posix, async t => {
  fixture(t, {
    graphql: { data: { viewer: { contributionsCollection: {
      commitContributionsByRepository: [], pullRequestContributionsByRepository: [],
      pullRequestReviewContributionsByRepository: [{ repository: {
        databaseId: 101, nameWithOwner: 'owl/r101', defaultBranchRef: { name: 'main' },
      } }],
    } } } },
    '/user/repos?per_page=100&page=1': Array.from({ length: 100 }, (_, i) => repo(i + 1)),
    '/user/repos?per_page=100&page=2': [repo(101)],
  })
  const result = await discover(github, session, signal)
  assert.equal(result.complete, true)
  assert.equal(result.candidates.length, 101)
  assert.deepEqual(result.candidates.filter(c => c.evidence === 'year').map(c => c.id), ['101'])
})

test('only qualifying Gitee events by this actor inside the frozen year promote candidates', posix, async t => {
  const event = (id: number) => ({
    repo: repo(id), actor: { id: 42 }, type: 'PushEvent', created_at: '2024-12-31T16:00:00Z',
  })
  fixture(t, {
    '/user/repos?per_page=100&page=1': [1, 2, 3, 4, 5].map(repo),
    '/users/owl/events': [
      event(1), { ...event(2), created_at: '2024-12-31T15:59:59Z' },
      { ...event(3), actor: { id: 7 } }, { ...event(4), type: 'PullRequestCommentEvent' },
      { ...event(5), created_at: '2025-07-02T00:00:00Z' }, event(6), event(7),
    ],
    '/repos/owl/r6': { ...repo(6), parent: { id: 2 }, language: 'Go' },
  })
  const result = await discover(gitee, { ...session, exclude: ['gitee:Owl/r7'], cutoff: '2025-07-01T12:00:00Z' }, signal)
  assert.equal(result.complete, true)
  assert.ok(result.warnings.length)
  assert.deepEqual(result.candidates.filter(c => c.evidence === 'year').map(c => c.id), ['1', '6'])
  assert.equal(result.candidates.find(c => c.id === '2')?.evidence, 'recent')
  assert.deepEqual(result.candidates.find(c => c.id === '6'), {
    platform: 'gitee', id: '6', fullName: 'owl/r6', defaultBranch: 'main', language: 'Go', parentId: '2', evidence: 'year',
  })
})

test('discovery failure keeps usable candidates, manual access remains independent', posix, async t => {
  fixture(t, {
    '/user/repos?per_page=100&page=1': [repo(1)],
    '/repos/owl/r2': repo(2),
    '/repos/owl/r3': repo(4),
  })
  const result = await discover(github, session, signal)
  assert.equal(result.complete, false)
  assert.equal(result.candidates[0].evidence, 'unknown')
  assert.equal((await verifyRepository(github, 'owl/r2', signal)).id, '2')
  await assert.rejects(verifyRepository(github, 'owl/r3', signal), { code: 'invalid' })
  await assert.rejects(discover(github, session, AbortSignal.abort()), { code: 'cancelled' })
})

test('Gitee repositories without a default branch are counted and skipped', posix, async t => {
  fixture(t, {
    '/user/repos?per_page=100&page=1': [
      { ...repo(1), default_branch: null }, { ...repo(2), default_branch: '' }, repo(3),
    ],
    '/users/owl/events': [],
  })
  const result = await discover(gitee, session, signal)
  assert.equal(result.complete, true)
  assert.deepEqual(result.candidates.map(c => c.id), ['3'])
  assert.match(result.warnings.join(' '), /2 个无默认分支/)
})

test('fork metadata survives both contribution-only discovery and list merges', posix, async t => {
  fixture(t, {
    graphql: { data: { viewer: { contributionsCollection: {
      commitContributionsByRepository: [1, 2].map(id => ({ repository: {
        databaseId: id, nameWithOwner: 'owl/r' + id, defaultBranchRef: { name: 'main' },
        isFork: true, parent: { databaseId: 9 }, primaryLanguage: { name: 'Go' },
      } })),
      pullRequestContributionsByRepository: [], pullRequestReviewContributionsByRepository: [],
    } } } },
    '/user/repos?per_page=100&page=1': [repo(2), { ...repo(3), fork: true }],
  })
  const { candidates } = await discover(github, session, signal)
  assert.deepEqual(candidates.map(c => [c.fork, c.parentId, c.language]), [
    [true, '9', 'Go'], [true, '9', 'Go'], [true, undefined, undefined],
  ])
})

test('rejects unsafe branch names from both discovery and manual verification', posix, async t => {
  fixture(t, {
    graphql: { data: { viewer: { contributionsCollection: {
      commitContributionsByRepository: [{ repository: {
        databaseId: 1, nameWithOwner: 'owl/r1', defaultBranchRef: { name: 'main\u202E' },
      } }],
      pullRequestContributionsByRepository: [], pullRequestReviewContributionsByRepository: [],
    } } } },
    '/user/repos?per_page=100&page=1': [],
    '/repos/owl/r1': { ...repo(1), default_branch: 'main\n' },
  })
  const result = await discover(github, session, signal)
  assert.equal(result.complete, false)
  assert.deepEqual(result.candidates, [])
  await assert.rejects(verifyRepository(github, 'owl/r1', signal), { code: 'invalid' })
})
