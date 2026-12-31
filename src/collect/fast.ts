import { readSnapshot, writeSnapshot } from '../cache/details.js'
import type { Session } from '../cli/session.js'
import type { Repository } from '../providers/discovery.js'
import type { Account } from '../providers/identity.js'
import { type api, ApiError } from '../providers/process.js'
import type { Collaboration, FastCollaboration } from './collaboration.js'
import type { FastHistory } from './commits.js'
import { confirmedAuthors } from './gitee-history.js'
import { emptyActivity, giteeActivity, integratedActivity } from './gitee-activity.js'
import type { Source } from './run.js'

type Verified = Required<Omit<Collaboration, 'failures'>>

interface Snapshot {
  version: 1
  name: string
  branch: string
  cutoff: string
  started: string
  checked: string
  stamp?: string
  closedList?: string
  history?: Pick<FastHistory, 'graph' | 'commits' | 'index'>
  verified: Verified
}

export interface FastRepository extends FastCollaboration {
  history: FastHistory
  unchanged(): Promise<Verified | undefined>
  save(source: Source): Promise<void>
}

function stamp(repo: Repository) {
  if (repo.updatedAt && repo.pushedAt && repo.openIssues !== undefined) {
    return [repo.updatedAt, repo.pushedAt, repo.openIssues].join('/')
  }
}

async function load(repo: Repository, account: Account, session: Session) {
  if (session.refresh) return
  const item = await readSnapshot(repo, account, session.year, session.timezone) as Snapshot | undefined
  if (item?.version !== 1 || item.name !== repo.fullName || item.branch !== repo.defaultBranch) return
  const now = Date.parse(session.cutoff)
  const cutoff = Date.parse(item.cutoff)
  const started = Date.parse(item.started)
  const checked = Date.parse(item.checked)
  if (!(started <= checked && checked <= cutoff && cutoff <= now && now - started < 7 * 86_400_000)) return
  const data = item.verified
  if (!data || ![data.issues, data.merges, data.pulls, data.reviews, data.comments].every(Array.isArray)) return
  if (item.history) {
    const { graph, index, commits } = item.history
    if (!Array.isArray(commits) || Array.isArray(graph) === Array.isArray(index)) return
    if (commits.some(c => c?.authorId !== account.id || typeof c.sha !== 'string' || !Number.isFinite(Date.parse(c.authoredAt)))) return
    if (index?.some(row => !row || !Array.isArray(row.covered) || !Array.isArray(row.joins) ||
      !row.covered.includes(row.tip) || row.deferred !== undefined && !Array.isArray(row.deferred))) return
  }
  return item
}

function shared<T>(start: () => Promise<T>) {
  let current: Promise<T> | undefined
  let retried = false
  return () => current ??= start().catch(error => {
    if (!retried && error instanceof ApiError && (error.code === 'transient' || error.code === 'timeout')) {
      retried = true
      current = undefined
    }
    throw error
  })
}

export async function prepareFast(
  session: Session, repos: Repository[], request: typeof api, signal: AbortSignal, write: (text: string) => void,
) {
  const result = new Map<string, FastRepository>()
  const account = session.accounts.find(a => a.platform === 'gitee')
  if (!session.fast || !account) return result
  const selected = repos.filter(r => r.platform === 'gitee')
  if (!selected.length) return result
  const snapshots = await Promise.all(selected.map(repo => load(repo, account, session)))
  const hits = snapshots.filter(Boolean).length
  write(`Gitee 精简采集 · 快照命中 ${hits}/${selected.length}。用 Gitee 已确认邮箱筛选候选，再核对作者 ID。动态筛选可能漏掉独立审查，分支与导入历史可能有少量遗漏。增删仅累计已核实部分。`)
  const cutoffs = snapshots.flatMap(item => item ? Date.parse(item.cutoff) : [])
  const since = hits ? new Date(Math.min(...cutoffs)).toISOString() : undefined
  const scope = new Set(selected.map(r => r.id))
  let readingYear = false
  const full = shared(() => {
    readingYear = true
    return giteeActivity(account, scope, session, request, signal, write)
  })
  const recent = shared(() => giteeActivity(account, scope, session, request, signal, write, since))
  const authors = shared(() => confirmedAuthors(request, signal))
  for (const [i, repo] of selected.entries()) {
    const prior = snapshots[i]
    const closedList: NonNullable<FastCollaboration['closedList']> = { previous: prior?.closedList }
    let reused = false
    const activity = prior ? recent : full
    const hints = async () => (await activity()).get(repo.id) ?? emptyActivity()
    async function quiet() {
      const { latest } = await hints()
      return !latest || Date.parse(latest) <= Date.parse(prior!.cutoff)
    }
    const history: FastHistory = {
      ...prior?.history,
      authors,
      inactive: async () => !(await activity()).has(repo.id),
      integrated: async primary => prior
        ? !!prior.history?.index?.[0]?.deferred?.length && quiet()
        : readingYear && integratedActivity(await hints(), primary),
    }
    result.set(repo.id, {
      activity: hints, history, prior: prior?.verified, closedList,
      async unchanged() {
        if (!prior?.stamp || stamp(repo) !== prior.stamp ||
            Date.parse(session.cutoff) - Date.parse(prior.checked) >= 3600_000) return
        if (!await quiet()) return
        reused = true
        return prior.verified
      },
      async save(source) {
        const { issues, pulls, merges, reviews, comments } = source
        if (!issues || !pulls || !merges || !reviews || !comments || !source.commits || history.future) return
        const next: Snapshot = {
          version: 1, name: repo.fullName, branch: repo.defaultBranch, stamp: stamp(repo),
          cutoff: session.cutoff, started: prior?.started ?? session.cutoff,
          checked: reused ? prior!.checked : session.cutoff,
          closedList: reused ? prior!.closedList : closedList.current,
          verified: { issues, pulls, merges, reviews, comments },
          history: (history.graph || history.index) && {
            graph: history.graph, index: history.index, commits: source.commits.map(({ stats, ...commit }) => commit),
          },
        }
        await writeSnapshot(repo, account, session.year, session.timezone, next)
      },
    })
  }
  return result
}
