import { metricKeys } from './metric-keys.js'
import { storyKeys } from './story-keys.js'
import { chapterKeys, rarities, type Condition } from './types.js'

function invalid(path: string, reason: string): never {
  throw new Error(path + ' ' + reason)
}

function fields(value: unknown, path: string, keys: string[]) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid(path, '需要对象')
  for (const key of Object.keys(value)) {
    if (!keys.includes(key)) invalid(path + '.' + key, '未知字段')
  }
  return value as Record<string, unknown>
}

function text(value: unknown, path: string) {
  if (typeof value !== 'string' || !value.trim()) invalid(path, '需要非空文本')
  return value
}

function choice(value: unknown, path: string, allowed: readonly string[]) {
  if (typeof value !== 'string' || !allowed.includes(value)) invalid(path, '未定义的值 ' + value)
}

const ratios = new Set(['nightRatio', 'focusRatio', 'similar-titles'])
const ceilings = new Map<string, number>([
  ['zeroDeletions', 1], ['activeMonths', 12], ['distinctHours', 24],
  ['activeDays', 366], ['streak', 366], ['morningDays', 366], ['nightDays', 366], ['weekendDays', 106],
  ['active-months', 12], ['long-streak', 366], ['quick-pair', 1440], ['two-platforms', 2],
])

function bounds(row: Record<string, unknown>, path: string, metric: string) {
  const ratio = ratios.has(metric)
  const ceiling = ratio ? 1 : ceilings.get(metric)
  for (const key of ['min', 'max']) {
    const n = row[key]
    if (n === undefined) continue
    if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) invalid(path + '.' + key, metric + ' 需要非负数')
    if (!ratio && !Number.isSafeInteger(n)) invalid(path + '.' + key, metric + ' 需要整数')
    if (ceiling !== undefined && n > ceiling) invalid(path + '.' + key, metric + ' 不能超过 ' + ceiling)
  }
  if (Number(row.min) > Number(row.max)) invalid(path + '.max', '小于 min')
}

function conditions(value: unknown, path: string) {
  if (!Array.isArray(value) || !value.length) invalid(path, '条件不能为空')
  const gates = new Map<string, Condition>()
  for (const [index, gate] of value.entries()) {
    const key = path + '[' + index + ']'
    const row = fields(gate, key, ['metric', 'min', 'max'])
    const metric = text(row.metric, key + '.metric')
    choice(metric, key + '.metric', metricKeys)
    if (gates.has(metric)) invalid(key + '.metric', '重复条件')
    if (row.min === undefined && row.max === undefined) invalid(key, '缺少 min 或 max')
    bounds(row, key, metric)
    gates.set(metric, gate)
  }
  return gates
}

function stricter(low: Map<string, Condition>, high: Map<string, Condition>, path: string) {
  let changed = false
  if (low.size !== high.size) invalid(path, '升级指标不一致')
  for (const [metric, a] of low) {
    const b = high.get(metric)
    if (!b) invalid(path, '缺少 ' + metric)
    const min = b.min ?? 0
    const max = b.max ?? Infinity
    if (min < (a.min ?? 0) || max > (a.max ?? Infinity)) invalid(path, '升级条件放宽了 ' + metric)
    if (min > (a.min ?? 0) || max < (a.max ?? Infinity)) changed = true
  }
  if (!changed) invalid(path, '升级条件没有变化')
}

export function validateChapters(value: unknown, path: string) {
  const rows = fields(value, path, [...chapterKeys])
  for (const key of chapterKeys) text(rows[key], path + '.' + key)
}

export function validateDecor(value: unknown, path: string) {
  const qualities = ['rare', 'epic', 'legendary', 'hidden']
  const rows = fields(value, path, qualities)
  for (const quality of qualities) {
    const key = path + '.' + quality
    const row = fields(rows[quality], key, ['border', 'trim', 'decoration'])
    choice(row.border, key + '.border', ['single', 'double', 'prism'])
    choice(row.trim, key + '.trim', ['silver', 'violet', 'gold', 'aurora'])
    choice(row.decoration, key + '.decoration', ['star', 'crystal', 'crown', 'comet'])
  }
}

function template(value: unknown, path: string, allowed: readonly string[]) {
  const literal = text(value, path).replace(/\{([a-zA-Z][a-zA-Z0-9_]*)\}/g, (_, name) => {
    choice(name, path, allowed)
    return ''
  })
  if (/[{}]/.test(literal)) invalid(path, '占位符格式有误')
}

function story(value: unknown, path: string, ids: Map<string, string>) {
  const row = fields(value, path, ['id', 'group', 'weight', 'variants', 'min', 'max', 'tone', 'affinity'])
  const id = text(row.id, path + '.id')
  choice(id, path + '.id', Object.keys(storyKeys))
  const allowed: readonly string[] = storyKeys[id as keyof typeof storyKeys]
  text(row.group, path + '.group')
  if (typeof row.weight !== 'number' || !Number.isFinite(row.weight) || row.weight <= 0) invalid(path + '.weight', '需要正数')
  bounds(row, path, id)
  if (row.tone !== undefined) text(row.tone, path + '.tone')
  if (row.affinity !== undefined && ids.get(text(row.affinity, path + '.affinity')) !== 'personas') {
    invalid(path + '.affinity', '未知人格')
  }
  if (!Array.isArray(row.variants) || row.variants.length < 3 || row.variants.length > 8 || new Set(row.variants).size !== row.variants.length) {
    invalid(path + '.variants', '需要三至八条不同文案')
  }
  for (const [i, value] of row.variants.entries()) {
    template(value, path + '.variants[' + i + ']', allowed)
  }
  return id
}

export function validateRule(section: string, value: unknown, path: string, ids: Map<string, string>) {
  let id: string
  if (section === 'stories') id = story(value, path, ids)
  else {
    const persona = section === 'personas'
    const extra = persona ? ['tiers'] : ['kind', 'rarity', 'clue']
    const row = fields(value, path, ['id', 'name', 'description', 'gates', 'quip', ...extra])
    id = text(row.id, path + '.id')
    text(row.name, path + '.name')
    const gates = conditions(row.gates, path + '.gates')
    if (persona || row.kind === 'hidden') template(row.description, path + '.description', [...gates.keys()])
    else text(row.description, path + '.description')
    if (persona) {
      const tiers = fields(row.tiers, path + '.tiers', ['epic', 'legendary'])
      const epic = conditions(tiers.epic, path + '.tiers.epic')
      const legendary = conditions(tiers.legendary, path + '.tiers.legendary')
      if (id === 'night-watch' && !legendary.get('nightRatio')?.min) {
        invalid(path + '.tiers.legendary', '夜行评分需要大于零的 nightRatio 下限')
      }
      stricter(epic, legendary, path + '.tiers.legendary')
      const baseline = new Map<string, Condition>()
      for (const [key, threshold] of epic) baseline.set(key, gates.get(key) ?? { metric: threshold.metric })
      stricter(baseline, epic, path + '.tiers.epic')
    } else {
      choice(row.kind, path + '.kind', ['hidden', 'achievement'])
      choice(row.rarity, path + '.rarity', row.kind === 'hidden' ? ['hidden'] : rarities)
      text(row.clue, path + '.clue')
    }
    if (persona || row.kind === 'hidden' || row.quip !== undefined) text(row.quip, path + '.quip')
  }
  if (!/^[a-z][a-z0-9-]*$/.test(id) || ids.has(id)) invalid(path + '.id', '重复或无效的 ID ' + id)
  ids.set(id, section)
}
