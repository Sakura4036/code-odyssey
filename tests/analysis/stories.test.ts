import assert from 'node:assert/strict'
import { test } from 'node:test'
import { classifyTitle, similarity } from '../../src/analysis/stories/title.js'

import type { Session } from '../../src/cli/session.js'
import type { Commit } from '../../src/collect/commits.js'
import type { Source } from '../../src/collect/run.js'
import { content } from '../../src/content/index.js'
import { storyKeys } from '../../src/content/story-keys.js'
import { metrics } from '../../src/analysis/metrics.js'
import { analyze } from '../../src/analysis/facts.js'
import { selectStories } from '../../src/analysis/stories/index.js'
import { createReport } from '../../src/report/model.js'

test('first-line classification respects Conventional Commits, bilingual wording and negation', () => {
  for (const [title, expected] of [
    ['fix(parser)!: 修正时区', 'fix'], ['修复：展示错位', 'fix'], ['feat: support imports', 'feat'],
    ['更新文档', 'docs'], ['add unit tests', 'test'], ['refactor parser', 'refactor'],
    ['upgrade dependencies', 'build'], ['fix: not a bug fix', 'other'], ['没有修复时区', 'other'],
    ['never revert this', 'other'], ['未收工', 'other'], ['prefix ordering', 'other'],
    ['其他\nfix: ignore body', 'other'], ['Revert "fix: bad date"', 'revert'],
  ]) assert.equal(classifyTitle(title), expected, title)
  assert.ok(similarity('fix: 修正北京时区转换的偏差', 'fix: 修正北京时区转换的误差') >= 0.55)
  assert.equal(similarity('fix: a', 'fix: b'), 0)
})

const session: Session = {
  mode: 'generate', year: 2026, timezone: 'Asia/Shanghai', cutoff: '2027-01-01T00:00:00Z',
  platforms: ['github', 'gitee'], accounts: [{ platform: 'github', id: '1', login: 'fern' }, { platform: 'gitee', id: '2', login: 'fir' }],
  repos: [], orgs: [], exclude: [], noOpen: true, exportJson: false, refresh: false, output: '.',
}

function commit(id: number, title: string, at: string): Commit {
  const sha = id.toString(16).padStart(40, '0')
  return { sha, title, authorId: '1', authoredAt: `2026-03-04T${at}:00+08:00`, parentCount: 1,
    url: 'https://github.com/team/demo/commit/' + sha }
}

function source(commits: Commit[], id = '10'): Source {
  return { repo: { platform: 'github', id, fullName: 'team/demo', defaultBranch: 'main' },
    commits, reviews: [], comments: [], issues: [], merges: [], pulls: [] }
}

function stories(...sources: Source[]) {
  return selectStories(analyze(sources, session), session)
}

test('22:04 closing and a 22:17 correction retain the original lines and links once across mirrors', () => {
  const a = commit(1, '收工', '22:04')
  const b = commit(2, 'fix: 修正时区', '22:17')
  const mirror = source([b, a].map(c => ({ ...c, authorId: '2' })))
  mirror.repo.platform = 'gitee'
  const both = stories(mirror, source([b, a, a]))
  const story = both.stories.find(s => s.id === 'after-hours')!
  assert.equal(story.date, '2026-03-04')
  assert.match(story.text, /1 次/)
  assert.deepEqual(story.quotes, [a, b].map(({ title, url }) => ({ title, url })))
  assert.equal(both.evidence.find(e => e.id === 'after-hours')?.value, 1)
  assert.deepEqual(both, stories(source([a, b]), mirror))
  const withMerge = stories(source([a, { ...b, parentCount: 2 }]))
  assert.equal(withMerge.evidence.find(e => e.id === 'after-hours')?.value, 1)
  for (const example of [
    stories(source([a])),
    stories(source([a]), source([b], '11')), stories(source([{ ...a, title: '还没收工' }, b])),
    stories(source([a, { ...b, authoredAt: a.authoredAt }])),
  ]) assert.ok(!example.evidence.some(e => e.id === 'after-hours'))
})

test('same-repository sequence ignores intervening sources and never turns resemblance into a rollback', () => {
  const a = commit(1, 'fix: 修正北京时区转换的偏差', '12:15')
  const b = commit(2, 'fix: 修正北京时区转换的误差', '13:20')
  const other = commit(3, 'docs: update', '12:55')
  const same = stories(source([a, b]), source([other], '11'))
  assert.equal(same.stories[0].id, 'similar-titles')
  assert.deepEqual(same.stories[0].quotes.map(q => q.title), [a.title, b.title])
  assert.deepEqual(stories(source([a]), source([b], '11')).stories, [])
  const description = commit(4, 'Revert "fix: 修正北京时区转换的偏差"', '14:15')
  assert.deepEqual(stories(source([a, description])).stories.map(s => s.id), ['title-revert'])
  const reference = commit(5, 'Revert ' + a.sha, '14:25')
  assert.equal(stories(source([a, reference])).stories[0].id, 'verified-revert')
  assert.equal(stories(source([a]), source([reference], '11')).stories[0].id, 'title-revert')
})

test('partial lines cannot prove annual balance, single events cannot occupy multiple slots', () => {
  const c = { ...commit(1, '标题\nPRIVATE_BODY', '04:04'), stats: { additions: 202, deletions: 202 } }
  const missing = commit(2, 'another', '15:03')
  const partial = stories(source([c, missing]))
  assert.ok(!partial.evidence.some(e => e.id === 'year-net-zero'))
  assert.ok(partial.evidence.some(e => e.id === 'clock-404'))
  assert.ok(partial.evidence.some(e => e.id === 'lines-404'))
  assert.equal(partial.stories.length, 1)
  assert.doesNotMatch(JSON.stringify(partial.stories), /PRIVATE_BODY|repoKey|affinity|weight|score|shas/)
  assert.deepEqual(stories(source([missing])).stories, [])
  const complete = stories(source([c, { ...missing, stats: { additions: 0, deletions: 0 } }]))
  assert.ok(complete.evidence.some(e => e.id === 'year-net-zero'))
})

test('abundant evidence yields a stable batch with a non-overlapping reserve and persona bonus', () => {
  const rows = Array.from({ length: 404 }, (_, i) => ({
    ...commit(i, 'fix: scope ' + i, '03:00'), stats: { additions: 1024, deletions: 0 },
    authoredAt: new Date(Date.parse('2026-01-01T03:00:00+08:00') + i * 12 * 3600000).toISOString(),
  }))
  const facts = analyze([source(rows)], session)
  const before = JSON.stringify(facts)
  const first = selectStories(facts, session, 'healer')
  const second = selectStories(analyze([source(rows.reverse())], session), session, 'healer')
  assert.deepEqual(first, second)
  assert.equal(JSON.stringify(facts), before)
  assert.equal(first.stories.length, 6)
  assert.ok(first.reserve.length > 0)
  assert.ok(first.evidence.some(e => e.id === 'title-fix' && e.affinity))
  assert.ok(first.stories.some(s => s.id === 'commit-404'))
  const chosen = first.evidence.filter(e => ['selected', 'reserve'].includes(e.reason))
  assert.equal(new Set(chosen.map(e => e.group)).size, chosen.length)
  const events = chosen.flatMap(e => e.shas)
  assert.equal(new Set(events).size, events.length)
  assert.doesNotMatch(JSON.stringify(first.stories), /undefined|\{count\}/)
  assert.deepEqual(content.stories.map(rule => rule.id).sort(), Object.keys(storyKeys).sort())
})

test('timed pairs require positive gaps, a bounded window and exact duplicate text', () => {
  const a = commit(1, 'fix: address clock drift', '23:57')
  const b = commit(2, a.title, '23:59')
  assert.ok(stories(source([a, b])).evidence.some(e => e.id === 'duplicate-title'))
  const midnight = { ...b, title: 'test: clock drift', authoredAt: '2026-03-05T00:02:00+08:00' }
  const ids = stories(source([a, midnight])).evidence.map(e => e.id)
  assert.ok(ids.includes('quick-pair') && ids.includes('day-flip') && ids.includes('fix-test'))
  const later = { ...b, authoredAt: '2026-03-06T00:02:00+08:00' }
  assert.equal(stories(source([a, later])).stories.length, 0)
})

test('pure collaboration distinguishes review events from PR counts and suppresses incomplete totals', () => {
  const activity = source([])
  const event = {
    platform: 'github' as const, repoId: '10', number: 20, userId: '1', at: '2026-02-10T12:45:00Z',
  }
  activity.reviews = ['1', '2'].map(id => ({ ...event, id, kind: 'review' }))
  activity.comments = ['1', '2', '3'].map(id => ({ ...event, id, kind: 'comment' }))
  const result = stories(activity)
  assert.equal(result.evidence.find(e => e.id === 'review-return')?.value, 2)
  assert.equal(result.evidence.find(e => e.id === 'line-comments')?.value, 3)
  assert.equal(result.evidence.find(e => e.id === 'only-collab')?.value, 1)
  assert.ok(!result.evidence.find(e => e.id === 'reviewed-count'))
  const partial = stories({ ...activity, reviews: undefined })
  assert.deepEqual(partial.stories.map(s => s.id), ['line-comments'])
})

test('same-repo sequence and line-count quotes follow their actual source, not the first SHA occurrence', () => {
  const a = commit(1, '收工', '22:04')
  const b = commit(2, 'fix: 修正时区', '22:17')
  const mirror = (rows: Commit[]) => {
    const result = source(rows.map(c => ({ ...c, authorId: '2', url: c.url.replace('github.com', 'gitee.com') })), '2')
    result.repo.platform = 'gitee'
    return result
  }
  for (const [id, gitee] of [
    ['after-hours', mirror([a, b])],
    ['lines-404', mirror([{ ...a, stats: { additions: 404, deletions: 0 } }])],
  ] as const) {
    const facts = analyze([gitee, source([a])], session)
    const report = createReport(facts, session)
    const item = report.stories.find(story => story.id === id)
    assert.deepEqual(item?.quotes, gitee.commits!.map(({ title, url }) => ({ title, url })))
    assert.equal(selectStories(facts, session).evidence.find(hit => hit.id === id)?.repoKey, 'gitee:2')
    assert.doesNotMatch(JSON.stringify(report), /github\.com|urlsByRepo|statsRepoKey|repoKey|shas/)
  }
})

test('language-count stories require complete commit enumeration', () => {
  const sources = ['C', 'Python', 'Go'].map((language, i) => {
    const row = source([commit(i, 'update', '13:35')], String(i + 1))
    row.repo.language = language
    return row
  })
  assert.ok(stories(...sources).evidence.some(e => e.id === 'many-languages'))
  assert.ok(!stories(...sources, { ...source([]), commits: undefined }).evidence.some(e => e.id === 'many-languages'))
})

test('commit peaks stay on the commit date when tasks dominate or a contribution category is missing', () => {
  const records = source(Array.from({ length: 12 }, (_, i) => commit(i + 1, 'x', '12:00')))
  const others = ['11', '12', '13'].map(repoId => ({
    ...source([], repoId),
    issues: Array.from({ length: 5 }, (_, i) => ({
      platform: 'github' as const, repoId, userId: '1', number: i + 1, at: '2026-02-02T00:00:00Z',
    })),
  }))
  for (const sample of [records, { ...records, merges: undefined }]) {
    const facts = analyze([sample, ...others], session)
    const values = metrics(facts)
    assert.equal(values.activeMonths, sample.merges ? 2 : undefined)
    assert.equal(values.peakDayCommits, 12)
    assert.equal(values.maxDailyRepos, 1)
    const { stories, evidence } = selectStories(facts, session)
    assert.equal(stories.find(s => s.id === 'busy-day')?.date, '2026-03-04')
    assert.ok(!evidence.some(e => e.id === 'project-day'))
  }
})
