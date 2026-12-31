import { createHash } from 'node:crypto'
import type { Session } from '../../../src/cli/session.js'
import type { Source } from '../../../src/collect/run.js'

const projects = ['sky-pier', 'moon-clock', 'firefly', 'ridge-path', 'night-train', 'tidal-map',
  'lighthouse', 'snow-post', 'river-bridge', 'lantern', 'whistle', 'sunrise']
const languages = ['TypeScript', 'Go', 'Rust', 'Python', 'Swift', 'Kotlin', 'Lua', 'C++']
const titles = [
  'feat: 点亮码头的灯塔', 'docs: 补上夜航示例', 'fix: 修正隧道口的光影偏移', 'test: 覆盖进出隧道的瞬间',
  'refactor: 整理星轨坐标转换', 'perf: 减少水面倒影重绘', 'build: update atlas bundle', 'style: 对齐月台时刻表',
  'fix: 修正灯塔投影的方向', 'fix: 修正灯塔投影的方向和角度', 'feat: 支持手动调节潮汐', 'docs: 记录满月前后的潮差',
]
const profiles = {
  full:   { repos: 10, days: 245, commits: 1024, pulls: 42, reviews: 55, nickname: '灯塔小满' },
  sparse: { repos: 1, days: 1, commits: 1, pulls: 0, reviews: 0, nickname: '小河' },
  collab: { repos: 3, days: 0, commits: 0, pulls: 0, reviews: 12, nickname: '行间微光' },
  night:  { repos: 3, days: 105, commits: 404, pulls: 12, reviews: 8, nickname: '月台阿灯' },
  ranger: { repos: 12, days: 138, commits: 528, pulls: 26, reviews: 16, nickname: '路过山海' },
  guard:  { repos: 5, days: 18, commits: 32, pulls: 6, reviews: 104, nickname: '白鹭' },
  heavy:  { repos: 8, days: 302, commits: 4608, pulls: 94, reviews: 86, nickname: '四季信号站' },
}

export type Profile = keyof typeof profiles

function time(day: number, hour: number, minute: number) {
  return new Date(Date.UTC(2026, 0, 1 + day, hour - 8, minute)).toISOString()
}

export function profile(name: Profile): { session: Session, sources: Source[] } {
  const config = profiles[name]
  const example = name === 'night' || name === 'ranger' || name === 'guard'
  const dual = ['full', 'ranger', 'heavy'].includes(name)
  const session: Session = {
    mode: 'generate', year: 2026, timezone: 'Asia/Shanghai', cutoff: '2026-12-31T15:59:59.999Z',
    platforms: dual ? ['github', 'gitee'] : ['github'],
    accounts: [{ platform: 'github', id: '701', login: config.nickname }],
    output: '.', noOpen: true, refresh: false, exportJson: false, repos: [], orgs: [], exclude: [],
  }
  if (dual) session.accounts.push({ platform: 'gitee', id: '702', login: '松林信使' })
  const sources: Source[] = Array.from({ length: config.repos }, (_, index) => ({
    repo: {
      id: String(801 + index), platform: session.platforms[index % session.platforms.length],
      fullName: 'odyssey-fiction/' + projects[index], defaultBranch: 'main', language: languages[index % languages.length],
    },
    commits: [], issues: [], merges: [], pulls: [], reviews: name === 'collab' ? undefined : [], comments: [],
  }))
  const dates = Array.from({ length: 365 }, (_, day) => ({
    day, rank: createHash('sha256').update(name + '/day/' + day).digest().readUInt32BE(),
  })).sort((a, b) => a.rank - b.rank)
  const run = config.days > 60 ? 32 : 0
  const calendar = [
    ...Array.from({ length: run }, (_, day) => day),
    ...dates.filter(item => item.day >= run).slice(0, config.days - run).map(item => item.day),
  ].sort((a, b) => a - b)
  for (let i = 0; i < config.commits; i++) {
    const digest = createHash('sha256').update('fiction/' + name + '/' + i).digest()
    const sha = digest.toString('hex').slice(0, 40)
    const lap = Math.floor(i / config.days)
    const day = name === 'sparse' ? 80 : calendar[lap < 2 ? i % config.days : digest.readUInt32BE() % config.days]
    const source = sources[i % config.repos]
    const { platform, fullName } = source.repo
    const night = name === 'night' || name === 'sparse'
    const hour = night ? (i + 2) % 5 : name === 'full' ? (i * 7) % 24 : 9 + (i * 7) % 13
    const authoredAt = time(day, hour, (i * 17 + 23) % 60)
    const title = name === 'sparse' ? '星星河里的一盏灯' : titles[(i + lap) % titles.length]
    source.commits!.push({
      sha, title, authoredAt, authorId: platform === 'github' ? '701' : '702', parentCount: 1,
      url: `https://${platform}.com/${fullName}/commit/${sha}`,
      stats: name === 'sparse' ? undefined : { additions: (i * 17 + 5) % 157, deletions: (i * 13) % 81 },
    })
  }
  if (name === 'full' || name === 'night' || name === 'guard') {
    const rows = sources[0].commits!
    Object.assign(rows[0], { title: '收工', authoredAt: time(calendar[0], 22, 4) })
    Object.assign(rows[1], { title: 'fix: 修正时区', authoredAt: time(calendar[0], 22, 17) })
    Object.assign(rows[2], { title: 'test: 记录夜间潮位', authoredAt: time(calendar[5], 4, 4) })
    Object.assign(rows[3], { title: 'feat: 增加夜航信标', stats: { additions: 1000, deletions: 24 } })
    Object.assign(rows[4], { title: 'fix: 找回航线', stats: { additions: 212, deletions: 192 } })
  }
  if (example) {
    for (const source of sources) {
      const merge = source.commits!.at(-1)!
      merge.parentCount = 2
      merge.title = 'Merge branch feature/tide-table'
      delete merge.stats
    }
  }
  for (let i = 0; i < config.pulls; i++) {
    const source = sources[i % sources.length]
    const { platform, id: repoId } = source.repo
    source.pulls!.push({
      platform, repoId, number: i + 1, authorId: platform === 'github' ? '701' : '702',
      state: i % 7 === 0 ? 'closed' : i % 9 === 0 ? 'open' : 'merged', createdAt: time((i * 19) % 364, 13, 42),
    })
  }
  for (let i = 0; i < config.reviews; i++) {
    const source = sources[i % sources.length]
    const { platform, id: repoId } = source.repo
    const event = { platform, repoId, userId: platform === 'github' ? '701' : '702', number: 200 + i }
    const day = (i * 23) % 364
    if (example && i % 4 === 0) source.merges!.push({ ...event, at: time(day, 17, 12) })
    if (example && i % 3 === 0) source.issues!.push({ ...event, number: 800 + i, at: time((day + 9) % 365, 11, 5) })
    source.reviews?.push({ ...event, kind: 'review', id: String(500 + i), at: time(day, 16, 23) })
    const lines = name === 'collab' ? 1 : 1 + (i % 3)
    for (let j = 0; j < lines; j++) {
      source.comments!.push({ ...event, kind: 'comment', id: String(800 + i * 3 + j), at: time(day, 15, j + 30) })
    }
  }
  return { session, sources }
}
