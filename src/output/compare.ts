import { constants } from 'node:fs'
import { lstat, open } from 'node:fs/promises'
import type { Report } from '../report/model.js'

export async function comparePrevious(path: string, report: Report) {
  const match = path.match(/-(\d+)\.html$/)
  if (!match || !path.endsWith(`-${report.facts.year}${match[0]}`)) return
  const n = Number(match[1]) - 1
  const previous = path.slice(0, -match[0].length) + (n > 1 ? '-' + n : '') + '.html'
  try {
    const entry = await lstat(previous)
    if (!entry.isFile() || entry.size > 48 * 1024 * 1024 || entry.nlink !== 1) return
    const file = await open(previous, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
    try {
      const current = await file.stat()
      if (current.ino !== entry.ino || current.dev !== entry.dev || current.size !== entry.size) return
      const data = (await file.readFile('utf8')).match(/<script type="application\/json" id="report-data">([^<]+)<\/script>/)
      if (!data) return
      const old = JSON.parse(data[1]) as Report
      const a = old.facts, b = report.facts
      const platforms = (facts: Report['facts']) => facts.platforms.map(p => p.platform).sort().join(',')
      if (old.nickname !== report.nickname || a.year !== b.year || a.timezone !== b.timezone ||
        platforms(a) !== platforms(b) || !a.days.length || !b.days.length) return
      const keys = ['contributions', 'commits', 'issues', 'pulls', 'merges'] as const
      if (keys.some(k => !Number.isSafeInteger(a[k]) || !Number.isSafeInteger(b[k]))) return
      const labels = ['贡献度', '提交', '创建任务', '发起 PR', '执行合并']
      return '与上次同名账号及平台报告比较（范围和截止时间可能不同） · ' +
        keys.map((k, i) => `${labels[i]}变化 ${b[k]! - a[k]!}`).join(' · ')
    } finally {
      await file.close()
    }
  } catch {
    return
  }
}
