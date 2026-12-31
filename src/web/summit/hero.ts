import { representativeMedals } from './album.js'
import type { Report } from '../../report/model.js'
import { button, el } from '../dom.js'
import type { Chapter } from '../navigation.js'
import { radar } from './radar.js'
import { availableTitles, getUnlocks } from './unlock.js'

const qualities = { rare: '稀有', epic: '史诗', legendary: '传说', hidden: '隐藏' }

export const summit: Chapter = {
  id: 'summit', label: '年度人格', scene: 4,
  render(report, navigation) {
    const state = getUnlocks(report)
    const dialog = el('dialog')
    dialog.id = 'discovery'
    const rank = el('span')
    const traits = button('人格特征 ›', () => {
      dialog.setAttribute('aria-label', '人格特征')
      dialog.replaceChildren(el('h3', '', '人格特征'),
        ...report.traits.map(trait => el('p', '', trait)), button('返回雪岭', close, 'primary'))
      dialog.showModal()
    }, 'see-traits')
    const title = el('h2')
    title.setAttribute('aria-live', 'polite')
    const quip = el('p')
    const identity = el('div', '', el('div', 'kicker', rank, traits), title, quip)
    identity.id = 'identity'
    const sky = el('div')
    sky.id = 'constellation'
    sky.setAttribute('role', 'group')
    sky.setAttribute('aria-label', '已收集的称号')
    const magic = button('开启宝箱', reveal, 'primary')
    magic.id = 'magic'
    const home = button('归航看角色卡', () => navigation.go('dawn'))
    home.id = 'homeward'

    function select(id: string) {
      const persona = availableTitles(report).find(item => item.id === id)
      if (!persona) return
      state.selected = id
      rank.textContent = '年度人格　/　' + qualities[persona.quality]
      title.textContent = persona.name
      quip.textContent = persona.quip
      for (const star of sky.querySelectorAll('button')) {
        star.setAttribute('aria-pressed', String(star.dataset.persona === id))
      }
      document.dispatchEvent(new CustomEvent('odyssey:costume', { detail: id }))
    }

    function updateCollection() {
      const { revealed } = state
      const total = report.hidden.length
      const remaining = total - revealed
      magic.hidden = remaining === 0
      magic.textContent = revealed ? '继续开箱 · ' + remaining : '开启宝箱'
      home.classList.toggle('primary', !remaining)
      sky.hidden = !revealed
      sky.replaceChildren()
      if (revealed) {
        for (const persona of availableTitles(report)) {
          const star = button('', () => select(persona.id))
          star.dataset.persona = persona.id
          star.setAttribute('aria-pressed', String(persona.id === state.selected))
          star.setAttribute('aria-label', persona.name)
          star.append(el('span', '', persona.name))
          sky.append(star)
        }
      }
      document.dispatchEvent(new CustomEvent('odyssey:treasure', { detail: { remaining, revealed, total } }))
    }

    function close() {
      dialog.close()
      if (magic.hidden) home.focus({ preventScroll: true })
    }

    dialog.addEventListener('cancel', event => {
      event.preventDefault()
      close()
    })
    dialog.addEventListener('keydown', event => {
      if (event.repeat && (event.key === 'Enter' || event.key === ' ')) event.preventDefault()
    })

    function reveal() {
      if (document.querySelector('dialog[open]') || !report.hidden[state.revealed]) return
      showReward()
    }

    function showReward() {
      const reward = report.hidden[state.revealed++]
      const more = state.revealed < report.hidden.length
      updateCollection()
      const collect = button('收进星空', () => confirm(false), 'primary')
      const wear = button('换上称号', () => confirm(true))
      const slide = el('div', 'reward-slide', el('div', 'found-star', '✦'),
        el('div', 'reward-number', '隐藏人格　', state.revealed, ' / ', report.hidden.length),
        el('h3', '', reward.name), el('p', '', reward.description), el('p', '', reward.quip),
        el('div', 'hero-actions', collect, wear))
      if (more) slide.append(button('稍后继续', close, 'reward-later'))
      const actions = slide.querySelectorAll('button')
      actions.forEach(action => { action.disabled = true })
      dialog.setAttribute('aria-label', '隐藏人格 · ' + reward.name)
      dialog.replaceChildren(slide)
      if (!dialog.open) dialog.showModal()
      dialog.focus({ preventScroll: true })
      const ready = () => {
        if (!dialog.open || !slide.isConnected) return
        actions.forEach(action => { action.disabled = false })
        collect.focus({ preventScroll: true })
      }
      const animations = slide.getAnimations()
      if (animations.length) Promise.allSettled(animations.map(a => a.finished)).then(ready)
      else setTimeout(ready, 140)

      function confirm(equip: boolean) {
        if (!dialog.open || !slide.isConnected || collect.disabled) return
        if (equip) select(reward.id)
        if (more) showReward()
        else close()
      }
    }
    document.addEventListener('odyssey:open-chest', reveal, { signal: navigation.signal })
    updateCollection()
    select(state.selected)
    const root = el('article', '', identity, el('div', 'hero-analysis', radar(report), representativeMedals(report, () => navigation.go('dawn'))),
      el('div', 'hero-actions', magic, home), sky, dialog)
    root.id = 'hero'
    return root
  },
}
