import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import {
  ArrowDownToLine,
  ArrowUpToLine,
  Circle,
  Code2,
  Copy,
  FlipHorizontal2,
  FlipVertical2,
  Grid3x3,
  Minus,
  MousePointer2,
  PaintBucket,
  PenTool,
  Redo2,
  RotateCw,
  Spline,
  Square,
  Trash2,
  Type,
  Undo2,
  Upload,
} from 'lucide-react'
import type { EditorTool } from './SymbolVectorCanvas'

interface SymbolEditorToolbarProps {
  tool: EditorTool
  onSelectTool: (tool: EditorTool) => void
  codeMode: boolean
  onToggleCodeMode: () => void
  strokeWidth: number
  onChangeStrokeWidth: (width: number) => void
  filled: boolean
  onToggleFilled: () => void
  dashed: boolean
  onToggleDashed: () => void
  gridStep: 1 | 2 | 4
  onChangeGridStep: (step: 1 | 2 | 4) => void
  showGrid: boolean
  onToggleGrid: () => void
  showWireGuide: boolean
  onToggleWireGuide: () => void
  canUndo: boolean
  canRedo: boolean
  hasSelection: boolean
  onUndo: () => void
  onRedo: () => void
  onDuplicate: () => void
  onDelete: () => void
  onBringForward: () => void
  onSendBackward: () => void
  onFlipHorizontal: () => void
  onFlipVertical: () => void
  onRotate90: () => void
  onClearCanvas: () => void
  onImportSvgFile: (file: File) => void
}

const STROKE_OPTIONS = [1, 1.5, 2, 2.5, 3] as const

export function SymbolEditorToolbar({
  tool,
  onSelectTool,
  codeMode,
  onToggleCodeMode,
  strokeWidth,
  onChangeStrokeWidth,
  filled,
  onToggleFilled,
  dashed,
  onToggleDashed,
  gridStep,
  onChangeGridStep,
  showGrid,
  onToggleGrid,
  showWireGuide,
  onToggleWireGuide,
  canUndo,
  canRedo,
  hasSelection,
  onUndo,
  onRedo,
  onDuplicate,
  onDelete,
  onBringForward,
  onSendBackward,
  onFlipHorizontal,
  onFlipVertical,
  onRotate90,
  onClearCanvas,
  onImportSvgFile,
}: SymbolEditorToolbarProps) {
  const { t } = useTranslation()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const tools: Array<{ id: EditorTool; label: string; icon: React.ReactNode }> = [
    { id: 'select', label: t('symbolEditor.tools.select', 'Select'), icon: <MousePointer2 className="h-4 w-4" /> },
    { id: 'line', label: t('symbolEditor.tools.line', 'Line'), icon: <Minus className="h-4 w-4" /> },
    { id: 'rect', label: t('symbolEditor.tools.rect', 'Rectangle'), icon: <Square className="h-4 w-4" /> },
    { id: 'circle', label: t('symbolEditor.tools.circle', 'Circle'), icon: <Circle className="h-4 w-4" /> },
    { id: 'arc', label: t('symbolEditor.tools.arc', 'Arc'), icon: <Spline className="h-4 w-4" /> },
    { id: 'polyline', label: t('symbolEditor.tools.polyline', 'Polyline'), icon: <PenTool className="h-4 w-4" /> },
    { id: 'text', label: t('symbolEditor.tools.text', 'Text'), icon: <Type className="h-4 w-4" /> },
  ]

  const btnBase =
    'inline-flex h-8 items-center justify-center rounded border px-2 text-xs font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40'
  const btnNeutral = `${btnBase} border-gray-200 bg-white text-gray-700 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700`
  const btnActive = `${btnBase} border-sky-500 bg-sky-50 text-sky-700 dark:border-sky-400 dark:bg-sky-900/40 dark:text-sky-300`

  return (
    <div className="space-y-2">
      {/* Row 1: Drawing tools + SVG import / code toggle */}
      <div className="flex flex-wrap items-center gap-1.5">
        {!codeMode &&
          tools.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTool(item.id)}
              className={tool === item.id ? btnActive : btnNeutral}
              title={item.label}
              aria-label={item.label}
            >
              {item.icon}
            </button>
          ))}

        <div className="mx-1 h-5 w-px bg-gray-200 dark:bg-gray-700" />

        <input
          ref={fileInputRef}
          type="file"
          accept=".svg,image/svg+xml"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) onImportSvgFile(file)
            e.target.value = ''
          }}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className={btnNeutral}
          title={t('symbolEditor.actions.importSvg', 'Import .svg')}
        >
          <Upload className="mr-1 h-3.5 w-3.5" />
          SVG
        </button>

        <button
          type="button"
          onClick={onToggleCodeMode}
          className={codeMode ? btnActive : btnNeutral}
          title={t('symbolEditor.actions.toggleCode', 'SVG Code')}
        >
          <Code2 className="mr-1 h-3.5 w-3.5" />
          {codeMode ? t('symbolEditor.actions.visualMode', 'Visual') : t('symbolEditor.actions.codeMode', 'Code')}
        </button>
      </div>

      {/* Row 2: Style, transforms, undo/redo, grid */}
      {!codeMode && (
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            value={strokeWidth}
            onChange={(e) => onChangeStrokeWidth(Number(e.target.value))}
            className="h-8 rounded border border-gray-200 bg-white px-1.5 text-xs text-gray-800 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
            title={t('symbolEditor.style.strokeWidth', 'Stroke width')}
            aria-label={t('symbolEditor.style.strokeWidth', 'Stroke width')}
          >
            {STROKE_OPTIONS.map((w) => (
              <option key={w} value={w}>
                {w} px
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onToggleFilled}
            className={filled ? btnActive : btnNeutral}
            title={t('symbolEditor.style.fill', 'Fill')}
            aria-label={t('symbolEditor.style.fill', 'Fill')}
          >
            <PaintBucket className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onToggleDashed}
            className={dashed ? btnActive : btnNeutral}
            title={t('symbolEditor.style.dashed', 'Dashed')}
          >
            ---
          </button>

          <div className="mx-1 h-5 w-px bg-gray-200 dark:bg-gray-700" />

          <button type="button" onClick={onUndo} disabled={!canUndo} className={btnNeutral} title={t('symbolEditor.actions.undo', 'Undo')}>
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={onRedo} disabled={!canRedo} className={btnNeutral} title={t('symbolEditor.actions.redo', 'Redo')}>
            <Redo2 className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={onDuplicate} disabled={!hasSelection} className={btnNeutral} title={t('symbolEditor.actions.duplicateShape', 'Duplicate shape')}>
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={onDelete} disabled={!hasSelection} className={btnNeutral} title={t('symbolEditor.actions.deleteShape', 'Delete shape')}>
            <Trash2 className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={onBringForward} disabled={!hasSelection} className={btnNeutral} title={t('symbolEditor.actions.bringForward', 'Bring forward')}>
            <ArrowUpToLine className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={onSendBackward} disabled={!hasSelection} className={btnNeutral} title={t('symbolEditor.actions.sendBackward', 'Send backward')}>
            <ArrowDownToLine className="h-3.5 w-3.5" />
          </button>

          <div className="mx-1 h-5 w-px bg-gray-200 dark:bg-gray-700" />

          <button type="button" onClick={onFlipHorizontal} className={btnNeutral} title={t('symbolEditor.actions.flipH', 'Flip horizontal')}>
            <FlipHorizontal2 className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={onFlipVertical} className={btnNeutral} title={t('symbolEditor.actions.flipV', 'Flip vertical')}>
            <FlipVertical2 className="h-3.5 w-3.5" />
          </button>
          <button type="button" onClick={onRotate90} className={btnNeutral} title={t('symbolEditor.actions.rotate90', 'Rotate 90°')}>
            <RotateCw className="h-3.5 w-3.5" />
          </button>

          <div className="mx-1 h-5 w-px bg-gray-200 dark:bg-gray-700" />

          <button type="button" onClick={onToggleGrid} className={showGrid ? btnActive : btnNeutral} title={t('symbolEditor.grid.toggle', 'Grid')}>
            <Grid3x3 className="h-3.5 w-3.5" />
          </button>
          <select
            value={gridStep}
            onChange={(e) => onChangeGridStep(Number(e.target.value) as 1 | 2 | 4)}
            className="h-8 rounded border border-gray-200 bg-white px-1.5 text-xs text-gray-800 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200"
            title={t('symbolEditor.grid.snap', 'Snap')}
          >
            <option value={1}>1px</option>
            <option value={2}>2px</option>
            <option value={4}>4px</option>
          </select>
          <button type="button" onClick={onToggleWireGuide} className={showWireGuide ? btnActive : btnNeutral} title={t('symbolEditor.grid.wireGuide', 'Wire guide')}>
            {t('symbolEditor.grid.wireGuideShort', 'Wire')}
          </button>
          <button type="button" onClick={onClearCanvas} className={`${btnNeutral} text-red-600 dark:text-red-400`} title={t('symbolEditor.actions.clear', 'Clear')}>
            {t('symbolEditor.actions.clear', 'Clear')}
          </button>
        </div>
      )}
    </div>
  )
}
