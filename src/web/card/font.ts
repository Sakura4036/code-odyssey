import type { CardInput } from './types.js'

export const fontFamily = '"Fusion Pixel 12px Proportional SC", "Noto Sans SC"'

export async function ensureFont(input: CardInput) {
  const text = [
    'CODE ODYSSEY —, 0123456789 / 代码奇旅 年度人格 隐藏称号 稀有史诗传说 活跃持久探索协作专注夜行',
    input.nickname, input.title.name, input.title.quip, input.title.description, ...input.stats.map(s => s.label),
    ...input.medals.flatMap(m => [m.name, m.description]),
  ].join(' ')
  const font = '400 36px ' + fontFamily
  let faces: FontFace[]
  try {
    faces = await document.fonts.load(font, text)
    await document.fonts.ready
  } catch {
    throw new Error('内嵌中文字体加载失败，请重新打开报告。')
  }
  if (!faces.length || !document.fonts.check(font, text)) throw new Error('中文字体尚未就绪，请重新打开报告。')
  const ranges = faces.flatMap(face => face.unicodeRange.split(',').map(range => {
    const [from, to = from] = range.trim().slice(2).split('-')
    return [parseInt(from, 16), parseInt(to, 16)]
  }))
  const missing = [...new Set(text)].filter(char => {
    const code = char.codePointAt(0)!
    return !ranges.some(([a, b]) => a <= code && code <= b)
  })
  if (missing.length) throw new Error('内嵌字体缺少以下字符，请更换后再下载：' + missing.slice(0, 6).join(' '))
}
