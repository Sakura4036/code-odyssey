import { analyze, formatCoverage } from '../analysis/facts.js'
import { collectScheduled } from '../collect/run.js'
import { scheduledApi } from '../collect/requests.js'
import { join } from 'node:path'
import { measure } from './timing.js'
import { comparePrevious } from '../output/compare.js'
import { checkPngSupport, renderPngs } from '../output/png.js'
import type { Session } from './session.js'
import type { Source } from '../collect/run.js'
import { writeReports } from '../output/files.js'
import { openReport } from '../output/open.js'
import { createReport } from '../report/model.js'
import { CliError, type GenerateOptions } from './args.js'
import { confirmGroups, explicitGroups } from './mirrors.js'
import type { Prompt } from './prompt.js'
import { selectRepositories } from './repositories.js'
import { startSession } from './session.js'

export async function run(options: GenerateOptions, prompt: Prompt, now: Date) {
  const timing = measure(prompt)
  try {
    await generate(options, prompt, now, timing)
  } finally {
    timing.summary()
  }
}

async function generate(options: GenerateOptions, prompt: Prompt, now: Date, timing: ReturnType<typeof measure>) {
  if (options.png) await checkPngSupport()
  const request = scheduledApi(timing.measured, prompt.write)
  const session = await startSession(options, prompt, now, request)
  prompt.write(`${session.year} 年（${session.timezone}）· ${session.platforms.join(', ')}`)
  const repos = await selectRepositories(session, prompt, request)
  prompt.write(`已确认 ${repos.length} 个仓库。`)
  if (session.alsoGitee && new Set(repos.map(r => r.platform)).size !== 2) {
    throw new CliError('scope', '双份输出需要两个平台均有入选仓库。')
  }
  const selected = new Set(repos.map(r => (r.platform + ':' + r.fullName).toLowerCase()))
  for (const pair of session.mirrors ?? []) {
    if (pair.toLowerCase().split('=').some(key => !selected.has(key))) {
      throw new CliError('scope', '指定的镜像未同时入选，请检查 --mirror 和选仓范围。')
    }
  }
  const start = timing.elapsed()
  const sources = await collectScheduled(session, repos, prompt, request)
  prompt.write(`身份与选仓 ${start} 秒 · 数据采集 ${timing.elapsed() - start} 秒`)
  await generateReports(session, sources, prompt)
}

export async function generateReports(session: Session, sources: Source[], prompt: Prompt) {
  const groups = session.auto ? explicitGroups(sources, session.mirrors ?? []) : await confirmGroups(sources, prompt)
  const facts = analyze(sources, session, groups)
  if (!session.alsoGitee) return emit(session, facts, prompt)
  const gitee: Session = {
    ...session, platforms: ['gitee'], accounts: session.accounts.filter(a => a.platform === 'gitee'),
    output: join(session.output, 'Gitee'),
  }
  const single = analyze(sources.filter(s => s.repo.platform === 'gitee'), gitee)
  if (facts.display.platforms.length !== 2 || !single.display.contributions && !single.display.reviewedPulls) {
    throw new CliError('empty', '保留数据不足以生成两份报告。请检查平台与仓库范围。')
  }
  const part = facts.display.platforms.find(p => p.platform === 'gitee')!
  const keys = ['commits', 'issues', 'pulls', 'merges', 'contributions', 'additions', 'deletions'] as const
  if (keys.some(k => part[k] !== single.display[k])) throw new CliError('output', 'Gitee 单端数字与平台分项不一致。')
  await emit({ ...session, output: join(session.output, 'GitHub + Gitee') }, facts, prompt)
  await emit(gitee, single, prompt)
}

async function emit(session: Session, facts: ReturnType<typeof analyze>, prompt: Prompt) {
  if (session.auto) prompt.write('生成范围 ' + session.platforms.join(' + '))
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
  if (totals.lineCoverage) prompt.write(`非合并提交增删覆盖率 ${formatCoverage(totals.lineCoverage)}。`)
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
  const images = session.png ? await renderPngs(html, prompt.signal) : undefined
  if (prompt.signal.aborted) throw new CliError('cancelled', '已取消。')
  const paths = await writeReports(session.output, session.year, { html, json, ...images })
  if (paths.png) prompt.write(`角色卡 PNG 已保存到 ${paths.png}`)
  if (paths.longPng) prompt.write(`年度长图 PNG 已保存到 ${paths.longPng}`)
  if (session.auto && paths.html) {
    const comparison = await comparePrevious(paths.html, report)
    if (comparison) prompt.write(comparison)
  }
  prompt.write(`HTML 已保存到 ${paths.html}`)
  if (paths.json) prompt.write(`JSON 已保存到 ${paths.json}`)
  prompt.write('报告可能包含私有仓库名称、标题和链接，请谨慎分享。')
  if (!session.noOpen && !prompt.signal.aborted && paths.html && !await openReport(paths.html)) {
    prompt.write(`无法确认浏览器是否已打开，请手动打开 ${paths.html}`)
  }
}
