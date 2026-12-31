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
  large?: boolean
  createdAt?: string
  pushedAt?: string
  updatedAt?: string
  openIssues?: number
}

export interface Candidate extends Repository {
  evidence: 'year' | 'recent' | 'unknown'
}

type RestRepository = {
  node_id?: string
  stargazers_count?: number
  open_issues_count?: number
  created_at?: string
  pushed_at?: string
  updated_at?: string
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
  if (platform === 'gitee') {
    if (typeof raw.created_at === 'string' && Number.isFinite(Date.parse(raw.created_at))) result.createdAt = raw.created_at
    if (typeof raw.pushed_at === 'string' && Number.isFinite(Date.parse(raw.pushed_at))) result.pushedAt = raw.pushed_at
    if (typeof raw.updated_at === 'string' && Number.isFinite(Date.parse(raw.updated_at))) result.updatedAt = raw.updated_at
    if (Number.isSafeInteger(raw.open_issues_count)) result.openIssues = raw.open_issues_count
  }
  if (platform === 'github' && Math.max(raw.stargazers_count ?? 0, raw.open_issues_count ?? 0) >= 1000) result.large = true
  if (typeof raw.language === 'string' && raw.language) result.language = raw.language
  if (typeof raw.fork === 'boolean') result.fork = raw.fork
  const parentId = stableId(raw.parent?.id)
  if (parentId && parentId !== id) result.parentId = parentId
  return result
}

export async function verifyRepository(account: Account, fullName: string, signal: AbortSignal, request = api): Promise<Repository> {
  if (!validName(fullName)) throw new ApiError('invalid')
  const path = '/repos/' + fullName.split('/').map(encodeURIComponent).join('/')
  const result = repository(account.platform, await request<RestRepository>(account.platform, path, { signal }))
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

const groups = ['commitContributionsByRepository', 'issueContributionsByRepository', 'pullRequestContributionsByRepository', 'pullRequestReviewContributionsByRepository']
type Contribution = {
  repository: {
    databaseId: number
    nameWithOwner: string
    defaultBranchRef?: { name: string }
    primaryLanguage?: { name: string }
    isFork?: boolean
    stargazerCount?: number
    parent?: { databaseId: number }
  }
}

interface Hints {
  viewerId?: string
  nodes: Map<string, string>
}

async function githubContributions(account: Account, from: number, to: number, signal: AbortSignal, candidates: Map<string, Candidate>, hints: Hints, request: typeof api) {
  const repoFields = 'repository { databaseId nameWithOwner defaultBranchRef{name} primaryLanguage{name} stargazerCount isFork parent{databaseId} }'
  const fields = groups.map(key => `${key}(maxRepositories:100) { ${repoFields} }`)
  const query = `query { viewer {
    id databaseId
    pullRequests(first:100,orderBy:{field:CREATED_AT,direction:DESC}) { nodes { createdAt ${repoFields} } }
    contributionsCollection(from:"${new Date(from).toISOString()}",to:"${new Date(to).toISOString()}") {
      ${fields.join('\n')}
    }
  } }`
  const response = await request<{
    data: { viewer: {
      id?: string
      databaseId?: number
      pullRequests?: { nodes: (Contribution & { createdAt: string })[] }
      contributionsCollection: Record<string, Contribution[]>
    } }
    errors?: unknown[]
  }>('github', 'graphql', { query, signal })
  const viewer = response?.data?.viewer
  if (viewer?.databaseId != null && stableId(viewer.databaseId) !== account.id) throw new ApiError('auth')
  const verified = stableId(viewer?.databaseId) === account.id
  if (verified && typeof viewer.id === 'string') hints.viewerId = viewer.id
  const collection = viewer?.contributionsCollection
  let complete = !response?.errors?.length
  function add(entry: Contribution, evidence: Candidate['evidence']) {
    const raw = entry?.repository
    try {
      const repo = repository('github', {
        id: raw?.databaseId, full_name: raw?.nameWithOwner, default_branch: raw?.defaultBranchRef?.name,
        language: raw?.primaryLanguage?.name, stargazers_count: raw?.stargazerCount, fork: raw?.isFork, parent: { id: raw?.parent?.databaseId },
      })
      if (candidates.get(repo.id)?.evidence !== 'year') candidates.set(repo.id, { ...repo, evidence })
    } catch (error) {
      if (!(error instanceof ApiError)) throw error
      complete = false
    }
  }
  for (const key of groups) {
    const entries = collection?.[key]
    if (!Array.isArray(entries)) {
      complete = false
      continue
    }
    for (const entry of entries) add(entry, 'year')
  }
  if (verified && Array.isArray(viewer.pullRequests?.nodes)) {
    for (const entry of viewer.pullRequests.nodes) {
      const time = Date.parse(entry?.createdAt)
      add(entry, time >= from && time <= to ? 'year' : 'recent')
    }
  }
  return complete
}

async function accessible(platform: Platform, signal: AbortSignal, candidates: Map<string, Candidate>, empty: Set<string>, hints: Hints, request: typeof api) {
  const seen = new Set<string>()
  for (let page = 1; ; page++) {
    const path = '/user/repos?per_page=100&page=' + page
    const rows = await request<RestRepository[]>(platform, path, { signal })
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
      if (platform === 'github' && typeof row.node_id === 'string' && row.node_id) hints.nodes.set(id, row.node_id)
      const previous = candidates.get(repo.id)
      candidates.set(repo.id, { ...previous, ...repo, evidence: previous?.evidence ?? 'unknown' })
    }
    if (rows.length < 100) break
  }
}

type HistoryNode = {
  databaseId: number
  defaultBranchRef?: { target?: { history?: { nodes: {
    authoredDate: string
    author?: { user?: { databaseId: number } }
  }[] } } }
}

async function githubHistory(account: Account, from: number, to: number, signal: AbortSignal, candidates: Map<string, Candidate>, hints: Hints, excluded: Set<string>, request: typeof api) {
  const pending = [...hints.nodes].filter(([id]) => {
    const repo = candidates.get(id)!
    const name = repo.fullName.toLowerCase()
    return repo.evidence !== 'year' && !excluded.has(id) && !excluded.has(name) && !excluded.has('github:' + name)
  })
  if (!pending.length) return true
  if (!hints.viewerId) return false
  let complete = true
  for (let i = 0; i < pending.length; i += 20) {
    const batch = new Map(pending.slice(i, i + 20))
    const query = `query { nodes(ids:${JSON.stringify([...batch.values()])}) { ... on Repository {
      databaseId defaultBranchRef { target { ... on Commit {
        history(first:5,author:{id:${JSON.stringify(hints.viewerId)}}) {
          nodes { authoredDate author { user { databaseId } } }
        }
      } } }
    } } }`
    const response = await request<{ data: { nodes: HistoryNode[] }, errors?: unknown[] }>('github', 'graphql', { query, signal })
    if (response?.errors?.length) complete = false
    const nodes = response?.data?.nodes
    if (!Array.isArray(nodes)) return false
    for (const node of nodes) {
      const id = stableId(node?.databaseId)
      if (!id || !batch.delete(id)) continue
      const commits = node.defaultBranchRef?.target?.history?.nodes
      if (!Array.isArray(commits)) continue
      const repo = candidates.get(id)!
      for (const commit of commits) {
        if (stableId(commit?.author?.user?.databaseId) !== account.id) continue
        const time = Date.parse(commit.authoredDate)
        if (!Number.isFinite(time)) continue
        repo.evidence = time >= from && time <= to ? 'year' : 'recent'
        if (repo.evidence === 'year') break
      }
    }
    if (batch.size) complete = false
  }
  return complete
}

type Activity = {
  actor?: { id: number | string }
  created_at: string
  type: string
  repo?: RestRepository
  payload?: { action?: string }
}

function recoverable(error: unknown): error is ApiError {
  return error instanceof ApiError && !error.stopsPlatform && !['cancelled', 'rate'].includes(error.code)
}

async function giteeActivity(account: Account, excluded: Set<string>, from: number, to: number, signal: AbortSignal, candidates: Map<string, Candidate>, empty: Set<string>, request: typeof api) {
  const path = '/users/' + encodeURIComponent(account.login) + '/events'
  const events = await request<Activity[]>('gitee', path, { signal })
  if (!Array.isArray(events)) throw new ApiError('invalid')
  let complete = true
  for (const event of events) {
    if (stableId(event?.actor?.id) !== account.id) continue
    const time = Date.parse(event.created_at)
    if (!Number.isFinite(time)) continue
    const id = stableId(event.repo?.id)
    const fullName = event.repo?.full_name
    if (!id || empty.has(id) || !validName(fullName)) continue
    const name = fullName.toLowerCase()
    if (excluded.has(id) || excluded.has(name) || excluded.has('gitee:' + name)) continue
    const qualifies = ['PushEvent', 'PullRequestReviewEvent', 'PullRequestReviewCommentEvent'].includes(event.type)
      || (event.type === 'PullRequestEvent' && event.payload?.action === 'opened')
    const existing = candidates.get(id)
    if (existing?.evidence === 'year') continue
    try {
      const repo = existing ?? await verifyRepository(account, fullName, signal, request)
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

export async function discover(account: Account, session: Session, signal: AbortSignal, savedExclusions = new Set<string>(), request = api) {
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
  const hints: Hints = { nodes: new Map() }
  const excluded = new Set([...savedExclusions, ...session.exclude.map(name => name.toLowerCase())])
  if (platform === 'github') {
    warnings.push('GitHub 按年度提交、创建任务、发起 PR 和审查查找候选，每类最多 100 个仓库。仅在其他分支提交、执行合并或发表行评论的仓库可能遗漏，可手动补入。')
    await attempt('年度贡献', () => githubContributions(account, from, to, signal, candidates, hints, request))
  }
  const empty = new Set<string>()
  await attempt('可访问仓库', () => accessible(platform, signal, candidates, empty, hints, request))
  if (platform === 'github') {
    warnings.push('GitHub 仅补查最近 100 个本人 PR 和各可查询默认分支最近 5 条本人提交，可能漏掉往年贡献。')
    await attempt('默认分支提交', () => githubHistory(account, from, to, signal, candidates, hints, excluded, request))
  }
  if (empty.size) warnings.push(`已跳过 ${empty.size} 个无默认分支的仓库。`)
  if (platform === 'gitee') {
    warnings.push('Gitee 仅抽查最近一页活动，可能遗漏旧仓库或仅有任务、合并、审查的仓库，可手动补入。')
    await attempt('近期活动', () => giteeActivity(account, excluded, from, to, signal, candidates, empty, request))
  }
  warnings.push('以上仅用于发现候选，确认范围后再按所选仓库的全部可见远端分支和年度协作记录统计。')
  return { candidates: [...candidates.values()], warnings, complete }
}
