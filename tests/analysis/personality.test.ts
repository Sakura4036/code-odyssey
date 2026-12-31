import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Session } from '../../src/cli/session.js'
import type { Source } from '../../src/collect/run.js'
import { content } from '../../src/content/index.js'
import { analyze } from '../../src/analysis/facts.js'
import { meets, metrics } from '../../src/analysis/metrics.js'
import { personality } from '../../src/analysis/personality.js'

const session: Session = {
  mode: 'generate', platforms: ['github'], timezone: 'UTC', cutoff: '2027-01-01T01:00:00Z', year: 2026,
  accounts: [{ id: '1', platform: 'github', login: 'sprout' }],
  repos: [], orgs: [], exclude: [], refresh: false, noOpen: true, exportJson: false, output: '.',
}

function source(count: number, hour = 2, id = '1'): Source {
  return {
    repo: { id, platform: 'github', fullName: 'team/repo' + id, defaultBranch: 'main' },
    commits: Array.from({ length: count }, (_, i) => ({
      sha: (i + 1).toString(16).padStart(40, '0'), authorId: '1', parentCount: 0,
      authoredAt: new Date(Date.UTC(2026, 0, i + 1, hour)).toISOString(),
      title: 'a change', url: 'https://example.invalid/',
    })),
    issues: [], merges: [], pulls: [], reviews: [], comments: [],
  }
}

test('one midnight observation cannot establish a habit, repeated nights can', () => {
  assert.equal(content.personas.length, 20)
  const single = personality(analyze([source(1)], session))
  const many = personality(analyze([source(40)], session))
  assert.equal(single.primary.id, 'voyager')
  assert.equal(single.traits.length, 1)
  assert.equal(many.primary.name, '凌晨扛把子')
  assert.match(many.primary.description, /40 个凌晨.*100%/)
  assert.ok(many.traits.length >= 3 && many.traits.length <= 5)
  assert.ok(many.scores.every(s => s.score >= 0 && s.score <= 100))
  assert.ok(many.radar[5]! > single.radar[5]!)
  assert.equal(many.radar.length, 6)
})

test('夜行同时按凌晨天数与占比定级，达到两项门槛才升传说', () => {
  function run(nights: number, total: number, days = nights) {
    const repo = source(total, 12)
    repo.commits!.forEach((c, i) => {
      c.authoredAt = new Date(Date.UTC(2026, 0, i % days + 1, i < nights ? 4 : 5)).toISOString()
    })
    return personality(analyze([repo], session))
  }
  assert.equal(run(8, 160).nightHabit?.quality, 'rare')
  assert.equal(run(24, 240).nightHabit?.quality, 'epic')
  const threshold = run(60, 300)
  assert.equal(threshold.nightHabit?.quality, 'legendary')
  assert.equal(threshold.radar[5], 95)
  assert.equal(run(60, 301).nightHabit?.quality, 'epic')
  assert.equal(run(60, 300, 59).nightHabit?.quality, 'epic')
  const burst = run(300, 300, 1)
  assert.equal(burst.nightHabit?.quality, undefined)
  assert.equal(burst.radar[5], 5)
  assert.equal(run(200, 800).radar[5], 100)
  assert.ok(run(60, 600).radar[5]! < threshold.radar[5]!)
  const partial = personality(analyze([source(60), { ...source(0, 2, '2'), commits: undefined }], session))
  assert.equal(partial.radar[5], null)
  assert.equal(partial.nightHabit, undefined)
  assert.equal(personality(analyze([source(60, 5)], session)).radar[5], 0)
})

test('same primary upgrades by absolute gates only, not by score', () => {
  const result = (days: number) => personality(analyze([source(days)], session))
  assert.equal(result(7).scores.find(row => row.id === 'night-watch')?.eligible, false)
  assert.equal(result(8).scores.find(row => row.id === 'night-watch')?.eligible, true)
  for (const [days, tier] of [[8, 'rare'], [23, 'rare'], [24, 'epic'], [59, 'epic'], [60, 'legendary']] as const) {
    assert.equal(result(days).primary.id, 'night-watch')
    assert.equal(result(days).primary.quality, tier)
  }
  assert.notEqual(result(8).scores[0].score, result(23).scores[0].score)
  const gardener = content.personas.filter(rule => rule.id === 'gardener')
  for (const [days, tier] of [[89, 'rare'], [90, 'epic'], [179, 'epic'], [180, 'legendary']] as const) {
    assert.equal(personality(analyze([source(days, 13)], session), gardener).primary.quality, tier)
  }
})

test('pure collaboration can be selected by PR or line review; unavailable signals are omitted', () => {
  const base = source(0)
  const events = Array.from({ length: 10 }, (_, i) => ({
    id: String(i + 1), number: i + 2, platform: base.repo.platform, repoId: base.repo.id, userId: '1',
    at: '2026-01-01T00:00:00Z', kind: 'comment' as const,
  }))
  const sample = { ...base, reviews: undefined, comments: [...events, ...events] }
  const unknown = personality(analyze([sample], session))
  const verified = personality(analyze([{ ...sample, reviews: [] }], session))
  assert.equal(unknown.primary.name, '审码神探')
  assert.equal(unknown.radar[0], 0)
  assert.equal(unknown.radar[5], null)
  assert.equal(unknown.radar[3], verified.radar[3])
  assert.ok(verified.radar[3]! > 0)
  assert.equal(unknown.scores[0].evidence[0].value, 10)
  const pull = { ...events[0], authorId: '1', createdAt: events[0].at, state: 'open' as const }
  const proposed = personality(analyze([{ ...base, pulls: [pull], commits: undefined }], session))
  assert.equal(proposed.primary.id, 'messenger')
  assert.equal(proposed.radar[0], null)
  assert.equal(proposed.traits.length, 2)
  assert.ok(proposed.scores.find(item => item.id === 'voyager')?.eligible)
  const inaccessible = personality(analyze([{ ...source(1), pulls: undefined, reviews: undefined, comments: undefined }], session))
  assert.equal(inaccessible.radar[3], null)
})

test('grouped mirror and fork contributions have stable exploration, declining a group changes only scoped measures', () => {
  const primary = source(12, 14)
  const fork = source(12, 14, '2')
  fork.repo.parentId = '1'
  const mirror: Source = { ...source(12, 14, '3'), repo: { ...primary.repo, platform: 'gitee', id: '3' } }
  const dual: Session = { ...session, platforms: ['github', 'gitee'], accounts: [...session.accounts, { ...session.accounts[0], platform: 'gitee' }] }
  const single = analyze([primary], dual)
  const combined = analyze([primary, fork, mirror], dual, [['github:1', 'github:2', 'gitee:3']])
  const separate = analyze([primary, fork, mirror], dual)
  assert.deepEqual(personality(single), personality(combined))
  assert.equal(metrics(combined).maxDailyRepos, 1)
  assert.equal(metrics(separate).maxDailyRepos, 3)
  assert.equal(metrics(separate).commits, 12)
  assert.ok(personality(separate).radar[2]! > personality(combined).radar[2]!)
})

test('repeated daytime activity across distinct projects can select the ranger', () => {
  const sources = Array.from({ length: 6 }, (_, i) => {
    const repo = source(5, 14, String(i + 1))
    repo.commits?.forEach((c, j) => { c.sha = (i * 5 + j).toString(16).padStart(40, '0') })
    return repo
  })
  const result = personality(analyze(sources, session))
  assert.equal(result.primary.name, '仓库分身王')
  assert.equal(result.primary.quality, 'epic')
})

test('missing evidence cannot satisfy zero or upgrade gates, explicit zero is known', () => {
  const unknown = source(2)
  assert.equal(meets(metrics(analyze([unknown], session)), [{ metric: 'deletions', max: 0 }]), false)
  unknown.commits![0].stats = { additions: 4, deletions: 0 }
  assert.equal(metrics(analyze([unknown], session)).zeroDeletions, undefined)
  unknown.commits![1].stats = { additions: 0, deletions: 0 }
  assert.equal(metrics(analyze([unknown], session)).zeroDeletions, 1)
  const base = content.personas.find(p => p.id === 'voyager')!
  const result = personality(analyze([source(15)], session), [{ ...base, tiers: {
    epic: [{ metric: 'deletions', max: 1 }], legendary: [{ metric: 'deletions', max: 0 }],
  } }])
  assert.equal(result.primary.quality, 'rare')
})

test('stable ID breaks ties independently of input order', () => {
  const base = content.personas.find(p => p.id === 'gardener')!
  const rules = [{ ...base, id: 'zulu' }, { ...base, id: 'alpha' }]
  const facts = analyze([source(16)], session)
  const result = personality(facts, rules)
  assert.equal(result.primary.id, 'alpha')
  assert.deepEqual(personality(facts, rules.toReversed()), result)
})

test('raw commit volume alone does not displace a sustained night habit', () => {
  const sample = source(1000)
  sample.commits?.forEach((c, i) => { c.authoredAt = new Date(Date.UTC(2026, 0, i % 100 + 1, 2)).toISOString() })
  const distinct = Array.from({ length: 4 }, (_, i) => ({
    ...source(0, 2, String(i + 1)), commits: sample.commits?.slice(250 * i, 250 * (i + 1)),
  }))
  for (const sources of [[sample], distinct]) {
    const result = personality(analyze(sources, session))
    assert.equal(result.primary.id, 'night-watch')
    assert.ok(result.scores.find(s => s.id === 'voyager')!.score < 50)
  }
})
