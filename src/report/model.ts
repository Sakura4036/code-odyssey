import { createRequire } from 'node:module'
import type { Facts } from '../analysis/facts.js'
import type { Session } from '../cli/session.js'

export const version: string = createRequire(import.meta.url)('../../package.json').version

export function createReport(facts: Facts, session: Session) {
  const account = session.accounts.find(a => a.platform === 'github') ?? session.accounts[0]
  return { version, nickname: account.login, facts: facts.display }
}

export type Report = ReturnType<typeof createReport>
