import { ApiError, type api } from '../providers/process.js'
import type { FastHistory } from './commits.js'

export interface Segment {
  tip: string
  covered: string[]
  joins: string[]
  deferred?: string[]
}

export interface IndexedRow {
  sha: string
  parents: string[]
}

type Page = (tip: string, size: number, page: number, author?: string) => Promise<IndexedRow[]>

export async function confirmedAuthors(request: typeof api, signal: AbortSignal) {
  let rows: { email: string, state: string }[]
  try {
    rows = await request('gitee', '/emails', { signal })
  } catch (error) {
    if (error instanceof ApiError && ['forbidden', 'not-found', 'invalid'].includes(error.code)) return []
    throw error
  }
  if (!Array.isArray(rows) || rows.length > 3) return []
  const authors = new Set<string>()
  for (const row of rows) {
    if (row?.state !== 'confirmed') continue
    if (typeof row.email !== 'string' || row.email.length > 254 || !/^[\w.+%-]+@[\w.-]+$/.test(row.email)) return []
    authors.add(row.email.toLowerCase())
  }
  return [...authors]
}

async function advance(tip: string, old: Segment, read: Page) {
  const bySha = new Map<string, IndexedRow>()
  const previous = new Set(old.covered)
  const pending = new Set([tip])
  for (let page = 1; page <= 4; page++) {
    const rows = await read(tip, 10, page)
    const before = bySha.size
    for (const row of rows) bySha.set(row.sha, row)
    if (before === bySha.size || !bySha.has(tip)) return
    let missing = false
    for (const sha of pending) {
      if (previous.has(sha)) continue
      const row = bySha.get(sha)
      if (!row) missing = true
      else for (const parent of row.parents) pending.add(parent)
    }
    if (!missing) {
      if (!pending.has(old.tip)) return
      for (const sha of previous) pending.add(sha)
      return { tip, covered: [...pending], joins: [] }
    }
    if (rows.length < 10) return
  }
}

export async function indexedHistory(
  tips: string[], headEmails: Map<string, string>, memo: FastHistory, read: Page,
  cancel: () => void, progress: (n: number) => void, mine: (sha: string) => boolean,
) {
  const previous = new Map(memo.index?.map(segment => [segment.tip, segment]))
  const covered = new Set<string>()
  const segments: Segment[] = []
  let authors: string[] | undefined

  async function batch<T>(tasks: Promise<T>[]) {
    try {
      return await Promise.all(tasks)
    } catch (error) {
      cancel()
      await Promise.allSettled(tasks)
      throw error
    }
  }

  async function scan(tip: string): Promise<Segment | undefined> {
    const primary = tip === tips[0]
    const old = previous.get(tip)
    if (old && old.joins.every(sha => covered.has(sha))) return old
    if (primary && memo.index?.[0]) {
      const result = await advance(tip, memo.index[0], read)
      if (result) return result
    }
    authors ??= await memo.authors!()
    if (!authors.length) return
    const found = new Set<string>()
    const joins = new Set<string>()
    for (const author of authors) {
      const seen = new Set<string>()
      let size = primary ? 100 : 4
      let page = 1
      let ended = false
      while (!ended) {
        const width = primary && page > 2 ? 2 : 1
        const pages = await batch(Array.from({ length: width }, (_, i) => read(tip, size, page + i, author)))
        for (const [i, rows] of pages.entries()) {
          if (rows.length < size && pages[i + 1]?.length) throw new ApiError('invalid')
          const before = seen.size
          for (const row of rows) {
            seen.add(row.sha)
            found.add(row.sha)
          }
          const tail = rows.slice(-3)
          const joined = new Set(tail.map(row => row.sha)).size === 3 && tail.every(row => covered.has(row.sha))
          if (rows.length && seen.size === before) throw new ApiError('invalid')
          if (rows.length < size || joined) {
            if (rows.length === size) for (const row of tail) joins.add(row.sha)
            ended = true
            break
          }
          if (size < 64 && page === 4) {
            size *= 4
            page = 2
          } else page++
        }
      }
      if (headEmails.get(tip) === author && !found.has(tip)) return
    }
    found.add(tip)
    return { tip, covered: [...found], joins: [...joins] }
  }

  const primary = await scan(tips[0])
  if (!primary) return
  segments.push(primary)
  for (const sha of primary.covered) covered.add(sha)
  const pending = tips.slice(1).filter(tip => !covered.has(tip))
  const main = new Set(primary.covered.filter(mine))
  const deferred = new Set<string>()
  const visible = new Set(tips)
  const retain = primary.deferred && [...previous.keys()].every(tip => visible.has(tip))
  if ((!previous.size || retain) && pending.length >= 48 && main.size && memo.integrated) {
    const aliases = authors ??= await memo.authors!()
    const foreign = pending.filter(tip => {
      const email = headEmails.get(tip)
      return email && aliases.length && !aliases.includes(email)
    })
    if (foreign.length >= 48 && await memo.integrated(main)) {
      if (primary.deferred) {
        const old = new Set(primary.deferred)
        for (const tip of foreign) if (old.has(tip)) deferred.add(tip)
      } else {
        for (const tip of foreign) deferred.add(tip)
        const probes = Math.max(12, Math.ceil(Math.sqrt(foreign.length)))
        for (let i = 0; i < probes; i++) deferred.delete(foreign[Math.round(i * (foreign.length - 1) / (probes - 1))])
      }
    }
  }
  let finished = tips.length - pending.length
  async function visit(list: string[]) {
    for (let i = 0; i < list.length; i += 3) {
      const group = list.slice(i, i + 3)
      const results = await batch(group.filter(tip => !covered.has(tip)).map(scan))
      for (const result of results) {
        if (!result) return false
        segments.push(result)
        for (const sha of result.covered) covered.add(sha)
      }
      finished += group.length
      progress(finished)
    }
    return true
  }
  if (!await visit(pending.filter(tip => !deferred.has(tip)))) return
  const skipped = pending.filter(tip => deferred.has(tip) && !covered.has(tip))
  if (skipped.length && [...covered].some(sha => !main.has(sha) && mine(sha))) {
    if (!await visit(skipped)) return
    skipped.length = 0
  }
  segments[0] = { ...primary, deferred: skipped.length ? skipped : undefined }
  progress(tips.length)
  memo.index = segments
  return covered
}
