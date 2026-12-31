import { createRequire } from 'node:module'
import { awards } from '../analysis/awards.js'
import type { Facts } from '../analysis/facts.js'
import { personality } from '../analysis/personality.js'
import { selectStories } from '../analysis/stories/index.js'
import type { Session } from '../cli/session.js'
import { content } from '../content/index.js'

export const version: string = createRequire(import.meta.url)('../../package.json').version

export function createReport(facts: Facts, session: Session) {
  const account = session.accounts.find(a => a.platform === 'github') ?? session.accounts[0]
  const { primary, traits, radar, radarDetails, nightHabit } = personality(facts)
  const { achievements, representative, hidden } = awards(facts)
  const { stories, reserve } = selectStories(facts, session, primary.id)
  return {
    version, nickname: account.login, facts: facts.display, rulesVersion: content.version,
    stories, reserve, primary, traits, radar, radarDetails, nightHabit, achievements, representative, hidden, decor: content.decor,
  }
}

export type Report = ReturnType<typeof createReport>

export function serializeForScript(report: Report) {
  return JSON.stringify(report).replace(/[<>&\u2028\u2029]/g, char =>
    '\\u' + char.charCodeAt(0).toString(16).padStart(4, '0'))
}
