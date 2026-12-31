import { analyze } from '../analysis/facts.js'
import { collect } from '../collect/run.js'
import { writeReports } from '../output/files.js'
import { createReport } from '../report/model.js'
import { CliError, type GenerateOptions } from './args.js'
import { confirmGroups } from './mirrors.js'
import type { Prompt } from './prompt.js'
import { selectRepositories } from './repositories.js'
import { startSession } from './session.js'

export async function run(options: GenerateOptions, prompt: Prompt, now: Date) {
  const session = await startSession(options, prompt, now)
  prompt.write(`${session.year} 年（${session.timezone}）· ${session.platforms.join(', ')}`)
  const repos = await selectRepositories(session, prompt)
  prompt.write(`已确认 ${repos.length} 个仓库。`)
  const sources = await collect(session, repos, prompt)
  const groups = await confirmGroups(sources, prompt)
  const facts = analyze(sources, session, groups)
  const report = createReport(facts, session)
  const totals = report.facts
  prompt.write(`${totals.year} 年 · ${totals.repositories.length} 个贡献仓库 · 提交 ${totals.commits ?? '未知'} · 发起 PR ${totals.pulls ?? '未知'} · 参与审查的 PR ${totals.reviewedPulls ?? '未知'}`)
  if (totals.additions !== undefined) {
    prompt.write(`新增 ${totals.additions} 行，删除 ${totals.deletions} 行，净增 ${totals.net} 行。`)
  }
  if (!session.exportJson) {
    prompt.write('当前仅展示统计。可用 --export-json 保存报告数据。')
    return
  }
  if (prompt.signal.aborted) throw new CliError('cancelled', '已取消。')
  const paths = await writeReports(session.output, session.year, { json: JSON.stringify(report, null, 2) + '\n' })
  prompt.write(`JSON 已保存到 ${paths.json}`)
  prompt.write('报告可能包含私有仓库名称、标题和链接，请谨慎分享。')
}
