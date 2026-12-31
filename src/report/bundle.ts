import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { content } from '../content/index.js'
import { embeddedFont } from './font.js'
import { type Report, serializeForScript } from './model.js'

async function styles() {
  const root = new URL('../web/styles/', import.meta.url)
  const files = (await readdir(root)).filter(name => name.endsWith('.css')).sort()
  return (await Promise.all(files.map(name => readFile(new URL(name, root), 'utf8')))).join('\n')
}

export async function renderHtml(report: Report) {
  const [font, css, result] = await Promise.all([embeddedFont(), styles(), build({
    entryPoints: [fileURLToPath(new URL('../web/entry.ts', import.meta.url))],
    define: { CHAPTER_CAPTIONS: JSON.stringify(content.chapters) },
    platform: 'browser', target: 'es2022', bundle: true, write: false, minify: true,
    legalComments: 'none', supported: { 'inline-script': false },
  })])
  const script = result.outputFiles[0].text
  const hash = createHash('sha256').update(script).digest('base64')
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; form-action 'none'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; script-src 'sha256-${hash}'">
<title>${Number(report.facts.year)} · 代码奇旅 · Code Odyssey</title>
<style>${font}
${css}</style>
</head>
<body>
<div id="app"></div>
<script type="application/json" id="report-data">${serializeForScript(report)}</script>
<script>${script}</script>
</body>
</html>\n`
}
