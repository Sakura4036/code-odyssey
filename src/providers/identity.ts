import type { Platform } from '../cli/args.js'
import { api, ApiError } from './process.js'

export interface Account {
  platform: Platform
  id: string
  login: string
}

export async function identity(platform: Platform, signal?: AbortSignal, request = api): Promise<Account> {
  const user = await request<{ id?: unknown, login?: unknown } | null>(platform, '/user', { signal })
  const id = user?.id
  const login = user?.login
  const validId = typeof id === 'number' ? Number.isSafeInteger(id) && id > 0
    : typeof id === 'string' && /^[1-9]\d*$/.test(id)
  if (!validId || typeof login !== 'string' || !login || /[\s\p{Cc}\p{Cf}]/u.test(login)) {
    throw new ApiError('invalid')
  }
  return { platform, id: String(id), login }
}
