import type { Outfit } from './outfits.js'
export type Light = 'day' | 'twilight' | 'night'
export interface Layers {
  kind: number
  w: number
  h: number
  craft?: HTMLCanvasElement
}

export function horizon(width: number, height: number, mobile: boolean, scene: number, light: Light): Layers
export function landscape(width: number, height: number, mobile: boolean, scene: number): Layers

type Paint = (
  context: CanvasRenderingContext2D,
  layers: Layers,
  elapsed: number,
  sincePet: number,
  offset: number,
  pan: number,
  reduced: boolean,
  costume: Outfit,
  chest?: { v: number; dt: number },
) => { x: number; y: number; z: number; chestX?: number; chestY?: number }

export const voyage: Paint
export const island: Paint

export function brush(context: CanvasRenderingContext2D): {
  (x: number, y: number, width: number, height: number, color: string | CanvasGradient): void
  glow(x: number, y: number, radius: number, color: string, alpha?: number): void
  l(x: number, y: number, endX: number, endY: number, color: string, thickness?: number): void
  o(x: number, y: number, radius: number, color: string, ratio?: number): void
  p(points: number[], color: string): void
}
