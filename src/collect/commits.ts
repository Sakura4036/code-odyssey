import { authoredTips } from '../providers/github.js'
import type { Session } from '../cli/session.js'
import type { Repository } from '../providers/discovery.js'
import type { Account } from '../providers/identity.js'
import { api, ApiError } from '../providers/process.js'
import { indexedHistory, type Segment } from './gitee-history.js'
import { inYear } from './window.js'

export interface Commit {
  sha: string
  authorId: string
  authoredAt: string
  parentCount: number
  title: string
  url: string
  stats?: { additions: number, deletions: number }
}

export interface FastHistory {
  graph?: [string, string[]][]
  index?: Segment[]
  authors?: () => Promise<string[]>
  commits?: Commit[]
  future?: boolean
  imported?: boolean
  inactive?: () => Promise<boolean>
  integrated?: (primary: Set<string>) => Promise<boolean>
}

interface Branch {
  name: string
  commit: { sha: string, commit?: { author?: { email?: string, date?: string }, committer?: { date?: string } } }
}

interface Entry {
  sha: string
  parents: { sha: string }[]
  author: { id: number | string } | null
  commit: { author: { date: string }, message: string }
}

function fullSha(value: unknown): string {
  if (typeof value !== 'string' || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(value)) throw new ApiError('invalid')
  return value.toLowerCase()
}

function verifyGraph(head: string, graph: Map<string, string[]>) {
  const children = new Map<string, number>()
  for (const parents of graph.values()) {
    for (const parent of parents) children.set(parent, (children.get(parent) ?? 0) + 1)
  }
  if (children.has(head)) throw new ApiError('invalid')
  const pending = [head]
  let visited = 0
  while (pending.length) {
    const parents = graph.get(pending.pop()!)
    if (!parents) throw new ApiError('invalid')
    visited++
    for (const parent of parents) {
      const remaining = children.get(parent)! - 1
      children.set(parent, remaining)
      if (remaining === 0) pending.push(parent)
    }
  }
  if (visited !== graph.size) throw new ApiError('invalid')
}

function attributedCommit(row: Entry, sha: string, account: Account, session: Session, name: string): Commit | undefined {
  const authorId = row.author?.id
  if (authorId == null) return
  if (typeof authorId !== 'string' && !Number.isSafeInteger(authorId)) throw new ApiError('invalid')
  if (String(authorId) !== account.id) return
  const authoredAt = row.commit?.author?.date
  if (typeof authoredAt !== 'string' || !Number.isFinite(Date.parse(authoredAt))) throw new ApiError('invalid')
  if (!inYear(authoredAt, session)) return
  if (typeof row.commit.message !== 'string') throw new ApiError('invalid')
  return {
    sha, authorId: account.id, authoredAt, parentCount: row.parents.length,
    title: row.commit.message.split(/[\r\n\u2028\u2029]/, 1)[0],
    url: 'https://' + account.platform + '.com/' + name + '/commit/' + sha,
  }
}

export async function collectCommits(
  repo: Repository, account: Account, session: Session, request: typeof api = api, signal?: AbortSignal, progress?: (message: string) => void,
  fast?: FastHistory,
) {
  if (repo.platform !== account.platform || !repo.defaultBranch) throw new ApiError('invalid')
  const name = repo.fullName.split('/').map(encodeURIComponent).join('/')
  const base = '/repos/' + name
  const memo = session.fast && repo.platform === 'gitee' ? fast : undefined
  const created = Date.parse(repo.createdAt ?? '')
  const span = Date.parse(repo.pushedAt ?? '') - created
  let bulkImport = !!memo?.inactive && span >= 0 && span <= 3600000
  const branches = new Map<string, string>()
  const headEmails = new Map<string, string>()
  const since = Date.UTC(session.year - 1, 11, 1)
  const until = Date.UTC(session.year + 1, 1, 1)
  const window = memo ? '&since=' + encodeURIComponent(new Date(since).toISOString()) +
    '&until=' + encodeURIComponent(new Date(until).toISOString()) : ''
  let requests = 0
  for (let page = 1; ; page++) {
    const path = base + '/branches?per_page=100&page=' + page
    const rows = await request<Branch[]>(repo.platform, path, { signal })
    requests++
    if (!Array.isArray(rows) || rows.length > 100) throw new ApiError('invalid')
    for (const row of rows) {
      if (typeof row?.name !== 'string' || !row.name || /[\x00-\x20\x7f]/.test(row.name) || branches.has(row.name)) {
        throw new ApiError('invalid')
      }
      const sha = fullSha(row.commit?.sha)
      branches.set(row.name, sha)
      const author = row.commit.commit?.author
      if (memo && typeof author?.email === 'string' && author.email) {
        const at = Date.parse(author.date ?? '')
        headEmails.set(sha, at < since || at > until ? '' : author.email.toLowerCase())
      }
      if (bulkImport) bulkImport = Date.parse(row.commit.commit?.committer?.date ?? '') < created
    }
    if (rows.length < 100) break
  }
  const head = branches.get(repo.defaultBranch)
  if (!head) throw new ApiError('invalid')
  const graphCache = new Map(memo?.graph)
  const covered = new Set(graphCache.keys())
  const observed = new Map<string, Commit | undefined>()
  const known = new Map(memo?.commits?.map(commit => [commit.sha, commit]))
  function reconcile(reachable: Set<string>) {
    return [...reachable].flatMap(sha => (observed.has(sha) ? observed.get(sha) : known.get(sha)) ?? [])
  }
  const commits: Commit[] = []
  const controller = new AbortController()
  const stop = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal
  let tips = [...new Set([head, ...branches.values()])]
  if (repo.platform === 'github' && repo.large) {
    const { hits, calls } = await authoredTips(repo, account, tips, request, stop, progress)
    requests += calls
    if (!hits.length) return { head, pages: 0, requests, termination: 'no-author', commits }
    tips = hits
  }
  let pages = 0
  let termination = ''
  let finished = 0
  function report() {
    progress?.(`${repo.platform}:${repo.fullName} 已核实分支头 ${finished}/${tips.length}，已读 ${pages} 页提交`)
  }

  async function read(tip: string, size: number, page: number, author?: string) {
    const path = base + '/commits?sha=' + tip + '&per_page=' + size + '&page=' + page +
      (author ? '&author=' + encodeURIComponent(author) + window : '')
    const rows = await request<Entry[]>(repo.platform, path, { signal: stop })
    if (!Array.isArray(rows) || rows.length > size) throw new ApiError('invalid')
    requests++
    pages++
    if (pages % 50 === 0) report()
    return rows
  }

  function attributed(row: Entry, sha: string) {
    const commit = attributedCommit(row, sha, account, session, name)
    if (memo) {
      if (observed.has(sha) && !!commit !== !!observed.get(sha)) throw new ApiError('invalid')
      observed.set(sha, commit)
      if (String(row.author?.id) === account.id && Date.parse(row.commit.author.date) > Date.parse(session.cutoff)) {
        memo.future = true
      }
    }
    return commit
  }

  bulkImport &&= tips.length >= 200
  if (bulkImport && memo?.authors && headEmails.size) {
    const emails = new Set(headEmails.values())
    if ((await memo.authors()).some(email => emails.has(email))) bulkImport = false
  }
  if (memo?.authors && !memo.graph && headEmails.size && !bulkImport) {
    const mine = (sha: string) => observed.has(sha) ? !!observed.get(sha) : known.has(sha)
    const indexed = await indexedHistory(tips, headEmails, memo, async (tip, size, page, author) => {
      const rows = await read(tip, size, page, author)
      return rows.map(row => {
        const sha = fullSha(row?.sha)
        if (!Array.isArray(row.parents)) throw new ApiError('invalid')
        attributed(row, sha)
        return { sha, parents: row.parents.map(parent => fullSha(parent?.sha)) }
      })
    }, () => controller.abort(), n => { finished = n }, mine)
    if (indexed) {
      const skipped = memo.index?.[0]?.deferred?.length
      if (skipped) {
        progress?.(`gitee:${repo.fullName} 发起的 PR 已合并，已知推送均在默认分支，抽查未发现额外提交，略过 ${skipped} 个其他作者的侧分支历史。`)
      }
      if (tips.length > 10 || pages >= 50) report()
      memo.commits = reconcile(indexed)
      return { head, pages, requests, termination: pages ? 'indexed' : 'cached', commits: memo.commits }
    }
    progress?.(`gitee:${repo.fullName} 作者筛选不可用，改为遍历完整提交历史。`)
    memo.index = undefined
    finished = 0
  }

  async function history(tip: string, size: number) {
    const graph = new Map<string, string[]>()
    const edges = new Map<string, string[]>()
    const missing = new Set([tip])
    const found: Commit[] = []
    const seen = new Set<string>()
    for (let page = 1; ; page++) {
      if (stop.aborted) throw new ApiError('cancelled')
      const rows = await read(tip, size, page)
      const before = seen.size
      for (const row of rows) {
        const sha = fullSha(row?.sha)
        if (seen.has(sha)) continue
        seen.add(sha)
        if (covered.has(sha) && !memo) continue
        if (!Array.isArray(row.parents)) throw new ApiError('invalid')
        const parents = row.parents.map(parent => fullSha(parent?.sha))
        const commit = attributed(row, sha)
        if (covered.has(sha)) continue
        if (memo) edges.set(sha, parents)
        const pending = parents.filter(parent => !covered.has(parent))
        graph.set(sha, pending)
        missing.delete(sha)
        for (const parent of pending) if (!graph.has(parent)) missing.add(parent)
        if (commit) found.push(commit)
      }
      if (rows.length && before === seen.size) throw new ApiError('invalid')
      if (bulkImport && tip === head && page === 1 && rows.length === 100 &&
          !graphCache.size && graph.has(head) && !found.length && await memo!.inactive!()) {
        memo!.imported = true
        progress?.(`gitee:${repo.fullName} 疑似批量导入，${tips.length} 个分支头均早于建仓，本人动态和首 100 条历史无命中，略过更早历史及侧分支。`)
        return { graph, found, end: 'import', edges }
      }
      if (rows.length < size || ((tip !== head || memo) && !missing.size)) {
        verifyGraph(tip, graph)
        const end = rows.length === size ? 'covered' : rows.length ? 'short-page' : 'empty-page'
        return { graph, found, end, edges }
      }
      if (size < 100) {
        size = 100
        page = 0
      }
    }
  }

  function accept(result: Awaited<ReturnType<typeof history>>) {
    for (const c of result.found) if (!covered.has(c.sha)) commits.push(c)
    for (const sha of result.graph.keys()) covered.add(sha)
    for (const [sha, parents] of result.edges) graphCache.set(sha, parents)
    termination = result.end
  }

  if (tips.length > 10) report()
  if (!covered.has(tips[0])) accept(await history(tips[0], 100))
  else termination = 'cached'
  if (memo?.imported) return { head, pages, requests, termination, commits: [] }
  const remaining = tips.slice(1).filter(tip => !covered.has(tip))
  finished = tips.length - remaining.length
  const width = repo.platform === 'gitee' ? 3 : 5
  let narrow = repo.platform === 'gitee' && remaining.length >= 12
  for (let i = 0; i < remaining.length; i += width) {
    const batch = remaining.slice(i, i + width)
    const pending = batch.filter(tip => !covered.has(tip)).map(tip => history(tip, narrow ? 10 : 100))
    try {
      const results = await Promise.all(pending)
      for (const result of results) accept(result)
      if (results.length && results.every(r => r.graph.size > 10)) narrow = false
    } catch (error) {
      controller.abort()
      await Promise.allSettled(pending)
      throw error
    }
    finished += batch.length
  }
  if (tips.length > 10 || pages >= 50) report()
  if (memo) {
    const reachable = new Set(tips)
    for (const sha of reachable) {
      const parents = graphCache.get(sha)
      if (!parents) throw new ApiError('invalid')
      for (const parent of parents) reachable.add(parent)
    }
    memo.graph = [...reachable].map(sha => [sha, graphCache.get(sha)!])
    memo.commits = reconcile(reachable)
    return { head, pages, requests, termination, commits: memo.commits }
  }
  return { head, pages, requests, termination, commits }
}
