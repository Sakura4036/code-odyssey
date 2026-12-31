#!/usr/bin/env node
const { appendFileSync } = require('node:fs')
const { basename } = require('node:path')
const { HOME, SCENARIO } = process.env
const github = basename(process.argv[1]) === 'gh'
const args = process.argv.slice(2)
const query = args.find(arg => arg.startsWith('query='))
const path = args.find(arg => arg.startsWith('/'))
const user = { id: github ? 711 : 812, login: github ? 'fable' : 'cedar', name: 'PRIVATE_REAL_NAME' }
const repo = { id: 99, full_name: 'forest/library', default_branch: 'main', language: 'TypeScript' }
const a = 'a'.repeat(40)
const b = 'b'.repeat(40)
const c = 'c'.repeat(40)
const merge = 'd'.repeat(40)
const when = '2026-01-02T01:00:00Z'
function entry(sha, date, parents) {
  return {
    sha, parents: parents.map(sha => ({ sha })),
    author: SCENARIO === 'baseline' ? user : { id: 333 },
    commit: { author: { date }, message: 'sample title\nPRIVATE_COMMIT_BODY' },
  }
}
function stats(sha) {
  if (sha === a) return { additions: 10, deletions: 3 }
  if (sha === b) return { additions: 2, deletions: 8 }
  throw new Error('Unexpected detail')
}

function respond() {
  if (path === '/user') return user
  if (path?.startsWith('/user/repos?')) return [repo]
  if (path === '/repos/forest/library') return repo
  if (query?.includes('contributionsCollection')) {
    const repository = { databaseId: repo.id, nameWithOwner: repo.full_name, defaultBranchRef: { name: 'main' } }
    return { data: { viewer: { databaseId: user.id, contributionsCollection: {
      commitContributionsByRepository: [{ repository }], pullRequestContributionsByRepository: [],
      pullRequestReviewContributionsByRepository: [],
    } } } }
  }
  if (path?.startsWith('/users/cedar/events')) return [{ repo, actor: user, created_at: when, type: 'PushEvent' }]
  if (path?.endsWith('/branches/main')) return { commit: { sha: github ? c : a } }
  if (path?.includes('/commits?')) {
    const root = entry(a, '2025-12-31T16:00:00Z', [])
    return github ? [entry(c, '2026-12-31T16:00:00Z', [merge]), entry(merge, when, [a, b]),
      entry(b, when, [a]), root] : [root]
  }
  if (path?.includes('/pulls?')) {
    if (SCENARIO === 'empty' || SCENARIO === 'baseline') return []
    return [{ user: { id: 333 }, number: 4, state: 'closed', created_at: '2025-01-01T00:00:00Z' }]
  }
  if (path?.includes('/pulls/4/comments?')) return [{ user, id: 701, path: 'x.ts', position: 3, commit_id: a, created_at: when, body: 'PRIVATE_COMMENT' }]
  if (path?.includes('/pulls/4/operate_logs')) {
    if (SCENARIO === 'partial') {
      console.error('HTTP 403 PRIVATE_TOKEN')
      process.exit(1)
    }
    return [{ user, id: 77, action_type: 'check_pass', created_at: when }]
  }
  if (query?.includes('object(oid:')) {
    appendFileSync(HOME + '/requests', 'github details\n')
    const repository = {}
    for (const [, key, oid] of query.matchAll(/(c\d+):object\(oid:"(\w+)"\)/g)) repository[key] = { oid, ...stats(oid) }
    return { data: { repository } }
  }
  if (path?.endsWith('/commits/' + a)) {
    appendFileSync(HOME + '/requests', 'gitee details\n')
    return { sha: a, stats: stats(a), files: [{ patch: 'PRIVATE_DIFF' }] }
  }
  throw new Error('Unexpected fixture request')
}

console.log(JSON.stringify(respond()))
