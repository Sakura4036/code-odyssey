import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Session } from '../../src/cli/session.js'
import { giteeActivity, integratedActivity } from '../../src/collect/gitee-activity.js'
import { type api, ApiError } from '../../src/providers/process.js'

const account = { platform: 'gitee', id: '7', login: 'owl+test' } as const
const session: Session = {
  mode: 'generate', year: 2026, timezone: 'Asia/Shanghai', cutoff: '2026-12-30T12:00:00Z',
  platforms: ['gitee'], accounts: [account], repos: [], orgs: [], exclude: [],
  output: '.', exportJson: false, noOpen: true, refresh: false,
}
const date = '2026-10-10T12:00:00Z'
function event(id: string, type: string | null, payload: object) {
  return { id, type, actor: { id: 7 }, repo: { id: 11 }, created_at: date, payload }
}

function replay(...pages: unknown[]) {
  const paths: string[] = []
  const messages: string[] = []
  const controller = new AbortController()
  const request: typeof api = async <T>(...args: Parameters<typeof api>) => {
    assert.equal(args[0], 'gitee')
    assert.equal(args[2]?.signal, controller.signal)
    paths.push(args[1])
    assert.ok(pages.length, 'unexpected request')
    const next = pages.shift()
    if (next instanceof Error) throw next
    return next as T
  }
  const run = (since?: string) => giteeActivity(account, new Set(['11', '12']), session,
    request, controller.signal, line => messages.push(line), since)
  return { paths, messages, run, controller }
}

test('indexes the signed-in actor’s PR candidates by repository and keeps only full push heads', async () => {
  const mine = { number: 31, user: { id: '7' } }
  const other = { number: 23, user: { id: 8 } }
  const merge = { ...other, action: 'merged', merged_at: '2026-10-10T11:59:59Z' }
  const sha = 'a'.repeat(40)
  const { run, paths, messages } = replay([
    event('15', 'PullRequestEvent', merge),
    { ...event('14', 'PullRequestEvent', merge), created_at: '2026-10-10T11:59:58Z' },
    event('13', 'PullRequestEvent', { ...mine, action: 'opened' }),
    event('12', 'PullRequestEvent', { ...other, action: 'opened' }),
    event('11', 'PullRequestCommentEvent', { pull_request: other, comment: { body: 'PRIVATE' } }),
    event('10', 'PullRequestReviewCommentEvent', { pull_request: mine }),
    event('9', 'PullRequestReviewEvent', { pull_request: { ...other, number: 24 } }),
    event('8', 'PushEvent', { after: sha.toUpperCase(), commits: [{ message: 'PRIVATE' }] }),
    event('7', 'PushEvent', { after: '0'.repeat(40), deleted: true }),
    { ...event('6', 'PullRequestEvent', { ...mine, action: 'merged' }), repo: { id: 12 } },
    { ...event('5', 'PullRequestEvent', { ...mine, action: 'merged' }), actor: { id: '8' } },
    { ...event('4', 'PushEvent', { after: sha }), repo: { id: 13 } },
    event('3', null, {}),
  ])
  assert.deepEqual(await run(), new Map([
    ['11', { merges: new Map([[23, date]]), reviews: new Set([23, 24]), comments: new Set([23]),
      opened: new Set([31]), pushed: new Set([sha]), latest: date }],
    ['12', { merges: new Map([[31, date]]), reviews: new Set(), comments: new Set(), opened: new Set(), pushed: new Set(), latest: date }],
  ]))
  assert.deepEqual(paths, ['/users/owl%2Btest/events?limit=100'])
  assert.doesNotMatch(messages.join(' '), /PRIVATE/)
})

function page(start: bigint, at: string) {
  return Array.from({ length: 100 }, (_, i) => ({
    ...event(String(start - BigInt(i)), 'IssueEvent', {}), created_at: at,
  }))
}

test('paginates opaque decimal IDs through ties and filters the local year and exact cutoff', async () => {
  const first = page(9100000000000000099n, '2025-12-31T16:00:00Z')
  const second = page(9099999999999999999n, '2025-12-31T15:30:00Z')
  const merged = (id: string, number: number, at: string) => ({
    ...event(id, 'PullRequestEvent', { action: 'merged', number, user: { id: 7 } }), created_at: at,
  })
  const { run, paths, messages } = replay([
    merged(first[0].id, 41, '2026-12-30T12:00:00.001Z'),
    merged(first[1].id, 42, session.cutoff),
    ...first.slice(2, 99),
    merged(first[99].id, 43, '2025-12-31T15:59:59Z'),
  ], [merged(second[0].id, 44, '2025-12-31T16:00:00Z'), ...second.slice(1)])
  assert.deepEqual([...(await run()).get('11')!.merges.keys()], [42, 44])
  assert.deepEqual(paths, ['/users/owl%2Btest/events?limit=100',
    '/users/owl%2Btest/events?limit=100&prev_id=9100000000000000000'])
  assert.ok(messages.length)
})

test('incremental discovery overlaps the prior cutoff by 24 hours without scanning older history', async () => {
  const first = page(200n, '2026-08-29T12:00:00Z')
  const opened = (id: string, number: number, at: string) => ({
    ...event(id, 'PullRequestEvent', { action: 'opened', number, user: { id: 7 } }), created_at: at,
  })
  const { run } = replay([
    opened('200', 12, '2026-08-30T12:00:00Z'),
    opened('199', 13, '2026-08-30T11:59:59Z'),
    ...first.slice(2),
  ])
  assert.deepEqual((await run('2026-08-31T12:00:00Z')).get('11')!.opened, new Set([12]))
})

test('rejects corrupt, looping and incomplete activity pages instead of returning partial candidates', async () => {
  const first = page(200n, date)
  const row = event('99', 'PullRequestEvent', { number: 3, action: 'merged', user: { id: 7 } })
  for (const last of [
    null, {}, [null], [{ ...row, created_at: 'unknown' }], [{ ...row, id: '' }], [{ ...row, id: 1e20 }],
    [{ ...row, actor: {} }], [{ ...row, repo: {} }], [{ ...row, payload: { ...row.payload, number: 0 } }],
    [{ ...row, payload: { ...row.payload, base: { repo: { id: 12 } } } }],
    first, [first.at(-1)], [row, { ...row, id: '100' }], [...page(100n, date), row],
  ]) {
    await assert.rejects(replay(first, last).run(), { code: 'invalid' })
  }
  const { run, paths } = replay(first, new ApiError('blocked'))
  await assert.rejects(run(), { code: 'blocked' })
  assert.equal(paths.length, 2)
})

test('cancellation and invalid cutoffs stop before requesting activity', async () => {
  const { run, paths, controller } = replay([])
  await assert.rejects(run('not-a-time'), { code: 'invalid' })
  controller.abort()
  await assert.rejects(run(), { code: 'cancelled' })
  assert.equal(paths.length, 0)
})

test('an overlapping page with new activity still progresses, and unrelated rows never create a repository', async () => {
  const first = page(200n, date)
  const sha = 'b'.repeat(64)
  const { run } = replay(first, [
    first.at(-1), event('100', 'PushEvent', { after: sha }),
    { ...event('99', 'PushEvent', { after: '0'.repeat(64) }), repo: { id: 12 } },
    { ...event('98', 'PullRequestCommentEvent', {}), actor: {}, repo: { id: 13 } },
    { ...event('97', 'PullRequestEvent', { action: 'closed' }), repo: { id: 12 } },
  ])
  const result = await run()
  assert.deepEqual([...result.keys()], ['11'])
  assert.deepEqual(result.get('11')!.pushed, new Set([sha]))
})

test('invalid PR actions, malformed push heads and mismatched account scopes cannot claim empty activity', async () => {
  await assert.rejects(replay([event('8', 'PullRequestEvent', {})]).run(), { code: 'invalid' })
  await assert.rejects(replay([event('7', 'PushEvent', { after: 'abc' })]).run(), { code: 'invalid' })
  const request: typeof api = async () => assert.fail('account not selected')
  await assert.rejects(giteeActivity({ ...account, id: '9' }, new Set(['11']), session,
    request, new AbortController().signal, () => {}), { code: 'invalid' })
})

test('only a verified merge action on my own PR with matching dates can back an inline merge', async () => {
  const mine = { user: { id: 7 }, action: 'merged', state: 'merged', merged_at: date }
  const { run } = replay([
    event('100', 'PullRequestEvent', { ...mine, number: 2 }),
    event('99', 'PullRequestEvent', { ...mine, number: 3, user: { id: 8 } }),
    event('98', 'PullRequestEvent', { ...mine, number: 4, state: 'open' }),
    event('97', 'PullRequestEvent', { ...mine, number: 5, merged_at: '2026-10-10T11:59:00Z' }),
    { ...event('96', 'PullRequestEvent', { ...mine, number: 6 }), actor: { id: 8 } },
    { ...event('95', 'PullRequestEvent', { ...mine, number: 7, merged_at: '2026-10-10T15:59:59Z' }), created_at: '2026-10-10T16:00:01Z' },
  ])
  const result = (await run()).get('11')!
  assert.deepEqual([...result.selfMerges!], [[2, date]])
  assert.deepEqual([...result.merges.keys()], [2, 3, 4, 5, 7])
})

test('issue creation and PR closure invalidate a prior snapshot without counting an extra contribution', async () => {
  for (const [type, action] of [['IssueEvent', 'open'], ['PullRequestEvent', 'closed']]) {
    const { run } = replay([event('15', type, { action, number: 1, user: { id: 7 } })])
    const recent = (await run()).get('11')!
    assert.equal(recent.latest, date)
    assert.equal(recent.merges.size + recent.opened.size, 0)
  }
})

test('integration hints require a merged opening, all push heads on primary and no pending pull', async () => {
  const head = 'd'.repeat(40)
  const known = new Set([head])
  const opened = { action: 'opened', number: 1, user: { id: 7 }, state: 'merged', merged_at: date }
  const push = event('13', 'PushEvent', { after: head })
  const pull = event('12', 'PullRequestEvent', opened)
  const read = async (...events: unknown[]) => (await replay(events).run()).get('11')!
  assert.equal(integratedActivity(await read(push, pull), known), true)
  assert.equal(integratedActivity(await read(push, pull), new Set()), false)
  assert.equal(integratedActivity(await read(push), known), false)
  for (const detail of [{ state: 'open' }, { merged_at: null }, { merged_at: '2027-01-21T08:00:00Z' }]) {
    const uncertain = event('11', 'PullRequestEvent', { ...opened, number: 2, ...detail })
    assert.equal(integratedActivity(await read(push, pull, uncertain), known), false)
  }
})
