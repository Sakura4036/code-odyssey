import type { Report } from '../report/model.js'
import { button, el } from './dom.js'

export interface Chapter {
  id: string
  label: string
  scene: number
  render: (report: Report, navigation: Navigation) => HTMLElement
}

export interface Navigation {
  go(id: string): void
  next(): void
  prev(): void
  signal: AbortSignal
}

function local(target: EventTarget | null) {
  return target instanceof Element && target.closest('button, input, textarea, select, a, summary, dialog, [contenteditable], [data-local], [role=slider], [role=grid]')
}

function scrolls(target: EventTarget | null, stage: HTMLElement, direction: number) {
  for (let node: Element | null = target instanceof Element ? target : stage; node; node = node.parentElement) {
    if (node.scrollHeight > node.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(node).overflowY)) {
      if (node !== stage) return true
      if (direction > 0 ? node.scrollTop + node.clientHeight < node.scrollHeight - 1 : node.scrollTop > 1) return true
    }
    if (node === stage) break
  }
  return false
}

export function mountJourney(app: HTMLElement, report: Report, chapters: Chapter[]) {
  const stage = el('main')
  stage.id = 'stage'
  stage.tabIndex = -1
  const directory = el('dialog')
  directory.id = 'directory'
  directory.setAttribute('aria-label', '旅程目录')
  const close = button('×', () => directory.close())
  close.setAttribute('aria-label', '关闭目录')
  directory.append(el('div', 'directory-heading', '旅程目录', close))
  const menu = button('目录', () => directory.showModal())
  menu.id = 'menu'
  menu.setAttribute('aria-haspopup', 'dialog')
  const brand = el('div', 'brand', el('i', 'brand-cat'), 'CODE ODYSSEY', el('span', '', '年度代码报告'))
  const project = el('a', 'project-link')
  project.href = 'https://github.com/Sakura4036/code-odyssey'
  project.target = '_blank'
  project.rel = 'noopener noreferrer'
  project.title = '在 GitHub 查看代码奇旅项目（新标签页）'
  project.setAttribute('aria-label', project.title)
  const header = el('header', 'masthead', brand, project, menu)
  const counter = el('div', 'chapter-count')
  const trail = el('nav', 'journey-trail')
  trail.setAttribute('aria-label', '章节进度')
  const prev = button('↑', () => show(index - 1))
  const next = button('↓', () => show(index + 1))
  prev.id = 'prev'
  next.id = 'next'
  prev.setAttribute('aria-label', '上一章')
  next.setAttribute('aria-label', '下一章')
  const footer = el('footer', 'journey-footer', counter, trail, el('div', 'journey-controls', prev, next))
  app.append(header, stage, footer, directory)

  let index = -1
  let controller = new AbortController()
  let lockedUntil = 0
  let lastDirection = 0
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  for (const [i, chapter] of chapters.entries()) {
    const jump = () => {
      const fromMenu = directory.open
      if (fromMenu) directory.close()
      show(i, fromMenu)
    }
    const item = button(chapter.label, jump, 'directory-item')
    item.dataset.target = chapter.id
    directory.append(item)
    const point = button('', jump)
    point.setAttribute('aria-label', chapter.label)
    point.title = chapter.label
    trail.append(point)
  }

  function show(i: number, direct = false) {
    if (!chapters[i] || index === i) return
    const direction = Math.sign(i - index)
    const started = performance.now()
    if (!direct && started < lockedUntil && (!reduced.matches || direction === lastDirection)) {
      stage.focus({ preventScroll: true })
      return
    }
    const chapter = chapters[i]
    const previous = chapters[index]?.scene
    controller.abort()
    controller = new AbortController()
    index = i
    app.dataset.scene = String(chapter.scene)
    stage.dataset.chapter = chapter.id
    stage.setAttribute('aria-label', chapter.label)
    stage.style.setProperty('--entry-offset', direction * 15 + 'px')
    const view = chapter.render(report, {
      go: id => show(chapters.findIndex(c => c.id === id), true),
      next: () => show(i + 1, reduced.matches), prev: () => show(i - 1, reduced.matches), signal: controller.signal,
    })
    view.classList.add('chapter')
    stage.replaceChildren(view)
    stage.scrollTop = 0
    prev.disabled = i === 0
    next.disabled = i === chapters.length - 1
    const pad = (n: number) => String(n).padStart(2, '0')
    counter.replaceChildren(el('b', '', pad(i + 1)), ' / ' + pad(chapters.length))
    counter.hidden = i === 0
    for (const [n, dot] of Array.from(trail.children).entries()) {
      dot.classList.toggle('passed', n < i)
      for (const item of [dot, directory.children[n + 1]]) {
        if (i === n) item.setAttribute('aria-current', 'step')
        else item.removeAttribute('aria-current')
      }
    }
    if (previous !== undefined) stage.focus({ preventScroll: true })
    document.dispatchEvent(new CustomEvent('odyssey:scene', { detail: { scene: chapter.scene, previous, direction, id: chapter.id } }))
    if (previous !== undefined) {
      lastDirection = direction
      const duration = reduced.matches ? 160 : previous === chapter.scene ? 410 : 870
      lockedUntil = Math.max(started + duration, performance.now() + 120)
    }
  }

  function blocked(target: EventTarget | null) {
    return local(target) || document.querySelector('dialog[open]')
  }
  document.addEventListener('keydown', event => {
    if (event.defaultPrevented || event.repeat || event.metaKey || event.ctrlKey || event.altKey || blocked(event.target)) return
    const forward = ['ArrowRight', 'ArrowDown', 'Enter'].includes(event.key)
    if (!forward && !['ArrowLeft', 'ArrowUp'].includes(event.key)) return
    const direction = forward ? 1 : -1
    if (scrolls(stage, stage, direction)) return
    event.preventDefault()
    show(index + direction)
  })
  let delta = 0
  let lastWheel = -Infinity
  let consumed = false
  document.addEventListener('wheel', event => {
    if (event.ctrlKey || event.defaultPrevented || !event.deltaY) return
    const now = performance.now()
    const gap = now - lastWheel
    lastWheel = now
    if (gap > 180) {
      consumed = false
      delta = 0
    }
    if (consumed) return
    if (blocked(event.target) || scrolls(event.target, stage, event.deltaY)) {
      consumed = true
      return
    }
    if (Math.sign(delta) !== Math.sign(event.deltaY)) delta = 0
    delta += event.deltaY * (event.deltaMode ? 24 : 1)
    if (Math.abs(delta) >= 54) {
      consumed = true
      show(index + Math.sign(delta))
    }
  }, { passive: true })
  let start: Touch | undefined
  let startScroll = 0
  stage.addEventListener('touchstart', event => {
    startScroll = stage.scrollTop
    start = event.touches.length === 1 && !blocked(event.target) ? event.touches[0] : undefined
  }, { passive: true })
  stage.addEventListener('touchcancel', () => { start = undefined })
  stage.addEventListener('touchend', event => {
    const from = start
    start = undefined
    if (!from || event.defaultPrevented || blocked(event.target) || stage.scrollTop !== startScroll) return
    const dx = from.clientX - event.changedTouches[0].clientX
    const dy = from.clientY - event.changedTouches[0].clientY
    const motion = Math.abs(dx) > Math.abs(dy) ? dx : dy
    if (Math.abs(motion) < 56 || scrolls(event.target, stage, motion)) return
    show(index + Math.sign(motion))
  }, { passive: true })
  show(0)
}
