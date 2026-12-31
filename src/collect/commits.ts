import { authoredTips } from '../providers/github.js'
import type { Session } from '../cli/session.js'
import type { Repository } from '../providers/discovery.js'
import type { Account } from '../providers/identity.js'
import { api, ApiError } from '../providers/process.js'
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
) {
  if (repo.platform !== account.platform || !repo.defaultBranch) throw new ApiError('invalid')
  const name = repo.fullName.split('/').map(encodeURIComponent).join('/')
  const base = '/repos/' + name
  const branches = new Map<string, string>()
  let requests = 0
  for (let page = 1; ; page++) {
    const path = base + '/branches?per_page=100&page=' + page
    const rows = await request<{ name: string, commit: { sha: string } }[]>(repo.platform, path, { signal })
    requests++
    if (!Array.isArray(rows) || rows.length > 100) throw new ApiError('invalid')
    for (const row of rows) {
      if (typeof row?.name !== 'string' || !row.name || /[\x00-\x20\x7f]/.test(row.name) || branches.has(row.name)) {
        throw new ApiError('invalid')
      }
      branches.set(row.name, fullSha(row.commit?.sha))
    }
    if (rows.length < 100) break
  }
  const head = branches.get(repo.defaultBranch)
  if (!head) throw new ApiError('invalid')
  const covered = new Set<string>()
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

  async function history(tip: string, size: number) {
    const graph = new Map<string, string[]>()
    const missing = new Set([tip])
    const found: Commit[] = []
    const seen = new Set<string>()
    for (let page = 1; ; page++) {
      if (stop.aborted) throw new ApiError('cancelled')
      const path = base + '/commits?sha=' + tip + '&per_page=' + size + '&page=' + page
      const rows = await request<Entry[]>(repo.platform, path, { signal: stop })
      if (!Array.isArray(rows) || rows.length > size) throw new ApiError('invalid')
      requests++
      pages++
      if (pages % 50 === 0) report()
      const before = seen.size
      for (const row of rows) {
        const sha = fullSha(row?.sha)
        if (seen.has(sha)) continue
        seen.add(sha)
        if (covered.has(sha)) continue
        if (!Array.isArray(row.parents)) throw new ApiError('invalid')
        const parents = row.parents.map(parent => fullSha(parent?.sha))
        const pending = parents.filter(parent => !covered.has(parent))
        graph.set(sha, pending)
        missing.delete(sha)
        for (const parent of pending) if (!graph.has(parent)) missing.add(parent)
        const commit = attributedCommit(row, sha, account, session, name)
        if (commit) found.push(commit)
      }
      if (rows.length && before === seen.size) throw new ApiError('invalid')
      if (rows.length < size || (tip !== head && !missing.size)) {
        verifyGraph(tip, graph)
        const end = rows.length === size ? 'covered' : rows.length ? 'short-page' : 'empty-page'
        return { graph, found, end }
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
    termination = result.end
  }

  if (tips.length > 10) report()
  accept(await history(tips[0], 100))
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
  return { head, pages, requests, termination, commits }
}
