import { wardrobe } from './outfits.js'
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
  const chest = document.createElement('button')
  chest.id = 'chest'
  chest.type = 'button'
  chest.hidden = true
  chest.title = '打开宝箱'
  chest.setAttribute('aria-label', chest.title)
  chest.style.cssText = 'position:absolute;z-index:1;transform:translate(-50%,-50%)'
  cat.after(chest)
  const greeting = cat.getAttribute('aria-label')!
  let outfits = wardrobe('voyager')
  let treasure = { remaining: 0, revealed: 0, total: 0 }
  let opened = -Infinity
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
    const dt = reduced.matches ? Infinity : time - opened
    const v = ease((dt - 0.08) / 0.35) * (treasure.remaining ? 1 - ease((dt - 0.85) / 0.35) : 1)
    const position = draw(
      c,
      scene,
      time,
      pet,
      offset,
      pan,
      reduced.matches,
      outfits[costume],
      treasure.total ? { v, dt } : undefined
    )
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
    const { x, y, z, chestX, chestY } = paint(context, active, time, pet, (progress - 1) * 0.72 * dir)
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
    chest.hidden = cat.hidden || active.kind !== 4 || !treasure.remaining
    if (!chest.hidden && chestX !== undefined && chestY !== undefined) {
      chest.style.left = (chestX / active.w) * 100 + '%'
      chest.style.top = (chestY / active.h) * 100 + '%'
      chest.style.width = Math.max(44, (35 * z * width) / active.w) + 'px'
      chest.style.height = Math.max(44, (34 * z * height) / active.h) + 'px'
    }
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
    if (cross) {
      petAt = opened = -Infinity
      cat.title = scene === 4 ? '给猫咪换装' : greeting
      cat.setAttribute('aria-label', cat.title)
    }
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
    outfits = wardrobe(id)
    costume = 0
    if (active?.kind === 4) refresh()
  })
  document.addEventListener('odyssey:treasure', (event) => {
    const next = (event as CustomEvent<typeof treasure>).detail
    if (active?.kind === 4 && next.revealed > treasure.revealed) opened = (performance.now() - start) / 1000
    treasure = next
    if (active?.kind === 4) refresh()
  })
  chest.addEventListener('click', () => {
    if (!chest.hidden) document.dispatchEvent(new Event('odyssey:open-chest'))
  })
  cat.addEventListener('click', () => {
    if (active?.kind === 4) costume = (costume + 1) % outfits.length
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
