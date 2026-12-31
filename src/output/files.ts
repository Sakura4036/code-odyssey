import { randomUUID } from 'node:crypto'
import { linkSync, lstatSync, unlinkSync } from 'node:fs'
import { mkdir, open } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { CliError } from '../cli/args.js'

const suffixes = { html: '.html', json: '.json', png: '-card.png', longPng: '-long.png' }
type Format = keyof typeof suffixes
type Reports = Partial<Record<Format, string>>
type Contents = { html?: string, json?: string, png?: Buffer, longPng?: Buffer }
type Identity = { dev: bigint, ino: bigint }
type File = { path: string, id?: Identity }

function matches(file: File) {
  const info = lstatSync(file.path, { bigint: true, throwIfNoEntry: false })
  return info?.isFile() && info.ino !== 0n && info.dev === file.id?.dev && info.ino === file.id.ino
}

function clean(files: File[]) {
  const kept: string[] = []
  for (const file of files) {
    try {
      if (matches(file)) unlinkSync(file.path)
      else kept.push(file.path)
    } catch {
      kept.push(file.path)
    }
  }
  return kept
}

function failure(path: string, error: unknown, kept: string[]) {
  const code = (error as NodeJS.ErrnoException)?.code
  const reason = code && /^[A-Z0-9_]+$/.test(code) ? code : '文件归属或写入结果无法确认'
  const remaining = kept.length ? ` 已保留或需核查：${kept.join('、')}。` : ''
  return new CliError('output', `无法完成报告输出（${reason}）：${path}。${remaining}`)
}

export async function writeReports(directory: string, year: number, contents: Contents): Promise<Reports> {
  const extensions = (Object.keys(suffixes) as Format[]).filter(ext => contents[ext] !== undefined)
  if (!extensions.length || !Number.isInteger(year) || year < 1000 || year > 9999) {
    throw new CliError('output', '请提供报告内容和有效年份。')
  }
  const dir = resolve(directory)
  const staged: (File & { ext: Format })[] = []
  let path = dir
  try {
    await mkdir(dir, { recursive: true, mode: 0o700 })
    for (const ext of extensions) {
      path = join(dir, `.code-odyssey-${randomUUID()}.${ext}.tmp`)
      const handle = await open(path, 'wx', 0o600)
      const file: File & { ext: Format } = { path, ext }
      staged.push(file)
      try {
        file.id = await handle.stat({ bigint: true })
        await handle.writeFile(contents[ext]!)
        await handle.sync()
      } finally {
        await handle.close()
      }
    }
  } catch (error) {
    throw failure(path, error, clean(staged))
  }

  for (let index = 1; ; index++) {
    const base = join(dir, `code-odyssey-${year}${index === 1 ? '' : '-' + index}`)
    const output: Reports = {}
    const published: File[] = []
    try {
      for (const file of staged) {
        path = base + suffixes[file.ext]
        if (!matches(file)) throw new Error()
        linkSync(file.path, path)
        published.push({ path, id: file.id })
        output[file.ext] = path
      }
      if (!published.every(matches)) throw new Error()
    } catch (error) {
      const kept = clean(published)
      if ((error as NodeJS.ErrnoException).code === 'EEXIST' && !kept.length) continue
      throw failure(path, error, [...kept, ...clean(staged)])
    }
    const remaining = clean(staged)
    if (remaining.length) {
      throw new CliError('output', `报告已写入 ${published.map(file => file.path).join('、')}。请核查临时文件：${remaining.join('、')}。`)
    }
    return output
  }
}
