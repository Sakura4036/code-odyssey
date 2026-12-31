import assert from 'node:assert/strict'
import { test } from 'node:test'
import { collectCommits } from '../../src/collect/commits.js'
import { collectCollaboration } from '../../src/collect/collaboration.js'
import type { Session } from '../../src/cli/session.js'
import type { api } from '../../src/providers/process.js'

const repo = { platform: 'github', id: '1', fullName: 'forest/books', defaultBranch: 'main', large: true } as const
const account = { platform: 'github', id: '7', login: 'elm' } as const
const session: Session = {
  mode: 'generate', year: 2026, timezone: 'UTC', cutoff: '2027-01-01T00:00:00Z', platforms: ['github'],
  accounts: [account], output: '.', exportJson: false, noOpen: true, refresh: false, repos: [], orgs: [], exclude: [],
}
const oid = 'c'.repeat(40)
const at = '2026-04-05T09:00:00Z'
const viewer = { id: 'node7', databaseId: 7, login: 'elm' }
const pageInfo = { hasNextPage: false, endCursor: null }
const gql = (data: object) => ({ data: { viewer, repository: { databaseId: 1, ...data } } })

test('large upstream skips only verified empty author histories and rejects missing GraphQL data', async () => {
  let mode = 'empty'
  const request: typeof api = async <T>(_p: string, path: string, options: Parameters<typeof api>[2]) => {
    if (path.includes('/branches?')) return [{ name: 'main', commit: { sha: oid } }] as T
    if (path.includes('/commits?')) {
      assert.equal(mode, 'mine')
      return [{ sha: oid, author: { id: 7 }, parents: [], commit: { author: { date: at }, message: 'test' } }] as T
    }
    if (!options?.query?.includes('history(')) return gql({}) as T
    return gql({ b0: mode === 'bad' ? null : { oid, history: { pageInfo, nodes: mode === 'mine' ? [{ oid }] : [] } } }) as T
  }
  assert.deepEqual((await collectCommits(repo, account, session, request)).commits, [])
  mode = 'mine'
  assert.equal((await collectCommits(repo, account, session, request)).commits[0].sha, oid)
  mode = 'bad'
  await assert.rejects(collectCommits(repo, account, session, request), { code: 'invalid' })
})

test('large GitHub repositories batch reviews, verify cursors and read line comments once across PRs', async () => {
  let invalid = false
  let comments = 0
  const request: typeof api = async <T>(_p: string, path: string, options: Parameters<typeof api>[2]) => {
    if (path.includes('/pulls/comments?')) {
      comments++
      return [{ id: 21, user: { id: 7 }, path: 'src/a', line: 3, created_at: at,
        pull_request_url: 'https://api.github.com/repos/forest/books/pulls/3' }] as T
    }
    if (path !== 'graphql') return [] as T
    if (options?.query?.includes('issues(')) return gql({ issues: { pageInfo, totalCount: 1,
      nodes: [{ author: viewer, createdAt: at, number: 2 }] } }) as T
    const second = options?.query?.includes('after:"page2"')
    return gql({ pullRequests: {
      pageInfo: second && !invalid ? pageInfo : { hasNextPage: true, endCursor: 'page2' }, totalCount: 2,
      nodes: second ? [{ number: 4, state: 'OPEN', author: viewer, createdAt: at, mergedAt: null, reviews: { totalCount: 0, nodes: [] } }]
        : [{ number: 3, state: 'MERGED', author: { databaseId: 8 }, createdAt: at, mergedAt: at, mergedBy: viewer,
          reviews: { totalCount: 1, nodes: [{ databaseId: 10, submittedAt: at, state: 'APPROVED', author: viewer }] } }],
    } }) as T
  }
  const result = await collectCollaboration(repo, account, session, request)
  for (const key of ['issues', 'pulls', 'merges', 'reviews', 'comments'] as const) assert.equal(result[key]?.length, 1, key)
  assert.equal(comments, 1)
  invalid = true
  const broken = await collectCollaboration(repo, account, session, request)
  assert.equal(broken.issues?.length, 1)
  assert.equal(broken.merges, undefined)
  assert.equal(broken.failures.merges, 'invalid')
})

test('large GitHub author batches overlap within the pool and keep branch order', async () => {
  const tips = Array.from({length: 45}, (_, i) => i.toString(16).padStart(40, '0'))
  let active = 0, peak = 0
  const request: typeof api = async <T>(_p: string, path: string, options: Parameters<typeof api>[2]) => {
    if (path.includes('/branches?')) return tips.map((sha, i) => ({ name: i ? 'b' + i : 'main', commit: {sha} })) as T
    if (path.includes('/commits?')) {
      const sha = path.match(/sha=(\w+)/)![1]
      return [{ sha, author: {id: 7}, parents: [], commit: {author: {date: at}, message: 'test'} }] as T
    }
    if (!options?.query?.includes('history(')) return gql({}) as T
    peak = Math.max(++active, peak)
    await new Promise(resolve => setTimeout(resolve, options.query!.includes(tips[0]) ? 25 : 1))
    active--
    return gql(Object.fromEntries([...options.query.matchAll(/(b\d+):object\(oid:"(\w+)"/g)].map(([, key, oid]) =>
      [key, {oid, history: {pageInfo, nodes: oid === tips[0] || oid === tips[20] ? [{oid}] : []}}]))) as T
  }
  const result = await collectCommits(repo, account, session, request)
  assert.deepEqual(result.commits.map(c => c.sha), [tips[0], tips[20]])
  assert.equal(peak, 2)
})
