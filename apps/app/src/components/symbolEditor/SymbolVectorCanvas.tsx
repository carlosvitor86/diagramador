import { useCallback, useEffect, useRef, useState } from 'react'
import { nanoid } from 'nanoid'
import type {
  ArcShape,
  CircleShape,
  LineShape,
  PolylineShape,
  RectShape,
  VectorShape,
} from '@/lib/customSymbols/types'

export type EditorTool = 'select' | 'line' | 'rect' | 'circle' | 'arc' | 'polyline' | 'text'

interface SymbolVectorCanvasProps {
  shapes: VectorShape[]
  selectedId: string | null
  tool: EditorTool
  strokeWidth: number
  filled: boolean
  dashed: boolean
  gridStep: 1 | 2 | 4
  showGrid: boolean
  showWireGuide: boolean
  onSelectShape: (id: string | null) => void
  onChangeShapes: (shapes: VectorShape[], recordHistory?: boolean) => void
  onTextCreated?: (id: string) => void
}

type DragSession =
  | {
      kind: 'move'
      shapeId: string
      startSvg: { x: number; y: number }
      originShape: VectorShape
      baseShapes: VectorShape[]
      changed: boolean
    }
  | {
      kind: 'handle'
      shapeId: string
      handleId: string
      baseShapes: VectorShape[]
      changed: boolean
    }
  | {
      kind: 'draw'
      tool: Exclude<EditorTool, 'select' | 'polyline' | 'text'>
      startSvg: { x: number; y: number }
      tempShape: VectorShape
      baseShapes: VectorShape[]
    }

function clamp48(value: number): number {
  return Math.max(0, Math.min(48, value))
}

function snapValue(value: number, step: number): number {
  return clamp48(Math.round(value / step) * step)
}

function snapAngle45(x1: number, y1: number, x2: number, y2: number, step: number): { x: number; y: number } {
  const dx = x2 - x1
  const dy = y2 - y1
  const dist = Math.hypot(dx, dy)
  if (dist < 0.001) return { x: x2, y: y2 }
  const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4)
  return {
    x: snapValue(x1 + Math.cos(angle) * dist, step),
    y: snapValue(y1 + Math.sin(angle) * dist, step),
  }
}

function translateShape(shape: VectorShape, dx: number, dy: number): VectorShape {
  switch (shape.type) {
    case 'line':
      return { ...shape, x1: shape.x1 + dx, y1: shape.y1 + dy, x2: shape.x2 + dx, y2: shape.y2 + dy }
    case 'rect':
      return { ...shape, x: shape.x + dx, y: shape.y + dy }
    case 'circle':
      return { ...shape, cx: shape.cx + dx, cy: shape.cy + dy }
    case 'arc':
      return {
        ...shape,
        x1: shape.x1 + dx,
        y1: shape.y1 + dy,
        cx: shape.cx + dx,
        cy: shape.cy + dy,
        x2: shape.x2 + dx,
        y2: shape.y2 + dy,
      }
    case 'polyline':
      return { ...shape, points: shape.points.map((p) => ({ x: p.x + dx, y: p.y + dy })) }
    case 'text':
      return { ...shape, x: shape.x + dx, y: shape.y + dy }
    case 'rawPath':
      return shape
  }
}

function defaultArcControl(x1: number, y1: number, x2: number, y2: number): { cx: number; cy: number } {
  const mx = (x1 + x2) / 2
  const my = (y1 + y2) / 2
  const dx = x2 - x1
  const dy = y2 - y1
  const len = Math.hypot(dx, dy) || 1
  const offset = Math.min(12, Math.max(4, len * 0.35))
  return {
    cx: clamp48(Math.round((mx - (dy / len) * offset) * 100) / 100),
    cy: clamp48(Math.round((my + (dx / len) * offset) * 100) / 100),
  }
}

function getShapeHandles(shape: VectorShape): Array<{ id: string; x: number; y: number }> {
  switch (shape.type) {
    case 'line':
      return [
        { id: 'p1', x: shape.x1, y: shape.y1 },
        { id: 'p2', x: shape.x2, y: shape.y2 },
      ]
    case 'rect':
      return [
        { id: 'nw', x: shape.x, y: shape.y },
        { id: 'se', x: shape.x + shape.width, y: shape.y + shape.height },
      ]
    case 'circle':
      return [
        { id: 'center', x: shape.cx, y: shape.cy },
        { id: 'radius', x: clamp48(shape.cx + shape.r), y: shape.cy },
      ]
    case 'arc':
      return [
        { id: 'p1', x: shape.x1, y: shape.y1 },
        { id: 'ctrl', x: shape.cx, y: shape.cy },
        { id: 'p2', x: shape.x2, y: shape.y2 },
      ]
    case 'polyline':
      return shape.points.map((p, index) => ({ id: `pt_${index}`, x: p.x, y: p.y }))
    case 'text':
      return [{ id: 'pos', x: shape.x, y: shape.y }]
    case 'rawPath':
      return []
  }
}

function applyHandleDrag(shape: VectorShape, handleId: string, pt: { x: number; y: number }): VectorShape {
  switch (shape.type) {
    case 'line':
      if (handleId === 'p1') return { ...shape, x1: pt.x, y1: pt.y }
      return { ...shape, x2: pt.x, y2: pt.y }
    case 'rect': {
      const x2 = shape.x + shape.width
      const y2 = shape.y + shape.height
      if (handleId === 'nw') {
        const nx = Math.min(pt.x, x2 - 1)
        const ny = Math.min(pt.y, y2 - 1)
        return { ...shape, x: nx, y: ny, width: x2 - nx, height: y2 - ny }
      }
      const nw = Math.max(1, pt.x - shape.x)
      const nh = Math.max(1, pt.y - shape.y)
      return { ...shape, width: nw, height: nh }
    }
    case 'circle':
      if (handleId === 'center') return { ...shape, cx: pt.x, cy: pt.y }
      return { ...shape, r: Math.max(1, Math.round(Math.hypot(pt.x - shape.cx, pt.y - shape.cy) * 10) / 10) }
    case 'arc':
      if (handleId === 'p1') return { ...shape, x1: pt.x, y1: pt.y }
      if (handleId === 'ctrl') return { ...shape, cx: pt.x, cy: pt.y }
      return { ...shape, x2: pt.x, y2: pt.y }
    case 'polyline': {
      const idx = Number(handleId.replace('pt_', ''))
      if (!Number.isInteger(idx) || idx < 0 || idx >= shape.points.length) return shape
      const nextPts = shape.points.map((p, i) => (i === idx ? pt : p))
      return { ...shape, points: nextPts }
    }
    case 'text':
      return { ...shape, x: pt.x, y: pt.y }
    case 'rawPath':
      return shape
  }
}

export function SymbolVectorCanvas({
  shapes,
  selectedId,
  tool,
  strokeWidth,
  filled,
  dashed,
  gridStep,
  showGrid,
  showWireGuide,
  onSelectShape,
  onChangeShapes,
  onTextCreated,
}: SymbolVectorCanvasProps) {
  const svgRef = useRef<SVGSVGElement>(null)
  const dragRef = useRef<DragSession | null>(null)
  const [previewShape, setPreviewShape] = useState<VectorShape | null>(null)
  const [polyPoints, setPolyPoints] = useState<Array<{ x: number; y: number }>>([])
  const [cursorPt, setCursorPt] = useState<{ x: number; y: number } | null>(null)

  const toSvgCoords = useCallback(
    (clientX: number, clientY: number, snap = true): { x: number; y: number } => {
      const svg = svgRef.current
      if (!svg) return { x: 24, y: 24 }
      const rect = svg.getBoundingClientRect()
      const rawX = ((clientX - rect.left) / rect.width) * 48
      const rawY = ((clientY - rect.top) / rect.height) * 48
      return snap
        ? { x: snapValue(rawX, gridStep), y: snapValue(rawY, gridStep) }
        : { x: clamp48(rawX), y: clamp48(rawY) }
    },
    [gridStep],
  )

  const finishPolyline = useCallback(
    (points: Array<{ x: number; y: number }>) => {
      if (points.length >= 2) {
        const created: PolylineShape = {
          id: `s_${nanoid(6)}`,
          type: 'polyline',
          points,
          strokeWidth,
          ...(dashed ? { dashed: true } : {}),
        }
        onChangeShapes([...shapes, created], true)
        onSelectShape(created.id)
      }
      setPolyPoints([])
    },
    [dashed, onChangeShapes, onSelectShape, shapes, strokeWidth],
  )

  useEffect(() => {
    if (tool !== 'polyline' && polyPoints.length > 0) {
      setPolyPoints([])
    }
  }, [polyPoints.length, tool])

  useEffect(() => {
    if (tool !== 'polyline') return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Enter' && polyPoints.length >= 2) {
        event.preventDefault()
        finishPolyline(polyPoints)
      } else if (event.key === 'Escape') {
        setPolyPoints([])
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [finishPolyline, polyPoints, tool])

  const handleBackgroundPointerDown = (event: React.PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return
    const pt = toSvgCoords(event.clientX, event.clientY)

    if (tool === 'polyline') {
      setPolyPoints((prev) => [...prev, pt])
      return
    }

    if (tool === 'text') {
      const id = `s_${nanoid(6)}`
      const textShape: VectorShape = {
        id,
        type: 'text',
        x: pt.x,
        y: pt.y,
        text: 'A',
        fontSize: 12,
        fontWeight: 'bold',
        anchor: 'middle',
      }
      onChangeShapes([...shapes, textShape], true)
      onSelectShape(id)
      onTextCreated?.(id)
      return
    }

    if (tool === 'select') {
      onSelectShape(null)
      return
    }

    event.currentTarget.setPointerCapture(event.pointerId)
    const id = `s_${nanoid(6)}`
    let tempShape: VectorShape
    if (tool === 'line') {
      tempShape = { id, type: 'line', x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y, strokeWidth, ...(dashed ? { dashed: true } : {}) }
    } else if (tool === 'rect') {
      tempShape = { id, type: 'rect', x: pt.x, y: pt.y, width: 1, height: 1, strokeWidth, ...(filled ? { filled: true } : {}), ...(dashed ? { dashed: true } : {}) }
    } else if (tool === 'circle') {
      tempShape = { id, type: 'circle', cx: pt.x, cy: pt.y, r: 1, strokeWidth, ...(filled ? { filled: true } : {}), ...(dashed ? { dashed: true } : {}) }
    } else {
      tempShape = { id, type: 'arc', x1: pt.x, y1: pt.y, cx: pt.x, cy: pt.y, x2: pt.x, y2: pt.y, strokeWidth, ...(dashed ? { dashed: true } : {}) }
    }
    dragRef.current = {
      kind: 'draw',
      tool,
      startSvg: pt,
      tempShape,
      baseShapes: shapes,
    }
    setPreviewShape(tempShape)
  }

  const handleShapePointerDown = (event: React.PointerEvent<SVGElement>, shape: VectorShape) => {
    if (tool !== 'select' || event.button !== 0) return
    event.stopPropagation()
    onSelectShape(shape.id)
    if (shape.type === 'rawPath') return
    svgRef.current?.setPointerCapture(event.pointerId)
    const pt = toSvgCoords(event.clientX, event.clientY)
    dragRef.current = {
      kind: 'move',
      shapeId: shape.id,
      startSvg: pt,
      originShape: shape,
      baseShapes: shapes,
      changed: false,
    }
  }

  const handleHandlePointerDown = (
    event: React.PointerEvent<SVGCircleElement>,
    shapeId: string,
    handleId: string,
  ) => {
    if (event.button !== 0) return
    event.stopPropagation()
    svgRef.current?.setPointerCapture(event.pointerId)
    dragRef.current = {
      kind: 'handle',
      shapeId,
      handleId,
      baseShapes: shapes,
      changed: false,
    }
  }

  const handlePointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const pt = toSvgCoords(event.clientX, event.clientY)
    setCursorPt(pt)
    const session = dragRef.current
    if (!session) return

    if (session.kind === 'move') {
      const dx = pt.x - session.startSvg.x
      const dy = pt.y - session.startSvg.y
      if (dx === 0 && dy === 0 && !session.changed) return
      session.changed = true
      const moved = translateShape(session.originShape, dx, dy)
      onChangeShapes(
        session.baseShapes.map((s) => (s.id === session.shapeId ? moved : s)),
        false,
      )
      return
    }

    if (session.kind === 'handle') {
      session.changed = true
      onChangeShapes(
        session.baseShapes.map((s) =>
          s.id === session.shapeId ? applyHandleDrag(s, session.handleId, pt) : s,
        ),
        false,
      )
      return
    }

    const s = session.startSvg
    let nextTemp: VectorShape
    if (session.tool === 'line') {
      const end = event.shiftKey ? snapAngle45(s.x, s.y, pt.x, pt.y, gridStep) : pt
      nextTemp = { ...(session.tempShape as LineShape), x2: end.x, y2: end.y }
    } else if (session.tool === 'rect') {
      const x = Math.min(s.x, pt.x)
      const y = Math.min(s.y, pt.y)
      const width = Math.max(1, Math.abs(pt.x - s.x))
      const height = Math.max(1, Math.abs(pt.y - s.y))
      nextTemp = { ...(session.tempShape as RectShape), x, y, width, height }
    } else if (session.tool === 'circle') {
      const r = Math.max(1, Math.round(Math.hypot(pt.x - s.x, pt.y - s.y) * 10) / 10)
      nextTemp = { ...(session.tempShape as CircleShape), r }
    } else {
      const ctrl = defaultArcControl(s.x, s.y, pt.x, pt.y)
      nextTemp = { ...(session.tempShape as ArcShape), x2: pt.x, y2: pt.y, cx: ctrl.cx, cy: ctrl.cy }
    }
    session.tempShape = nextTemp
    setPreviewShape(nextTemp)
  }

  const handlePointerUp = () => {
    const session = dragRef.current
    dragRef.current = null
    if (!session) return

    if (session.kind === 'move' || session.kind === 'handle') {
      if (session.changed) {
        onChangeShapes(shapes, true)
      }
      return
    }

    const temp = session.tempShape
    setPreviewShape(null)
    const valid =
      (temp.type === 'line' && Math.hypot(temp.x2 - temp.x1, temp.y2 - temp.y1) >= 1) ||
      (temp.type === 'rect' && temp.width >= 1 && temp.height >= 1) ||
      (temp.type === 'circle' && temp.r >= 1) ||
      (temp.type === 'arc' && Math.hypot(temp.x2 - temp.x1, temp.y2 - temp.y1) >= 2)

    if (valid) {
      onChangeShapes([...session.baseShapes, temp], true)
      onSelectShape(temp.id)
    }
  }

  const selectedShape = shapes.find((s) => s.id === selectedId) ?? null
  const handles = selectedShape && tool === 'select' ? getShapeHandles(selectedShape) : []

  const gridLines: number[] = []
  if (showGrid) {
    for (let v = gridStep; v < 48; v += gridStep) {
      gridLines.push(v)
    }
  }

  const renderShapeNode = (shape: VectorShape, isPreview = false) => {
    const isSelected = !isPreview && shape.id === selectedId
    const commonProps = {
      onPointerDown: isPreview ? undefined : (e: React.PointerEvent<SVGElement>) => handleShapePointerDown(e, shape),
      className: tool === 'select' ? 'cursor-move' : 'pointer-events-none',
      stroke: isSelected ? '#0284c7' : 'currentColor',
      opacity: isPreview ? 0.75 : 1,
    }

    switch (shape.type) {
      case 'line':
        return (
          <line
            key={shape.id}
            {...commonProps}
            x1={shape.x1}
            y1={shape.y1}
            x2={shape.x2}
            y2={shape.y2}
            strokeWidth={shape.strokeWidth}
            strokeLinecap="round"
            strokeDasharray={shape.dashed ? '4 3' : undefined}
          />
        )
      case 'rect':
        return (
          <rect
            key={shape.id}
            {...commonProps}
            x={shape.x}
            y={shape.y}
            width={shape.width}
            height={shape.height}
            rx={shape.rx}
            strokeWidth={shape.strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill={shape.filled ? (isSelected ? '#0284c7' : 'currentColor') : 'none'}
            strokeDasharray={shape.dashed ? '4 3' : undefined}
          />
        )
      case 'circle':
        return (
          <circle
            key={shape.id}
            {...commonProps}
            cx={shape.cx}
            cy={shape.cy}
            r={shape.r}
            strokeWidth={shape.strokeWidth}
            fill={shape.filled ? (isSelected ? '#0284c7' : 'currentColor') : 'none'}
            strokeDasharray={shape.dashed ? '4 3' : undefined}
          />
        )
      case 'arc':
        return (
          <path
            key={shape.id}
            {...commonProps}
            d={`M ${shape.x1} ${shape.y1} Q ${shape.cx} ${shape.cy} ${shape.x2} ${shape.y2}`}
            strokeWidth={shape.strokeWidth}
            strokeLinecap="round"
            fill="none"
            strokeDasharray={shape.dashed ? '4 3' : undefined}
          />
        )
      case 'polyline': {
        const pts = shape.points.map((p) => `${p.x},${p.y}`).join(' ')
        return shape.closed ? (
          <polygon
            key={shape.id}
            {...commonProps}
            points={pts}
            strokeWidth={shape.strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill={shape.filled ? (isSelected ? '#0284c7' : 'currentColor') : 'none'}
            strokeDasharray={shape.dashed ? '4 3' : undefined}
          />
        ) : (
          <polyline
            key={shape.id}
            {...commonProps}
            points={pts}
            strokeWidth={shape.strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
            strokeDasharray={shape.dashed ? '4 3' : undefined}
          />
        )
      }
      case 'text':
        return (
          <text
            key={shape.id}
            {...commonProps}
            stroke="none"
            fill={isSelected ? '#0284c7' : 'currentColor'}
            x={shape.x}
            y={shape.y}
            fontSize={shape.fontSize}
            fontWeight={shape.fontWeight ?? 'normal'}
            fontFamily="sans-serif"
            textAnchor={shape.anchor ?? 'middle'}
            dominantBaseline="central"
          >
            {shape.text}
          </text>
        )
      case 'rawPath':
        return (
          <path
            key={shape.id}
            {...commonProps}
            d={shape.d}
            strokeWidth={shape.strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            fill={shape.filled ? (isSelected ? '#0284c7' : 'currentColor') : 'none'}
            strokeDasharray={shape.dashed ? '4 3' : undefined}
          />
        )
    }
  }

  return (
    <div className="relative flex flex-col items-center justify-center rounded-lg border border-gray-200 bg-white p-3 shadow-inner dark:border-gray-700 dark:bg-gray-900">
      <svg
        ref={svgRef}
        viewBox="0 0 48 48"
        className={`h-[340px] w-[340px] select-none rounded border border-gray-300 bg-white text-gray-900 dark:border-gray-600 dark:bg-gray-950 dark:text-gray-100 sm:h-[384px] sm:w-[384px] ${
          tool === 'select' ? 'cursor-default' : 'cursor-crosshair'
        }`}
        onPointerDown={handleBackgroundPointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => setCursorPt(null)}
        onDoubleClick={() => {
          if (tool === 'polyline' && polyPoints.length >= 2) {
            finishPolyline(polyPoints)
          }
        }}
      >
        {/* Grid */}
        {showGrid &&
          gridLines.map((pos) => {
            const major = pos % 8 === 0
            const cls = major
              ? 'stroke-gray-200 dark:stroke-gray-800'
              : 'stroke-gray-100 dark:stroke-gray-900'
            return (
              <g key={pos} className="pointer-events-none">
                <line x1={pos} y1={0} x2={pos} y2={48} strokeWidth={0.18} className={cls} />
                <line x1={0} y1={pos} x2={48} y2={pos} strokeWidth={0.18} className={cls} />
              </g>
            )
          })}

        {/* Center crosshairs & safe box */}
        <g className="pointer-events-none">
          <rect
            x={2}
            y={2}
            width={44}
            height={44}
            fill="none"
            strokeWidth={0.2}
            strokeDasharray="1 1"
            className="stroke-sky-200 dark:stroke-sky-900/60"
          />
          <line x1={24} y1={0} x2={24} y2={48} strokeWidth={0.22} className="stroke-sky-300/70 dark:stroke-sky-800/70" />
          <line x1={0} y1={24} x2={48} y2={24} strokeWidth={0.22} className="stroke-sky-300/70 dark:stroke-sky-800/70" />
        </g>

        {/* Optional wire attachment guide */}
        {showWireGuide && (
          <g className="pointer-events-none">
            <line
              x1={0}
              y1={24}
              x2={6}
              y2={24}
              stroke="#0ea5e9"
              strokeWidth={0.45}
              strokeDasharray="1 0.8"
            />
            <line
              x1={24}
              y1={0}
              x2={24}
              y2={6}
              stroke="#0ea5e9"
              strokeWidth={0.45}
              strokeDasharray="1 0.8"
            />
          </g>
        )}

        {/* User shapes */}
        {shapes.map((s) => renderShapeNode(s, false))}
        {previewShape && renderShapeNode(previewShape, true)}

        {/* Polyline draft */}
        {polyPoints.length > 0 && (
          <g className="pointer-events-none">
            <polyline
              points={[...polyPoints, ...(cursorPt ? [cursorPt] : [])].map((p) => `${p.x},${p.y}`).join(' ')}
              fill="none"
              stroke="#0284c7"
              strokeWidth={strokeWidth}
              strokeDasharray="1.5 1"
            />
            {polyPoints.map((p, i) => (
              <circle key={i} cx={p.x} cy={p.y} r={0.8} fill="#0284c7" />
            ))}
          </g>
        )}

        {/* Arc control guide */}
        {selectedShape?.type === 'arc' && tool === 'select' && (
          <polyline
            points={`${selectedShape.x1},${selectedShape.y1} ${selectedShape.cx},${selectedShape.cy} ${selectedShape.x2},${selectedShape.y2}`}
            fill="none"
            stroke="#38bdf8"
            strokeWidth={0.25}
            strokeDasharray="1 1"
            className="pointer-events-none"
          />
        )}

        {/* Selection handles */}
        {handles.map((handle) => (
          <circle
            key={handle.id}
            cx={handle.x}
            cy={handle.y}
            r={1.15}
            fill="#ffffff"
            stroke="#0284c7"
            strokeWidth={0.45}
            className="cursor-pointer"
            onPointerDown={(e) => handleHandlePointerDown(e, selectedShape!.id, handle.id)}
          />
        ))}
      </svg>

      <div className="mt-2 flex w-full items-center justify-between text-[11px] text-gray-500 dark:text-gray-400">
        <span>48×48 SVG · {cursorPt ? `X ${cursorPt.x} · Y ${cursorPt.y}` : '—'}</span>
        {tool === 'polyline' && polyPoints.length > 0 && (
          <span className="font-medium text-sky-600 dark:text-sky-400">
            Enter / Duplo-clique para concluir ({polyPoints.length} pts)
          </span>
        )}
      </div>
    </div>
  )
}
