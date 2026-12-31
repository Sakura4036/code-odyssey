import { CliError, type Platform } from '../cli/args.js'
import type { Prompt } from '../cli/prompt.js'
import { chooseRecovery } from '../cli/recovery.js'
import type { Session } from '../cli/session.js'
import type { Repository } from '../providers/discovery.js'
import { api, ApiError } from '../providers/process.js'
import { collectCollaboration, type Collaboration, type Pull, type ReviewEvent } from './collaboration.js'
import { collectCommits, type Commit } from './commits.js'
import { collectDetails } from './queue.js'
import { scheduledApi } from './requests.js'

export interface Source {
  repo: Repository
  commits?: Commit[]
  pulls?: Pull[]
  reviews?: ReviewEvent[]
  comments?: ReviewEvent[]
}

const labels = { commits: '提交列表', pulls: '发起 PR', reviews: '正式审查', comments: '行评' }
const categories = ['commits', 'pulls', 'reviews', 'comments'] as const

function active(source: Source) {
  return categories.some(key => source[key]?.length)
}

function coverage(source: Source) {
  const counts = categories.map(key => labels[key] + ' ' + (source[key]?.length ?? '未知'))
  if (source.commits?.length) {
    counts.push(`增删 ${source.commits.filter(c => c.stats).length}/${source.commits.length}`)
  }
  return counts.join('，')
}

interface Result {
  source: Source
  issues: string[]
}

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
  const results: Result[] = repos.map(repo => ({ source: { repo }, issues: [] }))
  for (const repo of repos) {
    const account = session.accounts.find(a => a.platform === repo.platform)
    if (!account || !/^[1-9]\d*$/.test(account.id) || !/^[1-9]\d*$/.test(repo.id)) {
      throw new CliError('scope', '请重新确认仓库身份与账号。')
    }
  }

  async function attempt({ source, issues }: Result) {
    const { repo } = source
    const { platform } = repo
    const account = session.accounts.find(a => a.platform === platform)!
    issues.length = 0
    const paused = stopped.get(platform)
    if (paused) {
      issues.push(`${platform} 采集已停止，${paused.message}`)
      return
    }

    async function commits() {
      if (!source.commits) {
        const list = await collectCommits(repo, account, session, dispatch, signal)
        source.commits = list.commits
      }
      const missing = source.commits.filter(commit => !commit.stats)
      if (!missing.length) return
      const bySha = new Map(missing.map(c => [c.sha, c]))
      const result = await collectDetails(repo, account, session, missing, dispatch, signal, prompt.write, (sha, stats) => {
        bySha.get(sha)!.stats = stats
      })
      const counts = new Map<ApiError['code'], number>()
      for (const code of result.failures.values()) counts.set(code, (counts.get(code) ?? 0) + 1)
      return [...counts].map(([code, n]) => `缺少 ${n} 条提交的增删数，${new ApiError(code).message}`)
    }

    async function collaboration() {
      if (source.pulls && source.reviews && source.comments) return []
      function keep(data: Omit<Collaboration, 'failures'>) {
        if (data.pulls) source.pulls ??= data.pulls
        if (data.reviews) source.reviews ??= data.reviews
        if (data.comments) source.comments ??= data.comments
      }
      const data = await collectCollaboration(repo, account, session, dispatch, signal, keep)
      keep(data)
      const problems: string[] = []
      for (const key of ['pulls', 'reviews', 'comments'] as const) {
        const code = data.failures[key]
        if (!source[key] && code) problems.push(`${labels[key]}未知，${new ApiError(code).message}`)
      }
      return problems
    }

    const parts = await Promise.allSettled([commits(), collaboration()])
    for (const [index, part] of parts.entries()) {
      if (part.status === 'fulfilled') {
        issues.push(...(part.value ?? []))
        continue
      }
      const error = part.reason
      if (!(error instanceof ApiError) || error.code === 'cancelled') throw error
      if (error.stopsPlatform) stopped.set(platform, error)
      if (index === 0 && source.commits) {
        const missing = source.commits.filter(c => !c.stats).length
        issues.push(`缺少 ${missing} 条提交的增删数，${error.message}`)
      } else {
        const missing = index === 0 ? labels.commits : categories.slice(1).filter(key => !source[key]).map(key => labels[key]).join('、')
        issues.push(`${missing}未知，${error.message}`)
      }
    }
  }

  prompt.write(`开始采集 ${repos.length} 个仓库。`)
  const started = performance.now()
  let done = 0
  const workers = [...new Set(repos.map(repo => repo.platform))].flatMap(platform => {
    const group = results.filter(result => result.source.repo.platform === platform)
    const pending = group.values()
    async function worker() {
      for (const result of pending) {
        signal.throwIfAborted()
        await attempt(result)
        done++
        const eta = Math.ceil((performance.now() - started) / done * (repos.length - done) / 1000)
        prompt.write(`采集进度 ${done}/${repos.length} · ${platform}:${result.source.repo.fullName} · ${coverage(result.source)} · 预计剩余 ${eta} 秒`)
      }
    }
    return Array.from({ length: Math.min(group.length, 4) }, worker)
  })
  try {
    await Promise.all(workers)
  } catch (error) {
    controller.abort()
    await Promise.allSettled(workers)
    if (prompt.signal.aborted) throw new CliError('cancelled', '已取消。')
    throw error
  }

  const incomplete = results.filter(result => result.issues.length).length
  prompt.write(`采集汇总：${repos.length} 个仓库，${incomplete} 个未完成。`)
  const kept: Source[] = []
  for (const result of results) {
    const { source, issues } = result
    const { repo } = source
    let skip = false
    while (issues.length) {
      const choice = await chooseRecovery(prompt, repo, issues, active(source), !stopped.has(repo.platform))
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
    const reason = results.some(result => result.issues.length)
      ? '采集未完成，未保留有效贡献。请检查账号权限或重试。'
      : '该年未发现有效贡献。请调整年份、账号或仓库。'
    throw new CliError('empty', reason)
  }
  return kept
}
