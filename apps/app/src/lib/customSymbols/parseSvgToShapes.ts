import { DOMParser as XmlDomParser } from '@xmldom/xmldom'
import type { VectorShape } from './types'

let shapeSeq = 0
function nextId(): string {
  shapeSeq += 1
  return `s_${Date.now().toString(36)}_${shapeSeq}`
}

function parseXml(rawSvg: string): Document {
  if (typeof DOMParser !== 'undefined') {
    return new DOMParser().parseFromString(rawSvg, 'image/svg+xml')
  }
  return new XmlDomParser().parseFromString(rawSvg, 'image/svg+xml') as unknown as Document
}

function numAttr(el: Element, name: string, fallback = 0): number {
  const raw = el.getAttribute(name)
  if (!raw) return fallback
  const n = Number.parseFloat(raw)
  return Number.isFinite(n) ? n : fallback
}

type Transform = { tx: number; ty: number; sx: number; sy: number }

function parseTransformAttr(raw: string | null): Transform {
  const result: Transform = { tx: 0, ty: 0, sx: 1, sy: 1 }
  if (!raw) return result
  const tMatch = /translate\(\s*([+-]?\d*\.?\d+)(?:[\s,]+([+-]?\d*\.?\d+))?\s*\)/i.exec(raw)
  if (tMatch) {
    result.tx = Number.parseFloat(tMatch[1]!) || 0
    result.ty = Number.parseFloat(tMatch[2] ?? '0') || 0
  }
  const sMatch = /scale\(\s*([+-]?\d*\.?\d+)(?:[\s,]+([+-]?\d*\.?\d+))?\s*\)/i.exec(raw)
  if (sMatch) {
    result.sx = Number.parseFloat(sMatch[1]!) || 1
    result.sy = Number.parseFloat(sMatch[2] ?? sMatch[1]!) || result.sx
  }
  return result
}

function composeTransform(parent: Transform, child: Transform): Transform {
  return {
    tx: parent.tx + child.tx * parent.sx,
    ty: parent.ty + child.ty * parent.sy,
    sx: parent.sx * child.sx,
    sy: parent.sy * child.sy,
  }
}

function applyX(x: number, t: Transform): number {
  return Math.round((x * t.sx + t.tx) * 100) / 100
}

function applyY(y: number, t: Transform): number {
  return Math.round((y * t.sy + t.ty) * 100) / 100
}

function isFilled(el: Element, classRules: Map<string, Record<string, string>>): boolean {
  const fill = (el.getAttribute('fill') ?? getClassRule(el, classRules).fill ?? 'none').trim().toLowerCase()
  return fill !== '' && fill !== 'none' && fill !== 'transparent'
}

function isDashed(el: Element, classRules: Map<string, Record<string, string>>): boolean {
  const dash = (el.getAttribute('stroke-dasharray') ?? getClassRule(el, classRules)['stroke-dasharray'] ?? '').trim()
  return Boolean(dash && dash !== 'none')
}

function getStrokeWidth(el: Element, classRules: Map<string, Record<string, string>>, t: Transform): number {
  const raw = el.getAttribute('stroke-width') ?? getClassRule(el, classRules)['stroke-width']
  const parsed = raw ? Number.parseFloat(raw) : 2
  const base = Number.isFinite(parsed) && parsed > 0 ? parsed : 2
  return Math.max(0.5, Math.round(base * ((Math.abs(t.sx) + Math.abs(t.sy)) / 2) * 100) / 100)
}

function getClassRule(el: Element, classRules: Map<string, Record<string, string>>): Record<string, string> {
  const classes = (el.getAttribute('class') ?? '').split(/\s+/).filter(Boolean)
  const merged: Record<string, string> = {}
  for (const c of classes) {
    const rule = classRules.get(c)
    if (rule) Object.assign(merged, rule)
  }
  return merged
}

function extractClassRules(doc: Document): Map<string, Record<string, string>> {
  const map = new Map<string, Record<string, string>>()
  const styles = doc.getElementsByTagName('style')
  for (let i = 0; i < styles.length; i++) {
    const text = styles[i]?.textContent ?? ''
    const regex = /([^{]+)\{([^}]*)\}/g
    let m: RegExpExecArray | null
    while ((m = regex.exec(text)) !== null) {
      const props: Record<string, string> = {}
      for (const part of m[2]!.split(';')) {
        const idx = part.indexOf(':')
        if (idx === -1) continue
        props[part.slice(0, idx).trim()] = part.slice(idx + 1).trim()
      }
      for (const sel of m[1]!.split(',')) {
        const cm = /^\.([A-Za-z0-9_-]+)$/.exec(sel.trim())
        if (!cm) continue
        map.set(cm[1]!, { ...(map.get(cm[1]!) ?? {}), ...props })
      }
    }
  }
  return map
}

function parsePoints(raw: string | null): Array<{ x: number; y: number }> {
  if (!raw) return []
  const nums = raw
    .trim()
    .split(/[\s,]+/)
    .map(Number)
    .filter((n) => Number.isFinite(n))
  const points: Array<{ x: number; y: number }> = []
  for (let i = 0; i + 1 < nums.length; i += 2) {
    points.push({ x: nums[i]!, y: nums[i + 1]! })
  }
  return points
}

const SIMPLE_QUAD_ARC = /^\s*M\s*([+-]?\d*\.?\d+)[\s,]+([+-]?\d*\.?\d+)\s*Q\s*([+-]?\d*\.?\d+)[\s,]+([+-]?\d*\.?\d+)[\s,]+([+-]?\d*\.?\d+)[\s,]+([+-]?\d*\.?\d+)\s*$/i

export function parseSvgToShapes(svgText: string): VectorShape[] {
  const doc = parseXml(svgText)
  const root = doc.documentElement
  if (!root || root.tagName.toLowerCase() !== 'svg') return []
  const classRules = extractClassRules(doc)
  const shapes: VectorShape[] = []

  function walk(el: Element, transform: Transform) {
    const tag = el.tagName.toLowerCase()
    if (tag === 'defs' || tag === 'clippath' || tag === 'style') return
    const nextTransform = composeTransform(transform, parseTransformAttr(el.getAttribute('transform')))

    if (tag === 'line') {
      shapes.push({
        id: nextId(),
        type: 'line',
        x1: applyX(numAttr(el, 'x1'), nextTransform),
        y1: applyY(numAttr(el, 'y1'), nextTransform),
        x2: applyX(numAttr(el, 'x2'), nextTransform),
        y2: applyY(numAttr(el, 'y2'), nextTransform),
        strokeWidth: getStrokeWidth(el, classRules, nextTransform),
        ...(isDashed(el, classRules) ? { dashed: true } : {}),
      })
      return
    }

    if (tag === 'rect') {
      const w = numAttr(el, 'width') * nextTransform.sx
      const h = numAttr(el, 'height') * nextTransform.sy
      if (w > 0 && h > 0) {
        const rx = numAttr(el, 'rx') * nextTransform.sx
        shapes.push({
          id: nextId(),
          type: 'rect',
          x: applyX(numAttr(el, 'x'), nextTransform),
          y: applyY(numAttr(el, 'y'), nextTransform),
          width: Math.round(w * 100) / 100,
          height: Math.round(h * 100) / 100,
          ...(rx > 0 ? { rx: Math.round(rx * 100) / 100 } : {}),
          strokeWidth: getStrokeWidth(el, classRules, nextTransform),
          ...(isFilled(el, classRules) ? { filled: true } : {}),
          ...(isDashed(el, classRules) ? { dashed: true } : {}),
        })
      }
      return
    }

    if (tag === 'circle') {
      const r = numAttr(el, 'r') * ((Math.abs(nextTransform.sx) + Math.abs(nextTransform.sy)) / 2)
      if (r > 0) {
        shapes.push({
          id: nextId(),
          type: 'circle',
          cx: applyX(numAttr(el, 'cx'), nextTransform),
          cy: applyY(numAttr(el, 'cy'), nextTransform),
          r: Math.round(r * 100) / 100,
          strokeWidth: getStrokeWidth(el, classRules, nextTransform),
          ...(isFilled(el, classRules) ? { filled: true } : {}),
          ...(isDashed(el, classRules) ? { dashed: true } : {}),
        })
      }
      return
    }

    if (tag === 'polyline' || tag === 'polygon') {
      const pts = parsePoints(el.getAttribute('points')).map((p) => ({
        x: applyX(p.x, nextTransform),
        y: applyY(p.y, nextTransform),
      }))
      if (pts.length >= 2) {
        shapes.push({
          id: nextId(),
          type: 'polyline',
          points: pts,
          ...(tag === 'polygon' ? { closed: true } : {}),
          strokeWidth: getStrokeWidth(el, classRules, nextTransform),
          ...(tag === 'polygon' && isFilled(el, classRules) ? { filled: true } : {}),
          ...(isDashed(el, classRules) ? { dashed: true } : {}),
        })
      }
      return
    }

    if (tag === 'path') {
      const d = (el.getAttribute('d') ?? '').trim()
      if (!d) return
      const quadMatch = SIMPLE_QUAD_ARC.exec(d)
      if (quadMatch && !isFilled(el, classRules) && nextTransform.tx === 0 && nextTransform.ty === 0 && nextTransform.sx === 1 && nextTransform.sy === 1) {
        shapes.push({
          id: nextId(),
          type: 'arc',
          x1: Number.parseFloat(quadMatch[1]!),
          y1: Number.parseFloat(quadMatch[2]!),
          cx: Number.parseFloat(quadMatch[3]!),
          cy: Number.parseFloat(quadMatch[4]!),
          x2: Number.parseFloat(quadMatch[5]!),
          y2: Number.parseFloat(quadMatch[6]!),
          strokeWidth: getStrokeWidth(el, classRules, nextTransform),
          ...(isDashed(el, classRules) ? { dashed: true } : {}),
        })
      } else {
        shapes.push({
          id: nextId(),
          type: 'rawPath',
          d,
          strokeWidth: getStrokeWidth(el, classRules, nextTransform),
          ...(isFilled(el, classRules) ? { filled: true } : {}),
          ...(isDashed(el, classRules) ? { dashed: true } : {}),
        })
      }
      return
    }

    if (tag === 'text') {
      const content = (el.textContent ?? '').trim()
      if (content) {
        const fontSize = numAttr(el, 'font-size', 12)
        const weight = (el.getAttribute('font-weight') ?? '').toLowerCase() === 'bold' ? 'bold' : 'normal'
        const anchorAttr = el.getAttribute('text-anchor')
        const anchor = anchorAttr === 'start' || anchorAttr === 'end' ? anchorAttr : 'middle'
        shapes.push({
          id: nextId(),
          type: 'text',
          x: applyX(numAttr(el, 'x', 24), nextTransform),
          y: applyY(numAttr(el, 'y', 24), nextTransform),
          text: content,
          fontSize: Math.max(4, Math.round(fontSize * 100) / 100),
          fontWeight: weight,
          anchor,
        })
      }
      return
    }

    for (const child of Array.from(el.childNodes)) {
      if (child.nodeType === 1) {
        walk(child as Element, nextTransform)
      }
    }
  }

  walk(root, { tx: 0, ty: 0, sx: 1, sy: 1 })
  return shapes
}
