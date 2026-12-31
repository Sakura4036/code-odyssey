import { link, lstat, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { analyze } from '../src/analysis/facts.js'
import { renderHtml } from '../src/report/bundle.js'
import { createReport, type Report } from '../src/report/model.js'
import { profile } from '../tests/fixtures/profiles/index.js'

const directory = resolve(process.argv[2] ?? 'examples')
const managed = directory === fileURLToPath(new URL('../examples', import.meta.url))

function matchesExample(html: string, report: Report) {
  const embedded = html.match(/<script type="application\/json" id="report-data">([^<]+)<\/script>/)
  if (!embedded) return false
  try {
    const previous: Report = JSON.parse(embedded[1])
    const repositories = previous.facts.repositories.map(repo => repo.name)
    return previous.nickname === report.nickname && repositories.length === report.facts.repositories.length &&
      report.facts.repositories.every(repo => repositories.includes(repo.name))
  } catch {
    return false
  }
}

await mkdir(directory, { recursive: true })
if (!(await lstat(directory)).isDirectory()) throw new Error('示例目录不能是符号链接。')
const staging = await mkdtemp(join(directory, '.odyssey-'))
try {
  const pending = []
  for (const name of ['night', 'ranger', 'guard'] as const) {
    const { sources, session } = profile(name)
    const report = createReport(analyze(sources, session), session)
    const file = name + '.html'
    const target = join(directory, file)
    const temp = join(staging, file)
    const html = await renderHtml(report)
    const existing = await lstat(target).catch(error => {
      if (error.code !== 'ENOENT') throw error
    })
    if (existing) {
      const original = existing.isFile() ? await readFile(target, 'utf8') : ''
      if (html === original) continue
      if (!managed || !matchesExample(original, report)) throw new Error('已有同名文件，未覆盖：' + target)
    }
    await writeFile(temp, html)
    pending.push({ temp, target, existing, title: report.primary.name })
  }
  for (const { temp, target, existing, title } of pending) {
    if (existing) await rename(temp, target)
    else await link(temp, target)
    console.log(title, target)
  }
} finally {
  await rm(staging, { recursive: true, force: true })
}
