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

export async function collectCommits(
  repo: Repository, account: Account, session: Session, request: typeof api = api, signal?: AbortSignal,
) {
  if (repo.platform !== account.platform || !repo.defaultBranch) throw new ApiError('invalid')
  const name = repo.fullName.split('/').map(encodeURIComponent).join('/')
  const base = '/repos/' + name
  const branch = await request<{ commit: { sha: string } }>(
    repo.platform, base + '/branches/' + encodeURIComponent(repo.defaultBranch), { signal },
  )
  const head = fullSha(branch?.commit?.sha)
  const graph = new Map<string, string[]>()
  const commits: Commit[] = []
  for (let pages = 1; ; pages++) {
    const path = base + '/commits?sha=' + head + '&per_page=100&page=' + pages
    const rows = await request<Entry[]>(repo.platform, path, { signal })
    if (!Array.isArray(rows) || rows.length > 100) throw new ApiError('invalid')
    const before = graph.size
    for (const row of rows) {
      const sha = fullSha(row?.sha)
      if (graph.has(sha)) continue
      if (!Array.isArray(row.parents)) throw new ApiError('invalid')
      const parents = row.parents.map(parent => fullSha(parent?.sha))
      graph.set(sha, parents)
      const authorId = row.author?.id
      if (parents.length > 1 || authorId == null) continue
      if (typeof authorId !== 'string' && !Number.isSafeInteger(authorId)) throw new ApiError('invalid')
      if (String(authorId) !== account.id) continue
      const authoredAt = row.commit?.author?.date
      if (typeof authoredAt !== 'string' || !Number.isFinite(Date.parse(authoredAt))) throw new ApiError('invalid')
      if (!inYear(authoredAt, session)) continue
      if (typeof row.commit.message !== 'string') throw new ApiError('invalid')
      commits.push({
        sha, authorId: account.id, authoredAt, parentCount: parents.length,
        title: row.commit.message.split(/[\r\n\u2028\u2029]/, 1)[0],
        url: 'https://' + repo.platform + '.com/' + name + '/commit/' + sha,
      })
    }
    if (rows.length && before === graph.size) throw new ApiError('invalid')
    if (rows.length < 100) {
      verifyGraph(head, graph)
      const termination = rows.length ? 'short-page' : 'empty-page'
      return { head, pages, requests: pages + 1, termination, commits }
    }
  }
}
