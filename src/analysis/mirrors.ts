import type { Source } from '../collect/run.js'
import type { Repository } from '../providers/discovery.js'

export function rankOverlap(shared: number, smaller: number) {
  if (!smaller) return 'low'
  if (shared >= 10 && shared * 10 >= smaller * 9) return 'high'
  if (shared >= 5 && shared * 10 >= smaller * 7) return 'medium'
  return 'low'
}

export interface MirrorCandidate {
  left: string
  right: string
  relation: 'mirror' | 'fork' | 'siblings'
  shared: number
  smaller: number
  rank: 'high' | 'medium'
}

function relation(a: Repository, b: Repository) {
  if (a.platform !== b.platform) return 'mirror'
  if (a.parentId === b.id || b.parentId === a.id) return 'fork'
  if (a.parentId && a.parentId === b.parentId) return 'siblings'
}

export function mirrorCandidates(sources: Source[]): MirrorCandidate[] {
  const entries = sources.map(({ repo, commits }) => ({
    repo, key: `${repo.platform}:${repo.id}`, shas: new Set(commits?.map(commit => commit.sha)),
  })).filter(entry => entry.shas.size >= 5).sort((a, b) => a.key.localeCompare(b.key))

  const pairs: MirrorCandidate[] = []
  for (const [index, a] of entries.entries()) {
    for (let j = index + 1; j < entries.length; j++) {
      const b = entries[j]
      const link = relation(a.repo, b.repo)
      if (!link || a.key === b.key) continue
      const [small, large] = a.shas.size <= b.shas.size ? [a.shas, b.shas] : [b.shas, a.shas]
      let shared = 0
      for (const sha of small) if (large.has(sha)) shared++
      const rank = rankOverlap(shared, small.size)
      if (rank !== 'low') pairs.push({
        left: a.key, right: b.key, relation: link, shared, smaller: small.size, rank,
      })
    }
  }
  return pairs.sort((a, b) => Number(b.rank === 'high') - Number(a.rank === 'high')
    || b.shared / b.smaller - a.shared / a.smaller || b.shared - a.shared)
}

export function proposedGroups(selected: MirrorCandidate[]) {
  const accepted = new Set(selected.flatMap(({ left, right }) => [left + '/' + right, right + '/' + left]))
  const membership = new Map<string, string[]>()
  const skipped: MirrorCandidate[] = []
  for (const pair of selected) {
    const a = membership.get(pair.left) ?? [pair.left]
    const b = membership.get(pair.right) ?? [pair.right]
    if (a === b) continue
    if (!a.every(left => b.every(right => accepted.has(left + '/' + right)))) {
      skipped.push(pair)
      continue
    }
    const group = [...a, ...b].sort()
    for (const id of group) membership.set(id, group)
  }
  return { groups: [...new Set(membership.values())], skipped }
}
