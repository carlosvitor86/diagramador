export type LineShape = {
  id: string
  type: 'line'
  x1: number
  y1: number
  x2: number
  y2: number
  strokeWidth: number
  dashed?: boolean
}

export type RectShape = {
  id: string
  type: 'rect'
  x: number
  y: number
  width: number
  height: number
  rx?: number
  strokeWidth: number
  filled?: boolean
  dashed?: boolean
}

export type CircleShape = {
  id: string
  type: 'circle'
  cx: number
  cy: number
  r: number
  strokeWidth: number
  filled?: boolean
  dashed?: boolean
}

export type ArcShape = {
  id: string
  type: 'arc'
  x1: number
  y1: number
  cx: number
  cy: number
  x2: number
  y2: number
  strokeWidth: number
  dashed?: boolean
}

export type PolylineShape = {
  id: string
  type: 'polyline'
  points: Array<{ x: number; y: number }>
  closed?: boolean
  strokeWidth: number
  filled?: boolean
  dashed?: boolean
}

export type TextShape = {
  id: string
  type: 'text'
  x: number
  y: number
  text: string
  fontSize: number
  fontWeight?: 'normal' | 'bold'
  anchor?: 'start' | 'middle' | 'end'
}

export type RawPathShape = {
  id: string
  type: 'rawPath'
  d: string
  strokeWidth: number
  filled?: boolean
  dashed?: boolean
}

export type VectorShape =
  | LineShape
  | RectShape
  | CircleShape
  | ArcShape
  | PolylineShape
  | TextShape
  | RawPathShape

export type CustomSymbolEndpointType = 'fixed_appliance' | 'socket' | 'switch' | 'light_point'
export type CustomSymbolScope = 'both' | 'eendraad' | 'situatieplan'

export interface CustomSymbolDefinition {
  id: `custom_${string}`
  name: string
  shortName?: string
  tooltip?: string
  category: string
  endpointType: CustomSymbolEndpointType
  scope: CustomSymbolScope
  tags: string[]
  svg: string
  shapes?: VectorShape[]
  updatedAt: string
}

export interface NativeSymbolOverride {
  symbolId: string
  svg?: string
  shapes?: VectorShape[]
  name?: string
  shortName?: string
  tooltip?: string
  updatedAt: string
}

export interface CustomSymbolsPayload {
  version: 1
  customSymbols: CustomSymbolDefinition[]
  overrides: Record<string, NativeSymbolOverride>
}

export function customSymbolSvgPath(id: string): string {
  return `/custom-symbols/${id}.svg`
}

export function isCustomSymbolId(id: string | undefined): id is `custom_${string}` {
  return typeof id === 'string' && id.startsWith('custom_')
}
