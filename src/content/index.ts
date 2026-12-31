import { readFileSync } from 'node:fs'
import type { Content } from './types.js'

export type * from './types.js'
export const content: Content = JSON.parse(readFileSync(new URL('../../dist/content.json', import.meta.url), 'utf8'))
