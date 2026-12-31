import type { Repository } from './discovery.js'
import type { Account } from './identity.js'
import { type api, ApiError } from './process.js'

type Graph<T> = {
  data?: { viewer: { id: string, databaseId: number, login: string }, repository: T & { databaseId: number } }
  errors?: { type?: string }[]
}

export function githubQuery(repo: Repository, account: Account, request: typeof api, signal?: AbortSignal) {
  const [owner, name] = repo.fullName.split('/')
  return async function<T>(body: string) {
    const query = 'query($owner:String!,$name:String!){viewer{id databaseId login} repository(owner:$owner,name:$name){databaseId ' + body + '}}'
    const { data, errors } = await request<Graph<T>>('github', 'graphql', { query, variables: { owner, name }, signal })
    if (errors?.some(e => e.type === 'RATE_LIMITED')) throw new ApiError('rate')
    if (errors?.length || !data?.repository || String(data.repository.databaseId) !== repo.id) throw new ApiError('invalid')
    if (!data.viewer?.id || String(data.viewer.databaseId) !== account.id || data.viewer.login !== account.login) {
      throw new ApiError('auth')
    }
    return data
  }
}

type Head = { oid: string, history: { nodes: { oid: string }[], pageInfo: { hasNextPage: boolean } } }

export async function authoredTips(
  repo: Repository, account: Account, tips: string[], request: typeof api, signal?: AbortSignal, progress?: (s: string) => void,
) {
  const controller = new AbortController()
  const stop = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal
  const query = githubQuery(repo, account, request, stop)
  const { viewer } = await query('')
  const author = JSON.stringify(viewer.id)
  const hits = new Set<string>()
  let completed = 0
  const batches = Array.from({ length: Math.ceil(tips.length / 20) }, (_, i) => tips.slice(i * 20, i * 20 + 20))
  const pending = batches.values()
  async function worker() {
    for (const batch of pending) {
      if (stop.aborted) throw new ApiError('cancelled')
      const selections = batch.map((id, j) =>
        `b${j}:object(oid:"${id}"){...on Commit{oid history(first:1,author:{id:${author}}){nodes{oid} pageInfo{hasNextPage}}}}`)
      const { repository } = await query<Record<string, Head>>(selections.join(' '))
      for (const [j, tip] of batch.entries()) {
        const head = repository['b' + j]
        const history = head?.history
        if (head?.oid !== tip || !Array.isArray(history?.nodes) || history.nodes.length > 1) throw new ApiError('invalid')
        if (history.nodes.length) hits.add(tip)
        else if (history.pageInfo?.hasNextPage !== false) throw new ApiError('invalid')
      }
      completed += batch.length
      progress?.(`github:${repo.fullName} 作者检查 ${completed}/${tips.length}，命中分支头 ${hits.size}`)
    }
  }
  const workers = [worker(), worker()]
  try {
    await Promise.all(workers)
  } catch (error) {
    controller.abort()
    await Promise.allSettled(workers)
    throw error
  }
  return { hits: tips.filter(tip => hits.has(tip)), calls: 1 + batches.length }
}

type Actor = { login: string, databaseId?: number }
export type GithubIssue = { number: number, author: Actor | null, createdAt: string }
export type GithubPull = GithubIssue & {
  mergedAt: string | null, mergedBy: Actor | null, state: string,
  reviews: { totalCount: number, nodes: { databaseId: number, author: Actor, state: string, submittedAt: string }[] }
}

type Connection<T> = {
  pageInfo: { hasNextPage: boolean, endCursor: string | null }, nodes: T[], totalCount: number
}

export async function* githubPages<K extends 'issues' | 'pullRequests'>(
  query: ReturnType<typeof githubQuery>, key: K, login: string,
) {
  type Row = K extends 'issues' ? GithubIssue : GithubPull
  const cursors = new Set<string>()
  const seen = new Set<number>()
  const actor = '{login ...on User{databaseId}}'
  const user = JSON.stringify(login)
  const filters = key === 'issues' ? ',filterBy:{createdBy:' + user + '}' : ''
  const details = key === 'issues' ? '' :
    `state mergedAt mergedBy${actor} reviews(first:100,author:${user}){totalCount nodes{databaseId state submittedAt author${actor}}}`
  let cursor = ''
  let expected: number | undefined
  for (;;) {
    const after = cursor ? ',after:' + JSON.stringify(cursor) : ''
    const response = await query<Record<K, Connection<Row>>>(
      `${key}(first:100,orderBy:{field:CREATED_AT,direction:ASC}${filters}${after}){
        totalCount pageInfo{hasNextPage endCursor} nodes{number createdAt author${actor} ${details}}}`)
    const page = response.repository[key]
    if (!Array.isArray(page?.nodes) || page.nodes.length > 100 || !Number.isSafeInteger(page.totalCount) ||
        page.totalCount < 0 || typeof page.pageInfo?.hasNextPage !== 'boolean') throw new ApiError('invalid')
    expected ??= page.totalCount
    for (const row of page.nodes) {
      if (!Number.isSafeInteger(row?.number) || row.number < 1 || seen.has(row.number)) throw new ApiError('invalid')
      seen.add(row.number)
      yield row
    }
    if (!page.pageInfo.hasNextPage) {
      if (seen.size < expected || seen.size !== page.totalCount) throw new ApiError('invalid')
      return
    }
    cursor = page.pageInfo.endCursor ?? ''
    if (!page.nodes.length || !cursor || cursors.has(cursor)) throw new ApiError('invalid')
    cursors.add(cursor)
  }
}
