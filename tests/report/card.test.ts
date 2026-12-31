import assert from 'node:assert/strict'
import { test } from 'node:test'
import { analyze } from '../../src/analysis/facts.js'
import { createReport } from '../../src/report/model.js'
import { cardInput } from '../../src/web/card/projection.js'
import { getUnlocks } from '../../src/web/summit/unlock.js'
import { profile } from '../fixtures/profiles/index.js'

for (const name of ['full', 'collab', 'sparse'] as const) {
  test('card projection only discloses earned summary data · ' + name, () => {
    const { sources, session } = profile(name)
    const report = createReport(analyze(sources, session), session)
    const state = getUnlocks(report)
    state.selected = report.hidden[0]?.id ?? 'not-earned'
    const card = cardInput(report, '', 'night', 'portrait')
    assert.deepEqual(card.title, report.primary)
    assert.equal(card.nickname, '')
    assert.deepEqual(card.radar, report.radar)
    assert.equal(card.medals.length, Math.min(3, report.representative.length))
    assert.ok(card.medals.every(item => item.unlocked))
    assert.ok(card.stats.every(item => Number.isFinite(item.value)))
    assert.doesNotMatch(JSON.stringify(card), /odyssey-fiction|https:|"quotes"|"evidence"|"stories"|"repositories"/)
    assert.equal(card.stats[0].label, '贡献度')
    assert.equal(card.stats[0].value, report.facts.contributions)
    assert.equal(card.stats[1].label, '提交')
    if (name === 'collab') {
      assert.deepEqual(card.stats.map(row => row.value), [0, 0, 12, 12])
      assert.ok(card.radar.includes(null))
    }
    for (const [i, title] of report.hidden.entries()) {
      state.revealed = i + 1
      state.selected = title.id
      const next = cardInput(report, '海风', 'dawn', 'wide')
      assert.deepEqual(next.title, title)
      assert.deepEqual(next.decor, report.decor.hidden)
      assert.deepEqual(next.stats, card.stats)
      assert.deepEqual(next.medals, card.medals)
    }
  })
}
