import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { parse } from 'yaml'
import { validateChapters, validateDecor, validateRule } from './validate.js'

function read(file: string): unknown {
  try {
    return parse(readFileSync(file, 'utf8'), { maxAliasCount: 0 })
  } catch (error) {
    throw new Error(file + ' ' + String(error))
  }
}

export function buildContent(root: string, output: string) {
  const decorFile = join(root, 'decor.yaml')
  const decor = read(decorFile)
  validateDecor(decor, decorFile)
  const chapterFile = join(root, 'chapters.yaml')
  const chapters = read(chapterFile)
  validateChapters(chapters, chapterFile)
  const ids = new Map<string, string>()
  const data = { decor, chapters, stories: [] as unknown[], personas: [] as unknown[], awards: [] as unknown[] }
  for (const section of ['personas', 'awards', 'stories'] as const) {
    const dir = join(root, section)
    for (const name of readdirSync(dir).filter(name => /\.ya?ml$/.test(name)).sort()) {
      const file = join(dir, name)
      const rows = read(file)
      if (!Array.isArray(rows) || !rows.length) throw new Error(file + ' 需要非空数组')
      for (const [index, row] of rows.entries()) {
        validateRule(section, row, file + '[' + index + ']', ids)
        data[section].push(row)
      }
    }
    if (!data[section].length) throw new Error(dir + ' 缺少配置')
  }
  const version = createHash('sha256').update(JSON.stringify(data)).digest('hex').slice(0, 16)
  mkdirSync(dirname(output), { recursive: true })
  const temp = output + '.' + randomUUID()
  writeFileSync(temp, JSON.stringify({ version, ...data }))
  renameSync(temp, output)
}
