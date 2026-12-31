import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ApiError, type api } from '../../src/providers/process.js'
import { fetchStats } from '../../src/providers/stats.js'

const github = { id: '6', fullName: 'owl/forest', defaultBranch: 'main', platform: 'github' } as const
const gitee = { ...github, platform: 'gitee' } as const
const [a, b, c] = ['a', 'b', 'c'].map(letter => letter.repeat(40))
const stats = { additions: 0, deletions: 18 }

function fixture(...responses: unknown[]) {
  const calls: string[] = []
  const request: typeof api = async <T>(...args: Parameters<typeof api>) => {
    if (args[0] === 'github') {
      assert.deepEqual(args[2]?.variables, { owner: 'owl', name: 'forest' })
      assert.doesNotMatch(args[2]!.query!, /owl|forest/)
    }
    calls.push(args[2]?.query ?? args[1])
    assert.ok(responses.length > 0)
    const response = responses.shift()
    if (response instanceof Error) throw response
    return response as T
  }
  return { request, calls }
}

test('Gitee returns only the two counts for the requested SHA, including zero', async () => {
  const { request, calls } = fixture({
    sha: a, files: [{ patch: 'x'.repeat(2 ** 21) }], stats: { ...stats, total: 18 },
  })
  const result = await fetchStats(gitee, [a], request)
  assert.deepEqual(calls, ['/repos/owl/forest/commits/' + a])
  assert.deepEqual(result.get(a), stats)
  for (const response of [{ sha: b, stats }, { sha: a, stats: { additions: 0 } }]) {
    const invalid = await fetchStats(gitee, [a], fixture(response).request)
    assert.ok(invalid.get(a) instanceof ApiError)
  }
})

test('GitHub refetches only failed aliases and never joins counts from separate results', async () => {
  const { request, calls } = fixture({
    data: { repository: {
      c0: { oid: a, ...stats }, c1: { oid: b, additions: 2 }, c2: { oid: b, ...stats },
    } },
    errors: [{ path: ['repository', 'c1', 'deletions'] }],
  }, { data: { repository: { c0: { oid: b, deletions: 7 }, c1: { oid: c, ...stats } } } })
  const result = await fetchStats(github, [a, b, c], request)
  assert.equal(calls.length, 2)
  assert.ok(calls[0].includes(a) && calls[0].includes(b) && calls[0].includes(c))
  assert.ok(!calls[1].includes(a) && calls[1].includes(b) && calls[1].includes(c))
  assert.deepEqual(result.get(a), stats)
  assert.ok(result.get(b) instanceof ApiError)
  assert.deepEqual(result.get(c), stats)
})

test('oversize splits, retaining successes without retrying a single oversize item', async () => {
  const large = new ApiError('oversize')
  const { request, calls } = fixture(large, { data: { repository: { c0: { oid: a, ...stats } } } }, large)
  const result = await fetchStats(github, [a, b], request)
  assert.equal(calls.length, 3)
  assert.deepEqual(result.get(a), stats)
  assert.equal(result.get(b), large)
})

test('only provider-wide errors or cancellation abort a batch', async () => {
  for (const repo of [gitee, github]) {
    for (const code of ['auth', 'missing', 'cancelled'] as const) {
      await assert.rejects(fetchStats(repo, [a], fixture(new ApiError(code)).request), { code })
    }
    for (const code of ['timeout', 'forbidden', 'rate', 'oversize'] as const) {
      const error = new ApiError(code)
      const result = await fetchStats(repo, [a], fixture(error).request)
      assert.equal(result.get(a), error)
    }
  }
})

test('an unscoped rate error retains independently valid data and marks only missing aliases', async () => {
  const { request } = fixture({
    data: { repository: { c0: { oid: a, ...stats }, c1: null } },
    errors: [{ type: 'RATE_LIMITED' }],
  })
  const result = await fetchStats(github, [a, b], request)
  assert.deepEqual(result.get(a), stats)
  const error = result.get(b)
  assert.ok(error instanceof ApiError)
  assert.equal(error.code, 'rate')
})
