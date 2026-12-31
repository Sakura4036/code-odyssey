import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Platform } from '../../src/cli/args.js'
import type { Session } from '../../src/cli/session.js'
import { collectCollaboration, collectCore } from '../../src/collect/collaboration.js'
import { emptyActivity } from '../../src/collect/gitee-activity.js'
import { type api, ApiError } from '../../src/providers/process.js'

const before = '2025-12-31T15:59:59Z'
const start = '2025-12-31T16:00:00Z'
const after = '2026-12-31T16:00:00Z'
const user = { id: 7 }
const other = { id: 8 }
const pull = { number: 10, user: other, created_at: before, state: 'closed', merged_at: start, merged_by: other }

function collect(
  platform: Platform, respond: (path: string, signal?: AbortSignal) => unknown, signal?: AbortSignal,
  config: {
    core?: boolean
    fields?: Parameters<typeof collectCollaboration>[6]
    issues?: (path: string) => unknown
    interrupted?: Parameters<typeof collectCollaboration>[5]
    fast?: Parameters<typeof collectCollaboration>[8]
  } = {},
) {
  const account = { id: '7', login: 'fern', platform }
  const repo = { platform, id: '42', fullName: 'lab/demo', defaultBranch: 'main' }
  const session: Session = {
    mode: 'generate', platforms: [platform], accounts: [account], timezone: 'Asia/Shanghai',
    year: 2026, cutoff: '2026-12-28T00:00:00Z', repos: [], orgs: [], exclude: [],
    output: '.', exportJson: false, noOpen: true, refresh: false,
  }
  const request: typeof api = async <T>(source: Platform, path: string, options?: { signal?: AbortSignal }) => {
    assert.equal(source, platform)
    if (path.startsWith('/repos/lab/demo/issues?')) return (config.issues ? await config.issues(path) : []) as T
    assert.ok(path.startsWith('/repos/lab/demo/pulls'))
    return await respond(path.slice('/repos/lab/demo/pulls'.length), options?.signal) as T
  }
  if (config.core) return collectCore(repo, account, session, request, signal, config.interrupted)
  return collectCollaboration(repo, account, session, request, signal, config.interrupted, config.fields, undefined, config.fast)
}

test('own pulls use creation year and current state, never query reviews on own PRs', async () => {
  for (const platform of ['github', 'gitee'] as const) {
    const result = await collect(platform, path => {
      if (platform === 'gitee' && path.endsWith('/operate_logs')) {
        return [{ id: 1, action_type: 'merged_pr', user: other, created_at: start }]
      }
      assert.equal(path, '?state=all&per_page=100&page=1')
      return [
        { ...pull, user },
        { ...pull, user, number: 11, created_at: start, state: platform === 'github' ? 'closed' : 'merged' },
        { ...pull, user, number: 12, created_at: start, merged_at: null },
        { ...pull, user, number: 13, created_at: start, state: 'open', merged_at: null },
        { ...pull, user, number: 14, created_at: '2026-12-29T00:00:00Z' },
      ]
    })
    assert.deepEqual(result.pulls?.map(item => [item.number, item.state]), [[11, 'merged'], [12, 'closed'], [13, 'open']])
    assert.deepEqual(result.reviews, [])
    assert.deepEqual(result.comments, [])
    assert.deepEqual(result.failures, {})
  }
})

const review = { id: 1, user, state: 'APPROVED', submitted_at: start }
const line = { id: 1, user, created_at: start, path: 'f.ts', line: 1 }

test('same old PR on both platforms has two reviews and three line comments per platform', async () => {
  const participated = new Set<string>()
  for (const platform of ['github', 'gitee'] as const) {
    const result = await collect(platform, path => {
      if (path.startsWith('?state=')) return [pull, pull]
      if (platform === 'github' && path === '/10/reviews?per_page=100&page=1') {
        return [review, review, { ...review, id: 2, state: 'CHANGES_REQUESTED' },
          { ...review, id: 3, submitted_at: after }, { ...review, id: 4, user: other },
          { ...review, id: 5, state: 'PENDING' }, { ...review, id: 6, user: { ...user, type: 'Bot' } }]
      }
      if (platform === 'gitee' && path === '/10/operate_logs') {
        return ['check_pass', 'check_pass', 'force_check_pass', 'merged_pr', 'assigned', 'ci_pass']
          .map((action_type, i) => ({ id: i + 1, user, created_at: start, action_type }))
      }
      const filter = platform === 'github' ? '' : 'comment_type=diff_comment&'
      assert.equal(path, '/10/comments?' + filter + 'per_page=100&page=1')
      return [line, line, { ...line, id: 2 }, { ...line, id: 3 }, { ...line, id: 4, user: other },
        { ...line, id: 5, created_at: before }, { ...line, id: 6, path: null, comment_type: 'normal_comment' }]
    })
    assert.deepEqual(result.pulls, [])
    assert.deepEqual(result.reviews?.map(e => e.id), ['1', '2'])
    assert.deepEqual(result.comments?.map(e => e.id), ['1', '2', '3'])
    for (const event of [...result.reviews!, ...result.comments!]) {
      assert.equal(event.userId, '7')
      assert.equal(event.at, start)
      participated.add([event.platform, event.repoId, event.number].join(':'))
    }
  }
  assert.deepEqual([...participated], ['github:42:10', 'gitee:42:10'])
})

test('missing review evidence cannot be inferred from approval, line activity survives', async () => {
  for (const input of [new ApiError('forbidden'), { ...review, submitted_at: null }, { ...review, id: null }]) {
    const result = await collect('github', path => {
      if (path.startsWith('?')) return [{ ...pull, approved: true, updated_at: start }]
      if (path.includes('/comments')) return [line]
      if (input instanceof ApiError) throw input
      return [review, input]
    })
    assert.equal(result.reviews, undefined)
    assert.equal(result.failures.reviews, input instanceof ApiError ? 'forbidden' : 'invalid')
    assert.deepEqual(result.comments?.map(e => e.number), [10])
    assert.deepEqual(result.pulls, [])
  }
})

test('event page interruption discards the whole incomplete category', async () => {
  const result = await collect('github', path => {
    if (path.startsWith('?')) return [pull, { ...pull, number: 11 }, { ...pull, number: 12, user, created_at: start }]
    if (path.includes('/reviews')) return [review]
    if (path.startsWith('/10/')) return [line]
    if (path.endsWith('page=2')) throw new ApiError('timeout')
    return Array.from({ length: 100 }, (_, i) => ({ ...line, id: i + 1 }))
  })
  assert.deepEqual(result.failures, { comments: 'timeout' })
  assert.equal(result.comments, undefined)
  assert.deepEqual(result.reviews?.map(e => e.number), [10, 11])
  assert.deepEqual(result.pulls?.map(e => e.number), [12])
})

test('repeated full page is not a successful end, partial overlap deduplicates', async () => {
  const page = Array.from({ length: 100 }, (_, i) => ({ ...pull, user, number: i + 1, created_at: start }))
  const repeated = await collect('github', path => {
    assert.doesNotMatch(path, /page=3/)
    return page
  })
  assert.deepEqual(repeated, { issues: [], failures: { pulls: 'invalid', merges: 'invalid', reviews: 'invalid', comments: 'invalid' } })
  const complete = await collect('github', path => path.endsWith('page=1')
    ? page : [page[99], { ...page[99], number: 101 }])
  assert.equal(complete.pulls?.length, 101)
})

test('up to four workers, fatal auth aborts live requests and stops scheduling', async () => {
  const batch = Array.from({ length: 12 }, (_, i) => ({ ...pull, number: i + 1 }))
  let active = 0
  let peak = 0
  const complete = await collect('github', async path => {
    if (path.startsWith('?')) return batch
    peak = Math.max(peak, ++active)
    await new Promise(resolve => setImmediate(resolve))
    active--
    return [path.includes('/reviews') ? review : line]
  })
  assert.equal(peak, 4)
  assert.equal(complete.reviews?.length, 12)
  assert.equal(complete.comments?.length, 12)
  let started = 0
  let cancelled = 0
  await assert.rejects(collect('github', async (path, signal) => {
    if (path.startsWith('?')) return batch
    if (++started === 1) throw new ApiError('auth')
    return new Promise((_, reject) => signal!.addEventListener('abort', () => {
      cancelled++
      reject(new ApiError('cancelled'))
    }, { once: true }))
  }), { code: 'auth' })
  assert.equal(started, 4)
  assert.equal(cancelled, 3)
  await assert.rejects(collect('gitee', () => assert.fail('should not run'), AbortSignal.abort()), { code: 'cancelled' })
})

test('Gitee needs independent line evidence even when the endpoint is filtered', async () => {
  const base = { id: 1, user, created_at: start }
  for (const comment of [base, { ...base, path: 'x.ts' }, { ...base, path: 'x.ts', position: null }]) {
    const result = await collect('gitee', path => {
      if (path.startsWith('?')) return [pull, { ...pull, user, number: 11, created_at: start }]
      if (path.includes('/comments')) return [comment]
      return [{ ...base, action_type: 'check_pass' }, { ...base, id: 2, action_type: 'merged_pr' }]
    })
    assert.deepEqual(result.failures, { comments: 'invalid' })
    assert.equal(result.comments, undefined)
    assert.deepEqual(result.reviews?.map(r => r.id), ['1'])
    assert.deepEqual(result.pulls?.map(p => p.number), [11])
  }
})

test('missing Gitee operation type leaves formal review unknown, preserving confirmed line activity', async () => {
  const base = { id: 1, user, created_at: start }
  const result = await collect('gitee', path => {
    if (path.startsWith('?')) return [pull]
    if (path.includes('/operate_logs')) return [base]
    return [
      { ...base, comment_type: 'diff_comment' },
      { ...base, id: 2, path: 'x.ts', line: 7 },
      { ...base, id: 3, path: 'x.ts', position: 5 },
      { ...base, id: 4, path: 'x.ts', diff_hunk: '@@ -1 +1 @@' },
      { ...base, id: 5, comment_type: 'normal_comment' },
      { ...base, id: 6, user: { ...user, type: 'Bot' } },
      { ...base, id: 7, comment_type: 'pr_comment' },
      { ...base, id: 8, line: 12, commit_id: 'a'.repeat(40) },
    ]
  })
  assert.deepEqual(result.failures, { reviews: 'invalid', merges: 'invalid' })
  assert.equal(result.reviews, undefined)
  assert.deepEqual(result.comments?.map(c => c.id), ['1', '2', '3', '4', '8'])
})

test('issues paginate independently, excluding PRs and filtering author, local year and cutoff', async () => {
  for (const platform of ['github', 'gitee'] as const) {
    const issue = { number: platform === 'github' ? 101 : 'I9ABC', user, created_at: start, body: 'private' }
    const page = Array.from({ length: 100 }, (_, index) => ({ ...issue, number: index + 1, user: other }))
    const result = await collect(platform, () => [], undefined, {
      issues: path => {
        if (path === '/repos/lab/demo/issues?state=all&per_page=100&page=1') return page
        assert.equal(path, '/repos/lab/demo/issues?state=all&per_page=100&page=2')
        return [page[99], issue, issue, { ...issue, number: 102, pull_request: {} },
          { ...issue, number: 103, created_at: before }, { ...issue, number: 104, created_at: '2026-12-30T12:00:00Z' }]
      },
    })
    assert.deepEqual(result.issues, [{ platform, repoId: '42', number: issue.number, userId: '7', at: start }])
    assert.deepEqual(result.failures, {})
  }
})

test('core counts actual GitHub mergers by merge date, fetching only missing evidence', async () => {
  const paths: string[] = []
  const result = await collect('github', path => {
    paths.push(path)
    if (path.startsWith('?state=')) return [
      { ...pull, merged_by: undefined }, { ...pull, merged_by: undefined },
      { ...pull, number: 11, user, created_at: start, merged_by: other },
      { ...pull, number: 12, user, created_at: start, merged_by: user },
      { ...pull, number: 13, merged_at: before },
      { ...pull, number: 14, merged_at: after },
      { ...pull, number: 15, user, created_at: start, merged_at: after },
    ]
    assert.equal(path, '/10')
    return { ...pull, merged_by: user }
  }, undefined, { core: true })
  assert.deepEqual(paths, ['?state=all&per_page=100&page=1', '/10'])
  assert.deepEqual(result.pulls?.map(p => p.number), [11, 12, 15])
  assert.deepEqual(result.merges, [10, 12].map(number => ({ platform: 'github', repoId: '42', number, userId: '7', at: start })))
  assert.deepEqual(Object.keys(result).sort(), ['failures', 'issues', 'merges', 'pulls'])
  assert.deepEqual(result.failures, {})
})

test('Gitee merged_pr is independent of the author and shares one log fetch with reviews', async () => {
  for (const core of [false, true]) {
    const logs: string[] = []
    const at = '2026-01-03T15:00:00Z'
    const result = await collect('gitee', path => {
      if (path.startsWith('?state=')) return [
        pull, pull, { ...pull, number: 11, user, created_at: start },
        { ...pull, number: 12, user, created_at: start }, { ...pull, number: 13, user, merged_at: before },
      ]
      if (path.startsWith('/10/comments?') && !core) return []
      assert.match(path, /^\/(10|11|12|13)\/operate_logs$/)
      logs.push(path)
      const merge = { id: 4, action_type: 'merged_pr', user: path.startsWith('/11/') ? other : user, created_at: at }
      return [merge, merge, { ...merge, id: 5, action_type: 'check_pass' }]
    }, undefined, { core })
    assert.deepEqual(logs.sort(), ['/10/operate_logs', '/11/operate_logs', '/12/operate_logs', '/13/operate_logs'])
    assert.deepEqual(result.merges, [10, 12, 13].map(number => ({ platform: 'gitee', repoId: '42', number, userId: '7', at })))
    assert.deepEqual(result.pulls?.map(p => p.number), [11, 12])
    assert.deepEqual(result.reviews?.map(e => e.number), core ? undefined : [10])
    assert.deepEqual(result.failures, {})
  }
})

function giteeMerge(merged_at: string | null, times: string[], secondActor = user) {
  return collect('gitee', path => {
    if (path.startsWith('?state=')) return [{ ...pull, state: 'merged', merged_at }]
    assert.equal(path, '/10/operate_logs')
    return times.map((created_at, i) => ({ action_type: 'merged_pr', user: i === 1 ? secondActor : user, created_at }))
  }, undefined, { core: true })
}

test('Gitee uses the operation year in both directions when the PR list crosses local New Year', async () => {
  const excluded = await giteeMerge(start, [before])
  assert.deepEqual(excluded.failures, {})
  assert.deepEqual(excluded.merges, [])
  const included = await giteeMerge(before, [start])
  assert.deepEqual(included.failures, {})
  assert.deepEqual(included.merges, [{ platform: 'gitee', repoId: '42', number: 10, userId: '7', at: start }])
})

test('Gitee duplicate merge logs prefer the listed instant even across local midnight and offsets', async () => {
  for (const hour of ['15', '16']) {
    const at = '2026-01-03T' + hour + ':00:00Z'
    const earlier = new Date(Date.parse(at) - 1000).toISOString()
    const listed = hour === '15' ? '2026-01-03T23:00:00+08:00' : '2026-01-04T00:00:00+08:00'
    for (const times of [[earlier, at], [at, earlier]]) {
      const result = await giteeMerge(listed, times)
      assert.deepEqual(result.failures, {})
      assert.deepEqual(result.merges, [{ platform: 'gitee', repoId: '42', number: 10, userId: '7', at }])
    }
  }
})

test('Gitee duplicate merge logs can resolve one report day without an exact match', async () => {
  const times = ['2026-01-04T00:00:00Z', '2026-01-03T23:59:59Z']
  for (const listed of [null, '2026-01-04T00:00:01Z']) {
    const result = await giteeMerge(listed, times)
    assert.deepEqual(result.failures, {})
    assert.deepEqual(result.merges?.map(e => e.at), [times[1]])
  }
})

test('Gitee duplicate merge logs leave conflicting actors, days and cutoff ambiguous', async () => {
  const times = ['2026-01-03T15:59:59Z', '2026-01-03T16:00:00Z']
  for (const result of [
    await giteeMerge(times[1], times, other),
    await giteeMerge(null, times),
    await giteeMerge('2026-01-03T16:00:00.001Z', times),
    await giteeMerge(null, ['2026-12-28T00:00:00Z', '2026-12-28T00:00:01Z']),
  ]) {
    assert.deepEqual(result.failures, { merges: 'invalid' })
    assert.equal(result.merges, undefined)
  }
})

test('missing merger evidence cannot discard verified PRs, issues or unrelated reviews', async () => {
  for (const platform of ['github', 'gitee'] as const) {
    const result = await collect(platform, path => {
      if (path.startsWith('?')) return [{ ...pull, merged_by: null }, { ...pull, number: 11, created_at: start, user }]
      if (path.endsWith('/operate_logs')) {
        return [{ action_type: 'merged_pr', created_at: start }, { id: 6, action_type: 'check_pass', user, created_at: start }]
      }
      if (path.includes('/reviews?')) return [review]
      if (path.includes('/comments?')) return [line]
      if (path === '/10') return { ...pull, merged_by: null }
      assert.fail(path)
    }, undefined, { issues: () => [{ number: 11, user, created_at: start }] })
    assert.deepEqual(result.failures, { merges: 'invalid' })
    assert.equal(result.merges, undefined)
    assert.deepEqual(result.issues?.map(item => item.number), [11])
    assert.deepEqual(result.pulls?.map(item => item.number), [11])
    assert.deepEqual(result.reviews?.map(item => item.number), [10])
    assert.deepEqual(result.comments?.map(item => item.number), [10])
  }
})

test('issue page failure drops only issues and an issues-only retry never reads PRs', async () => {
  const result = await collect('gitee', () => [], undefined, { issues: path => {
    if (path.endsWith('&page=2')) throw new ApiError('timeout')
    return Array.from({ length: 100 }, (_, i) => ({ number: 'I' + i, user, created_at: start }))
  } })
  assert.deepEqual(result, { pulls: [], merges: [], reviews: [], comments: [], failures: { issues: 'timeout' } })
  const retry = await collect('gitee', path => assert.fail(path), undefined, { fields: ['issues'], issues: () => [] })
  assert.deepEqual(retry, { issues: [], failures: {} })
})

test('core interruption during merge verification preserves complete issue and initiated PR lists', async () => {
  let saved
  await assert.rejects(collect('gitee', path => {
    if (path.startsWith('?state=')) return [{ ...pull, user, created_at: start }]
    assert.equal(path, '/10/operate_logs')
    throw new ApiError('blocked')
  }, undefined, {
    core: true,
    issues: () => [{ number: 'I1', user, created_at: start }],
    interrupted: data => { saved = data },
  }), { code: 'blocked' })
  assert.deepEqual(saved, {
    issues: [{ platform: 'gitee', repoId: '42', number: 'I1', userId: '7', at: start }],
    pulls: [{ platform: 'gitee', repoId: '42', number: 10, authorId: '7', createdAt: start, state: 'merged' }],
  })
})

test('Gitee uses activity to select high-volume PR details, only actual logs and line events count', async () => {
  const activity = emptyActivity()
  activity.merges.set(5, start)
  activity.merges.set(6, start)
  activity.reviews.add(5).add(6).add(10)
  activity.comments.add(10)
  const list = Array.from({ length: 80 }, (_, i) => ({ ...pull, number: i + 1, merged_at: '2026-01-08T00:00:00Z' }))
  const paths: string[] = []
  const data = await collect('gitee', path => {
    if (path.startsWith('?')) return list
    paths.push(path)
    if (path.includes('/comments')) return path.startsWith('/10/') ? [line] : []
    return [
      { ...review, user: path.startsWith('/5/') ? user : other, action_type: 'merged_pr', created_at: start },
      { ...review, id: 2, action_type: 'check_pass', created_at: start },
    ]
  }, undefined, { fast: { activity: async () => activity } })
  assert.deepEqual(paths.sort(), ['/10/comments?comment_type=diff_comment&per_page=100&page=1', '/10/operate_logs', '/5/operate_logs', '/6/operate_logs'])
  assert.deepEqual(data.merges?.map(e => e.number), [5])
  assert.deepEqual(data.reviews?.map(e => e.number), [5, 6, 10])
  assert.deepEqual(data.comments?.map(e => e.number), [10])
  assert.deepEqual(data.failures, {})
})

test('fast mode pairs own merge actions with the PR list and checks conflicts, boundaries and other PRs in logs', async () => {
  const at = '2026-01-05T20:50:04Z'
  const activity = emptyActivity()
  const pulls = Array.from({ length: 16 }, (_, i) => ({
    ...pull, number: i + 1, user: i === 4 ? other : user, created_at: start,
    state: i === 5 || i === 6 ? 'open' : 'merged', merged_by: i === 5 || i === 7 ? other : user,
    merged_at: i === 3 ? start : i === 6 ? null : at,
  }))
  activity.selfMerges = new Map()
  for (const pr of pulls) {
    if (pr.user === user) activity.opened.add(pr.number)
    if (pr.number > 8) continue
    activity.merges.set(pr.number, pr.merged_at ?? at)
    if (pr.number !== 3) activity.selfMerges.set(pr.number, pr.number === 2 ? start : pr.merged_at ?? at)
  }
  activity.reviews.add(5)
  const paths: string[] = []
  const data = await collect('gitee', path => {
    if (path.startsWith('?')) return pulls
    paths.push(path)
    return [{ ...review, user: /^\/(2|6|8)\//.test(path) ? other : user, action_type: 'merged_pr', created_at: at }]
  }, undefined, { fast: { activity: async () => activity } })
  assert.deepEqual(paths.sort(), [2, 3, 4, 5, 6, 7, 8].map(n => '/' + n + '/operate_logs'))
  assert.deepEqual(data.merges?.map(e => e.number), [1, 3, 4, 5, 7])
  assert.equal(data.merges?.[0].at, at)
  assert.deepEqual(data.failures, {})
})

test('a refreshed review replaces its old record even when triggered only by assignment', async () => {
  const at = '2026-01-05T20:50:04Z'
  const activity = emptyActivity()
  const pulls = Array.from({ length: 16 }, (_, i) => ({
    ...pull, number: i + 1, assignees: i ? [] : [{ ...user, accept: true }], merged_at: at,
  }))
  const old = { userId: '7', repoId: '42', number: 1, platform: 'gitee', id: '12', at, kind: 'review' } as const
  const data = await collect('gitee', path => {
    if (path.startsWith('?')) return pulls
    assert.equal(path, '/1/operate_logs')
    return [{ ...review, id: 13, action_type: 'check_pass', created_at: at }]
  }, undefined, { fast: { activity: async () => activity, prior: { merges: [], pulls: [], comments: [], reviews: [old] } } })
  assert.deepEqual(data.reviews?.map(r => r.id), ['13'])
})

test('large Gitee PR lists page the author and recover another person’s older PR from the activity index', async () => {
  const at = '2026-01-05T20:50:04Z'
  const activity = emptyActivity()
  activity.opened.add(101)
  activity.merges.set(102, at)
  activity.reviews.add(102)
  const paths: string[] = []
  const result = await collect('gitee', path => {
    paths.push(path)
    if (path.includes('author=fern')) return [{ ...pull, number: 101, user, created_at: at, merged_at: null }]
    if (path.startsWith('?') && path.endsWith('page=1')) {
      return Array.from({ length: 100 }, (_, i) => ({ ...pull, number: i + 1, merged_at: at }))
    }
    if (path === '/102/operate_logs') return [
      { ...review, id: 13, action_type: 'check_pass', created_at: at },
      { ...review, id: 14, action_type: 'merged_pr', created_at: at },
    ]
    return []
  }, undefined, { fast: { activity: async () => activity } })
  assert.deepEqual(result.pulls?.map(p => p.number), [101])
  assert.deepEqual(result.merges?.map(e => e.number), [102])
  assert.deepEqual(result.reviews?.map(r => r.number), [102])
  assert.deepEqual(result.failures, {})
  assert.equal(paths.length, 3)
})

test('a Gitee author mismatch falls back to unfiltered PR pages', async () => {
  const at = '2026-01-05T20:50:04Z'
  const activity = emptyActivity()
  activity.opened.add(101)
  let fallback = false
  const result = await collect('gitee', path => {
    if (path.includes('author=fern')) return []
    if (path.endsWith('page=1')) return Array.from({ length: 100 }, (_, i) => ({ ...pull, number: i + 1, merged_at: at }))
    if (path.endsWith('page=2')) {
      fallback = true
      return [{ ...pull, number: 101, user, created_at: at, merged_at: null }]
    }
    assert.fail(path)
  }, undefined, { fast: { activity: async () => activity } })
  assert.ok(fallback)
  assert.deepEqual(result.pulls?.map(p => p.number), [101])
  assert.deepEqual(result.failures, {})
})

test('a fast merge-only retry still checks author coverage when the first attempt needed full logs', async () => {
  const at = '2026-03-01T04:00:00Z'
  const first = Array.from({ length: 13 }, (_, i) => ({ ...pull, user, number: i + 1, created_at: at, merged_at: at }))
  const activity = emptyActivity()
  let logs = 0
  const result = await collect('gitee', path => {
    if (path.startsWith('?')) return first
    logs++
    return [{ action_type: 'merged_pr', user, created_at: at }]
  }, undefined, { fields: ['merges'], fast: { activity: async () => activity } })
  assert.equal(logs, 13)
  assert.equal(result.merges?.length, 13)
  assert.equal(result.pulls, undefined)
})

test('a review log can prove a merge missed by the activity index without a second log request', async () => {
  const at = '2026-02-01T12:00:00Z'
  const activity = emptyActivity()
  activity.reviews.add(1)
  const pulls = Array.from({ length: 15 }, (_, i) => ({ ...pull, number: i + 1, merged_at: at }))
  const logs: string[] = []
  const data = await collect('gitee', path => {
    if (path.startsWith('?')) return pulls
    logs.push(path)
    return [{ ...review, id: 12, action_type: 'merged_pr', created_at: at },
      { ...review, id: 13, action_type: 'check_pass', created_at: at }]
  }, undefined, { fast: { activity: async () => activity } })
  assert.deepEqual(logs, ['/1/operate_logs'])
  assert.deepEqual(data.merges?.map(e => e.number), [1])
  assert.deepEqual(data.reviews?.map(e => e.number), [1])
})

test('a conflicting merged_by on an author-filtered page requires a log even when the actor and dates match', async () => {
  const at = '2026-03-01T04:00:00Z'
  const activity = emptyActivity()
  activity.opened.add(101)
  activity.merges.set(101, at)
  activity.selfMerges = new Map([[101, at]])
  let logs = 0
  const data = await collect('gitee', path => {
    if (path.includes('author=fern')) return [{ ...pull, number: 101, user, created_at: at, state: 'merged', merged_at: at }]
    if (path.startsWith('?')) return Array.from({ length: 100 }, (_, i) => ({ ...pull, number: i + 1, merged_at: at }))
    assert.equal(path, '/101/operate_logs')
    logs++
    return [{ action_type: 'merged_pr', user: other, created_at: at }]
  }, undefined, { fast: { activity: async () => activity } })
  assert.equal(logs, 1)
  assert.deepEqual(data.merges, [])
  assert.deepEqual(data.failures, {})
})

test('an author-filtered list still finds an older merge when all recent PRs are mine and open', async () => {
  const at = '2026-03-01T04:00:00Z'
  const activity = emptyActivity()
  const own = Array.from({ length: 100 }, (_, i) => ({
    number: i + 2, user, created_at: at, state: 'open',
  }))
  for (const pr of own) activity.opened.add(pr.number)
  activity.merges.set(1, at)
  activity.reviews.add(1)
  let logs = 0
  const data = await collect('gitee', path => {
    if (path.startsWith('?')) return path.endsWith('page=1') ? own : []
    if (path === '/1/operate_logs') {
      logs++
      return [{ action_type: 'merged_pr', user, created_at: at }]
    }
    return []
  }, undefined, { fast: { activity: async () => activity } })
  assert.deepEqual(data.merges?.map(e => e.number), [1])
  assert.equal(logs, 1)
  assert.deepEqual(data.failures, {})
})

test('older reviews outside filtered PR pages recover recorded merges even when merge hints are absent', async () => {
  const at = '2026-03-01T04:00:00Z'
  const activity = emptyActivity()
  activity.reviews = new Set([1, 2, 3])
  const logs: string[] = []
  const data = await collect('gitee', path => {
    if (path.includes('author=fern')) return []
    if (path.startsWith('?')) return Array.from({ length: 100 }, (_, i) => ({
      number: i + 5, user: other, state: 'open', created_at: at,
    }))
    logs.push(path)
    const result = [{ ...review, id: 12, action_type: 'check_pass', created_at: at }]
    if (path !== '/3/operate_logs') result.push({
      ...review, id: 13, user: path.startsWith('/1/') ? user : other, action_type: 'merged_pr', created_at: at,
    })
    return result
  }, undefined, { fast: { activity: async () => activity } })
  assert.deepEqual(logs.sort(), [1, 2, 3].map(n => '/' + n + '/operate_logs'))
  assert.deepEqual(data.merges?.map(m => m.number), [1])
  assert.equal(data.reviews?.length, 3)
  assert.deepEqual(data.failures, {})
})

test('current contradictory merger evidence forces a log check even with an unchanged time', async () => {
  const at = '2026-03-01T04:00:00Z'
  const activity = emptyActivity()
  const prior = {
    pulls: [], comments: [], reviews: [],
    merges: [{ platform: 'gitee' as const, repoId: '42', number: 1, userId: '7', at }],
  }
  let logs = 0
  const data = await collect('gitee', path => {
    if (path.startsWith('?')) return Array.from({ length: 14 }, (_, i) => ({
      ...pull, number: i + 1, state: 'merged', merged_at: at, merged_by: other,
    }))
    assert.equal(path, '/1/operate_logs')
    logs++
    return [{ action_type: 'merged_pr', user: other, created_at: at }]
  }, undefined, { fast: { activity: async () => activity, prior } })
  assert.deepEqual(data.merges, [])
  assert.equal(logs, 1)
  assert.deepEqual(data.failures, {})
})
