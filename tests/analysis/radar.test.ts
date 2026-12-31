import assert from 'node:assert/strict'
import { test } from 'node:test'
import { analyze } from '../../src/analysis/facts.js'
import { personality } from '../../src/analysis/personality.js'
import { profile } from '../fixtures/profiles/index.js'

function timed(count: number, spacing: number) {
  const { session, sources: [source] } = profile('sparse')
  const first = source.commits![0]
  source.commits = Array.from({ length: count }, (_, i) => ({
    ...first, sha: i.toString(16).padStart(40, '0'), authoredAt: new Date(Date.UTC(2026, 0, 1 + i * spacing, 3)).toISOString(),
  }))
  return { session, source }
}

function axes(count: number, spacing: number) {
  const { source, session } = timed(count, spacing)
  return personality(analyze([source], session)).radar
}

test('单日突击不抬高活跃和专注，全年规律出现比短期连击更持久', () => {
  const burst = axes(1000, 0)
  const daily = axes(180, 1)
  assert.ok(burst[0]! < 5 && burst[4]! < 5)
  assert.ok(daily[0]! > 70 && daily[4]! > 95)
  assert.ok(axes(52, 7)[1]! > axes(52, 1)[1]!)
  assert.ok(axes(12, 30)[1]! < axes(52, 7)[1]!)
})

test('探索以仓库为主，单一主语言和未知主语言都不扣分，反复参与比路过更有分量', () => {
  const { sources, session } = profile('ranger')
  const varied = personality(analyze(sources, session)).radar[2]!
  const flyby = sources.map((s, i) => ({
    ...s, repo: { ...s.repo, language: 'lang' + i },
    commits: [{ ...s.commits![0], authoredAt: '2026-06-01T01:00:00Z' }], pulls: [], reviews: [], comments: [], issues: [], merges: [],
  }))
  const once = personality(analyze(flyby, session)).radar[2]!
  for (const s of sources) s.repo.language = 'Go'
  const single = personality(analyze(sources, session)).radar[2]!
  for (const s of sources) s.repo.language = undefined
  assert.equal(personality(analyze(sources, session)).radar[2], single)
  assert.ok(single > 80 && varied > single)
  const visits = sources.map(s => ({ ...s, commits: s.commits!.slice(0, 1), pulls: [], reviews: [], comments: [], issues: [], merges: [] }))
  assert.equal(personality(analyze(visits, session)).radar[2], once)
  assert.ok(once < single)
})

test('审查同一 PR 的轮次和行评不会重复加分，单独负责合并也能体现协作', () => {
  const { sources, session } = profile('guard')
  const reviews = sources.map(s => ({ ...s, pulls: [], merges: [], comments: [] }))
  const reviewScore = personality(analyze(reviews, session)).radar[3]!
  assert.ok(reviewScore > 80)
  assert.equal(personality(analyze(reviews.map((s, i) => ({ ...s, comments: sources[i].comments })), session)).radar[3], reviewScore)
  const merges = reviews.map(s => ({ ...s, reviews: [], merges: s.reviews!.map(r => ({ ...r })) }))
  assert.equal(personality(analyze(merges, session)).radar[3], reviewScore)
  const one = reviews.map(s => ({ ...s, reviews: [] }))
  const manyRounds = { ...one[0], reviews: reviews[0].reviews!.map(r => ({ ...r, number: 100 })) }
  assert.ok(personality(analyze([manyRounds], session)).radar[3]! < 5)
})

test('发起与合并同一个 PR 只计一次，另一批 PR 和别仓同号 PR 分开计', () => {
  const { source, session } = timed(1, 1)
  const at = '2026-02-02T05:00:00Z'
  const pulls = Array.from({ length: 40 }, (_, i) => ({
    platform: source.repo.platform, repoId: source.repo.id, number: i + 1, state: 'merged' as const,
    createdAt: at, authorId: '701',
  }))
  const merges = pulls.map(p => ({ platform: p.platform, repoId: p.repoId, number: p.number, userId: '701', at }))
  const self = { ...source, pulls, merges }
  assert.equal(personality(analyze([self], session)).radar[3], 55)
  const other = { ...self, merges: merges.map(m => ({ ...m, number: m.number + 40 })) }
  assert.equal(personality(analyze([other], session)).radar[3], 80)
  const second = { ...source, repo: { ...source.repo, id: '999' }, commits: [], merges: merges.map(m => ({ ...m, repoId: '999' })) }
  assert.equal(personality(analyze([self, second], session)).radar[3], 80)
})

test('专注看同一仓库的份额和提交天数，不让一天的大批量提交挤走长期投入', () => {
  const { source, session } = timed(90, 1)
  const side = timed(91, 0).source
  side.repo.id = '888'
  side.commits!.forEach((c, i) => { c.sha = (i + 1000).toString(16).padStart(40, '0') })
  const result = personality(analyze([source, side], session))
  assert.ok(result.radar[4]! > 60 && result.radar[4]! < axes(90, 1)[4]!)
  assert.match(result.radarDetails[4][0], /90 天/)
  const partial = personality(analyze([source, { ...side, commits: undefined }], session))
  assert.deepEqual(partial.radar.slice(0, 2), [null, null])
  assert.equal(partial.radar[4], null)
  assert.equal(partial.radarDetails[4].length, 0)
})
