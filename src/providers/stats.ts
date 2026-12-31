import type { Repository } from './discovery.js'
import { api, ApiError } from './process.js'

export type Stats = { additions: number, deletions: number }

function counts(value?: Stats): Stats | ApiError {
  if (!value || !Number.isSafeInteger(value.additions) || !Number.isSafeInteger(value.deletions)
    || value.additions < 0 || value.deletions < 0) return new ApiError('invalid')
  return { additions: value.additions, deletions: value.deletions }
}

type GraphResponse = {
  data?: { repository?: Record<string, Stats & { oid: string }> }
  errors?: { type?: string, path?: string[] }[]
}

function queryFor(fullName: string, shas: string[]) {
  const [owner, name] = fullName.split('/').map(value => JSON.stringify(value))
  const fields = shas.map((sha, index) =>
    `c${index}:object(oid:${JSON.stringify(sha)}) { ... on Commit { oid additions deletions } }`)
  return `query { repository(owner:${owner},name:${name}) { ${fields.join(' ')} } }`
}

export async function fetchStats(
  repo: Repository, shas: string[], request: typeof api = api, signal?: AbortSignal,
): Promise<Map<string, Stats | ApiError>> {
  const result = new Map<string, Stats | ApiError>()
  const name = repo.fullName.split('/').map(encodeURIComponent).join('/')

  async function batch(items: string[], retryPartial: boolean): Promise<void> {
    if (signal?.aborted) throw new ApiError('cancelled')
    try {
      if (repo.platform === 'gitee') {
        const sha = items[0]
        const path = '/repos/' + name + '/commits/' + encodeURIComponent(sha)
        const detail = await request<{ sha: string, stats: Stats }>('gitee', path, { signal })
        result.set(sha, counts(detail?.sha === sha ? detail.stats : undefined))
        return
      }
      const query = queryFor(repo.fullName, items)
      const response = await request<GraphResponse>('github', 'graphql', { query, signal })
      const errors = Array.isArray(response?.errors) ? response.errors : []
      if (errors.some(e => e?.type === 'UNAUTHENTICATED')) throw new ApiError('auth')
      const limited = errors.some(e => e?.type === 'RATE_LIMITED')
      const missing: string[] = []
      for (const [index, sha] of items.entries()) {
        const key = 'c' + index
        const entry = response?.data?.repository?.[key]
        const failed = errors.some(e => e?.path?.[1] === key)
        const stats = counts(!failed && entry?.oid === sha ? entry : undefined)
        if (stats instanceof ApiError) {
          if (limited) {
            result.set(sha, new ApiError('rate'))
            continue
          }
          missing.push(sha)
        }
        result.set(sha, stats)
      }
      if (retryPartial && missing.length && missing.length < items.length) await batch(missing, false)
    } catch (error) {
      if (!(error instanceof ApiError) || ['auth', 'missing', 'cancelled'].includes(error.code)) throw error
      if (error.code === 'oversize' && items.length > 1) {
        const middle = Math.floor(items.length / 2)
        await batch(items.slice(0, middle), retryPartial)
        await batch(items.slice(middle), retryPartial)
        return
      }
      for (const sha of items) result.set(sha, error)
    }
  }

  const unique = [...new Set(shas)]
  const size = repo.platform === 'github' ? 40 : 1
  for (let i = 0; i < unique.length; i += size) await batch(unique.slice(i, i + size), true)
  return result
}
