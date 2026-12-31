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

test('card quality configuration must resolve to known decoration tokens', t => {
  const { dir, build, read } = fixture(t)
  build()
  const { decor } = read()
  decor.hidden.decoration = 'missing'
  writeFileSync(join(dir, 'decor.yaml'), stringify(decor))
  assert.throws(build, /decor.yaml.hidden.decoration/)
})
