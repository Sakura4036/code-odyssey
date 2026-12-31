import { readDetail, writeDetail } from '../cache/details.js'
import type { Session } from '../cli/session.js'
import type { Repository } from '../providers/discovery.js'
import type { Account } from '../providers/identity.js'
import { localStats } from '../providers/local-git.js'
import { api, ApiError } from '../providers/process.js'
import { fetchStats, type Stats } from '../providers/stats.js'
import type { Commit } from './commits.js'

export function eligibleForStats(commit: Commit) {
  return commit.parentCount <= 1
}

export async function collectDetails(
  repo: Repository, account: Account, session: Session, commits: Commit[],
  request: typeof api = api, signal?: AbortSignal, progress?: (message: string) => void,
  onDetail?: (sha: string, stats: Stats) => void,
) {
  if (repo.platform !== account.platform) throw new ApiError('invalid')
  const controller = new AbortController()
  const stop = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal

  async function run(count: number, limit: number, work: (index: number) => Promise<void>) {
    let next = 0
    async function worker() {
      while (next < count) {
        if (stop.aborted) throw new ApiError('cancelled')
        await work(next++)
      }
    }
    const workers = Array.from({ length: Math.min(count, limit) }, worker)
    try {
      await Promise.all(workers)
      if (stop.aborted) throw new ApiError('cancelled')
    } catch (error) {
      controller.abort()
      await Promise.allSettled(workers)
      throw error
    }
  }

  const shas = [...new Set(commits.filter(eligibleForStats).map(commit => commit.sha))]
  const details = new Map<string, Stats>()
  function record(sha: string, stats: Stats) {
    details.set(sha, stats)
    onDetail?.(sha, stats)
  }
  const failures = new Map<string, ApiError['code']>()
  if (!session.refresh) {
    await run(shas.length, 8, async index => {
      const sha = shas[index]
      const cached = await readDetail(repo, account, sha)
      if (cached) record(sha, cached)
    })
  }
  const hits = details.size
  const github = repo.platform === 'github'
  const fast = session.fast && !github
  let pending = shas.filter(sha => !details.has(sha))
  if (fast && session.gitRoots?.length && pending.length) {
    const local = await localStats(session.gitRoots, repo, pending, stop)
    for (const [sha, stats] of local) record(sha, stats)
    pending = pending.filter(sha => !details.has(sha))
  }
  const local = details.size - hits
  if (fast) {
    if (pending.length > 10) pending = []
    progress?.(`gitee:${repo.fullName} 增删共 ${shas.length} 条，缓存命中 ${hits}，本地 Git ${local}，待查 ${pending.length}，略过 ${shas.length - details.size - pending.length}。`)
  }
  const size = github ? 40 : 1
  const count = Math.ceil(pending.length / size)

  const started = performance.now()
  const interval = Math.ceil(pending.length / 10)
  let completed = 0
  let nextUpdate = 1
  function update() {
    if (!progress || stop.aborted || fast && !pending.length) return
    const remaining = pending.length - completed
    const seconds = Math.ceil((performance.now() - started) * remaining / Math.max(1, completed) / 1000)
    const eta = remaining && completed < 10 ? '估算中' : `${seconds} 秒`
    progress(`${repo.platform}:${repo.fullName} 详情 ${hits + local + completed}/${shas.length}，缓存命中 ${hits}，失败 ${failures.size}，本仓详情预计剩余 ${eta}`)
  }
  update()
  await run(count, github ? 2 : 6, async index => {
    const batch = pending.slice(index * size, (index + 1) * size)
    const result = await fetchStats(repo, batch, request, stop)
    for (const sha of batch) {
      const stats = result.get(sha)
      if (!stats || stats instanceof ApiError) failures.set(sha, stats?.code ?? 'invalid')
      else {
        await writeDetail(repo, account, sha, stats)
        record(sha, stats)
      }
    }
    completed += batch.length
    if (completed >= nextUpdate || completed === pending.length) {
      nextUpdate = completed + interval
      update()
    }
  })
  const enriched: Commit[] = commits.map(commit => {
    const { stats: _, ...current } = commit
    const stats = details.get(current.sha)
    return stats ? { ...current, stats } : current
  })
  return { commits: enriched, failures, hits, local }
}
