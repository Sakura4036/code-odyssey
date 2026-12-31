import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const require = createRequire(import.meta.url)

async function inlineFont(family: string) {
  const entry = require.resolve('@fontsource/' + family + '/400.css')
  const folder = dirname(entry)
  const [css, license] = await Promise.all([readFile(entry, 'utf8'), readFile(join(folder, 'LICENSE'), 'utf8')])
  const pattern = /url\(\.\/(files\/[\w-]+\.woff2)\)/g
  const files = Array.from(css.matchAll(pattern))
  if (!files.length || license.includes('*/')) throw new Error('无法内嵌中文字体或授权信息。')
  const fonts = await Promise.all(files.map(([, path]) => readFile(join(folder, path), 'base64')))
  let index = 0
  const rules = css.replace(pattern, () => 'url(data:font/woff2;base64,' + fonts[index++] + ')')
  if (/url\((?!data:font\/woff2;)/.test(rules)) throw new Error('字体包含外部资源。')
  return '/*! ' + license.replace(/[ \t]+$/gm, '') + ' */\n' + rules
}

export async function embeddedFont() {
  const fonts = await Promise.all(['fusion-pixel-12px-proportional-sc', 'noto-sans-sc'].map(inlineFont))
  return fonts.join('\n')
}
