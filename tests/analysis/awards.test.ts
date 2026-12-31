import assert from 'node:assert/strict'
import { test } from 'node:test'
import { analyze } from '../../src/analysis/facts.js'
import { awards, evaluateAwards, selectRepresentative } from '../../src/analysis/awards.js'
import { cardInput } from '../../src/web/card/projection.js'
import { createReport } from '../../src/report/model.js'
import { content } from '../../src/content/index.js'
import { profile } from '../fixtures/profiles/index.js'
import { displayMetrics, metrics } from '../../src/analysis/metrics.js'
import { personality } from '../../src/analysis/personality.js'
import type { Session } from '../../src/cli/session.js'
import type { Source } from '../../src/collect/run.js'

const session: Session = {
  mode: 'generate', year: 2026, timezone: 'UTC', cutoff: '2027-01-01T00:00:00Z',
  platforms: ['github'], accounts: [{ platform: 'github', id: '1', login: 'leaf' }],
  repos: [], orgs: [], exclude: [], noOpen: true, exportJson: false, refresh: false, output: '.',
}

function source(days: number, id = '1'): Source {
  return {
    repo: { platform: 'github', id, fullName: 'team/r' + id, defaultBranch: 'main' },
    issues: [], merges: [], pulls: [], reviews: [], comments: [],
    commits: Array.from({ length: days }, (_, i) => ({
      sha: (i + 1).toString(16).padStart(40, '0'), authorId: '1', parentCount: 0,
      authoredAt: new Date(Date.UTC(2026, 0, i + 1, 1)).toISOString(),
      title: 'fix: private', url: 'https://example.invalid/private', stats: { additions: 8, deletions: 0 },
    })),
  }
}

test('sparse facts reveal no hidden rewards and show only earned representatives', () => {
  const result = awards(analyze([source(1)], session))
  assert.equal(result.achievements.length, 56)
  assert.equal(new Set(result.achievements.map(a => a.id)).size, 56)
  assert.equal(new Set(result.achievements.map(a => a.rarity)).size, 5)
  assert.deepEqual(result.hidden, [])
  assert.ok(result.representative.length > 0 && result.representative.length < 3)
  for (const badge of result.achievements.filter(a => a.rarity === 'hidden')) {
    assert.equal(badge.name, '???')
    assert.equal(badge.description, '')
    assert.equal(badge.quip, undefined)
    assert.equal(badge.unlocked, false)
  }
  assert.doesNotMatch(JSON.stringify(result.achievements), /private|metric|gates/)
})

test('zero deletions requires complete stats, while confirmed lower bounds survive missing detail', () => {
  const input = source(15)
  const result = awards(analyze([input], session))
  assert.ok(result.achievements.some(a => a.unlocked && a.name === '只添不减'))
  delete input.commits![0].stats
  const partial = awards(analyze([input], session))
  assert.ok(partial.achievements.some(a => a.unlocked && a.name === '百行起步'))
  assert.equal(partial.proofs['badge-34'], undefined)
  assert.ok(!JSON.stringify(partial).includes('只添不减'))
})

test('independent hidden thresholds and representative order are stable across replays', () => {
  assert.deepEqual(awards(analyze([source(30)], session)).hidden, [])
  const one = awards(analyze([source(31)], session))
  assert.deepEqual(one.hidden.map(persona => persona.id), ['month-streak'])
  const facts = analyze([source(40)], session)
  const result = awards(facts)
  assert.deepEqual(result, awards(facts))
  assert.deepEqual(result.hidden.map(persona => persona.id), ['month-streak', 'secret-night-atlas'])
  assert.equal(result.proofs['secret-night-atlas'].find(p => p.metric === 'nightDays')?.value, 40)
  assert.equal(result.representative.length, 6)
  assert.ok(result.representative.every(a => a.unlocked))
  assert.equal(new Set(result.representative.map(a => a.id)).size, 6)
})

test('verified line comments alone can unlock a collaboration title, duplicated events never accumulate', () => {
  const input = source(0)
  input.reviews = undefined
  input.comments = Array.from({ length: 80 }, (_, i) => ({
    platform: 'github', userId: '1', repoId: '1', number: i % 30 + 1,
    at: '2026-01-02T00:00:00Z', id: String(i + 1), kind: 'comment',
  }))
  input.comments.push(...input.comments)
  const result = awards(analyze([input], session))
  assert.deepEqual(result.hidden.map(p => p.id), ['secret-reader'])
  assert.match(result.hidden[0].description, /至少 30 个 PR.*写了 80 条/)
  assert.deepEqual(result.proofs['secret-reader'].map(p => p.value), [30, 80])
  assert.ok(!result.achievements.some(a => a.unlocked && a.name === '百次审查'))
  assert.ok(!result.achievements.some(a => a.unlocked && a.id === 'first-commit'))
})

test('repository rewards count accepted groups while SHA-based awards remain global', () => {
  const repositories = [source(5), source(5, '2'), source(5, '3')]
  const split = awards(analyze(repositories, session))
  const grouped = awards(analyze(repositories, session, [['github:1', 'github:2', 'github:3']]))
  for (const name of ['双仓出道', '一日三仓']) {
    assert.ok(split.achievements.some(a => a.name === name && a.unlocked))
    assert.ok(!grouped.achievements.some(a => a.name === name && a.unlocked))
  }
  assert.equal(grouped.proofs['first-commit'][0].value, 5)
  assert.equal(split.proofs['first-commit'][0].value, 5)
})

test('D2 language attribution can shrink after a missing repository is recovered', () => {
  const inputs = ['TypeScript', 'Python', 'Rust', 'Python'].map((language, i) => {
    const input = source(1, String(i + 1))
    input.repo.language = language
    input.commits![0].sha = 'abca'[i].repeat(40)
    return input
  })
  inputs[3].pulls = [{
    platform: 'github', repoId: '4', authorId: '1', number: 1, state: 'open', createdAt: '2026-01-01T12:00:00Z',
  }]
  const check = (last: Source, expected: number | undefined, eligible: boolean) => {
    const facts = analyze([...inputs.slice(0, 3), last], session)
    assert.equal(metrics(facts).languages, expected)
    assert.equal(awards(facts).achievements.find(a => a.id === 'badge-20')?.unlocked, eligible)
    assert.equal(personality(facts).scores.find(p => p.id === 'polyglot')?.eligible, eligible)
    assert.equal(facts.display.pulls, 1)
  }
  check({ ...inputs[3], commits: [] }, 3, true)
  check({ ...inputs[3], commits: undefined }, undefined, false)
  check(inputs[3], 2, false)
})

test('fresh epic metrics lead repeated epic metrics on summit and card, ahead of rare medals', () => {
  const input = source(1)
  const commit = input.commits![0]
  input.commits = Array.from({ length: 1024 }, (_, i) => ({ ...commit, sha: (i + 1).toString(16).padStart(40, '0') }))
  const report = createReport(analyze([input], session), session)
  const top = report.representative.slice(0, 3)
  assert.deepEqual(top.map(a => a.id), ['badge-34', 'badge-35', 'flagship'])
  assert.deepEqual(report.representative.slice(3, 5).map(a => a.id), ['high-tide', 'badge-04'])
  assert.deepEqual(cardInput(report, '', 'night', 'portrait').medals, top)
})

test('reselecting existing achievements preserves rarity first and prefers fresh metrics within a tier', () => {
  const earned = ['badge-35', 'badge-07', 'badge-04', 'badge-10', 'badge-03', 'badge-05']
  const badges = awards(analyze([source(1)], session)).achievements.map(a => ({ ...a, unlocked: earned.includes(a.id) }))
  const original = structuredClone(badges)
  const selected = selectRepresentative(badges)
  assert.deepEqual(selected.map(a => a.id), ['badge-35', 'badge-07', 'badge-10', 'badge-04', 'badge-03', 'badge-05'])
  assert.deepEqual(selected.map(a => a.rarity), ['hidden', 'legendary', 'epic', 'epic', 'rare', 'common'])
  assert.deepEqual(selectRepresentative(badges.toReversed()), selected)
  assert.deepEqual(badges, original)
})

test('high tiers reward independent kinds of work and never infer missing calendar events', () => {
  const input = source(30)
  const action = { platform: 'github' as const, userId: '1', repoId: '1', at: '2026-01-01T01:00:00Z' }
  input.issues = Array.from({ length: 49 }, (_, i) => ({ ...action, number: i + 1 }))
  input.merges = Array.from({ length: 100 }, (_, i) => ({ ...action, number: i + 1 }))
  input.pulls = input.merges.map(({ number }) => ({ ...action, number: Number(number), createdAt: action.at, authorId: '1', state: 'open' }))
  const check = () => awards(analyze([input], session))
  const { achievements, proofs } = check()
  assert.equal(achievements.filter(a => a.rarity === 'legendary').length, 12)
  assert.equal(achievements.filter(a => a.rarity === 'epic').length, 16)
  assert.deepEqual(proofs['four-winds'].map(p => p.value), [49, 30, 100, 100])
  assert.equal(proofs['harbor-master'][0].value, 100)
  assert.equal(proofs['high-tide'][0].value, 250)
  assert.equal(proofs['dispatch'], undefined)
  input.issues.push({ ...action, number: 50 })
  assert.equal(check().proofs.dispatch[0].value, 50)
  input.issues = undefined
  assert.equal(check().proofs['high-tide'], undefined)
  assert.equal(check().proofs['four-winds'], undefined)
  assert.equal(check().proofs['harbor-master'][0].value, 100)
})

test('a yearly monthly floor requires all twelve months, and mirrors cannot create a second contribution', () => {
  const input = source(1)
  const first = input.commits![0]
  input.commits = Array.from({ length: 1200 }, (_, i) => ({
    ...first, sha: (i + 1).toString(16).padStart(40, '0'),
    authoredAt: new Date(Date.UTC(2026, Math.floor(i / 100), 2)).toISOString(),
  }))
  const mirror = { ...input, repo: { ...input.repo, id: '2' } }
  const check = () => awards(analyze([input, mirror], session)).proofs['lunar-cycle']
  assert.equal(check()[0].value, 100)
  input.commits.pop()
  assert.equal(check(), undefined)
  input.commits.splice(1100)
  assert.equal(check(), undefined)
})

test('new awards reproduce from complete display facts without retaining any private events', () => {
  const voyages = content.awards.filter(rule => rule.kind === 'achievement' &&
    rule.id !== 'first-commit' && !rule.id.startsWith('badge-'))
  assert.equal(voyages.length, 20)
  for (const name of ['sparse', 'guard', 'night', 'ranger', 'full', 'heavy'] as const) {
    const { sources, session } = profile(name)
    const facts = analyze(sources, session)
    const snapshot = JSON.parse(JSON.stringify(facts.display))
    const fromDisplay = evaluateAwards(displayMetrics(snapshot), voyages)
    assert.deepEqual(fromDisplay, evaluateAwards(metrics(facts), voyages))
  }
})
