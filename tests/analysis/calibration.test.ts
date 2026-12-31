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
  assert.equal(night.report.primary.name, '暗夜守望者')
  assert.equal(ranger.report.primary.name, '全栈游侠')
  assert.equal(guard.report.primary.name, '合并守门人')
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
  assert.equal(heavy.values.commits, 4608)
  assert.equal(heavy.report.primary.id, 'gardener')
  assert.equal(heavy.report.representative.length, 6)
  assert.ok(heavy.roles.scores[0].score > heavy.roles.scores.find(s => s.id === 'voyager')!.score)
})
