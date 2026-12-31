import { analyze } from '../analysis/facts.js'
import { collectScheduled } from '../collect/run.js'
import { scheduledApi } from '../collect/requests.js'
import { api } from '../providers/process.js'
import { writeReports } from '../output/files.js'
import { openReport } from '../output/open.js'
import { createReport } from '../report/model.js'
import { CliError, type GenerateOptions } from './args.js'
import { confirmGroups } from './mirrors.js'
import type { Prompt } from './prompt.js'
import { selectRepositories } from './repositories.js'
import { startSession } from './session.js'

export async function run(options: GenerateOptions, prompt: Prompt, now: Date) {
  const request = scheduledApi(api, prompt.write)
  const session = await startSession(options, prompt, now, request)
  prompt.write(`${session.year} 年（${session.timezone}）· ${session.platforms.join(', ')}`)
  const repos = await selectRepositories(session, prompt, request)
  prompt.write(`已确认 ${repos.length} 个仓库。`)
  const sources = await collectScheduled(session, repos, prompt, request)
  const groups = await confirmGroups(sources, prompt)
  const facts = analyze(sources, session, groups)
  const report = createReport(facts, session)
  const totals = report.facts
  const count = (value: number | undefined, complete: boolean) =>
    value === undefined ? '未知' : complete ? String(value) : '至少 ' + value
  const { complete } = facts
  prompt.write([
    `${totals.year} 年`, `${totals.repositories.length} 个贡献仓库`,
    `贡献度 ${count(totals.contributions, complete.contributions)}`,
    `提交 ${count(totals.commits, complete.commits)}（含合并提交 ${count(totals.mergeCommits, complete.commits)}）`,
    `创建任务 ${count(totals.issues, complete.issues)}`,
    `发起 PR ${count(totals.pulls, complete.pulls)}`,
    `执行合并 ${count(totals.merges, complete.merges)}`,
    `参与审查的 PR ${count(totals.reviewedPulls, complete.reviews && complete.comments)}`,
  ].join(' · '))
  if (totals.additions !== undefined) {
    prompt.write(`${complete.lines ? '' : '已知部分'}新增 ${totals.additions} 行，删除 ${totals.deletions} 行，净增 ${totals.net} 行。`)
  }
  if (prompt.signal.aborted) throw new CliError('cancelled', '已取消。')
  let html: string
  try {
    const { renderHtml } = await import('../report/bundle.js')
    html = await renderHtml(report)
  } catch {
    throw new CliError('output', '离线页面构建失败，未写入报告。请检查项目文件和依赖。')
  }
  if (prompt.signal.aborted) throw new CliError('cancelled', '已取消。')
  const json = session.exportJson ? JSON.stringify(report, null, 2) + '\n' : undefined
  const paths = await writeReports(session.output, session.year, { html, json })
  prompt.write(`HTML 已保存到 ${paths.html}`)
  if (paths.json) prompt.write(`JSON 已保存到 ${paths.json}`)
  prompt.write('报告可能包含私有仓库名称、标题和链接，请谨慎分享。')
  if (!session.noOpen && !prompt.signal.aborted && paths.html && !await openReport(paths.html)) {
    prompt.write(`无法确认浏览器是否已打开，请手动打开 ${paths.html}`)
  }
}
