import assert from 'node:assert/strict'
import { test } from 'node:test'
import { analyze } from '../../src/analysis/facts.js'
import { selectStories } from '../../src/analysis/stories/index.js'
import { content } from '../../src/content/index.js'
import { nextBatch } from '../../src/report/batch.js'
import { createReport, serializeForScript, version } from '../../src/report/model.js'
import { profile } from '../fixtures/profiles/index.js'

function sample(name: 'full' | 'sparse' | 'collab') {
  const { session, sources } = profile(name)
  return createReport(analyze(sources, session), session)
}

test('public report projects only display fields and uses the chosen persona to select stories', () => {
  const { session, sources } = profile('full')
  const facts = analyze(sources, session)
  const report = createReport(facts, session)
  assert.deepEqual(Object.keys(report).sort(), [
    'version', 'nickname', 'facts', 'rulesVersion', 'stories', 'reserve', 'primary',
    'traits', 'radar', 'radarDetails', 'nightHabit', 'achievements', 'representative', 'hidden', 'decor',
  ].sort())
  assert.equal(report.version, version)
  assert.equal(report.rulesVersion, content.version)
  assert.equal(report.nickname, session.accounts.find(a => a.platform === 'github')!.login)
  assert.deepEqual(report.facts, facts.display)
  const selected = selectStories(facts, session, report.primary.id)
  assert.deepEqual(report.stories, selected.stories)
  assert.deepEqual(report.reserve, selected.reserve)
  assert.deepEqual(report, createReport(analyze([...sources].reverse(), session), session))
  assert.ok(report.representative.every(a => a.unlocked && report.achievements.includes(a)))
  assert.equal(report.radar.length, 6)
  for (const persona of [report.primary, ...report.hidden]) assert.ok(report.decor[persona.quality])
  const raw = JSON.stringify(report)
  assert.doesNotMatch(raw, /"(?:scores|evidence|proofs|gates|shas|score|eligible|confidence|accounts|repoKeys|groupKeys|complete|authoredAt|authorId|userId|failures|cache|rules|variants)":/)
})

test('nextBatch rotates visible stories into reserve without changing selection data', () => {
  const report = sample('full')
  assert.ok(report.stories.length >= 5)
  assert.ok(report.reserve.length)
  const before = JSON.stringify(report)
  const next = nextBatch(report)
  assert.notDeepEqual(next.stories, report.stories)
  assert.equal(JSON.stringify(report), before)
  assert.deepEqual({ ...next, stories: report.stories, reserve: report.reserve }, report)
  assert.deepEqual([...next.stories, ...next.reserve], [...report.reserve, ...report.stories])
  const few = { ...report, reserve: report.reserve.slice(0, 1) }
  const rotated = nextBatch(few)
  assert.equal(rotated.stories.length, few.stories.length)
  assert.equal(rotated.stories[0], few.reserve[0])
  assert.ok(few.stories.includes(rotated.reserve[0]))
  assert.equal(new Set(rotated.stories.map(s => s.id)).size, rotated.stories.length)
})

test('sparse and collaboration profiles distinguish unavailable dimensions from measured zero', () => {
  const sparse = sample('sparse')
  assert.equal(sparse.facts.commits, 1)
  assert.equal(sparse.facts.additions, undefined)
  assert.deepEqual(sparse.stories, [])
  assert.deepEqual(sparse.reserve, [])
  assert.equal(nextBatch(sparse), sparse)
  assert.notEqual(sparse.primary.id, 'night-watch')
  assert.equal(sparse.radar[3], 0)
  assert.deepEqual(sparse.hidden, [])
  const collab = sample('collab')
  assert.equal(collab.facts.commits, 0)
  assert.equal(collab.facts.reviews, undefined)
  assert.equal(collab.facts.reviewedPulls, 12)
  assert.equal(collab.radar[0], 0)
  assert.ok((collab.radar[3] ?? 0) > 0)
  assert.equal(collab.radar[4], null)
  assert.equal(collab.radar[5], null)
})

test('long Chinese titles round-trip safely in script data without exposing bodies or unselected titles', () => {
  const { session, sources } = profile('sparse')
  const base = sources[0].commits![0]
  const title = '修正时区'.repeat(2500) + '</script><script>alert(1)</script>&'
  const source = {
    ...sources[0],
    commits: ['收工', title + '\nPRIVATE_BODY', 'PRIVATE_OTHER'].map((text, i) => ({
      ...base, title: text, sha: String(i + 1).repeat(40),
      authoredAt: ['2026-03-02T22:04:00+08:00', '2026-03-02T22:17:00+08:00', '2026-03-04T12:00:00+08:00'][i],
      url: 'https://github.com/demo/repo/commit/' + String(i + 1).repeat(40),
    })),
  }
  const facts = analyze([source], { ...session, timezone: 'Asia/Shanghai', year: 2026, cutoff: '2026-12-31T00:00:00Z' })
  const report = createReport(facts, session)
  const raw = serializeForScript(report)
  assert.doesNotMatch(raw, /[<>]|PRIVATE_|3333333333333333333333333333333333333333/)
  assert.deepEqual(JSON.parse(raw), JSON.parse(JSON.stringify(report)))
  const story = report.stories.find(entry => entry.id === 'after-hours')
  assert.equal(story?.quotes[1].title, title)
  assert.equal(story?.quotes[1].url, source.commits[1].url)
})
