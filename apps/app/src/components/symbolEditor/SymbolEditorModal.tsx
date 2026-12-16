import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { nanoid } from 'nanoid'
import {
  AlertTriangle,
  CopyPlus,
  Download,
  Plus,
  RotateCcw,
  Save,
  Search,
  Sun,
  Trash2,
  Upload,
  X,
} from 'lucide-react'
import { parseSvgToShapes } from '@/lib/customSymbols/parseSvgToShapes'
import { sanitizeSymbolSvg } from '@/lib/customSymbols/sanitizeSymbolSvg'
import { shapesToSvg } from '@/lib/customSymbols/shapesToSvg'
import {
  type CustomSymbolAbntRole,
  type CustomSymbolEndpointType,
  type CustomSymbolScope,
  isCustomSymbolId,
  type VectorShape,
} from '@/lib/customSymbols/types'
import type { ElectricalDomain } from '@/types/schema'
import { fetchRawCatalogSvgText, fetchThemedSymbolSvgText } from '@/lib/symbolImage'
import { getLocalizedSymbolName } from '@/lib/symbolNames'
import { getSymbolLibraryTooltip } from '@/lib/symbolTooltips'
import { getNativeSymbolById, symbolCategories, symbols as nativeSymbols } from '@/lib/symbols'
import { getSymbolShortName } from '@/locales/symbolShortNames'
import { useCustomSymbolsStore } from '@/stores/customSymbolsStore'
import { normalizeSupportedLanguage } from '@/utils/languageRouting'
import { SymbolEditorToolbar } from './SymbolEditorToolbar'
import { SymbolVectorCanvas, type EditorTool } from './SymbolVectorCanvas'

type CatalogFilter = 'all' | 'custom' | 'edited'

const DYNAMIC_VARIANT_NATIVE_IDS = new Set([
  'switch',
  'switch_1p_twoway',
  'switch_1p_pull',
  'switch_impulse',
  'motion_detector',
  'smoke_detector',
  'relay',
  'mcb',
  'rcd',
  'rcbo',
  'spd',
  'boiler',
  'heating',
  'furnace',
  'transformer',
  'light_point',
  'light_spot',
  'light_fluorescent',
])

const EDITABLE_CATEGORIES = Object.keys(symbolCategories).filter((c) => c !== 'protection')

type CustomSymbolDomainOption = 'default' | 'AC' | 'DC' | 'DC_TO_AC'

const ABNT_ROLE_OPTIONS: Array<{ value: CustomSymbolAbntRole; label: string }> = [
  { value: 'none', label: 'Nenhum (genérico)' },
  { value: 'pv_string', label: 'String / Módulos FV (NBR 16690)' },
  { value: 'pv_string_box_dc', label: 'Caixa de Proteção CC / String Box (NBR 16690)' },
  { value: 'pv_spd_dc', label: 'DPS Solar CC (NBR 16690)' },
  { value: 'pv_dc_breaker', label: 'Disjuntor Solar CC 2P (NBR 16690)' },
  { value: 'pv_dc_fuse', label: 'Fusível gPV CC (NBR 16690)' },
  { value: 'pv_dc_isolator', label: 'Chave Seccionadora CC (NBR 16690)' },
  { value: 'pv_inverter', label: 'Inversor Solar FV (NBR 16690 / NBR 5410)' },
  { value: 'pv_ac_protection_box', label: 'Caixa de Proteção CA (NBR 5410)' },
  { value: 'pv_spd_ac', label: 'DPS CA (NBR 5410)' },
  { value: 'pv_consumer_load', label: 'Carga do Consumidor' },
  { value: 'pv_utility_entry', label: 'Padrão de Entrada Equatorial (Tab. 1/2)' },
]

function domainOptionFromDomains(
  inputDomain?: ElectricalDomain,
  outputDomain?: ElectricalDomain,
): CustomSymbolDomainOption {
  if (inputDomain === 'DC' && outputDomain === 'AC') return 'DC_TO_AC'
  if (inputDomain === 'DC' && outputDomain === 'DC') return 'DC'
  if (inputDomain === 'AC' && outputDomain === 'AC') return 'AC'
  return 'default'
}

function domainsFromDomainOption(
  option: CustomSymbolDomainOption,
): { inputDomain?: ElectricalDomain; outputDomain?: ElectricalDomain } {
  if (option === 'DC_TO_AC') return { inputDomain: 'DC', outputDomain: 'AC' }
  if (option === 'DC') return { inputDomain: 'DC', outputDomain: 'DC' }
  if (option === 'AC') return { inputDomain: 'AC', outputDomain: 'AC' }
  return {}
}

function transformShape(
  shape: VectorShape,
  fn: (pt: { x: number; y: number }) => { x: number; y: number },
): VectorShape {
  switch (shape.type) {
    case 'line': {
      const p1 = fn({ x: shape.x1, y: shape.y1 })
      const p2 = fn({ x: shape.x2, y: shape.y2 })
      return { ...shape, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y }
    }
    case 'rect': {
      const p1 = fn({ x: shape.x, y: shape.y })
      const p2 = fn({ x: shape.x + shape.width, y: shape.y + shape.height })
      return {
        ...shape,
        x: Math.min(p1.x, p2.x),
        y: Math.min(p1.y, p2.y),
        width: Math.abs(p2.x - p1.x),
        height: Math.abs(p2.y - p1.y),
      }
    }
    case 'circle': {
      const c = fn({ x: shape.cx, y: shape.cy })
      return { ...shape, cx: c.x, cy: c.y }
    }
    case 'arc': {
      const p1 = fn({ x: shape.x1, y: shape.y1 })
      const c = fn({ x: shape.cx, y: shape.cy })
      const p2 = fn({ x: shape.x2, y: shape.y2 })
      return { ...shape, x1: p1.x, y1: p1.y, cx: c.x, cy: c.y, x2: p2.x, y2: p2.y }
    }
    case 'polyline':
      return { ...shape, points: shape.points.map(fn) }
    case 'text': {
      const p = fn({ x: shape.x, y: shape.y })
      return { ...shape, x: p.x, y: p.y }
    }
    case 'rawPath':
      return shape
  }
}

export default function SymbolEditorModal() {
  const { t, i18n } = useTranslation()
  const editorOpen = useCustomSymbolsStore((s) => s.editorOpen)
  const editorTargetSymbolId = useCustomSymbolsStore((s) => s.editorTargetSymbolId)
  const customSymbols = useCustomSymbolsStore((s) => s.customSymbols)
  const overrides = useCustomSymbolsStore((s) => s.overrides)
  const closeEditor = useCustomSymbolsStore((s) => s.closeEditor)
  const upsertCustomSymbol = useCustomSymbolsStore((s) => s.upsertCustomSymbol)
  const deleteCustomSymbol = useCustomSymbolsStore((s) => s.deleteCustomSymbol)
  const installSolarAbntPresets = useCustomSymbolsStore((s) => s.installSolarAbntPresets)
  const setNativeSymbolOverride = useCustomSymbolsStore((s) => s.setNativeSymbolOverride)
  const resetNativeSymbolOverride = useCustomSymbolsStore((s) => s.resetNativeSymbolOverride)
  const importLibraryPayload = useCustomSymbolsStore((s) => s.importLibraryPayload)
  const exportLibraryPayload = useCustomSymbolsStore((s) => s.exportLibraryPayload)

  const language = normalizeSupportedLanguage(i18n.language) ?? 'pt-BR'

  // Left catalog state
  const [filter, setFilter] = useState<CatalogFilter>('all')
  const [search, setSearch] = useState('')
  const [activeId, setActiveId] = useState<string | null>(null) // null = creating new custom symbol
  const libraryImportRef = useRef<HTMLInputElement>(null)

  // Editor state
  const [tool, setTool] = useState<EditorTool>('line')
  const [strokeWidth, setStrokeWidth] = useState(2)
  const [filled, setFilled] = useState(false)
  const [dashed, setDashed] = useState(false)
  const [gridStep, setGridStep] = useState<1 | 2 | 4>(2)
  const [showGrid, setShowGrid] = useState(true)
  const [showWireGuide, setShowWireGuide] = useState(true)
  const [codeMode, setCodeMode] = useState(false)

  const [shapes, setShapes] = useState<VectorShape[]>([])
  const [history, setHistory] = useState<VectorShape[][]>([[]])
  const [historyIndex, setHistoryIndex] = useState(0)
  const [selectedShapeId, setSelectedShapeId] = useState<string | null>(null)
  const [svgCode, setSvgCode] = useState('')
  const [svgDirtyFromCode, setSvgDirtyFromCode] = useState(false)

  // Metadata state
  const [name, setName] = useState('')
  const [shortName, setShortName] = useState('')
  const [tooltip, setTooltip] = useState('')
  const [category, setCategory] = useState('appliances')
  const [endpointType, setEndpointType] = useState<CustomSymbolEndpointType>('fixed_appliance')
  const [scope, setScope] = useState<CustomSymbolScope>('both')
  const [abntRole, setAbntRole] = useState<CustomSymbolAbntRole>('none')
  const [domainOption, setDomainOption] = useState<CustomSymbolDomainOption>('default')
  const [inBetween, setInBetween] = useState(false)
  const [tagsText, setTagsText] = useState('')

  const [statusMessage, setStatusMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null)
  const [previewLightDataUrl, setPreviewLightDataUrl] = useState<string | null>(null)
  const [previewDarkDataUrl, setPreviewDarkDataUrl] = useState<string | null>(null)

  const loadNewBlankSymbol = useCallback(() => {
    setActiveId(null)
    const initialShapes: VectorShape[] = []
    setShapes(initialShapes)
    setHistory([initialShapes])
    setHistoryIndex(0)
    setSelectedShapeId(null)
    setSvgCode(shapesToSvg(initialShapes))
    setSvgDirtyFromCode(false)
    setCodeMode(false)
    setName('')
    setShortName('')
    setTooltip('')
    setCategory('appliances')
    setEndpointType('fixed_appliance')
    setScope('both')
    setAbntRole('none')
    setDomainOption('default')
    setInBetween(false)
    setTagsText('')
    setTool('line')
    setStatusMessage(null)
  }, [])

  const loadSymbolIntoEditor = useCallback(
    async (symbolId: string) => {
      setActiveId(symbolId)
      setSelectedShapeId(null)
      setCodeMode(false)
      setSvgDirtyFromCode(false)
      setStatusMessage(null)

      if (isCustomSymbolId(symbolId)) {
        const def = customSymbols.find((s) => s.id === symbolId)
        if (!def) {
          loadNewBlankSymbol()
          return
        }
        const parsedShapes = def.shapes?.length ? def.shapes : parseSvgToShapes(def.svg)
        setShapes(parsedShapes)
        setHistory([parsedShapes])
        setHistoryIndex(0)
        setSvgCode(def.svg)
        setName(def.name)
        setShortName(def.shortName ?? '')
        setTooltip(def.tooltip ?? '')
        setCategory(def.category)
        setEndpointType(def.endpointType)
        setScope(def.scope)
        setAbntRole(def.abntRole ?? 'none')
        setDomainOption(domainOptionFromDomains(def.inputDomain, def.outputDomain))
        setInBetween(Boolean(def.inBetween))
        setTagsText(def.tags.join(', '))
        setTool('select')
        return
      }

      const native = getNativeSymbolById(symbolId)
      if (!native) {
        loadNewBlankSymbol()
        return
      }
      const override = overrides[native.id]
      setName(override?.name ?? getLocalizedSymbolName(native, language))
      setShortName(override?.shortName ?? getSymbolShortName(native.id, language) ?? '')
      setTooltip(override?.tooltip ?? getSymbolLibraryTooltip(native.id, language) ?? '')
      setCategory(native.category)
      setScope(native.scope)
      setTagsText(native.tags.join(', '))
      setTool('select')

      try {
        const rawSvg = override?.svg ?? (await fetchRawCatalogSvgText(native.svgPath))
        const sanitized = sanitizeSymbolSvg(rawSvg)
        const finalSvg = sanitized.ok ? sanitized.svg : rawSvg
        const parsedShapes = override?.shapes?.length ? override.shapes : parseSvgToShapes(finalSvg)
        setShapes(parsedShapes)
        setHistory([parsedShapes])
        setHistoryIndex(0)
        setSvgCode(finalSvg)
      } catch {
        setShapes([])
        setHistory([[]])
        setHistoryIndex(0)
        setSvgCode(shapesToSvg([]))
      }
    },
    [customSymbols, language, loadNewBlankSymbol, overrides],
  )

  // Initialize when modal opens
  useEffect(() => {
    if (!editorOpen) return
    if (editorTargetSymbolId) {
      void loadSymbolIntoEditor(editorTargetSymbolId)
    } else {
      loadNewBlankSymbol()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editorOpen, editorTargetSymbolId])

  const commitShapes = useCallback(
    (nextShapes: VectorShape[], recordHistory = true) => {
      setShapes(nextShapes)
      setSvgDirtyFromCode(false)
      setSvgCode(shapesToSvg(nextShapes))
      if (recordHistory) {
        setHistory((prev) => [...prev.slice(0, historyIndex + 1), nextShapes])
        setHistoryIndex((idx) => idx + 1)
      }
    },
    [historyIndex],
  )

  const undo = useCallback(() => {
    if (historyIndex <= 0) return
    const nextIdx = historyIndex - 1
    const next = history[nextIdx]!
    setHistoryIndex(nextIdx)
    setShapes(next)
    setSvgDirtyFromCode(false)
    setSvgCode(shapesToSvg(next))
    setSelectedShapeId(null)
  }, [history, historyIndex])

  const redo = useCallback(() => {
    if (historyIndex >= history.length - 1) return
    const nextIdx = historyIndex + 1
    const next = history[nextIdx]!
    setHistoryIndex(nextIdx)
    setShapes(next)
    setSvgDirtyFromCode(false)
    setSvgCode(shapesToSvg(next))
    setSelectedShapeId(null)
  }, [history, historyIndex])

  const selectedShape = shapes.find((s) => s.id === selectedShapeId) ?? null

  const updateSelectedShape = (updater: (shape: VectorShape) => VectorShape) => {
    if (!selectedShapeId) return
    commitShapes(
      shapes.map((s) => (s.id === selectedShapeId ? updater(s) : s)),
      true,
    )
  }

  const deleteSelected = useCallback(() => {
    if (!selectedShapeId) return
    commitShapes(
      shapes.filter((s) => s.id !== selectedShapeId),
      true,
    )
    setSelectedShapeId(null)
  }, [commitShapes, selectedShapeId, shapes])

  const duplicateSelected = useCallback(() => {
    if (!selectedShape) return
    const copy: VectorShape = {
      ...selectedShape,
      id: `s_${nanoid(6)}`,
    }
    const shifted = transformShape(copy, (p) => ({
      x: Math.min(48, p.x + 2),
      y: Math.min(48, p.y + 2),
    }))
    commitShapes([...shapes, shifted], true)
    setSelectedShapeId(shifted.id)
  }, [commitShapes, selectedShape, shapes])

  // Keyboard shortcuts while modal is open
  useEffect(() => {
    if (!editorOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const typing =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.tagName === 'SELECT'
      if (event.key === 'Escape' && !typing) {
        closeEditor()
        return
      }
      if (typing || codeMode) return
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        if (event.shiftKey) redo()
        else undo()
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
        event.preventDefault()
        redo()
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'd') {
        event.preventDefault()
        duplicateSelected()
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault()
        deleteSelected()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [closeEditor, codeMode, deleteSelected, duplicateSelected, editorOpen, redo, undo])

  const currentSvgText = useMemo(() => {
    if (codeMode || svgDirtyFromCode) return svgCode
    return shapesToSvg(shapes)
  }, [codeMode, shapes, svgCode, svgDirtyFromCode])

  const sanitizedPreview = useMemo(() => sanitizeSymbolSvg(currentSvgText), [currentSvgText])

  useEffect(() => {
    if (!sanitizedPreview.ok) {
      setPreviewLightDataUrl(null)
      setPreviewDarkDataUrl(null)
      return
    }
    const light = sanitizedPreview.svg.replace(/currentColor/gi, '#0f172a')
    const dark = sanitizedPreview.svg.replace(/currentColor/gi, '#f8fafc')
    setPreviewLightDataUrl(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(light)}`)
    setPreviewDarkDataUrl(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(dark)}`)
  }, [sanitizedPreview])

  const handleSave = () => {
    const trimmedName = name.trim()
    if (!trimmedName) {
      setStatusMessage({
        kind: 'err',
        text: t('symbolEditor.messages.nameRequired', 'Please enter a symbol name.'),
      })
      return
    }

    const sanitized = sanitizeSymbolSvg(currentSvgText)
    if (!sanitized.ok) {
      setStatusMessage({ kind: 'err', text: sanitized.error })
      return
    }

    const shapesToSave = svgDirtyFromCode ? parseSvgToShapes(sanitized.svg) : shapes
    const tags = tagsText
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)

    try {
      if (activeId === null || isCustomSymbolId(activeId)) {
        const domains = domainsFromDomainOption(domainOption)
        const saved = upsertCustomSymbol({
          ...(isCustomSymbolId(activeId ?? undefined) ? { id: activeId as `custom_${string}` } : {}),
          name: trimmedName,
          shortName: shortName.trim() || undefined,
          tooltip: tooltip.trim() || undefined,
          category,
          endpointType,
          scope,
          tags,
          svg: sanitized.svg,
          shapes: shapesToSave,
          abntRole,
          ...domains,
          inBetween,
        })
        setActiveId(saved.id)
      } else {
        setNativeSymbolOverride(activeId, {
          svg: sanitized.svg,
          shapes: shapesToSave,
          name: trimmedName,
          shortName: shortName.trim() || undefined,
          tooltip: tooltip.trim() || undefined,
        })
      }
      setSvgDirtyFromCode(false)
      setSvgCode(sanitized.svg)
      setStatusMessage({
        kind: 'ok',
        text: t('symbolEditor.messages.saved', 'Symbol saved.'),
      })
    } catch (error) {
      setStatusMessage({
        kind: 'err',
        text: error instanceof Error ? error.message : 'Save failed.',
      })
    }
  }

  const handleDuplicateAsNew = () => {
    const sanitized = sanitizeSymbolSvg(currentSvgText)
    if (!sanitized.ok) {
      setStatusMessage({ kind: 'err', text: sanitized.error })
      return
    }
    const baseName = name.trim() || t('symbolEditor.untitled', 'New symbol')
    const domains = domainsFromDomainOption(domainOption)
    const saved = upsertCustomSymbol({
      name: `${baseName} (cópia)`,
      shortName: shortName.trim() || undefined,
      tooltip: tooltip.trim() || undefined,
      category,
      endpointType,
      scope,
      tags: tagsText
        .split(',')
        .map((i) => i.trim())
        .filter(Boolean),
      svg: sanitized.svg,
      shapes: svgDirtyFromCode ? parseSvgToShapes(sanitized.svg) : shapes,
      abntRole,
      ...domains,
      inBetween,
    })
    void loadSymbolIntoEditor(saved.id)
    setStatusMessage({
      kind: 'ok',
      text: t('symbolEditor.messages.duplicated', 'Duplicated as a new custom symbol.'),
    })
  }

  const handleResetNative = () => {
    if (!activeId || isCustomSymbolId(activeId)) return
    resetNativeSymbolOverride(activeId)
    void loadSymbolIntoEditor(activeId)
    setStatusMessage({
      kind: 'ok',
      text: t('symbolEditor.messages.resetOk', 'Restored to default.'),
    })
  }

  const handleDeleteCustom = () => {
    if (!activeId || !isCustomSymbolId(activeId)) return
    deleteCustomSymbol(activeId)
    loadNewBlankSymbol()
    setStatusMessage({
      kind: 'ok',
      text: t('symbolEditor.messages.deleted', 'Custom symbol deleted.'),
    })
  }

  const handleImportSvgFile = async (file: File) => {
    try {
      const text = await file.text()
      const sanitized = sanitizeSymbolSvg(text)
      if (!sanitized.ok) {
        setStatusMessage({ kind: 'err', text: sanitized.error })
        return
      }
      const parsed = parseSvgToShapes(sanitized.svg)
      setShapes(parsed)
      setHistory((prev) => [...prev.slice(0, historyIndex + 1), parsed])
      setHistoryIndex((idx) => idx + 1)
      setSvgCode(sanitized.svg)
      setSvgDirtyFromCode(parsed.length === 0)
      setCodeMode(false)
      setStatusMessage({
        kind: 'ok',
        text: t('symbolEditor.messages.svgImported', 'SVG imported and normalized to 48×48.'),
      })
    } catch {
      setStatusMessage({
        kind: 'err',
        text: t('symbolEditor.messages.svgImportError', 'Could not read SVG file.'),
      })
    }
  }

  const handleExportJson = () => {
    const payload = exportLibraryPayload()
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `condui-custom-symbols-${new Date().toISOString().slice(0, 10)}.json`
    link.click()
    URL.revokeObjectURL(url)
  }

  const handleImportJson = async (file: File) => {
    try {
      const raw = JSON.parse(await file.text()) as unknown
      const res = importLibraryPayload(raw, 'merge')
      setStatusMessage({
        kind: 'ok',
        text: t('symbolEditor.messages.libraryImported', {
          custom: res.importedCustom,
          overrides: res.importedOverrides,
          defaultValue: `Imported ${res.importedCustom} custom and ${res.importedOverrides} edited symbols.`,
        }),
      })
    } catch {
      setStatusMessage({
        kind: 'err',
        text: t('symbolEditor.messages.libraryImportError', 'Invalid library JSON file.'),
      })
    }
  }

  const catalogEntries = useMemo(() => {
    const customList = customSymbols.map((def) => ({
      id: def.id,
      name: def.name,
      isCustom: true,
      isEdited: false,
      svgPath: `/custom-symbols/${def.id}.svg`,
    }))
    const nativeList = nativeSymbols
      .filter((s) => !s.hiddenFromLibrary && !s.libraryPreset)
      .map((s) => ({
        id: s.id,
        name: overrides[s.id]?.name ?? getLocalizedSymbolName(s, language),
        isCustom: false,
        isEdited: Boolean(overrides[s.id]),
        svgPath: s.iconSvgPath ?? s.svgPath,
      }))

    const merged = [...customList, ...nativeList]
    const query = search.trim().toLowerCase()
    return merged.filter((item) => {
      if (filter === 'custom' && !item.isCustom) return false
      if (filter === 'edited' && !item.isEdited) return false
      if (query && !item.name.toLowerCase().includes(query) && !item.id.toLowerCase().includes(query)) {
        return false
      }
      return true
    })
  }, [customSymbols, filter, language, overrides, search])

  if (!editorOpen) return null

  const isEditingCustom = activeId === null || isCustomSymbolId(activeId)
  const isEditingExistingNative = activeId !== null && !isCustomSymbolId(activeId)
  const hasNativeOverride = isEditingExistingNative && Boolean(overrides[activeId])
  const hasDynamicVariants = isEditingExistingNative && DYNAMIC_VARIANT_NATIVE_IDS.has(activeId)

  const inputClass =
    'w-full rounded border border-gray-300 bg-white px-2.5 py-1.5 text-sm text-gray-900 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100'

  return createPortal(
    <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm">
      <div className="flex h-[90vh] w-full max-w-6xl flex-col overflow-hidden rounded-lg border border-gray-200 bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-900">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-gray-200 px-5 py-3 dark:border-gray-700">
          <div>
            <h2 className="text-lg font-bold text-gray-900 dark:text-white">
              {t('symbolEditor.title', 'Symbol Editor')}
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {t(
                'symbolEditor.subtitle',
                'Create custom symbols or edit existing ones in 48×48 SVG format.',
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={closeEditor}
            className="rounded p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200"
            aria-label={t('common.close', 'Close')}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body: 3 columns */}
        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[260px_1fr_300px]">
          {/* Column 1: Catalog */}
          <aside className="flex min-h-0 flex-col border-b border-gray-200 bg-gray-50/60 dark:border-gray-700 dark:bg-gray-900/60 lg:border-b-0 lg:border-r">
            <div className="space-y-2 border-b border-gray-200 p-3 dark:border-gray-700">
              <button
                type="button"
                onClick={loadNewBlankSymbol}
                className="flex w-full items-center justify-center gap-1.5 rounded-md bg-sky-600 px-3 py-2 text-xs font-semibold text-white hover:bg-sky-700"
              >
                <Plus className="h-4 w-4" />
                {t('symbolEditor.newSymbol', 'New symbol')}
              </button>

              <button
                type="button"
                onClick={() => {
                  const added = installSolarAbntPresets()
                  setFilter('custom')
                  setStatusMessage({
                    kind: 'ok',
                    text:
                      added > 0
                        ? t('symbolEditor.messages.solarPresetsInstalled', {
                            count: added,
                            defaultValue: `${added} modelos solares (ABNT) adicionados à biblioteca.`,
                          })
                        : t(
                            'symbolEditor.messages.solarPresetsAlreadyInstalled',
                            'Todos os modelos solares (ABNT) já estão instalados.',
                          ),
                  })
                }}
                className="flex w-full items-center justify-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300 dark:hover:bg-amber-900/40"
              >
                <Sun className="h-3.5 w-3.5" />
                {t('symbolEditor.installSolarPresets', 'Modelos Solares (ABNT)')}
              </button>

              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-gray-400" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t('common.search', 'Search')}
                  className="w-full rounded border border-gray-300 bg-white py-1.5 pl-8 pr-2 text-xs text-gray-900 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
                />
              </div>

              <div className="grid grid-cols-3 gap-1 text-[11px]">
                {(['all', 'custom', 'edited'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setFilter(tab)}
                    className={`rounded px-1.5 py-1 font-medium transition-colors ${
                      filter === tab
                        ? 'bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900'
                        : 'bg-white text-gray-600 hover:bg-gray-100 dark:bg-gray-800 dark:text-gray-300 dark:hover:bg-gray-700'
                    }`}
                  >
                    {tab === 'all'
                      ? t('symbolEditor.filters.all', 'All')
                      : tab === 'custom'
                        ? t('symbolEditor.filters.custom', 'Custom')
                        : t('symbolEditor.filters.edited', 'Edited')}
                  </button>
                ))}
              </div>
            </div>

            <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-2">
              {catalogEntries.map((item) => {
                const selected = activeId === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => void loadSymbolIntoEditor(item.id)}
                    className={`flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs transition-colors ${
                      selected
                        ? 'bg-sky-100 text-sky-900 dark:bg-sky-900/40 dark:text-sky-200'
                        : 'text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-800'
                    }`}
                  >
                    <CatalogMiniPreview svgPath={item.svgPath} customId={item.isCustom ? item.id : undefined} />
                    <span className="min-w-0 flex-1 truncate font-medium">{item.name}</span>
                    {item.isCustom && (
                      <span className="shrink-0 rounded bg-sky-600/15 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300">
                        {t('symbolEditor.badges.custom', 'Custom')}
                      </span>
                    )}
                    {item.isEdited && (
                      <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                        {t('symbolEditor.badges.edited', 'Edited')}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>

            <div className="flex shrink-0 gap-1.5 border-t border-gray-200 p-2 dark:border-gray-700">
              <input
                ref={libraryImportRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) void handleImportJson(file)
                  e.target.value = ''
                }}
              />
              <button
                type="button"
                onClick={handleExportJson}
                className="flex flex-1 items-center justify-center gap-1 rounded border border-gray-300 bg-white px-2 py-1.5 text-[11px] font-medium text-gray-700 hover:bg-gray-100 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
              >
                <Download className="h-3.5 w-3.5" />
                {t('symbolEditor.actions.exportJson', 'Export JSON')}
              </button>
              <button
                type="button"
                onClick={() => libraryImportRef.current?.click()}
                className="flex flex-1 items-center justify-center gap-1 rounded border border-gray-300 bg-white px-2 py-1.5 text-[11px] font-medium text-gray-700 hover:bg-gray-100 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
              >
                <Upload className="h-3.5 w-3.5" />
                {t('symbolEditor.actions.importJson', 'Import JSON')}
              </button>
            </div>
          </aside>

          {/* Column 2: Vector Canvas or Code Editor */}
          <main className="flex min-h-0 flex-col justify-between gap-3 overflow-y-auto p-4">
            <SymbolEditorToolbar
              tool={tool}
              onSelectTool={setTool}
              codeMode={codeMode}
              onToggleCodeMode={() => {
                if (!codeMode) {
                  setSvgCode(shapesToSvg(shapes))
                  setCodeMode(true)
                } else {
                  const sanitized = sanitizeSymbolSvg(svgCode)
                  if (sanitized.ok) {
                    const parsed = parseSvgToShapes(sanitized.svg)
                    if (parsed.length > 0 || shapes.length === 0) {
                      setShapes(parsed)
                      setHistory((prev) => [...prev.slice(0, historyIndex + 1), parsed])
                      setHistoryIndex((idx) => idx + 1)
                      setSvgDirtyFromCode(false)
                    }
                  }
                  setCodeMode(false)
                }
              }}
              strokeWidth={strokeWidth}
              onChangeStrokeWidth={(w) => {
                setStrokeWidth(w)
                if (selectedShape && selectedShape.type !== 'text') {
                  updateSelectedShape((s) => (s.type === 'text' ? s : { ...s, strokeWidth: w }))
                }
              }}
              filled={filled}
              onToggleFilled={() => {
                const next = !filled
                setFilled(next)
                if (selectedShape && (selectedShape.type === 'rect' || selectedShape.type === 'circle' || selectedShape.type === 'polyline' || selectedShape.type === 'rawPath')) {
                  updateSelectedShape((s) =>
                    s.type === 'rect' || s.type === 'circle' || s.type === 'polyline' || s.type === 'rawPath'
                      ? { ...s, filled: next }
                      : s,
                  )
                }
              }}
              dashed={dashed}
              onToggleDashed={() => {
                const next = !dashed
                setDashed(next)
                if (selectedShape && selectedShape.type !== 'text') {
                  updateSelectedShape((s) => (s.type === 'text' ? s : { ...s, dashed: next }))
                }
              }}
              gridStep={gridStep}
              onChangeGridStep={setGridStep}
              showGrid={showGrid}
              onToggleGrid={() => setShowGrid((g) => !g)}
              showWireGuide={showWireGuide}
              onToggleWireGuide={() => setShowWireGuide((g) => !g)}
              canUndo={historyIndex > 0}
              canRedo={historyIndex < history.length - 1}
              hasSelection={Boolean(selectedShapeId)}
              onUndo={undo}
              onRedo={redo}
              onDuplicate={duplicateSelected}
              onDelete={deleteSelected}
              onBringForward={() => {
                if (!selectedShapeId) return
                const idx = shapes.findIndex((s) => s.id === selectedShapeId)
                if (idx < 0 || idx >= shapes.length - 1) return
                const next = [...shapes]
                const [item] = next.splice(idx, 1)
                next.splice(idx + 1, 0, item!)
                commitShapes(next, true)
              }}
              onSendBackward={() => {
                if (!selectedShapeId) return
                const idx = shapes.findIndex((s) => s.id === selectedShapeId)
                if (idx <= 0) return
                const next = [...shapes]
                const [item] = next.splice(idx, 1)
                next.splice(idx - 1, 0, item!)
                commitShapes(next, true)
              }}
              onFlipHorizontal={() =>
                commitShapes(
                  shapes.map((s) => transformShape(s, (p) => ({ x: 48 - p.x, y: p.y }))),
                  true,
                )
              }
              onFlipVertical={() =>
                commitShapes(
                  shapes.map((s) => transformShape(s, (p) => ({ x: p.x, y: 48 - p.y }))),
                  true,
                )
              }
              onRotate90={() =>
                commitShapes(
                  shapes.map((s) => {
                    const rotated = transformShape(s, (p) => ({ x: 48 - p.y, y: p.x }))
                    return rotated.type === 'rect'
                      ? { ...rotated, width: s.type === 'rect' ? s.height : rotated.width, height: s.type === 'rect' ? s.width : rotated.height }
                      : rotated
                  }),
                  true,
                )
              }
              onClearCanvas={() => {
                commitShapes([], true)
                setSelectedShapeId(null)
              }}
              onImportSvgFile={(file) => void handleImportSvgFile(file)}
            />

            {hasDynamicVariants && (
              <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  {t(
                    'symbolEditor.dynamicVariantWarning',
                    'This native symbol has dynamic variants/overlays. Editing replaces its base/default drawing.',
                  )}
                </span>
              </div>
            )}

            {codeMode ? (
              <div className="flex flex-1 flex-col gap-2">
                <textarea
                  value={svgCode}
                  onChange={(e) => {
                    setSvgCode(e.target.value)
                    setSvgDirtyFromCode(true)
                  }}
                  spellCheck={false}
                  className="min-h-[340px] flex-1 rounded-md border border-gray-300 bg-gray-50 p-3 font-mono text-xs text-gray-900 focus:border-sky-500 focus:outline-none dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100"
                />
                {!sanitizedPreview.ok && (
                  <p className="text-xs text-red-600 dark:text-red-400">{sanitizedPreview.error}</p>
                )}
              </div>
            ) : (
              <SymbolVectorCanvas
                shapes={shapes}
                selectedId={selectedShapeId}
                tool={tool}
                strokeWidth={strokeWidth}
                filled={filled}
                dashed={dashed}
                gridStep={gridStep}
                showGrid={showGrid}
                showWireGuide={showWireGuide}
                onSelectShape={setSelectedShapeId}
                onChangeShapes={commitShapes}
                onTextCreated={() => setTool('select')}
              />
            )}
          </main>

          {/* Column 3: Live Preview & Properties */}
          <aside className="flex min-h-0 flex-col border-t border-gray-200 bg-gray-50/50 dark:border-gray-700 dark:bg-gray-900/50 lg:border-l lg:border-t-0">
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
              {/* Live Previews */}
              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                  {t('symbolEditor.preview', 'Live preview')}
                </h3>
                <div className="grid grid-cols-2 gap-2">
                  <div className="flex items-center justify-center gap-3 rounded-md border border-gray-200 bg-white p-3">
                    {previewLightDataUrl ? (
                      <>
                        <img src={previewLightDataUrl} alt="" className="h-6 w-6 object-contain" />
                        <img src={previewLightDataUrl} alt="" className="h-10 w-10 object-contain" />
                      </>
                    ) : (
                      <span className="text-xs text-gray-400">?</span>
                    )}
                  </div>
                  <div className="flex items-center justify-center gap-3 rounded-md border border-gray-700 bg-gray-900 p-3">
                    {previewDarkDataUrl ? (
                      <>
                        <img src={previewDarkDataUrl} alt="" className="h-6 w-6 object-contain" />
                        <img src={previewDarkDataUrl} alt="" className="h-10 w-10 object-contain" />
                      </>
                    ) : (
                      <span className="text-xs text-gray-500">?</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Selected Text Shape Inspector */}
              {selectedShape?.type === 'text' && !codeMode && (
                <div className="space-y-2 rounded-md border border-sky-200 bg-sky-50/60 p-3 dark:border-sky-800/50 dark:bg-sky-950/30">
                  <div className="text-xs font-semibold text-sky-900 dark:text-sky-200">
                    {t('symbolEditor.textProps.title', 'Text properties')}
                  </div>
                  <input
                    type="text"
                    value={selectedShape.text}
                    onChange={(e) =>
                      updateSelectedShape((s) =>
                        s.type === 'text' ? { ...s, text: e.target.value } : s,
                      )
                    }
                    className={inputClass}
                    placeholder="Ex: CH, AC, 20A"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-[11px] text-gray-600 dark:text-gray-400">
                        {t('symbolEditor.textProps.size', 'Size')}
                      </label>
                      <input
                        type="number"
                        min={4}
                        max={36}
                        value={selectedShape.fontSize}
                        onChange={(e) =>
                          updateSelectedShape((s) =>
                            s.type === 'text'
                              ? { ...s, fontSize: Math.max(4, Math.min(36, Number(e.target.value) || 12)) }
                              : s,
                          )
                        }
                        className={inputClass}
                      />
                    </div>
                    <div className="flex items-end">
                      <button
                        type="button"
                        onClick={() =>
                          updateSelectedShape((s) =>
                            s.type === 'text'
                              ? { ...s, fontWeight: s.fontWeight === 'bold' ? 'normal' : 'bold' }
                              : s,
                          )
                        }
                        className={`w-full rounded border px-2 py-1.5 text-xs font-semibold ${
                          selectedShape.fontWeight === 'bold'
                            ? 'border-sky-500 bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-200'
                            : 'border-gray-300 bg-white text-gray-700 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200'
                        }`}
                      >
                        {t('symbolEditor.textProps.bold', 'Bold')}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Metadata Form */}
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                    {t('symbolEditor.fields.name', 'Name')} *
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className={inputClass}
                    placeholder={t('symbolEditor.fields.namePlaceholder', 'e.g. Electric shower')}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                    {t('symbolEditor.fields.shortName', 'Short name (library)')}
                  </label>
                  <input
                    type="text"
                    value={shortName}
                    onChange={(e) => setShortName(e.target.value)}
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                    {t('symbolEditor.fields.tooltip', 'Description / Tooltip')}
                  </label>
                  <textarea
                    rows={2}
                    value={tooltip}
                    onChange={(e) => setTooltip(e.target.value)}
                    className={inputClass}
                  />
                </div>

                {isEditingCustom && (
                  <>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                        {t('symbolEditor.fields.category', 'Category')}
                      </label>
                      <select
                        value={category}
                        onChange={(e) => setCategory(e.target.value)}
                        className={inputClass}
                      >
                        {EDITABLE_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {t(`symbols.categories.${cat}`, cat)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                        {t('symbolEditor.fields.endpointType', 'Electrical behavior')}
                      </label>
                      <select
                        value={endpointType}
                        onChange={(e) => setEndpointType(e.target.value as CustomSymbolEndpointType)}
                        className={inputClass}
                      >
                        <option value="fixed_appliance">
                          {t('symbolEditor.endpointTypes.fixed_appliance', 'Fixed appliance / Load')}
                        </option>
                        <option value="socket">
                          {t('symbolEditor.endpointTypes.socket', 'Power outlet / Socket')}
                        </option>
                        <option value="switch">
                          {t('symbolEditor.endpointTypes.switch', 'Switch / In-line control')}
                        </option>
                        <option value="light_point">
                          {t('symbolEditor.endpointTypes.light_point', 'Lighting point')}
                        </option>
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                        {t('symbolEditor.fields.scope', 'Available in')}
                      </label>
                      <select
                        value={scope}
                        onChange={(e) => setScope(e.target.value as CustomSymbolScope)}
                        className={inputClass}
                      >
                        <option value="both">{t('symbolEditor.scopes.both', 'One-wire & Situation plan')}</option>
                        <option value="eendraad">{t('symbolEditor.scopes.eendraad', 'One-wire diagram only')}</option>
                        <option value="situatieplan">{t('symbolEditor.scopes.situatieplan', 'Situation plan only')}</option>
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                        {t('symbolEditor.fields.abntRole', 'Papel normativo ABNT')}
                      </label>
                      <select
                        value={abntRole}
                        onChange={(e) => setAbntRole(e.target.value as CustomSymbolAbntRole)}
                        className={inputClass}
                      >
                        {ABNT_ROLE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                        {t('symbolEditor.fields.electricalDomain', 'Domínio elétrico')}
                      </label>
                      <select
                        value={domainOption}
                        onChange={(e) => setDomainOption(e.target.value as CustomSymbolDomainOption)}
                        className={inputClass}
                      >
                        <option value="default">Padrão / Nenhum</option>
                        <option value="AC">CA (AC)</option>
                        <option value="DC">CC (DC)</option>
                        <option value="DC_TO_AC">Conversão CC → CA (DC → AC)</option>
                      </select>
                    </div>

                    <label className="flex cursor-pointer items-center gap-2 rounded border border-gray-200 bg-white px-2.5 py-2 text-xs text-gray-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200">
                      <input
                        type="checkbox"
                        checked={inBetween}
                        onChange={(e) => setInBetween(e.target.checked)}
                        className="rounded border-gray-300 text-sky-600 focus:ring-sky-500"
                      />
                      <span>
                        {t('symbolEditor.fields.inBetween', 'Dispositivo em série no ramal (in-between)')}
                      </span>
                    </label>

                    <div>
                      <label className="mb-1 block text-xs font-medium text-gray-700 dark:text-gray-300">
                        {t('symbolEditor.fields.tags', 'Search tags (comma-separated)')}
                      </label>
                      <input
                        type="text"
                        value={tagsText}
                        onChange={(e) => setTagsText(e.target.value)}
                        className={inputClass}
                        placeholder="chuveiro, ducha, nbr5444"
                      />
                    </div>
                  </>
                )}
              </div>

              {statusMessage && (
                <div
                  className={`rounded-md px-3 py-2 text-xs font-medium ${
                    statusMessage.kind === 'ok'
                      ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                      : 'bg-red-50 text-red-800 dark:bg-red-950/50 dark:text-red-300'
                  }`}
                >
                  {statusMessage.text}
                </div>
              )}
            </div>

            {/* Footer actions */}
            <div className="shrink-0 space-y-2 border-t border-gray-200 p-3 dark:border-gray-700">
              <button
                type="button"
                onClick={handleSave}
                className="flex w-full items-center justify-center gap-1.5 rounded-md bg-sky-600 px-3 py-2 text-sm font-semibold text-white hover:bg-sky-700"
              >
                <Save className="h-4 w-4" />
                {t('symbolEditor.actions.save', 'Save symbol')}
              </button>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleDuplicateAsNew}
                  className="flex flex-1 items-center justify-center gap-1 rounded border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-100 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
                >
                  <CopyPlus className="h-3.5 w-3.5" />
                  {t('symbolEditor.actions.duplicateAsNew', 'Save as new')}
                </button>

                {hasNativeOverride && (
                  <button
                    type="button"
                    onClick={handleResetNative}
                    className="flex items-center justify-center gap-1 rounded border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    {t('symbolEditor.actions.restoreDefault', 'Restore')}
                  </button>
                )}

                {activeId !== null && isCustomSymbolId(activeId) && (
                  <button
                    type="button"
                    onClick={handleDeleteCustom}
                    className="flex items-center justify-center gap-1 rounded border border-red-300 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300"
                    title={t('symbolEditor.actions.deleteSymbol', 'Delete symbol')}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>,
    document.body,
  )
}

function CatalogMiniPreview({ svgPath, customId }: { svgPath: string; customId?: string }) {
  const [src, setSrc] = useState<string | null>(null)
  const revision = useCustomSymbolsStore((s) => s.revision)

  useEffect(() => {
    let cancelled = false
    const path = customId ? `/custom-symbols/${customId}.svg` : svgPath
    void fetchThemedSymbolSvgText(path, false, '#475569')
      .then((svg) => {
        if (!cancelled) {
          setSrc(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`)
        }
      })
      .catch(() => {
        if (!cancelled) setSrc(null)
      })
    return () => {
      cancelled = true
    }
  }, [customId, revision, svgPath])

  return (
    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
      {src ? (
        <img src={src} alt="" className="h-4 w-4 object-contain dark:invert" />
      ) : (
        <span className="text-[10px] text-gray-400">·</span>
      )}
    </span>
  )
}
