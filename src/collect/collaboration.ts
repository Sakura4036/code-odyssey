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

export interface Collaboration {
  pulls?: Pull[]
  reviews?: ReviewEvent[]
  comments?: ReviewEvent[]
  failures: Partial<Record<'pulls' | 'reviews' | 'comments', ApiError['code']>>
}

interface RawPull {
  number: number
  user?: { id: unknown }
  created_at: string
  state: string
  merged_at?: string | null
  merged?: boolean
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
  await pages<RawEvent>(get, `/${number}/${endpoint}`, row => {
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

export async function collectCollaboration(
  repo: Repository, account: Account, session: Session, request: typeof api = api, signal?: AbortSignal,
  onInterrupted?: (data: Omit<Collaboration, 'failures'>) => void,
): Promise<Collaboration> {
  const { platform, id: repoId } = repo
  if (platform !== account.platform) throw new ApiError('invalid')
  const base = '/repos/' + repo.fullName.split('/').map(encodeURIComponent).join('/') + '/pulls'
  const controller = new AbortController()
  const stop = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal
  const get: Get = path => {
    if (stop.aborted) throw new ApiError('cancelled')
    return request(platform, base + path, { signal: stop })
  }
  const pulls = new Map<number, Pull>()
  const others = new Set<number>()
  const failures: Collaboration['failures'] = {}
  try {
    await pages<RawPull>(get, '?state=all', row => {
      const number = Number(stableId(row.number))
      if (!Number.isSafeInteger(number)) throw new ApiError('invalid')
      const authorId = stableId(row.user?.id)
      if (authorId !== account.id) others.add(number)
      else {
        try {
          const createdAt = time(row.created_at)
          if (inYear(createdAt, session)) {
            pulls.set(number, { platform, repoId, number, authorId, createdAt, state: state(row) })
          }
        } catch (error) {
          failures.pulls = failure(error)
        }
      }
      return String(number)
    })
  } catch (error) {
    const code = failure(error)
    return { failures: { pulls: code, reviews: code, comments: code } }
  }
  const tasks = [...others].flatMap(number => (['reviews', 'comments'] as const).map(category => ({ number, category })))
  const pending = tasks.entries()
  const results: ReviewEvent[][] = []
  async function worker() {
    for (const [index, { number, category }] of pending) {
      if (failures[category]) continue
      try {
        results[index] = await events(get, { platform, repoId, number }, category, account, session)
      } catch (error) {
        const code = failure(error)
        failures[category] ??= code
      }
    }
  }
  function completed() {
    const recorded = results.flat()
    return {
      pulls: failures.pulls ? undefined : [...pulls.values()],
      reviews: failures.reviews ? undefined : recorded.filter(row => row.kind === 'review'),
      comments: failures.comments ? undefined : recorded.filter(row => row.kind === 'comment'),
    }
  }

  const workers = Array.from({ length: Math.min(4, tasks.length) }, worker)
  try {
    await Promise.all(workers)
  } catch (error) {
    controller.abort()
    await Promise.allSettled(workers)
    if (error instanceof ApiError && error.stopsPlatform && onInterrupted) {
      for (const [index, task] of tasks.entries()) {
        if (!results[index]) failures[task.category] ??= error.code
      }
      onInterrupted(completed())
    }
    throw error
  }
  return { failures, ...completed() }
}
