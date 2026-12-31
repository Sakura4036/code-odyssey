import type { Session } from '../cli/session.js'
import type { Account } from '../providers/identity.js'
import { type api, ApiError } from '../providers/process.js'
import { inYear } from './window.js'

export interface Activity {
  merges: Map<number, string>
  selfMerges?: Map<number, string>
  reviews: Set<number>
  comments: Set<number>
  opened: Set<number>
  landed?: Set<number>
  pushed: Set<string>
  latest?: string
}

export function emptyActivity(): Activity {
  return { merges: new Map(), reviews: new Set(), comments: new Set(), opened: new Set(), pushed: new Set() }
}

export function integratedActivity(activity: Activity, primary: Set<string>) {
  return activity.opened.size > 0 && activity.landed?.size === activity.opened.size &&
    [...activity.pushed].every(sha => primary.has(sha))
}

interface Pull {
  state?: string
  merged_at?: string
  number?: unknown
  user?: { id: unknown }
  base?: { repo?: { id: unknown } }
}

interface Event {
  id: unknown
  type: string | null
  actor?: { id: unknown }
  repo?: { id: unknown }
  created_at: string
  payload?: Pull & { action?: string, pull_request?: Pull, after?: string, deleted?: boolean }
}

function id(value: unknown) {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return String(value)
  if (typeof value === 'string' && /^[1-9]\d*$/.test(value)) return value
  throw new ApiError('invalid')
}

function index(rows: Map<string, Activity>, repoIds: Set<string>, account: Account, event: Event, session: Session, day: Intl.DateTimeFormat) {
  const { type, payload, created_at: at } = event
  const comment = type === 'PullRequestCommentEvent' || type === 'PullRequestReviewCommentEvent'
  const changed = type === 'IssueEvent' && payload?.action === 'open' ||
    type === 'PullRequestEvent' && (payload?.action === 'closed' || payload?.action === 'reopened') && payload.number != null
  if (!changed && !comment && type !== 'PullRequestReviewEvent' && type !== 'PullRequestEvent' && type !== 'PushEvent') return
  const repo = id(event.repo?.id)
  if (!repoIds.has(repo) || id(event.actor?.id) !== account.id) return
  const activity = rows.get(repo) ?? emptyActivity()
  if (type === 'PushEvent') {
    const sha = payload?.after
    if (payload?.deleted === true) return
    if (typeof sha !== 'string' || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(sha)) throw new ApiError('invalid')
    if (/^0+$/.test(sha)) return
    activity.pushed.add(sha.toLowerCase())
  } else if (!changed) {
    const action = type === 'PullRequestEvent' ? payload?.action : 'review'
    if (typeof action !== 'string' || !action.trim()) throw new ApiError('invalid')
    if (action !== 'merged' && action !== 'opened' && action !== 'review') return
    const pull = payload?.pull_request ?? payload
    if (pull?.base?.repo && id(pull.base.repo.id) !== repo) throw new ApiError('invalid')
    const number = Number(id(pull?.number))
    if (!Number.isSafeInteger(number)) throw new ApiError('invalid')
    const mine = id(pull?.user?.id) === account.id
    if (action === 'opened') {
      if (!mine) return
      activity.opened.add(number)
      if (pull?.state === 'merged' && typeof pull.merged_at === 'string' && inYear(pull.merged_at, session)) {
        activity.landed ??= new Set()
        activity.landed.add(number)
      }
    } else {
      if (action === 'merged') {
        const previous = activity.merges.get(number)
        const listed = pull?.merged_at
        if (mine && pull?.state === 'merged' && typeof listed === 'string' && inYear(listed, session) &&
            Math.abs(Date.parse(listed) - Date.parse(at)) <= 5000 && day.format(Date.parse(listed)) === day.format(Date.parse(at)) &&
            (!previous || activity.selfMerges?.get(number) === listed)) {
          activity.selfMerges ??= new Map()
          activity.selfMerges.set(number, listed)
        } else activity.selfMerges?.delete(number)
        if (!previous || Date.parse(at) > Date.parse(previous)) activity.merges.set(number, at)
      } else if (mine) return
      if (!mine) activity.reviews.add(number)
      if (comment) activity.comments.add(number)
    }
  }
  if (!activity.latest || Date.parse(at) > Date.parse(activity.latest)) activity.latest = at
  rows.set(repo, activity)
}

export async function giteeActivity(
  account: Account, repoIds: Set<string>, session: Session, request: typeof api,
  signal: AbortSignal, progress: (text: string) => void, since?: string,
): Promise<Map<string, Activity>> {
  const rows = new Map<string, Activity>()
  if (!repoIds.size) return rows
  if (account.platform !== 'gitee' || !session.accounts.some(a => a.platform === 'gitee' && a.id === account.id)) {
    throw new ApiError('invalid')
  }
  const sinceMs = since === undefined ? -Infinity : Date.parse(since) - 86_400_000
  if (Number.isNaN(sinceMs)) throw new ApiError('invalid')
  const year = new Intl.DateTimeFormat('en-US', { year: 'numeric', timeZone: session.timezone })
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: session.timezone })
  const path = '/users/' + encodeURIComponent(account.login) + '/events?limit=100'
  let cursor = ''
  for (let page = 1; ; page++) {
    if (signal.aborted) throw new ApiError('cancelled')
    const events = await request<Event[]>('gitee', cursor ? path + '&prev_id=' + cursor : path, { signal })
    if (signal.aborted) throw new ApiError('cancelled')
    if (!Array.isArray(events) || events.length > 100) throw new ApiError('invalid')
    const previous = cursor
    for (const event of events) {
      const current = id(event?.id)
      if (typeof event.created_at !== 'string' || !Number.isFinite(Date.parse(event.created_at))) throw new ApiError('invalid')
      if (current === cursor) continue
      if (cursor && BigInt(current) > BigInt(cursor)) throw new ApiError('invalid')
      cursor = current
      if (Date.parse(event.created_at) >= sinceMs && inYear(event.created_at, session)) {
        index(rows, repoIds, account, event, session, day)
      }
    }
    if (events.length && cursor === previous) throw new ApiError('invalid')
    if (page === 1 || page % 10 === 0) progress(`gitee 已读本人动态 ${page} 页`)
    if (events.length < 100) return rows
    const tail = events.at(-1)!
    const boundary = Date.parse(tail.created_at) + 300_000
    if (boundary < sinceMs || Number(year.format(boundary)) < session.year) return rows
  }
}
