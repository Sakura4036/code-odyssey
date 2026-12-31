import type { Achievement } from '../../analysis/awards.js'
import { rarities } from '../../content/types.js'
import type { Report } from '../../report/model.js'
import { button, el } from '../dom.js'
import { badge } from './badges.js'

const names = { common: '普通', rare: '稀有', epic: '史诗', legendary: '传说', hidden: '隐藏' }
const filters: Record<string, (a: Achievement) => boolean> = {
  全部: () => true, 已解锁: a => a.unlocked, 未解锁: a => !a.unlocked, 隐藏: a => a.rarity === 'hidden',
}

function title(a: Achievement) {
  return a.rarity === 'hidden' && !a.unlocked ? '？？？' : a.name
}

function status(a: Achievement) {
  return names[a.rarity] + ' · ' + (a.unlocked ? '已解锁' : '未解锁')
}

function count(rows: Achievement[]) {
  return rows.filter(a => a.unlocked).length + ' / ' + rows.length
}

function showcase(a: Achievement, peers: Achievement[]) {
  const emblem = el('div', 'album-emblem', badge(a))
  if (a.unlocked) {
    for (let i = 0; i < 12; i++) {
      const mote = el('i')
      mote.style.setProperty('--i', String(i))
      emblem.append(mote)
    }
  }
  const progress = el('div', 'album-progress', el('i'))
  progress.style.setProperty('--amount', 100 * peers.filter(item => item.unlocked).length / peers.length + '%')
  const detail = el('div', 'album-detail ' + (a.unlocked ? 'earned' : 'locked'),
    emblem, el('div', 'album-status', status(a)), el('h3', '', title(a)),
    el('div', 'album-copy',
      ...(a.unlocked && a.quip ? [el('strong', '', a.quip)] : []),
      el('p', '', a.unlocked ? a.description : (a.rarity === 'hidden' ? '线索　' : '解锁条件　') + a.clue)),
    progress,
    el('small', '', names[a.rarity] + '成就　' + count(peers)))
  detail.dataset.rarity = a.rarity
  return detail
}

function browse(event: KeyboardEvent) {
  const target = event.target
  if (!(target instanceof HTMLButtonElement) || !event.key.startsWith('Arrow')) return
  const row = target.parentElement!
  const tier = row.parentElement!
  const peer = event.key === 'ArrowUp' ? tier.previousElementSibling : tier.nextElementSibling
  const next = event.key === 'ArrowLeft' ? target.previousElementSibling
    : event.key === 'ArrowRight' ? target.nextElementSibling
    : peer?.querySelectorAll('.album-slot')[Array.from(row.children).indexOf(target)] ?? peer?.querySelector('.album-slot:last-child')
  event.preventDefault()
  if (next instanceof HTMLButtonElement) {
    next.focus()
    next.click()
  }
}

function pageControls(tier: HTMLElement, rack: HTMLElement, label: string) {
  const left = button('‹', () => rack.scrollBy(-rack.clientWidth, 0), 'album-page left')
  const right = button('›', () => rack.scrollBy(rack.clientWidth, 0), 'album-page right')
  left.setAttribute('aria-label', '上一页' + label + '成就')
  right.setAttribute('aria-label', '下一页' + label + '成就')
  function update() {
    left.hidden = rack.scrollLeft < 1
    right.hidden = rack.scrollLeft + rack.clientWidth >= rack.scrollWidth - 1
  }
  tier.append(left, right)
  rack.addEventListener('scroll', update)
  update()
  return update
}

function album(rows: Achievement[], initial: Achievement | undefined, onCard?: () => void) {
  const dialog = el('dialog')
  dialog.id = 'album'
  dialog.setAttribute('aria-label', '成就图鉴')
  const tabs = el('div', 'album-tabs')
  const shelf = el('div', 'album-shelf')
  const detail = el('div', 'album-preview')
  detail.setAttribute('aria-live', 'polite')
  shelf.addEventListener('keydown', e => {
    if (e.target instanceof Element && e.target.matches('.album-slot')) browse(e)
  })
  const pages = new Map<Element, () => void>()
  const observer = new ResizeObserver(entries => {
    for (const entry of entries) pages.get(entry.target)?.()
  })
  const back = button('←　返回雪岭', () => dialog.close())
  const actions = el('div', 'album-actions', back)
  if (onCard) actions.append(button('查看角色卡', () => {
    dialog.close()
    onCard()
  }, 'primary'))
  dialog.append(el('div', 'album-header', el('h2', '', '成就图鉴', el('small', '', count(rows))), tabs),
    el('div', 'album-body', shelf, detail), actions)
  let selected = initial
  function filter(label: string) {
    observer.disconnect()
    pages.clear()
    const visible = rows.filter(filters[label]).sort((a, b) =>
      rarities.indexOf(a.rarity) - rarities.indexOf(b.rarity) || Number(b.unlocked) - Number(a.unlocked))
    if (!selected || !visible.includes(selected)) selected = visible[0]
    for (const tab of tabs.children) tab.setAttribute('aria-pressed', String(tab.textContent === label))
    shelf.replaceChildren()
    detail.replaceChildren()
    for (const rarity of rarities) {
      const group = visible.filter(a => a.rarity === rarity)
      if (!group.length) continue
      const peers = rows.filter(a => a.rarity === rarity)
      const rack = el('div', 'album-rack')
      const tier = el('div', 'album-tier', el('div', 'album-tier-label', names[rarity], el('small', '', count(peers))), rack)
      tier.dataset.rarity = rarity
      shelf.append(tier)
      for (const a of group) {
        const slot = button('', () => {
          selected = a
          shelf.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', 'false')
          slot.setAttribute('aria-pressed', 'true')
          slot.scrollIntoView({ block: 'nearest', inline: 'nearest' })
          detail.replaceChildren(showcase(a, peers))
        }, 'album-slot ' + (a.unlocked ? 'earned' : 'locked'))
        slot.setAttribute('aria-label', title(a) + ' · ' + status(a))
        slot.setAttribute('aria-pressed', String(a === selected))
        const icon = el('span', 'album-icon', badge(a))
        if (!a.unlocked) icon.append(el('i', 'album-lock'))
        slot.append(icon, el('span', '', title(a)))
        rack.append(slot)
        if (a === selected) detail.append(showcase(a, peers))
      }
      pages.set(rack, pageControls(tier, rack, names[rarity]))
      observer.observe(rack)
    }
    if (!visible.length) shelf.append(el('p', 'album-empty', label === '未解锁' ? '全拿下了！奖杯柜该扩建了。' : '还没拿到勋章，点未解锁看看条件。'))
    shelf.scrollTop = 0
    shelf.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  for (const label of Object.keys(filters)) tabs.append(button(label, () => filter(label)))
  dialog.addEventListener('close', () => {
    observer.disconnect()
    dialog.remove()
  })
  document.body.append(dialog)
  dialog.showModal()
  filter('全部')
}

export function representativeMedals(report: Report, onCard?: () => void): HTMLElement {
  const medals = el('div')
  medals.id = 'medals'
  const earned = report.representative.filter(a => a.unlocked).slice(0, 3)
  const open = (item?: Achievement) => album(report.achievements, report.achievements.find(a => a.id === item?.id), onCard)
  for (const item of earned) {
    const award = button('', () => open(item), 'summit-medal')
    award.dataset.rarity = item.rarity
    award.append(badge(item), el('span', '', el('b', '', item.name),
      el('span', 'medal-rarity', names[item.rarity]), el('small', '', item.description)))
    medals.append(award)
  }
  medals.append(button('成就图鉴 ›', () => open(earned[0]), 'album-open'))
  return medals
}
