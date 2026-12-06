import type { VectorShape } from './types'

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

function escapeXml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function strokeAttrs(strokeWidth: number, filled?: boolean, dashed?: boolean): string {
  const parts = [
    'stroke="currentColor"',
    `stroke-width="${round2(strokeWidth)}"`,
    'stroke-linecap="round"',
    'stroke-linejoin="round"',
    `fill="${filled ? 'currentColor' : 'none'}"`,
  ]
  if (dashed) {
    parts.push('stroke-dasharray="4 3"')
  }
  return parts.join(' ')
}

export function shapeToSvgElement(shape: VectorShape): string {
  switch (shape.type) {
    case 'line':
      return `  <line x1="${round2(shape.x1)}" y1="${round2(shape.y1)}" x2="${round2(shape.x2)}" y2="${round2(shape.y2)}" ${strokeAttrs(shape.strokeWidth, false, shape.dashed)} />`
    case 'rect': {
      const rxAttr = shape.rx && shape.rx > 0 ? ` rx="${round2(shape.rx)}"` : ''
      return `  <rect x="${round2(shape.x)}" y="${round2(shape.y)}" width="${round2(shape.width)}" height="${round2(shape.height)}"${rxAttr} ${strokeAttrs(shape.strokeWidth, shape.filled, shape.dashed)} />`
    }
    case 'circle':
      return `  <circle cx="${round2(shape.cx)}" cy="${round2(shape.cy)}" r="${round2(shape.r)}" ${strokeAttrs(shape.strokeWidth, shape.filled, shape.dashed)} />`
    case 'arc': {
      const d = `M ${round2(shape.x1)} ${round2(shape.y1)} Q ${round2(shape.cx)} ${round2(shape.cy)} ${round2(shape.x2)} ${round2(shape.y2)}`
      return `  <path d="${d}" ${strokeAttrs(shape.strokeWidth, false, shape.dashed)} />`
    }
    case 'polyline': {
      const pts = shape.points.map((p) => `${round2(p.x)},${round2(p.y)}`).join(' ')
      const tag = shape.closed ? 'polygon' : 'polyline'
      return `  <${tag} points="${pts}" ${strokeAttrs(shape.strokeWidth, shape.closed && shape.filled, shape.dashed)} />`
    }
    case 'text': {
      const anchor = shape.anchor ?? 'middle'
      const weight = shape.fontWeight === 'bold' ? ' font-weight="bold"' : ''
      return `  <text x="${round2(shape.x)}" y="${round2(shape.y)}" fill="currentColor" font-family="sans-serif" font-size="${round2(shape.fontSize)}" text-anchor="${anchor}" dominant-baseline="central"${weight}>${escapeXml(shape.text)}</text>`
    }
    case 'rawPath':
      return `  <path d="${escapeXml(shape.d)}" ${strokeAttrs(shape.strokeWidth, shape.filled, shape.dashed)} />`
  }
}

export function shapesToSvg(shapes: readonly VectorShape[]): string {
  const body = shapes.map(shapeToSvgElement).join('\n')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" width="48" height="48">\n${body}\n</svg>`
}
