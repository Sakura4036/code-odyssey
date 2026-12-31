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
  costume: number,
) => { x: number; y: number; z: number }

export const voyage: Paint
export const island: Paint
