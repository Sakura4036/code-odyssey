import type { Report } from '../report/model.js'
import { button, el } from './dom.js'
import { type Chapter, mountJourney } from './navigation.js'

const report: Report = JSON.parse(document.getElementById('report-data')!.textContent!)
const app = document.getElementById('app')!
const world = el('canvas')
world.id = 'world'
world.setAttribute('aria-hidden', 'true')
const cat = el('button')
cat.id = 'cat'
cat.setAttribute('aria-label', '和旅伴打招呼')
cat.hidden = true
app.append(world, el('div', 'scene-shade'), cat)

function pixelYear(year: number) {
  const digits = [
    [62, 127, 99, 99, 99, 99, 99, 127, 62],
    [12, 28, 60, 12, 12, 12, 12, 63, 63],
    [126, 127, 3, 7, 30, 60, 112, 127, 127],
    [126, 127, 3, 3, 30, 3, 3, 127, 126],
    [7, 15, 27, 51, 99, 127, 127, 3, 3],
    [127, 127, 96, 126, 127, 3, 3, 127, 126],
    [62, 126, 96, 126, 127, 99, 99, 127, 62],
    [127, 127, 3, 6, 12, 24, 24, 24, 24],
    [62, 127, 99, 99, 62, 99, 99, 127, 62],
    [62, 127, 99, 99, 127, 63, 3, 63, 62],
  ]
  const canvas = el('canvas', 'year-art')
  canvas.setAttribute('aria-hidden', 'true')
  canvas.width = 31
  canvas.height = 9
  const ctx = canvas.getContext('2d')!
  for (const [index, digit] of [...String(year)].entries()) {
    digits[Number(digit)].forEach((bits, row) => {
      ctx.fillStyle = row < 6 ? '#fff1c8' : row === 6 ? '#ffe6a6' : row === 7 ? '#ffce7d' : '#f8a162'
      for (let column = 0; column < 7; column++) {
        if (bits & (64 >> column)) ctx.fillRect(index * 8 + column, row, 1, 1)
      }
    })
  }
  return canvas
}

const cover: Chapter = {
  id: 'cover', label: '启航', scene: 0,
  render({ facts }, navigation) {
    const launch = button('启航', navigation.next, 'primary')
    launch.id = 'launch'
    const platforms = facts.platforms.map(p => p.platform === 'github' ? 'GitHub' : 'Gitee').join(' × ')
    const title = el('h1', 'cover-title', el('span', 'sr-only', facts.year), pixelYear(facts.year), '代码奇旅')
    return el('article', 'cover', el('div', 'kicker', platforms), title, launch)
  },
}

const repositories: Chapter = {
  id: 'repos', label: '仓库足迹', scene: 2,
  render({ facts }) {
    const rows = facts.repositories
    const heading = el('h2', '', '走过 ', el('strong', '', rows.length), ' 个仓库')
    const board = el('div', 'chart repo-board')
    for (const row of rows.slice(0, 5)) {
      const metric = row.commits ? `${row.commits} 次提交` : row.reviewedPulls ? `审查 ${row.reviewedPulls} 个 PR` : `发起 ${row.pulls} 个 PR`
      board.append(el('div', 'repo-row', el('span', '', row.name), el('b', '', metric)))
    }
    return el('article', 'repository-chapter', el('div', 'kicker', '山间列车'), heading, board)
  },
}

const chapters = [cover]
if (report.facts.repositories.length) chapters.push(repositories)
mountJourney(app, report, chapters)
