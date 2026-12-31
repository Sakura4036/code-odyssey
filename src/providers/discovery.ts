import type { Platform } from '../cli/args.js'
import type { Session } from '../cli/session.js'
import type { Account } from './identity.js'
import { api, ApiError } from './process.js'

export interface Repository {
  platform: Platform
  id: string
  fullName: string
  defaultBranch: string
  language?: string
  fork?: boolean
  parentId?: string
}

export interface Candidate extends Repository {
  evidence: 'year' | 'recent' | 'unknown'
}

type RestRepository = {
  id?: number | string
  full_name?: string
  default_branch?: string
  language?: string
  fork?: boolean
  parent?: { id?: number | string }
}

function validName(name: unknown): name is string {
  if (typeof name !== 'string') return false
  const parts = name.split('/')
  return parts.length === 2 && parts.every(p => p && p !== '.' && p !== '..' && !/[\s:\\?#%\p{Cc}\p{Cf}]/u.test(p))
}

function stableId(id: unknown) {
  if (typeof id === 'number' && Number.isSafeInteger(id) && id > 0) return String(id)
  if (typeof id === 'string' && /^[1-9]\d*$/.test(id)) return id
}

function repository(platform: Platform, raw: RestRepository): Repository {
  const id = stableId(raw?.id)
  if (!id || !validName(raw.full_name) || !raw.default_branch || typeof raw.default_branch !== 'string' || /[\s\p{Cc}\p{Cf}]/u.test(raw.default_branch)) {
    throw new ApiError('invalid')
  }
  const result: Repository = { platform, id, fullName: raw.full_name, defaultBranch: raw.default_branch }
  if (typeof raw.language === 'string' && raw.language) result.language = raw.language
  if (typeof raw.fork === 'boolean') result.fork = raw.fork
  const parentId = stableId(raw.parent?.id)
  if (parentId && parentId !== id) result.parentId = parentId
  return result
}

export async function verifyRepository(account: Account, fullName: string, signal: AbortSignal): Promise<Repository> {
  if (!validName(fullName)) throw new ApiError('invalid')
  const path = '/repos/' + fullName.split('/').map(encodeURIComponent).join('/')
  const result = repository(account.platform, await api<RestRepository>(account.platform, path, { signal }))
  if (result.fullName.toLowerCase() !== fullName.toLowerCase()) throw new ApiError('invalid')
  return result
}

function startOfYear(year: number, timezone: string) {
  const format = new Intl.DateTimeFormat('en-US', { year: 'numeric', timeZone: timezone })
  let low = Date.UTC(year, 0, 1) - 86400000
  let high = low + 2 * 86400000
  while (low < high) {
    const mid = Math.floor((low + high) / 2)
    if (Number(format.format(mid)) < year) low = mid + 1
    else high = mid
  }
  return low
}

const groups = ['commitContributionsByRepository', 'pullRequestContributionsByRepository', 'pullRequestReviewContributionsByRepository']
type Contribution = {
  repository: {
    databaseId: number
    nameWithOwner: string
    defaultBranchRef?: { name: string }
    primaryLanguage?: { name: string }
    isFork?: boolean
    parent?: { databaseId: number }
  }
}

async function githubContributions(from: number, to: number, signal: AbortSignal, candidates: Map<string, Candidate>) {
  const fields = groups.map(key => `${key}(maxRepositories:100) {
    repository { databaseId nameWithOwner defaultBranchRef{name} primaryLanguage{name} isFork parent{databaseId} }
  }`)
  const query = `query { viewer { contributionsCollection(from:"${new Date(from).toISOString()}",to:"${new Date(to).toISOString()}") {
    ${fields.join('\n')}
  } } }`
  const response = await api<{
    data: { viewer: { contributionsCollection: Record<string, Contribution[]> } }
    errors?: unknown[]
  }>('github', 'graphql', { query, signal })
  const collection = response?.data?.viewer?.contributionsCollection
  let complete = !response?.errors?.length
  for (const key of groups) {
    const entries = collection?.[key]
    if (!Array.isArray(entries)) {
      complete = false
      continue
    }
    for (const entry of entries) {
      const raw = entry?.repository
      try {
        const repo = repository('github', {
          id: raw?.databaseId, full_name: raw?.nameWithOwner, default_branch: raw?.defaultBranchRef?.name,
          language: raw?.primaryLanguage?.name, fork: raw?.isFork, parent: { id: raw?.parent?.databaseId },
        })
        candidates.set(repo.id, { ...repo, evidence: 'year' })
      } catch (error) {
        if (!(error instanceof ApiError)) throw error
        complete = false
      }
    }
  }
  return complete
}

async function accessible(platform: Platform, signal: AbortSignal, candidates: Map<string, Candidate>, empty: Set<string>) {
  const seen = new Set<string>()
  for (let page = 1; ; page++) {
    const path = '/user/repos?per_page=100&page=' + page
    const rows = await api<RestRepository[]>(platform, path, { signal })
    if (!Array.isArray(rows)) throw new ApiError('invalid')
    for (const row of rows) {
      const id = stableId(row?.id)
      if (!id || seen.has(id)) throw new ApiError('invalid')
      seen.add(id)
      if (platform === 'gitee' && !row.default_branch && validName(row.full_name)) {
        empty.add(id)
        continue
      }
      const repo = repository(platform, row)
      const previous = candidates.get(repo.id)
      candidates.set(repo.id, { ...previous, ...repo, evidence: previous?.evidence ?? 'unknown' })
    }
    if (rows.length < 100) break
  }
}

type Activity = {
  actor?: { id: number | string }
  created_at: string
  type: string
  repo?: RestRepository
  payload?: { action?: string }
}

function recoverable(error: unknown): error is ApiError {
  return error instanceof ApiError && !['auth', 'missing', 'cancelled', 'rate'].includes(error.code)
}

async function giteeActivity(account: Account, excluded: Set<string>, from: number, to: number, signal: AbortSignal, candidates: Map<string, Candidate>, empty: Set<string>) {
  const path = '/users/' + encodeURIComponent(account.login) + '/events'
  const events = await api<Activity[]>('gitee', path, { signal })
  if (!Array.isArray(events)) throw new ApiError('invalid')
  let complete = true
  for (const event of events) {
    if (stableId(event?.actor?.id) !== account.id) continue
    const time = Date.parse(event.created_at)
    if (!Number.isFinite(time)) continue
    const id = stableId(event.repo?.id)
    const fullName = event.repo?.full_name
    if (!id || empty.has(id) || !validName(fullName) || excluded.has('gitee:' + fullName.toLowerCase())) continue
    const qualifies = ['PushEvent', 'PullRequestReviewEvent', 'PullRequestReviewCommentEvent'].includes(event.type)
      || (event.type === 'PullRequestEvent' && event.payload?.action === 'opened')
    const existing = candidates.get(id)
    if (existing?.evidence === 'year') continue
    try {
      const repo = existing ?? await verifyRepository(account, fullName, signal)
      if (repo.id !== id) throw new ApiError('invalid')
      const evidence = qualifies && time >= from && time <= to ? 'year' : 'recent'
      candidates.set(id, { ...repo, evidence })
    } catch (error) {
      if (!recoverable(error)) throw error
      complete = false
    }
  }
  return complete
}

export async function discover(account: Account, session: Session, signal: AbortSignal) {
  const { platform } = account
  const candidates = new Map<string, Candidate>()
  const warnings: string[] = []
  let complete = true
  const from = startOfYear(session.year, session.timezone)
  const to = Math.min(Date.parse(session.cutoff), startOfYear(session.year + 1, session.timezone) - 1)
  async function attempt(source: string, load: () => Promise<void | boolean>) {
    try {
      if (await load() !== false) return
    } catch (error) {
      if (!recoverable(error)) throw error
    }
    complete = false
    warnings.push(platform + ' ' + source + '发现不完整，仍可手动补入仓库。')
  }
  if (platform === 'github') {
    warnings.push('GitHub 年度提交、PR、审查每类最多返回 100 个仓库，可能遗漏旧仓库或仅有行评论的仓库。')
    await attempt('年度贡献', () => githubContributions(from, to, signal, candidates))
  }
  const empty = new Set<string>()
  await attempt('可访问仓库', () => accessible(platform, signal, candidates, empty))
  if (empty.size) warnings.push(`已跳过 ${empty.size} 个无默认分支的仓库。`)
  if (platform === 'gitee') {
    warnings.push('Gitee 仅抽查最近一页活动，无法覆盖全年或完整审查记录，可能遗漏旧仓库。')
    const excluded = new Set(session.exclude.map(name => name.toLowerCase()))
    await attempt('近期活动', () => giteeActivity(account, excluded, from, to, signal, candidates, empty))
  }
  return { candidates: [...candidates.values()], warnings, complete }
}
