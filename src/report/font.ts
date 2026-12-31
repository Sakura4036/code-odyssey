import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const entry = createRequire(import.meta.url).resolve('@fontsource/fusion-pixel-12px-proportional-sc/400.css')
const folder = dirname(entry)

export async function embeddedFont() {
  const [css, license] = await Promise.all([readFile(entry, 'utf8'), readFile(join(folder, 'LICENSE'), 'utf8')])
  const files = Array.from(css.matchAll(/url\(\.\/(files\/[\w-]+\.woff2)\)/g))
  if (!files.length || license.includes('*/')) throw new Error('无法内嵌中文字体或授权信息。')
  const fonts = await Promise.all(files.map(([, path]) => readFile(join(folder, path), 'base64')))
  const rules = files.reduce((text, [url], i) => text.replace(url, 'url(data:font/woff2;base64,' + fonts[i] + ')'), css)
  if (/url\((?!data:font\/woff2;)/.test(rules)) throw new Error('字体包含外部资源。')
  return '/*! ' + license + ' */\n' + rules
}
