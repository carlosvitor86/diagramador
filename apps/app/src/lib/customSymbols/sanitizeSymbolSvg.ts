import { DOMParser as XmlDomParser, XMLSerializer as XmlDomSerializer } from '@xmldom/xmldom'

export const MAX_CUSTOM_SYMBOL_SVG_BYTES = 65536

const ALLOWED_TAGS = new Set([
  'svg',
  'g',
  'defs',
  'clippath',
  'line',
  'rect',
  'circle',
  'ellipse',
  'polyline',
  'polygon',
  'path',
  'text',
  'tspan',
])

const ALLOWED_ATTRS_BY_TAG: Record<string, ReadonlySet<string>> = {
  svg: new Set(['xmlns', 'viewbox', 'width', 'height', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin']),
  g: new Set(['id', 'class', 'transform', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'opacity', 'clip-path']),
  defs: new Set(['id']),
  clippath: new Set(['id']),
  line: new Set(['x1', 'y1', 'x2', 'y2', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'opacity', 'transform', 'class']),
  rect: new Set(['x', 'y', 'width', 'height', 'rx', 'ry', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'opacity', 'transform', 'class']),
  circle: new Set(['cx', 'cy', 'r', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'opacity', 'transform', 'class']),
  ellipse: new Set(['cx', 'cy', 'rx', 'ry', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'opacity', 'transform', 'class']),
  polyline: new Set(['points', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'opacity', 'transform', 'class']),
  polygon: new Set(['points', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'opacity', 'transform', 'class']),
  path: new Set(['d', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'stroke-dasharray', 'opacity', 'transform', 'class']),
  text: new Set(['x', 'y', 'dx', 'dy', 'text-anchor', 'dominant-baseline', 'font-size', 'font-weight', 'font-family', 'fill', 'stroke', 'opacity', 'transform', 'class']),
  tspan: new Set(['x', 'y', 'dx', 'dy', 'font-size', 'font-weight', 'fill', 'opacity']),
}

function parseXml(rawSvg: string): Document {
  if (typeof DOMParser !== 'undefined') {
    return new DOMParser().parseFromString(rawSvg, 'image/svg+xml')
  }
  return new XmlDomParser().parseFromString(rawSvg, 'image/svg+xml') as unknown as Document
}

function serializeXml(node: Node): string {
  if (typeof XMLSerializer !== 'undefined') {
    return new XMLSerializer().serializeToString(node)
  }
  return new XmlDomSerializer().serializeToString(node as unknown as Parameters<XmlDomSerializer['serializeToString']>[0])
}

function getElementChildren(el: Element): Element[] {
  return Array.from(el.childNodes).filter((node) => node.nodeType === 1) as Element[]
}

function isUnsafeAttrValue(value: string): boolean {
  const lower = value.toLowerCase()
  if (/javascript\s*:|vbscript\s*:|data\s*:/i.test(lower)) return true
  if (/@import|expression\s*\(/i.test(lower)) return true
  // Only allow url(#id) for clip-path
  if (/url\s*\(/i.test(lower) && !/^\s*url\(\s*#[A-Za-z0-9_-]+\s*\)\s*$/i.test(value)) return true
  return false
}

function normalizeColorValue(value: string): string {
  const trimmed = value.trim()
  if (/^(#000|#000000|black|rgb\(\s*0\s*,\s*0\s*,\s*0\s*\))$/i.test(trimmed)) {
    return 'currentColor'
  }
  return trimmed
}

function parseLength(raw: string | null): number | null {
  if (!raw) return null
  const num = Number.parseFloat(raw)
  return Number.isFinite(num) && num > 0 ? num : null
}

function parseViewBox(svgEl: Element): [number, number, number, number] | null {
  const raw = svgEl.getAttribute('viewBox') ?? svgEl.getAttribute('viewbox')
  if (raw) {
    const parts = raw
      .trim()
      .split(/[\s,]+/)
      .map(Number)
    if (parts.length === 4 && parts.every((n) => Number.isFinite(n)) && parts[2]! > 0 && parts[3]! > 0) {
      return [parts[0]!, parts[1]!, parts[2]!, parts[3]!]
    }
  }
  const w = parseLength(svgEl.getAttribute('width'))
  const h = parseLength(svgEl.getAttribute('height'))
  if (w && h) return [0, 0, w, h]
  return null
}

function sanitizeElementTree(doc: Document, el: Element): boolean {
  const tag = el.tagName.toLowerCase()
  if (!ALLOWED_TAGS.has(tag)) {
    return false
  }

  const allowedAttrs = ALLOWED_ATTRS_BY_TAG[tag] ?? new Set<string>()
  const attrsToCheck = Array.from(el.attributes)
  for (const attr of attrsToCheck) {
    const lowerName = attr.name.toLowerCase()
    if (lowerName.startsWith('on') || lowerName === 'href' || lowerName === 'xlink:href' || lowerName === 'style') {
      el.removeAttribute(attr.name)
      continue
    }
    if (!allowedAttrs.has(lowerName) || isUnsafeAttrValue(attr.value)) {
      el.removeAttribute(attr.name)
      continue
    }
    if (lowerName === 'stroke' || lowerName === 'fill') {
      el.setAttribute(attr.name, normalizeColorValue(attr.value))
    }
  }

  for (const child of getElementChildren(el)) {
    if (!sanitizeElementTree(doc, child)) {
      el.removeChild(child)
    }
  }
  return true
}

export function sanitizeSymbolSvg(
  rawSvg: string,
): { ok: true; svg: string } | { ok: false; error: string } {
  const trimmed = rawSvg.trim()
  if (!trimmed) {
    return { ok: false, error: 'Empty SVG content.' }
  }
  if (new TextEncoder().encode(trimmed).length > MAX_CUSTOM_SYMBOL_SVG_BYTES) {
    return { ok: false, error: 'SVG exceeds maximum allowed size (64 KB).' }
  }
  if (/<script[\s>]|<foreignObject[\s>]|<iframe[\s>]/i.test(trimmed)) {
    return { ok: false, error: 'SVG contains forbidden elements.' }
  }

  const doc = parseXml(trimmed)
  const root = doc.documentElement
  if (!root || root.tagName.toLowerCase() !== 'svg') {
    return { ok: false, error: 'Invalid SVG root element.' }
  }
  if (doc.getElementsByTagName('parsererror').length > 0) {
    return { ok: false, error: 'Malformed SVG XML.' }
  }

  const originalBox = parseViewBox(root)
  if (!sanitizeElementTree(doc, root)) {
    return { ok: false, error: 'Invalid SVG content.' }
  }

  const needsNormalization =
    originalBox !== null &&
    (Math.abs(originalBox[0]) > 0.01 ||
      Math.abs(originalBox[1]) > 0.01 ||
      Math.abs(originalBox[2] - 48) > 0.01 ||
      Math.abs(originalBox[3] - 48) > 0.01)

  if (needsNormalization && originalBox) {
    const [vx, vy, vw, vh] = originalBox
    const targetSpan = 44
    const scale = Math.min(targetSpan / vw, targetSpan / vh)
    const offsetX = (48 - vw * scale) / 2 - vx * scale
    const offsetY = (48 - vh * scale) / 2 - vy * scale

    const wrapper = doc.createElementNS('http://www.w3.org/2000/svg', 'g')
    wrapper.setAttribute(
      'transform',
      `translate(${Number(offsetX.toFixed(2))} ${Number(offsetY.toFixed(2))}) scale(${Number(scale.toFixed(4))})`,
    )

    const children = Array.from(root.childNodes)
    for (const child of children) {
      if (child.nodeType === 1 && (child as Element).tagName.toLowerCase() === 'defs') continue
      root.removeChild(child)
      wrapper.appendChild(child)
    }
    root.appendChild(wrapper)
  }

  root.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  root.setAttribute('viewBox', '0 0 48 48')
  root.setAttribute('width', '48')
  root.setAttribute('height', '48')

  return { ok: true, svg: serializeXml(root) }
}
