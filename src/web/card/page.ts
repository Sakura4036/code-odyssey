import type { Report } from '../../report/model.js'
import { summary } from '../chapters/summary.js'
import { button, el } from '../dom.js'
import type { Chapter } from '../navigation.js'
import { availableTitles, getUnlocks } from '../summit/unlock.js'
import { drawLongPoster } from './long.js'
import { cardInput } from './projection.js'
import { drawCard } from './render.js'
import type { CardInput } from './types.js'

const drafts = new WeakMap<Report, Pick<CardInput, 'nickname' | 'theme' | 'format'>>()
const formats = [
  ['portrait', '竖版 3:4'], ['square', '方形 1:1'], ['wide', '横版 16:9'],
] as const

export const dawn: Chapter = {
  id: 'dawn', label: '角色卡与年度汇总', scene: 5,
  render(report, navigation) {
    const draft = drafts.get(report) ?? { nickname: report.nickname, theme: 'night', format: 'portrait' }
    drafts.set(report, draft)
    const unlocks = getUnlocks(report)
    const title = el('select')
    title.id = 'card-title'
    for (const item of availableTitles(report)) title.add(new Option(item.name, item.id))
    title.value = unlocks.selected
    title.addEventListener('change', () => {
      unlocks.selected = title.value
      refresh()
    })

    const nickname = el('input')
    nickname.id = 'nickname'
    nickname.type = 'text'
    nickname.autocomplete = 'off'
    nickname.placeholder = '留空不显示'
    nickname.value = draft.nickname
    nickname.addEventListener('input', () => {
      draft.nickname = nickname.value
      refresh()
    })

    function choices<K extends 'theme' | 'format'>(key: K, name: string, items: readonly (readonly [CardInput[K], string])[]) {
      const group = el('div', 'card-choices')
      group.setAttribute('role', 'group')
      group.setAttribute('aria-label', name)
      for (const [value, label] of items) {
        const option = button(label, () => {
          draft[key] = value
          refresh()
        })
        option.dataset[key] = value
        group.append(option)
      }
      return el('div', 'card-group', el('span', '', name), group)
    }

    const error = el('div')
    error.id = 'card-error'
    error.setAttribute('role', 'alert')
    const poster = el('canvas')
    poster.id = 'poster'
    const lightbox = el('dialog')
    lightbox.id = 'lightbox'
    lightbox.setAttribute('aria-label', '角色卡大图')
    lightbox.addEventListener('click', () => lightbox.close())
    lightbox.addEventListener('close', () => { if (!lightbox.open) lightbox.replaceChildren() })
    const enlarge = button('', () => {
      const large = el('canvas')
      large.width = poster.width
      large.height = poster.height
      large.getContext('2d')!.drawImage(poster, 0, 0)
      lightbox.replaceChildren(large, el('button', '', '关闭大图'))
      lightbox.showModal()
    })
    enlarge.id = 'enlarge'
    enlarge.setAttribute('aria-label', '放大预览')
    enlarge.append(poster)
    const sheet = el('dialog', 'long-preview')
    sheet.setAttribute('aria-label', '年度长图预览')
    sheet.addEventListener('close', () => { if (!sheet.open) sheet.replaceChildren() })
    function save(canvas: HTMLCanvasElement, format: CardInput['format'] | 'long') {
      error.textContent = ''
      const link = el('a')
      link.download = ['code-odyssey', report.facts.year, title.value, draft.theme, format].join('-') + '.png'
      try {
        link.href = canvas.toDataURL('image/png')
        if (link.href === 'data:,') throw new Error()
        link.click()
      } catch {
        sheet.close()
        error.textContent = '无法保存 PNG，请重试。'
      }
    }
    const download = button('下载角色卡', () => save(poster, draft.format))
    download.id = 'download'
    const downloadLong = button('下载年度长图', () => longPoster('download'), 'primary')
    downloadLong.id = 'download-long'
    const previewLong = button('预览长图', () => longPoster('preview'))
    previewLong.id = 'preview-long'
    previewLong.setAttribute('aria-haspopup', 'dialog')
    async function longPoster(action: 'download' | 'preview') {
      const request = revision
      downloadLong.disabled = previewLong.disabled = true
      error.textContent = ''
      try {
        const input = cardInput(report, draft.nickname, draft.theme, 'portrait')
        const canvas = await drawLongPoster(input, report.facts)
        if (request !== revision || navigation.signal.aborted) return
        if (action === 'download') return save(canvas, 'long')
        canvas.id = 'long-poster'
        const toolbar = el('div', 'long-toolbar',
          button('关闭预览', () => sheet.close()),
          el('span', '', canvas.width + ' × ' + canvas.height),
          button('下载年度长图', () => save(canvas, 'long')))
        sheet.replaceChildren(toolbar, canvas)
        sheet.showModal()
        sheet.scrollTop = 0
      } catch (reason) {
        if (request !== revision || navigation.signal.aborted) return
        error.textContent = reason instanceof Error ? reason.message : '长图绘制失败，请重试。'
      } finally {
        if (request === revision) downloadLong.disabled = previewLong.disabled = false
      }
    }
    const dimensions = el('span')
    const cycle = (step: number) => {
      const current = formats.findIndex(([id]) => id === draft.format)
      draft.format = formats[(current + step + formats.length) % formats.length][0]
      refresh()
    }
    const previous = button('←', () => cycle(-1))
    previous.setAttribute('aria-label', '上一种画幅')
    const next = button('→', () => cycle(1))
    next.setAttribute('aria-label', '下一种画幅')
    const preview = el('div', 'card-preview', enlarge, el('div', 'card-variants', previous, dimensions, next), download)
    const controls = el('div', 'card-controls', el('h2', '', '年度角色卡'),
      el('div', 'card-identity',
        el('label', 'card-group', el('span', '', '称号'), title),
        el('label', 'card-group', el('span', '', '昵称'), nickname)),
      error, choices('theme', '配色', [['night', '月夜'], ['dawn', '晨曦']]),
      choices('format', '画幅', formats),
      el('div', 'card-actions', downloadLong, previewLong),
      el('div', 'card-actions', summary(report), button('查看年度人格', () => navigation.go('summit')),
        button('再走一次', () => navigation.go('cover'))))
    const root = el('article', '', controls, preview, lightbox, sheet)
    root.id = 'cards'
    nickname.setAttribute('aria-describedby', error.id)

    let revision = 0
    async function refresh() {
      const request = ++revision
      for (const option of controls.querySelectorAll<HTMLButtonElement>('.card-choices button')) {
        const { theme, format } = option.dataset
        option.setAttribute('aria-pressed', String(theme === draft.theme || format === draft.format))
      }
      download.disabled = enlarge.disabled = downloadLong.disabled = previewLong.disabled = true
      error.textContent = ''
      dimensions.textContent = '绘制中…'
      try {
        const canvas = el('canvas')
        await drawCard(canvas, cardInput(report, draft.nickname, draft.theme, draft.format))
        if (request !== revision || navigation.signal.aborted) return
        poster.width = canvas.width
        poster.height = canvas.height
        poster.getContext('2d')!.drawImage(canvas, 0, 0)
        dimensions.textContent = formats.find(([id]) => id === draft.format)![1].split(' ')[0]
          + '　' + canvas.width + ' × ' + canvas.height
        download.disabled = enlarge.disabled = downloadLong.disabled = previewLong.disabled = false
      } catch (reason) {
        if (request !== revision || navigation.signal.aborted) return
        poster.getContext('2d')?.clearRect(0, 0, poster.width, poster.height)
        dimensions.textContent = '暂时无法预览'
        error.textContent = reason instanceof Error ? reason.message : '角色卡绘制失败，请重试。'
      }
    }
    refresh()
    return root
  },
}
