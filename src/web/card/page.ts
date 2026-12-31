import type { Report } from '../../report/model.js'
import { summary } from '../chapters/summary.js'
import { button, el } from '../dom.js'
import type { Chapter } from '../navigation.js'
import { availableTitles, getUnlocks } from '../summit/unlock.js'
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
    const download = button('下载 PNG', () => {
      const link = el('a')
      link.download = ['code-odyssey', report.facts.year, title.value, draft.theme, draft.format].join('-') + '.png'
      try {
        link.href = poster.toDataURL('image/png')
        link.click()
      } catch {
        error.textContent = '无法保存 PNG，请重试。'
      }
    }, 'primary')
    download.id = 'download'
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
    const preview = el('div', 'card-preview', enlarge, el('div', 'card-variants', previous, dimensions, next))
    const controls = el('div', 'card-controls', el('h2', '', '年度角色卡'),
      el('div', 'card-identity',
        el('label', 'card-group', el('span', '', '称号'), title),
        el('label', 'card-group', el('span', '', '昵称'), nickname)),
      error, choices('theme', '配色', [['night', '月夜'], ['dawn', '晨曦']]),
      choices('format', '画幅', formats),
      el('div', 'card-actions', download, button('回到雪岭', () => navigation.go('summit'))),
      el('div', 'card-actions', summary(report), button('再走一次', () => navigation.go('cover'))))
    const root = el('article', '', controls, preview, lightbox)
    root.id = 'cards'
    nickname.setAttribute('aria-describedby', error.id)

    let revision = 0
    async function refresh() {
      const request = ++revision
      for (const option of controls.querySelectorAll<HTMLButtonElement>('.card-choices button')) {
        const { theme, format } = option.dataset
        option.setAttribute('aria-pressed', String(theme === draft.theme || format === draft.format))
      }
      download.disabled = enlarge.disabled = true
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
        download.disabled = enlarge.disabled = false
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
