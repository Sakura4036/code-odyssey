import { githubPages, githubQuery } from '../providers/github.js'
import type { Platform } from '../cli/args.js'
import type { Session } from '../cli/session.js'
import type { Repository } from '../providers/discovery.js'
import type { Account } from '../providers/identity.js'
import { api, ApiError } from '../providers/process.js'
import { inYear } from './window.js'

interface PullKey {
  platform: Platform
  repoId: string
  number: number
}

export interface Pull extends PullKey {
  authorId: string
  createdAt: string
  state: 'open' | 'closed' | 'merged'
}

export interface ReviewEvent extends PullKey {
  userId: string
  id: string
  at: string
  kind: 'review' | 'comment'
}

export interface ContributionEvent {
  platform: Platform
  repoId: string
  number: number | string
  userId: string
  at: string
}

type Field = 'issues' | 'pulls' | 'merges' | 'reviews' | 'comments'

export interface Collaboration {
  issues?: ContributionEvent[]
  merges?: ContributionEvent[]
  pulls?: Pull[]
  reviews?: ReviewEvent[]
  comments?: ReviewEvent[]
  failures: Partial<Record<Field, ApiError['code']>>
}

interface RawPull {
  number: number
  user?: { id: unknown }
  created_at: string
  state: string
  merged_at?: string | null
  merged?: boolean
  merged_by?: { id: unknown } | null
}

function stableId(value: unknown): string {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return String(value)
  if (typeof value === 'string' && /^[1-9]\d*$/.test(value)) return value
  throw new ApiError('invalid')
}

function time(value: unknown): string {
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) throw new ApiError('invalid')
  return value
}

function state(raw: RawPull): Pull['state'] {
  if (raw.state === 'merged' || raw.merged === true || raw.merged_at && time(raw.merged_at)) return 'merged'
  if (raw.state === 'open' || raw.state === 'closed') return raw.state
  throw new ApiError('invalid')
}

function failure(error: unknown) {
  if (!(error instanceof ApiError) || error.stopsPlatform || error.code === 'cancelled') throw error
  return error.code
}

type Get = (path: string) => Promise<unknown>

async function pages<T>(get: Get, path: string, visit: (row: T) => string, paged = true) {
  const seen = new Set<string>()
  for (let page = 1; ; page++) {
    const suffix = path.includes('?') ? '&' : '?'
    const rows = await get(paged ? `${path}${suffix}per_page=100&page=${page}` : path)
    if (!Array.isArray(rows) || paged && rows.length > 100) throw new ApiError('invalid')
    const previous = seen.size
    for (const row of rows) {
      if (!row || typeof row !== 'object') throw new ApiError('invalid')
      seen.add(visit(row))
    }
    if (!paged || rows.length < 100) return
    if (seen.size === previous) throw new ApiError('invalid')
  }
}

interface RawIssue {
  number: number | string
  user?: { id: unknown }
  created_at: string
  pull_request?: unknown
}

async function issues(get: Get, repo: Repository, account: Account, session: Session) {
  const result = new Map<string, ContributionEvent>()
  await pages<RawIssue>(get, '/issues?state=all', row => {
    const number = typeof row.number === 'string' && repo.platform === 'gitee'
      ? row.number.trim() : Number(stableId(row.number))
    if (!number || (typeof number === 'number' && !Number.isSafeInteger(number))) throw new ApiError('invalid')
    const key = String(number)
    if (row.pull_request != null || stableId(row.user?.id) !== account.id) return key
    const at = time(row.created_at)
    if (inYear(at, session)) result.set(key, { platform: repo.platform, repoId: repo.id, number, userId: account.id, at })
    return key
  })
  return [...result.values()]
}

type Category = 'reviews' | 'comments'

interface RawEvent {
  id: unknown
  user?: { id: unknown, type?: string }
  state?: string
  submitted_at?: string
  created_at?: string
  action_type?: string
  comment_type?: string
  path?: string
  subject_type?: string
  position?: number
  original_position?: number
  line?: number
  original_line?: number
  diff_hunk?: string
  commit_id?: string
}

function qualifies(row: RawEvent, platform: Platform, category: Category) {
  if (row.user?.type === 'Bot') return false
  if (category === 'comments') {
    if (row.subject_type === 'file' || row.comment_type === 'normal_comment' || row.comment_type === 'pr_comment') return false
    if (row.comment_type === 'diff_comment') return true
    const located = [row.position, row.original_position, row.line, row.original_line]
      .some(n => typeof n === 'number' && Number.isSafeInteger(n) && n > 0)
    const diff = typeof row.diff_hunk === 'string' && row.diff_hunk.trim()
    if (platform === 'gitee' && located && /^[a-f0-9]{40}$/i.test(row.commit_id ?? '')) return true
    if (typeof row.path === 'string' && row.path.trim() && (located || diff)) return true
    throw new ApiError('invalid')
  }
  if (platform === 'gitee') {
    if (typeof row.action_type !== 'string' || !row.action_type.trim()) throw new ApiError('invalid')
    return row.action_type === 'check_pass'
  }
  if (typeof row.state !== 'string' || !row.state.trim()) throw new ApiError('invalid')
  return ['APPROVED', 'CHANGES_REQUESTED', 'COMMENTED', 'DISMISSED'].includes(row.state)
}

async function events(
  get: Get, key: PullKey, category: Category, account: Account, session: Session,
) {
  const { platform, number } = key
  const logs = category === 'reviews' && platform === 'gitee'
  const endpoint = logs ? 'operate_logs' : category === 'comments' && platform === 'gitee'
    ? 'comments?comment_type=diff_comment' : category
  const result = new Map<string, ReviewEvent>()
  await pages<RawEvent>(get, `/pulls/${number}/${endpoint}`, row => {
    if (logs && row.action_type === 'merged_pr') return 'merged_pr'
    const id = stableId(row.id)
    const actor = row.user?.id == null ? undefined : stableId(row.user.id)
    if (actor && actor !== account.id) return id
    if (!qualifies(row, platform, category)) return id
    if (!actor) throw new ApiError('invalid')
    const at = time(category === 'reviews' && !logs ? row.submitted_at : row.created_at)
    if (inYear(at, session)) {
      const kind = category === 'reviews' ? 'review' : 'comment'
      result.set(id, { ...key, kind, id, at, userId: account.id })
    }
    return id
  }, !logs)
  return [...result.values()]
}

type MergeEvidence = Pick<RawPull, 'number' | 'merged_by' | 'merged_at'>

async function githubMerger(get: Get, key: PullKey, row: MergeEvidence, account: Account, session: Session) {
  const detail = row.merged_by?.id == null || !row.merged_at ? await get('/pulls/' + key.number) as RawPull : row
  if (!detail || detail.number != null && Number(stableId(detail.number)) !== key.number) throw new ApiError('invalid')
  const at = time(detail.merged_at ?? row.merged_at)
  if (!inYear(at, session)) return
  const userId = stableId(detail.merged_by?.id)
  if (userId === account.id) return { ...key, userId, at }
}

function mergeTime(times: string[], listed: RawPull['merged_at'], session: Session) {
  if (times.length === 1) return times[0]
  if (listed) {
    const instant = Date.parse(listed)
    const match = times.find(at => Date.parse(at) === instant)
    if (match) return match
  }
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: session.timezone })
  const day = date.format(Date.parse(times[0]))
  const included = inYear(times[0], session)
  let earliest = times[0]
  for (const at of times.slice(1)) {
    if (date.format(Date.parse(at)) !== day || inYear(at, session) !== included) throw new ApiError('invalid')
    if (Date.parse(at) < Date.parse(earliest)) earliest = at
  }
  return earliest
}

async function giteeMerger(get: Get, key: PullKey, row: MergeEvidence, account: Account, session: Session) {
  const logs = await get('/pulls/' + key.number + '/operate_logs')
  if (!Array.isArray(logs)) throw new ApiError('invalid')
  const merges = logs.filter(row => row?.action_type === 'merged_pr')
  if (!merges.length) throw new ApiError('invalid')
  const userId = stableId(merges[0].user?.id)
  const times = merges.map(log => {
    if (stableId(log.user?.id) !== userId) throw new ApiError('invalid')
    return time(log.created_at)
  })
  const at = mergeTime(times, row.merged_at, session)
  if (userId === account.id && inYear(at, session)) return { ...key, userId, at }
}

type Interrupted = (data: Omit<Collaboration, 'failures'>) => void
type Detail = 'merges' | Category

export interface CollaborationProgress {
  reviews: Map<number, ReviewEvent[]>
  comments: Map<number, ReviewEvent[]>
  merges: Map<number, { listed: MergeEvidence['merged_at'], event?: ContributionEvent }>
  write(message: string): void
}

async function githubActivity(
  repo: Repository, account: Account, session: Session, request: typeof api, signal: AbortSignal,
  get: Get, fields: readonly Field[], interrupted?: Interrupted,
): Promise<Collaboration> {
  const query = githubQuery(repo, account, request, signal)
  const result: Collaboration = { failures: {} }
  const base = { platform: repo.platform, repoId: repo.id }
  const mine = new Set<number>()
  const known = new Set<number>()
  const partial = () => {
    const { failures, ...data } = result
    interrupted?.(data)
  }
  try {
    if (fields.includes('issues')) {
      const list: ContributionEvent[] = []
      try {
        for await (const row of githubPages(query, 'issues', account.login)) {
          if (stableId(row.author?.databaseId) !== account.id) throw new ApiError('invalid')
          if (inYear(time(row.createdAt), session)) list.push({ ...base, userId: account.id, number: row.number, at: row.createdAt })
        }
        result.issues = list
      } catch (error) {
        result.failures.issues = failure(error)
      }
    }
    const dependent = fields.filter(k => k !== 'issues')
    if (!dependent.length) return result
    const pulls: Pull[] = [], merges: ContributionEvent[] = [], reviews: ReviewEvent[] = []
    try {
      for await (const row of githubPages(query, 'pullRequests', account.login)) {
        const key = { ...base, number: row.number }
        known.add(row.number)
        if (String(row.author?.databaseId) === account.id) {
          mine.add(row.number)
          if (inYear(time(row.createdAt), session)) {
            if (!['MERGED', 'OPEN', 'CLOSED'].includes(row.state)) throw new ApiError('invalid')
            pulls.push({ ...key, authorId: account.id, createdAt: row.createdAt, state: row.state.toLowerCase() as Pull['state'] })
          }
        }
        if (fields.includes('merges') && row.state === 'MERGED' && inYear(time(row.mergedAt), session)) {
          if (!row.mergedBy) result.failures.merges = 'invalid'
          else if (String(row.mergedBy.databaseId) === account.id) merges.push({ ...key, userId: account.id, at: row.mergedAt! })
        }
        if (!fields.includes('reviews') || mine.has(row.number) || result.failures.reviews) continue
        try {
          if (!Array.isArray(row.reviews?.nodes) || !Number.isSafeInteger(row.reviews.totalCount)) throw new ApiError('invalid')
          if (row.reviews.totalCount !== row.reviews.nodes.length) {
            reviews.push(...await events(get, key, 'reviews', account, session))
            continue
          }
          for (const review of row.reviews.nodes) {
            if (stableId(review?.author?.databaseId) !== account.id) throw new ApiError('invalid')
            if (qualifies({ id: review.databaseId, state: review.state }, 'github', 'reviews') && inYear(time(review.submittedAt), session)) {
              reviews.push({ ...key, userId: account.id, id: stableId(review.databaseId), kind: 'review', at: review.submittedAt })
            }
          }
        } catch (error) {
          result.failures.reviews = failure(error)
        }
      }
    } catch (error) {
      const code = failure(error)
      for (const k of dependent) result.failures[k] = code
      return result
    }
    if (fields.includes('pulls')) result.pulls = pulls
    if (fields.includes('merges') && !result.failures.merges) result.merges = merges
    if (fields.includes('reviews') && !result.failures.reviews) result.reviews = reviews
    if (fields.includes('comments')) {
      const comments = new Map<string, ReviewEvent>()
      try {
        const since = new Date(Date.UTC(session.year, 0, 1) - 86400000).toISOString()
        await pages<RawEvent & { pull_request_url: string }>(get,
          '/pulls/comments?sort=created&direction=asc&since=' + encodeURIComponent(since), row => {
            const id = stableId(row.id)
            if (row.user?.id != null && stableId(row.user.id) !== account.id) return id
            if (!qualifies(row, 'github', 'comments') || !inYear(time(row.created_at), session)) return id
            const number = Number(row.pull_request_url?.match(/\/pulls\/(\d+)$/)?.[1])
            if (!known.has(number) || !row.user?.id) throw new ApiError('invalid')
            if (!mine.has(number)) comments.set(id, { ...base, userId: account.id, number, kind: 'comment', id, at: row.created_at! })
            return id
          })
        result.comments = [...comments.values()]
      } catch (error) {
        result.failures.comments = failure(error)
      }
    }
    return result
  } catch (error) {
    if (error instanceof ApiError && error.stopsPlatform) partial()
    throw error
  }
}

export function collectCore(
  repo: Repository, account: Account, session: Session, request: typeof api = api, signal?: AbortSignal,
  onInterrupted?: Interrupted, fields: readonly ('issues' | 'pulls' | 'merges')[] = ['issues', 'pulls', 'merges'],
) {
  return collectCollaboration(repo, account, session, request, signal, onInterrupted, fields)
}

export async function collectCollaboration(
  repo: Repository, account: Account, session: Session, request: typeof api = api, signal?: AbortSignal,
  onInterrupted?: Interrupted, fields: readonly Field[] = ['issues', 'pulls', 'merges', 'reviews', 'comments'],
  progress?: CollaborationProgress,
): Promise<Collaboration> {
  const { platform, id: repoId } = repo
  if (platform !== account.platform) throw new ApiError('invalid')
  const base = '/repos/' + repo.fullName.split('/').map(encodeURIComponent).join('/')
  const controller = new AbortController()
  const stop = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal
  const get: Get = path => {
    if (stop.aborted) throw new ApiError('cancelled')
    return request(platform, base + path, { signal: stop })
  }
  if (platform === 'github' && repo.large) return githubActivity(repo, account, session, request, stop, get, fields, onInterrupted)
  const failures: Collaboration['failures'] = {}
  const data: Omit<Collaboration, 'failures'> = {}
  const pulls = new Map<number, Pull>()
  const others = new Set<number>()
  const candidates = new Map<number, MergeEvidence>()
  const wanted = new Set(fields)
  async function enumerate() {
    if (wanted.has('issues')) {
      try {
        data.issues = await issues(get, repo, account, session)
      } catch (error) {
        failures.issues = failure(error)
      }
    }
    const dependent = fields.filter(field => field !== 'issues')
    if (!dependent.length) return false
    try {
      await pages<RawPull>(get, '/pulls?state=all', row => {
        const number = Number(stableId(row.number))
        if (!Number.isSafeInteger(number)) throw new ApiError('invalid')
        if (wanted.has('merges')) {
          try {
            if (state(row) === 'merged' && (platform === 'gitee' || !row.merged_at || inYear(time(row.merged_at), session))) {
              candidates.set(number, { number, merged_at: row.merged_at, merged_by: row.merged_by })
            }
          } catch (error) {
            failures.merges = failure(error)
          }
        }
        if (wanted.has('pulls') || wanted.has('reviews') || wanted.has('comments')) {
          let authorId
          try {
            authorId = stableId(row.user?.id)
            if (authorId !== account.id) others.add(number)
            else if (wanted.has('pulls')) {
              const createdAt = time(row.created_at)
              if (inYear(createdAt, session)) {
                pulls.set(number, { platform, repoId, number, authorId, createdAt, state: state(row) })
              }
            }
          } catch (error) {
            const code = failure(error)
            if (wanted.has('pulls')) failures.pulls = code
            if (!authorId && wanted.has('reviews')) failures.reviews = code
            if (!authorId && wanted.has('comments')) failures.comments = code
          }
        }
        return String(number)
      })
    } catch (error) {
      const code = failure(error)
      for (const field of dependent) failures[field] = code
      return false
    }
    if (wanted.has('pulls') && !failures.pulls) data.pulls = [...pulls.values()]
    return true
  }

  async function details() {
    const tasks: { number: number, category: Detail }[] = []
    const results: ReviewEvent[][] = []
    const merged: ContributionEvent[] = []
    for (const number of new Set([...candidates.keys(), ...others])) {
      if (candidates.has(number)) tasks.push({ number, category: 'merges' })
      if (!others.has(number)) continue
      if (wanted.has('reviews')) tasks.push({ number, category: 'reviews' })
      if (wanted.has('comments')) tasks.push({ number, category: 'comments' })
    }
    let completed = 0
    let reused = 0
    const update = () => progress?.write(`${platform}:${repo.fullName} 协作明细 ${completed}/${tasks.length}，本轮复用 ${reused}`)
    if (tasks.length) update()
    const pending = tasks.entries()
    const logs = new Map<number, Promise<unknown>>()
    async function worker() {
      for (const [index, { number, category }] of pending) {
        if (failures[category]) {
          if (category === 'reviews') logs.delete(number)
          continue
        }
        try {
          const key = { platform, repoId, number }
          if (category === 'merges') {
            const previous = progress?.merges.get(number)
            const listed = candidates.get(number)!.merged_at
            const cached = previous && previous.listed === listed
            if (cached) reused++
            const event = cached ? previous.event : platform === 'github'
              ? await githubMerger(get, key, candidates.get(number)!, account, session)
              : await giteeMerger(path => {
                const request = get(path)
                if (wanted.has('reviews') && others.has(number) && !failures.reviews) logs.set(number, request)
                return request
              }, key, candidates.get(number)!, account, session)
            progress?.merges.set(number, { listed, event })
            if (event) merged[index] = event
            results[index] = []
          } else {
            const shared = category === 'reviews' && logs.get(number)
            if (shared) logs.delete(number)
            const cached = progress?.[category].get(number)
            if (cached) reused++
            results[index] = cached ?? await events(shared ? () => shared : get, key, category, account, session)
            progress?.[category].set(number, results[index])
          }
          completed++
          if (completed === tasks.length || completed % 100 === 0) update()
        } catch (error) {
          const code = failure(error)
          failures[category] ??= code
        }
      }
    }
    const workers = Array.from({ length: Math.min(4, tasks.length) }, worker)
    try {
      await Promise.all(workers)
    } catch (error) {
      controller.abort()
      await Promise.allSettled(workers)
      if (!(error instanceof ApiError) || !error.stopsPlatform) throw error
      for (const [index, task] of tasks.entries()) {
        if (!results[index]) failures[task.category] ??= error.code
      }
      throw error
    } finally {
      const recorded = results.flat()
      if (wanted.has('merges') && !failures.merges) data.merges = merged.filter(Boolean)
      if (wanted.has('reviews') && !failures.reviews) data.reviews = recorded.filter(row => row.kind === 'review')
      if (wanted.has('comments') && !failures.comments) data.comments = recorded.filter(row => row.kind === 'comment')
    }
  }
  try {
    if (await enumerate()) await details()
    return { ...data, failures }
  } catch (error) {
    if (error instanceof ApiError && error.stopsPlatform) onInterrupted?.(data)
    throw error
  }
}
