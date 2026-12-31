import type { Session } from '../cli/session.js'

const years = new Map<string, Intl.DateTimeFormat>()

export function inYear(value: string, session: Session): boolean {
  const time = Date.parse(value)
  if (!Number.isFinite(time) || time > Date.parse(session.cutoff)) return false
  let format = years.get(session.timezone)
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', { year: 'numeric', timeZone: session.timezone })
    years.set(session.timezone, format)
  }
  return Number(format.format(time)) === session.year
}
