import { horizon, island, landscape, voyage, type Layers, type Light } from './art.js'

interface Transition {
  from: Layers | HTMLCanvasElement
  start: number
  direction: number
}

function ease(t: number) {
  const v = Math.max(0, Math.min(1, t))
  return v * v * (3 - 2 * v)
}

export function mountScenes(world: HTMLCanvasElement, cat: HTMLButtonElement) {
  const context = world.getContext('2d')!
  const overlay = document.createElement('canvas')
  const ghost = overlay.getContext('2d')!
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  const cache = new Map<string, Layers>()
  let active: Layers | undefined
  let transition: Transition | undefined
  let light: Light = 'night'
  let width = 0,
    height = 0
  let pan = 0,
    aim = 0
  let costume = 0,
    frame = 0,
    petTimer = 0
  let petAt = -Infinity
  const start = performance.now()
  let last = start

  function layers(scene: number) {
    const key = scene === 1 ? light : String(scene)
    const saved = cache.get(key)
    if (saved) return saved
    const mobile = width <= 800
    const w = mobile ? 355 : Math.min(1160, Math.round(Math.max(755, width / 1.84)))
    const h = Math.round((height * w) / width)
    const result =
      scene === 1 || scene === 2 ? horizon(w, h, mobile, scene, light) : landscape(w, h, mobile, scene)
    cache.set(key, result)
    if (cache.size > 4) cache.delete(cache.keys().next().value!)
    return result
  }

  function paint(c: CanvasRenderingContext2D, scene: Layers, time: number, pet: number, offset: number) {
    c.save()
    c.imageSmoothingEnabled = false
    c.scale(world.width / scene.w, world.height / scene.h)
    const draw = scene.craft ? voyage : island
    const position = draw(c, scene, time, pet, offset, pan, reduced.matches, costume)
    c.restore()
    return position
  }

  function tick(now: number) {
    if (!active) return
    const time = reduced.matches ? 0 : (now - start) / 1000
    const pet = Math.max(0, (now - petAt) / 1000)
    const dt = Math.min(0.1, Math.max(0, now - last) / 1000)
    last = now
    pan += (aim - pan) * (1 - Math.exp(-3.8 * dt))
    const dir = transition?.direction ?? 0
    const progress = transition ? ease((now - transition.start) / (dir ? 940 : 540)) : 1
    const { x, y, z } = paint(context, active, time, pet, (progress - 1) * 0.72 * dir)
    if (transition && progress < 1) {
      if (transition.from instanceof HTMLCanvasElement) ghost.drawImage(transition.from, 0, 0)
      else paint(ghost, transition.from, time, dir ? Infinity : pet, progress * 0.65 * dir)
      context.save()
      if (dir) {
        const edge = world.width * (-0.45 + progress * 1.9)
        const center = dir > 0 ? edge : world.width - edge
        const radius = dir * 0.45 * world.width
        const mask = context.createLinearGradient(center - radius, 0, center + radius, 0)
        for (let j = 0; j <= 10; j++) mask.addColorStop(j / 10, 'rgba(0,0,0,' + ease(j / 10) + ')')
        ghost.save()
        ghost.globalCompositeOperation = 'destination-in'
        ghost.fillStyle = mask
        ghost.fillRect(0, 0, world.width, world.height)
        ghost.restore()
      } else context.globalAlpha = 1 - progress
      context.drawImage(overlay, 0, 0)
      context.restore()
    } else transition = undefined
    cat.hidden = !!dir && progress < 0.55
    cat.style.left = (x / active.w) * 100 + '%'
    cat.style.top = (y / active.h) * 100 + '%'
    cat.style.width = Math.max(44, (45 * z * width) / active.w) + 'px'
    cat.style.height = Math.max(44, (44 * z * height) / active.h) + 'px'
    if (!reduced.matches) frame = requestAnimationFrame(tick)
  }

  function refresh() {
    cancelAnimationFrame(frame)
    tick(performance.now())
  }

  function show(scene: number, direction: number) {
    const w = world.clientWidth,
      h = world.clientHeight
    if (!w || !h) return
    const resized = w !== width || h !== height
    if (resized) {
      width = w
      height = h
      cache.clear()
      world.width = overlay.width = Math.min(1440, Math.round(w * Math.min(devicePixelRatio, 1.25)))
      world.height = overlay.height = Math.round((world.width * h) / w)
    }
    const next = layers(scene)
    if (active === next) return
    const cross = active?.kind !== scene
    if (cross) petAt = -Infinity
    if (resized || reduced.matches || !active) {
      transition = undefined
    } else if (cross || !transition?.direction) {
      let from: Layers | HTMLCanvasElement = active
      if (transition) {
        from = document.createElement('canvas')
        from.width = world.width
        from.height = world.height
        from.getContext('2d')!.drawImage(world, 0, 0)
      }
      transition = { from, start: performance.now(), direction: cross ? direction : 0 }
    }
    active = next
    refresh()
  }

  document.addEventListener('odyssey:scene', (event) => {
    const { scene, direction } = (event as CustomEvent<{ scene: number; direction: number }>).detail
    show(scene, Math.sign(direction))
  })
  document.addEventListener('odyssey:hour', (event) => {
    const hour = (event as CustomEvent<number>).detail
    light = hour >= 7 && hour <= 17 ? 'day' : hour >= 20 || hour < 5 ? 'night' : 'twilight'
    if (active?.kind === 1) show(1, 0)
  })
  document.addEventListener('odyssey:costume', (event) => {
    const id = (event as CustomEvent<string>).detail
    costume = id === 'gardener' ? 1 : id === 'gatekeeper' ? 2 : 0
    if (active?.kind === 4) refresh()
  })
  cat.addEventListener('click', () => {
    petAt = performance.now()
    clearTimeout(petTimer)
    if (reduced.matches) {
      refresh()
      petTimer = window.setTimeout(refresh, 1350)
    }
  })
  window.addEventListener('pointermove', (e) => {
    if (width && e.pointerType === 'mouse') aim = (e.clientX / width) * 2 - 1
  })
  document.documentElement.addEventListener('pointerleave', () => {
    aim = 0
  })
  reduced.addEventListener('change', () => {
    transition = undefined
    refresh()
  })
  new ResizeObserver(() => {
    if (active) show(active.kind, 0)
  }).observe(world)
}
