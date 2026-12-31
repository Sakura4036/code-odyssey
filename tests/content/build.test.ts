import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { stringify } from 'yaml'
import { buildContent } from '../../src/content/build.js'

const story = {
  id: 'after-hours', weight: 1, group: 'closing', min: 1, variants: ['收工后 {count} 次', '又来了 {count} 次', '再提交 {count} 次'],
}
const persona = {
  id: 'day', quip: '早安', name: '晨光', description: '活跃日', gates: [{ metric: 'activeDays', min: 1 }],
  tiers: { epic: [{ metric: 'activeDays', min: 2 }], legendary: [{ metric: 'activeDays', min: 3 }] },
}
const award = {
  id: 'first', kind: 'achievement', name: '起点', description: '第一次', clue: '提交', rarity: 'rare',
  gates: [{ metric: 'commits', min: 1 }],
}

function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'odyssey rules '))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const put = (section: string, ...rows: unknown[]) => {
    mkdirSync(join(dir, section), { recursive: true })
    writeFileSync(join(dir, section, 'sample.yaml'), stringify(rows, { aliasDuplicateObjects: false }))
  }
  writeFileSync(join(dir, 'chapters.yaml'), readFileSync('content/chapters.yaml'))
  writeFileSync(join(dir, 'decor.yaml'), readFileSync('content/decor.yaml'))
  put('stories', story)
  put('personas', persona)
  put('awards', award)
  const output = join(dir, 'rules.json')
  return { dir, put, build: () => buildContent(dir, output), read: () => JSON.parse(readFileSync(output, 'utf8')) }
}

test('validated JSON is deterministic and reflects copy edits on rebuild', t => {
  const { put, build, read } = fixture(t)
  build()
  const original = read()
  build()
  assert.deepEqual(read(), original)
  put('stories', { ...story, variants: ['换句话说 {count} 次', ...story.variants] })
  build()
  assert.equal(read().stories[0].variants[0], '换句话说 {count} 次')
  assert.notEqual(read().version, original.version)
})

test('invalid rules identify the file and key without replacing the previous artifact', t => {
  const { put, build, read } = fixture(t)
  build()
  const original = read()
  for (const [section, row, key] of [
    ['stories', { ...story, weight: '5' }, 'weight'],
    ['stories', { ...story, min: 3, max: 2 }, 'max'],
    ['stories', { ...story, affinity: 'missing' }, 'affinity'],
    ['stories', { ...story, variants: ['{cout}', 'a', 'b'] }, 'variants'],
    ['stories', { ...story, id: 'not-registered' }, 'id'],
    ['personas', { ...persona, gates: [{ metric: 'score', min: 1 }] }, 'metric'],
    ['personas', { ...persona, tiers: { ...persona.tiers, epic: persona.gates } }, 'epic'],
    ['personas', { ...persona, tiers: { ...persona.tiers, legendary: persona.tiers.epic } }, 'legendary'],
    ['personas', { ...persona, tiers: { ...persona.tiers, common: [] } }, 'common'],
    ['personas', { ...persona, description: '{commits}' }, 'description'],
    ['awards', { ...award, kind: 'hidden', rarity: 'hidden', quip: '好', description: '{pulls}' }, 'description'],
    ['awards', { ...award, id: 'day' }, 'id'],
    ['awards', { ...award, rarity: 'unknown' }, 'rarity'],
    ['awards', { ...award, kind: 'hidden' }, 'rarity'],
    ['awards', { ...award, gates: [{ metric: 'commits', min: -1 }] }, 'min'],
  ] as const) {
    put(section, row)
    assert.throws(build, new RegExp(section + '/sample.yaml.*' + key))
    assert.deepEqual(read(), original)
    put(section, { stories: story, personas: persona, awards: award }[section])
  }
})

test('night radar needs a positive legendary ratio', t => {
  const { put, build } = fixture(t)
  put('personas', { ...persona, id: 'night-watch' })
  assert.throws(build, /tiers.legendary.*nightRatio/)
})

test('chapter captions are required before bundling', t => {
  const { dir, build } = fixture(t)
  writeFileSync(join(dir, 'chapters.yaml'), 'calendar:  ')
  assert.throws(build, /chapters.yaml.calendar/)
})

test('card quality configuration must resolve to known decoration tokens', t => {
  const { dir, build, read } = fixture(t)
  build()
  const { decor } = read()
  decor.hidden.decoration = 'missing'
  writeFileSync(join(dir, 'decor.yaml'), stringify(decor))
  assert.throws(build, /decor.yaml.hidden.decoration/)
})

test('thresholds follow the measured ratio, flag and calendar domains in gates and tiers', t => {
  const { put, build, read } = fixture(t)
  const ranges = {
    nightRatio: 1, focusRatio: 1, zeroDeletions: 1, activeMonths: 12, distinctHours: 24,
    activeDays: 366, streak: 366, morningDays: 366, nightDays: 366, weekendDays: 106,
  }
  const gates = Object.entries(ranges).map(([metric, max]) => ({ metric, min: 0, max }))
  put('awards', { ...award, gates: [...gates, { metric: 'commits', min: 1000000 }] })
  put('personas', {
    ...persona, gates: [{ metric: 'nightRatio', min: 0.3 }],
    tiers: { epic: [{ metric: 'nightRatio', min: 0.65 }], legendary: [{ metric: 'nightRatio', min: 1 }] },
  })
  build()
  const original = read()
  for (const [metric, value] of [
    ['nightRatio', 30], ['focusRatio', 1.01], ['zeroDeletions', 0.5], ['commits', 1.5],
    ...Object.entries(ranges).map(([metric, max]) => [metric, max + 1]),
  ]) {
    for (const key of ['min', 'max']) {
      put('personas', { ...persona, gates: [{ metric, [key]: value }] })
      const expected = join('personas', 'sample.yaml') + '[0].gates[0].' + key
      assert.throws(build, (e: Error) => e.message.includes(expected), metric + '.' + key)
      assert.deepEqual(read(), original)
    }
  }
  put('personas', { ...persona, tiers: { ...persona.tiers, epic: [{ metric: 'focusRatio', max: 80 }] } })
  assert.throws(build, /sample\.yaml\[0\]\.tiers\.epic\[0\]\.max/)
  put('personas', persona)
  put('awards', { ...award, gates: [{ metric: 'zeroDeletions', min: -1 }] })
  assert.throws(build, /sample\.yaml\[0\]\.gates\[0\]\.min/)
})

test('story similarity accepts fractional thresholds while calendar and event counts stay integers', t => {
  const { put, build } = fixture(t)
  const similarity = { ...story, id: 'similar-titles', variants: ['甲', '乙', '丙'], min: 0.55, max: 1 }
  put('stories', similarity)
  build()
  for (const row of [{ ...similarity, max: 55 }, { ...story, max: 1.5 }, { ...story, id: 'active-months', max: 13 }]) {
    put('stories', row)
    assert.throws(build, /sample\.yaml\[0\]\.max/)
  }
})
