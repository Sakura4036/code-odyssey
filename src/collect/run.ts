import { CliError, type Platform } from '../cli/args.js'
import type { Prompt } from '../cli/prompt.js'
import { chooseRecovery } from '../cli/recovery.js'
import type { Session } from '../cli/session.js'
import type { Repository } from '../providers/discovery.js'
import { api, ApiError } from '../providers/process.js'
import { collectCollaboration, type Collaboration, type CollaborationProgress } from './collaboration.js'
import { collectCommits, type Commit } from './commits.js'
import { prepareFast } from './fast.js'
import { collectDetails, eligibleForStats } from './queue.js'
import { scheduledApi } from './requests.js'

export interface Source extends Omit<Collaboration, 'failures'> {
  repo: Repository
  commits?: Commit[]
}

const labels = { commits: '提交列表', issues: '创建任务', pulls: '发起 PR', merges: '执行合并', reviews: '正式审查', comments: '行评' }
const collaborationKeys = ['issues', 'pulls', 'merges', 'reviews', 'comments'] as const
const categories = ['commits', ...collaborationKeys] as const

function active(source: Source) {
  return categories.some(key => source[key]?.length)
}

function coverage(source: Source) {
  const counts = categories.map(key => labels[key] + ' ' + (source[key]?.length ?? '未知'))
  if (source.commits?.length) {
    const eligible = source.commits.filter(eligibleForStats)
    counts.push(`其中合并提交 ${source.commits.length - eligible.length}`)
    if (eligible.length) counts.push(`增删 ${eligible.filter(c => c.stats).length}/${eligible.length}`)
  }
  return counts.join('，')
}

interface Result {
  source: Source
  problems: string[]
  progress: CollaborationProgress
  finishDetails?: boolean
}

const missingDetails = (commit: Commit) => eligibleForStats(commit) && !commit.stats

export async function collect(
  session: Session, repos: Repository[], prompt: Prompt, request: typeof api = api,
): Promise<Source[]> {
  return collectScheduled(session, repos, prompt, scheduledApi(request, prompt.write))
}

export async function collectScheduled(
  session: Session, repos: Repository[], prompt: Prompt, dispatch: typeof api,
): Promise<Source[]> {
  const stopped = new Map<Platform, ApiError>()
  const controller = new AbortController()
  const signal = AbortSignal.any([controller.signal, prompt.signal])
  const results: Result[] = repos.map(repo => ({
    source: { repo }, problems: [],
    progress: { write: prompt.write, comments: new Map(), reviews: new Map(), merges: new Map() },
  }))
  for (const repo of repos) {
    const account = session.accounts.find(a => a.platform === repo.platform)
    if (!account || !/^[1-9]\d*$/.test(account.id) || !/^[1-9]\d*$/.test(repo.id)) {
      throw new CliError('scope', '请重新确认仓库身份与账号。')
    }
  }
  const fast = await prepareFast(session, repos, dispatch, signal, prompt.write)
  let deferred = session.gitRoots?.length && fast.size ? new Set<Source>() : undefined
  let localHits = 0

  async function attempt({ source, problems, progress, finishDetails }: Result) {
    const { repo } = source
    const { platform } = repo
    const account = session.accounts.find(a => a.platform === platform)!
    const plan = platform === 'gitee' ? fast.get(repo.id) : undefined
    problems.length = 0
    const causes = new Set<ApiError['code']>()
    const paused = stopped.get(platform)
    if (paused) {
      problems.push(`${platform} 采集已停止，${paused.message}`)
      return
    }

    async function commits() {
      if (!source.commits) {
        const list = await collectCommits(repo, account, session, dispatch, signal, prompt.write, plan?.history)
        if (list.termination === 'cached') prompt.write(`gitee:${repo.fullName} 已核对分支，复用可达提交历史。`)
        source.commits = list.commits
      }
      const missing = source.commits.filter(missingDetails)
      if (!missing.length) return
      const bySha = new Map(missing.map(c => [c.sha, c]))
      const policy = finishDetails ? { ...session, fast: false } : session
      const result = await collectDetails(repo, account, policy, missing, dispatch, signal, prompt.write, (sha, stats) => {
        bySha.get(sha)!.stats = stats
      })
      localHits += result.local
      const counts = new Map<ApiError['code'], number>()
      for (const code of result.failures.values()) counts.set(code, (counts.get(code) ?? 0) + 1)
      for (const code of counts.keys()) causes.add(code)
      return [...counts].map(([code, n]) => `缺少 ${n} 条提交的增删数，${new ApiError(code).message}`)
    }

    let cached: Omit<Collaboration, 'failures'> | undefined
    function keep(data: Omit<Collaboration, 'failures'>) {
      if (data.issues) source.issues ??= data.issues
      if (data.merges) source.merges ??= data.merges
      if (data.pulls) source.pulls ??= data.pulls
      if (data.reviews) source.reviews ??= data.reviews
      if (data.comments) source.comments ??= data.comments
    }

    async function collaboration() {
      const needed = collaborationKeys.filter(key => !source[key])
      if (!needed.length) return []
      cached = await plan?.unchanged()
      if (cached) return []
      const data = await collectCollaboration(repo, account, session, dispatch, signal, keep, needed, progress, plan)
      if (plan?.closedList?.reused) {
        cached = data
        keep({ issues: data.issues, pulls: data.pulls })
      } else keep(data)
      if (source.comments) progress.comments.clear()
      if (source.reviews) progress.reviews.clear()
      if (source.merges) progress.merges.clear()
      const failures: string[] = []
      for (const key of needed) {
        const code = data.failures[key]
        if (!source[key] && code) causes.add(code)
        if (!source[key] && code) failures.push(`${labels[key]}未知，${new ApiError(code).message}`)
      }
      return failures
    }

    const parts = await Promise.allSettled([commits(), collaboration()])
    if (cached && source.commits) keep(cached)
    for (const [index, part] of parts.entries()) {
      if (part.status === 'fulfilled') {
        problems.push(...(part.value ?? []))
        continue
      }
      const error = part.reason
      if (!(error instanceof ApiError) || error.code === 'cancelled') throw error
      causes.add(error.code)
      if (error.stopsPlatform) stopped.set(platform, error)
      if (index === 0 && source.commits) {
        const missing = source.commits.filter(missingDetails).length
        problems.push(`缺少 ${missing} 条提交的增删数，${error.message}`)
      } else {
        const missing = index === 0 ? labels.commits : collaborationKeys.filter(key => !source[key]).map(key => labels[key]).join('、')
        problems.push(`${missing}未知，${error.message}`)
      }
    }
    if (plan && !problems.length && !signal.aborted) {
      if (deferred && source.commits?.some(missingDetails)) deferred.add(source)
      else await plan.save(source)
    }
    return causes.size > 0 && [...causes].every(code => code === 'timeout' || code === 'transient')
  }

  async function processResult(result: Result) {
    signal.throwIfAborted()
    const transient = await attempt(result)
    const { platform, fullName } = result.source.repo
    if (session.auto && transient && !stopped.has(platform)) {
      prompt.write(`${platform}:${fullName} 自动重试未完成项一次。`)
      await attempt(result)
    }
  }

  async function finishLocalGaps() {
    const gaps = deferred
    deferred = undefined
    if (!gaps?.size || stopped.has('gitee')) return
    const pending = results.filter(result => gaps.has(result.source))
    const count = pending.reduce((n, { source }) => n + source.commits!.filter(missingDetails).length, 0)
    const finish = localHits > 0 && count <= 128 &&
      !results.some(r => r.source.repo.platform === 'gitee' && r.problems.length)
    if (finish) prompt.write(`本地 Git 已核实 ${localHits} 条，剩余 ${count} 条增删由 Gitee 逐条补查。`)
    for (const result of pending) {
      signal.throwIfAborted()
      if (stopped.has('gitee')) return
      if (finish) {
        result.finishDetails = true
        await processResult(result)
      } else await fast.get(result.source.repo.id)!.save(result.source)
    }
  }

  prompt.write(`开始采集 ${repos.length} 个仓库。`)
  const started = performance.now()
  let done = 0
  const workers = [...new Set(repos.map(repo => repo.platform))].flatMap(platform => {
    const group = results.filter(result => result.source.repo.platform === platform)
    if (platform === 'gitee' && fast.size) {
      const lastPush = (r: Result) => Date.parse(r.source.repo.pushedAt ?? '') || 0
      group.sort((a, b) => lastPush(b) - lastPush(a))
    }
    const pending = group.values()
    async function worker() {
      for (const result of pending) {
        await processResult(result)
        done++
        const elapsed = Math.round((performance.now() - started) / 1000)
        prompt.write(`采集进度 ${done}/${repos.length} · ${platform}:${result.source.repo.fullName} · ${coverage(result.source)} · 已用 ${elapsed} 秒`)
      }
    }
    const workers = platform === 'gitee' && fast.size ? 8 : 4
    return Array.from({ length: Math.min(group.length, workers) }, worker)
  })
  try {
    await Promise.all(workers)
    await finishLocalGaps()
  } catch (error) {
    controller.abort()
    await Promise.allSettled(workers)
    if (prompt.signal.aborted) throw new CliError('cancelled', '已取消。')
    throw error
  }

  const incomplete = results.filter(result => result.problems.length).length
  prompt.write(`采集汇总：${repos.length} 个仓库，${incomplete} 个未完成。`)
  if (session.auto && incomplete && !session.allowPartial) {
    for (const { source, problems } of results) {
      if (problems.length) prompt.write(`${source.repo.platform}:${source.repo.fullName} · ${problems.join('，')}`)
    }
    throw new CliError('incomplete', '采集不完整，未写入报告。请重试或用 --allow-partial 保留已核实的数据。')
  }
  const kept: Source[] = []
  for (const result of results) {
    const { source, problems } = result
    const { repo } = source
    let skip = false
    while (problems.length) {
      if (session.auto) prompt.write(`${repo.platform}:${repo.fullName} · ${problems.join('，')}`)
      const choice = session.auto ? (active(source) ? 'keep' : 'skip') : await chooseRecovery(prompt, repo, problems, active(source), !stopped.has(repo.platform))
      if (choice === 'retry') {
        await attempt(result)
        prompt.write(`${repo.platform}:${repo.fullName} · ${coverage(source)}`)
        continue
      }
      skip = choice === 'skip'
      prompt.write(`已${skip ? '跳过' : '保留'} ${repo.platform}:${repo.fullName}。`)
      break
    }
    if (!skip) kept.push(source)
  }
  prompt.write(`保留 ${kept.length} 个仓库，跳过 ${repos.length - kept.length} 个。`)
  if (prompt.signal.aborted) throw new CliError('cancelled', '已取消。')
  if (!kept.some(active)) {
    const reason = results.some(result => result.problems.length)
      ? '采集未完成，未保留有效贡献。请检查账号权限或重试。'
      : '该年未发现有效贡献。请调整年份、账号或仓库。'
    throw new CliError('empty', reason)
  }
  return kept
}
