import assert from 'node:assert/strict'
import { test } from 'node:test'
import { analyze } from '../../src/analysis/facts.js'
import { metrics } from '../../src/analysis/metrics.js'
import { personality } from '../../src/analysis/personality.js'
import { nextBatch } from '../../src/report/batch.js'
import { createReport } from '../../src/report/model.js'
import { profile, type Profile } from '../fixtures/profiles/index.js'

function measure(name: Profile) {
  const { session, sources } = profile(name)
  const facts = analyze(sources, session)
  const report = createReport(facts, session)
  return { report, values: metrics(facts), roles: personality(facts) }
}

test('three fictional examples earn separate primary titles by their distinct behavior', () => {
  const night = measure('night')
  const ranger = measure('ranger')
  const guard = measure('guard')
  assert.equal(night.report.primary.name, '凌晨扛把子')
  assert.equal(ranger.report.primary.name, '仓库分身王')
  assert.equal(guard.report.primary.name, '审码神探')
  assert.ok(night.values.nightDays! >= 60)
  assert.equal(ranger.values.commitRepos, 12)
  assert.equal(guard.values.reviewedPulls, 104)
  assert.ok(guard.report.radar[0]! < guard.report.radar[3]!)
  for (const { report, roles } of [night, ranger, guard]) {
    assert.equal(roles.scores[0].id, report.primary.id)
    assert.ok(report.stories.length >= 5)
    assert.ok(report.stories.some(s => s.quotes.length))
  }
})

test('title captions use measured counts and distinguish merged submissions from review activity', () => {
  const { report } = measure('full')
  const relay = report.hidden.find(role => role.id === 'secret-relay')!
  const keeper = report.hidden.find(role => role.id === 'secret-keeper')!
  assert.equal(report.traits[0], report.primary.description)
  assert.equal(report.facts.merges, 0)
  assert.match(relay.description, /已合并 32 个.*55 个 PR/)
  assert.match(keeper.description, /12 个月.*169 次/)
  assert.doesNotMatch([report.primary, ...report.hidden].map(role => role.description).join(''), /[{}]|undefined/)
})

test('complete profile rebuilds deterministically with two disjoint batches and safe platform links', () => {
  const { report } = measure('full')
  const rotated = nextBatch(report)
  assert.deepEqual(nextBatch(rotated), report)
  assert.deepEqual(measure('full').report, report)
  assert.deepEqual(report.facts.platforms.map(p => p.platform), ['github', 'gitee'])
  assert.equal(report.facts.commits, 1024)
  assert.ok(report.hidden.length >= 2)
  assert.equal(new Set([...report.stories, ...rotated.stories].map(s => s.id)).size, 12)
  for (const batch of [report, rotated]) {
    const quotes = batch.stories.flatMap(s => s.quotes)
    assert.ok(quotes.length)
    for (const quote of quotes) {
      assert.match(quote.url, /^https:\/\/(github|gitee)\.com\/odyssey-fiction\/[a-z-]+\/commit\/[a-f0-9]{40}$/)
    }
  }
})

test('sparse, collaboration-only and heavy records distinguish unknown from zero and resist generic bias', () => {
  const sparse = measure('sparse')
  const collab = measure('collab')
  const heavy = measure('heavy')
  assert.equal(sparse.values.nightRatio, 1)
  assert.equal(sparse.report.primary.id, 'voyager')
  assert.equal(sparse.values.deletions, undefined)
  assert.equal(sparse.report.representative.length, 1)
  assert.deepEqual(sparse.report.hidden, [])
  assert.equal(collab.values.commits, 0)
  assert.equal(collab.values.reviews, undefined)
  assert.equal(collab.values.reviewedPulls, 12)
  assert.equal(collab.report.primary.id, 'gatekeeper')
  assert.match(collab.report.primary.description, /至少 12 个 PR/)
  assert.equal(heavy.values.commits, 4608)
  assert.equal(heavy.report.primary.id, 'gardener')
  assert.equal(heavy.report.representative.length, 6)
  assert.ok(heavy.roles.scores[0].score > heavy.roles.scores.find(s => s.id === 'voyager')!.score)
})

test('task and merge activity can carry a report without inventing commits or authored PRs', () => {
  for (const kind of ['issues', 'merges'] as const) {
    const { session, sources: [source] } = profile('sparse')
    source.commits = []
    source[kind] = Array.from({ length: 7 }, (_, i) => ({
      platform: source.repo.platform, userId: '701', repoId: source.repo.id, number: i + 1,
      at: new Date(Date.UTC(2026, 0, 1 + i)).toISOString(),
    }))
    const facts = analyze([source], session)
    const report = createReport(facts, session)
    assert.equal(report.facts.contributions, 7)
    assert.equal(report.facts.merged, 0)
    assert.equal(metrics(facts).activeMonths, 1)
    assert.ok(report.radar[0]! > 0)
    assert.equal(report.radar[5], null)
    assert.equal(report.representative.length, 2)
    assert.ok(report.stories.some(s => s.id === 'long-streak'))
    const action = report.stories.find(s => s.id === (kind === 'issues' ? 'issue-count' : 'merge-count'))
    assert.ok(action)
    assert.match(action.text, kind === 'issues' ? /7 个任务/ : /7 个 PR/)
    for (const item of [report.primary, ...report.representative]) assert.doesNotMatch(item.description, /提交|默认分支/)
    for (const story of report.stories) assert.doesNotMatch(story.text, /提交了|都有提交|提交日|发起的 PR/)
  }
})

test('one confirmed task or merge sustains a report with an unknown commit list', () => {
  for (const kind of ['issues', 'merges'] as const) {
    const { session, sources: [source] } = profile('sparse')
    source.commits = undefined
    source[kind] = [{
      platform: source.repo.platform, userId: '701', repoId: source.repo.id, number: 1,
      at: '2026-01-01T00:00:00Z',
    }]
    const report = createReport(analyze([source], session), session)
    assert.equal(report.primary.id, 'voyager')
    assert.equal(report.facts.commits, undefined)
    assert.equal(report.facts.streak, undefined)
    assert.deepEqual(report.radar.slice(0, 2), [null, null])
    assert.deepEqual(report.radar.slice(4), [null, null])
    assert.deepEqual(report.representative, [])
    assert.deepEqual(report.stories.map(s => s.id), [kind === 'issues' ? 'issue-count' : 'merge-count'])
  }
})
