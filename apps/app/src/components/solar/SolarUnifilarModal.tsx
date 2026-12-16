import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileDown,
  Move,
  Plus,
  RotateCcw,
  Save,
  Sun,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { A3_LANDSCAPE } from '@/lib/export/pageSizes'
import { addSvgToPdfPage, createPdfDocument } from '@/lib/export/svgToPdf'
import {
  formatEquatorialSupplyLabel,
  getEquatorialEntryById,
  getEquatorialTable,
  type EquatorialCoastalZone,
  type EquatorialSupplyType,
  type EquatorialVoltageSystem,
} from '@/lib/solar/equatorialTables'
import { renderSolarUnifilarSvg } from '@/lib/solar/renderSolarUnifilarSvg'
import {
  applyEquatorialEntryToConfig,
  createDefaultSolarPvSystemConfig,
  resolveAcConductorMarks,
  type SolarAcSegmentKey,
  type SolarDcStringProtection,
  type SolarLayoutBlockId,
  type SolarPvStringConfig,
  type SolarPvSystemConfig,
} from '@/lib/solar/types'
import { evaluateSolarPvConfigIssues } from '@/lib/validation/core/primitives/brazilSolar'
import { useCustomSymbolsStore } from '@/stores/customSymbolsStore'
import { useProjectStore } from '@/stores/projectStore'
import { useValidationStore } from '@/stores/validationStore'

type SolarTab = 'strings' | 'dcBox' | 'inverter' | 'ac' | 'equatorial'

const inputClass =
  'w-full rounded border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-900 focus:border-sky-500 focus:outline-none dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100'

const labelClass = 'mb-1 block text-[11px] font-medium text-gray-700 dark:text-gray-300'

const AC_SEGMENT_LABELS: Array<{ key: SolarAcSegmentKey; label: string }> = [
  { key: 'inverterToAcBox', label: 'Inversor → Caixa de Proteção CA' },
  { key: 'acBoxToTap', label: 'Caixa de Proteção CA → Derivação' },
  { key: 'tapToConsumer', label: 'Derivação → Carga do Consumidor' },
  { key: 'tapToEntry', label: 'Derivação → Padrão de Entrada' },
  { key: 'entryInternal', label: 'Interno Padrão (DJ ↔ Saída)' },
]

function defaultProtectionForString(stringId: string): SolarDcStringProtection {
  return {
    stringId,
    spdEnabled: true,
    spdClass: 'II',
    spdInKa: 20,
    spdImaxKa: 40,
    spdUcV: 1000,
    breakerEnabled: true,
    breakerPoles: 2,
    breakerMaxVdc: 1000,
    breakerRatingA: 20,
    fuseEnabled: false,
    fuseRatingA: 15,
    fuseMaxVdc: 1000,
    isolatorEnabled: false,
    isolatorRatingA: 32,
    isolatorMaxVdc: 1000,
  }
}

export default function SolarUnifilarModal({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  const project = useProjectStore((s) => s.currentProject)
  const updateProject = useProjectStore((s) => s.updateProject)
  const revalidate = useValidationStore((s) => s.revalidate)
  const installSolarAbntPresets = useCustomSymbolsStore((s) => s.installSolarAbntPresets)

  const [activeTab, setActiveTab] = useState<SolarTab>('strings')
  const [draft, setDraft] = useState<SolarPvSystemConfig>(() =>
    createDefaultSolarPvSystemConfig('127/220V'),
  )
  const [zoom, setZoom] = useState(0.75)
  const [showIssuesList, setShowIssuesList] = useState(true)
  const [statusNotice, setStatusNotice] = useState<string | null>(null)
  const [exportingPdf, setExportingPdf] = useState(false)
  const [snapToGrid, setSnapToGrid] = useState(true)
  const [hoveredBlockId, setHoveredBlockId] = useState<SolarLayoutBlockId | null>(null)
  const [dragging, setDragging] = useState<{
    id: SolarLayoutBlockId
    startClientX: number
    startClientY: number
    startDx: number
    startDy: number
  } | null>(null)
  const wasOpenRef = useRef(false)

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false
      return
    }
    if (wasOpenRef.current) return
    wasOpenRef.current = true
    const saved = project?.project.solarPvSystem
    if (saved) {
      setDraft(JSON.parse(JSON.stringify(saved)) as SolarPvSystemConfig)
    } else {
      const voltage = project?.installation?.nominalVoltageSystem
      const inferredSystem: EquatorialVoltageSystem =
        voltage && voltage.includes('380') ? '220/380V' : '127/220V'
      setDraft(createDefaultSolarPvSystemConfig(inferredSystem))
    }
    setStatusNotice(null)
  }, [open, project])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        const tag = (event.target as HTMLElement | null)?.tagName
        if (tag !== 'INPUT' && tag !== 'SELECT' && tag !== 'TEXTAREA') onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose, open])

  const rendered = useMemo(() => renderSolarUnifilarSvg(draft), [draft])
  const issues = useMemo(() => evaluateSolarPvConfigIssues(draft), [draft])
  const errorCount = issues.filter((i) => i.severity === 'error').length
  const warningCount = issues.filter((i) => i.severity === 'warning').length

  const equatorialTable = useMemo(
    () => getEquatorialTable(draft.voltageSystem),
    [draft.voltageSystem],
  )
  const selectedEqRow = useMemo(
    () => getEquatorialEntryById(draft.utilityEntry.tableEntryId),
    [draft.utilityEntry.tableEntryId],
  )

  if (!open) return null

  const handleVoltageSystemChange = (nextVoltage: EquatorialVoltageSystem) => {
    const table = getEquatorialTable(nextVoltage)
    const defaultRow =
      nextVoltage === '220/380V'
        ? table.find((r) => r.id === 'eq_220_380_tri_40') ?? table[0]!
        : table.find((r) => r.id === 'eq_127_220_bi_63') ?? table[0]!
    setDraft((prev) => applyEquatorialEntryToConfig({ ...prev, voltageSystem: nextVoltage }, defaultRow.id))
  }

  const updateString = (id: string, patch: Partial<SolarPvStringConfig>) => {
    setDraft((prev) => ({
      ...prev,
      strings: prev.strings.map((str) => (str.id === id ? { ...str, ...patch } : str)),
    }))
  }

  const addString = () => {
    setDraft((prev) => {
      const nextIndex = prev.strings.length + 1
      const newId = `str_${Date.now().toString(36)}`
      const targetMppt = Math.min(nextIndex, Math.max(1, prev.inverter.mppts.length))
      const firstStr = prev.strings[0]
      const newStr: SolarPvStringConfig = {
        id: newId,
        label: `STRING ${nextIndex}`,
        moduleCount: firstStr?.moduleCount ?? 6,
        modulePowerWp: firstStr?.modulePowerWp ?? 710,
        moduleBrand: firstStr?.moduleBrand ?? 'ERA',
        vocV: firstStr?.vocV,
        iscA: firstStr?.iscA,
        mpptIndex: targetMppt,
        inputIndex: 1,
        cableToBox: { sectionMm2: 4, insulation: '0,6/1kV' },
        cableToInverter: { sectionMm2: 4, insulation: '0,6/1kV' },
      }
      return {
        ...prev,
        strings: [...prev.strings, newStr],
        dcProtectionBox: {
          ...prev.dcProtectionBox,
          perString: [...prev.dcProtectionBox.perString, defaultProtectionForString(newId)],
        },
      }
    })
  }

  const removeString = (id: string) => {
    setDraft((prev) => ({
      ...prev,
      strings: prev.strings.filter((s) => s.id !== id),
      dcProtectionBox: {
        ...prev.dcProtectionBox,
        perString: prev.dcProtectionBox.perString.filter((p) => p.stringId !== id),
      },
    }))
  }

  const updateStringProtection = (stringId: string, patch: Partial<SolarDcStringProtection>) => {
    setDraft((prev) => {
      const exists = prev.dcProtectionBox.perString.some((p) => p.stringId === stringId)
      const perString = exists
        ? prev.dcProtectionBox.perString.map((p) =>
            p.stringId === stringId ? { ...p, ...patch } : p,
          )
        : [...prev.dcProtectionBox.perString, { ...defaultProtectionForString(stringId), ...patch }]
      return {
        ...prev,
        dcProtectionBox: {
          ...prev.dcProtectionBox,
          perString,
        },
      }
    })
  }

  const handleSaveToProject = () => {
    updateProject({ solarPvSystem: draft })
    window.setTimeout(() => revalidate(), 50)
    setStatusNotice('Unifilar Solar FV salvo no projeto e validado pela ABNT / Equatorial.')
  }

  const handleInstallSymbols = () => {
    const added = installSolarAbntPresets()
    setStatusNotice(
      added > 0
        ? `${added} símbolos solares com papel ABNT instalados na biblioteca.`
        : 'Todos os símbolos solares (ABNT) já estão na sua biblioteca.',
    )
  }

  const handleExportSvg = () => {
    const blob = new Blob([rendered.svg], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `unifilar-fv-${(draft.inverter.model || 'solar').toLowerCase().replace(/[^a-z0-9_-]+/g, '-')}.svg`
    link.click()
    URL.revokeObjectURL(url)
  }

  const handleExportPdf = async () => {
    setExportingPdf(true)
    try {
      const pdfDoc = createPdfDocument(A3_LANDSCAPE, 'landscape')
      await addSvgToPdfPage(pdfDoc, rendered.svg, A3_LANDSCAPE, {
        x: 0,
        y: 0,
        width: rendered.width,
        height: rendered.height,
      })
      pdfDoc.save(
        `unifilar-fv-${(draft.inverter.model || 'solar').toLowerCase().replace(/[^a-z0-9_-]+/g, '-')}.pdf`,
      )
      setStatusNotice('PDF A3 paisagem exportado com sucesso.')
    } catch (error) {
      setStatusNotice(
        `Erro ao exportar PDF: ${error instanceof Error ? error.message : String(error)}`,
      )
    } finally {
      setExportingPdf(false)
    }
  }

  const svgPreviewUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(rendered.svg)}`
  const hasCustomOffsets = Boolean(
    draft.layoutOffsets &&
      Object.values(draft.layoutOffsets).some(
        (off) => off && (Math.abs(off.dx) > 0 || Math.abs(off.dy) > 0),
      ),
  )

  return createPortal(
    <div className="fixed inset-0 z-[260] flex items-center justify-center bg-black/60 p-3 backdrop-blur-sm">
      <div className="flex h-[94vh] w-full max-w-[1440px] flex-col overflow-hidden rounded-xl border border-gray-200 bg-white shadow-2xl dark:border-gray-700 dark:bg-gray-900">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-gray-200 px-5 py-3 dark:border-gray-700">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
              <Sun className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-base font-bold text-gray-900 dark:text-white">
                Unifilar Solar Fotovoltaico — Lado CC/CA + Padrão Equatorial
              </h2>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                Configuração paramétrica com validação ABNT NBR 16690, NBR 5410 e Tabelas 1 e 2 da Equatorial.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <label className="flex cursor-pointer items-center gap-1.5 rounded-md border border-gray-200 bg-gray-50 px-2.5 py-1 text-xs font-medium text-gray-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200">
              <input
                type="checkbox"
                checked={draft.enabled}
                onChange={(e) => setDraft((prev) => ({ ...prev, enabled: e.target.checked }))}
                className="rounded border-gray-300 text-sky-600 focus:ring-sky-500"
              />
              Incluir na validação ABNT do projeto
            </label>
            <button
              type="button"
              onClick={onClose}
              className="rounded p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200"
              aria-label="Fechar"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Main 2-column layout */}
        <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[440px_1fr]">
          {/* Left: Configuration Tabs */}
          <aside className="flex min-h-0 flex-col border-b border-gray-200 bg-gray-50/70 dark:border-gray-700 dark:bg-gray-900/60 lg:border-b-0 lg:border-r">
            <div className="grid grid-cols-5 gap-1 border-b border-gray-200 p-2 text-[11px] dark:border-gray-700">
              {(
                [
                  ['strings', 'Strings CC'],
                  ['dcBox', 'Caixa CC'],
                  ['inverter', 'Inversor'],
                  ['ac', 'CA / Carga'],
                  ['equatorial', 'Equatorial'],
                ] as const
              ).map(([tabId, title]) => (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => setActiveTab(tabId)}
                  className={`rounded px-2 py-1.5 font-semibold transition-colors ${
                    activeTab === tabId
                      ? 'bg-sky-600 text-white'
                      : 'bg-white text-gray-700 hover:bg-gray-100 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700'
                  }`}
                >
                  {title}
                </button>
              ))}
            </div>

            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
              {/* TAB 1: Strings & Array Earthing */}
              {activeTab === 'strings' && (
                <>
                  <div className="rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800/60">
                    <label className={labelClass}>Sistema de Tensão da Instalação</label>
                    <select
                      value={draft.voltageSystem}
                      onChange={(e) =>
                        handleVoltageSystemChange(e.target.value as EquatorialVoltageSystem)
                      }
                      className={inputClass}
                    >
                      <option value="127/220V">127/220V (Tabela 2 Equatorial)</option>
                      <option value="220/380V">220/380V (Tabela 1 Equatorial)</option>
                    </select>
                  </div>

                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-gray-600 dark:text-gray-300">
                      Strings Fotovoltaicas ({draft.strings.length})
                    </h3>
                    <button
                      type="button"
                      onClick={addString}
                      className="inline-flex items-center gap-1 rounded bg-sky-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-sky-700"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Adicionar String
                    </button>
                  </div>

                  {draft.strings.map((str, idx) => {
                    const maxMpptInputs =
                      draft.inverter.mppts.find((m) => m.index === str.mpptIndex)?.stringInputs ??
                      1
                    return (
                      <div
                        key={str.id}
                        className="space-y-2 rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800/60"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <input
                            type="text"
                            value={str.label}
                            onChange={(e) => updateString(str.id, { label: e.target.value })}
                            className={`${inputClass} font-semibold`}
                            placeholder={`STRING ${idx + 1}`}
                          />
                          {draft.strings.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeString(str.id)}
                              className="rounded p-1 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                              title="Remover string"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <label className={labelClass}>Qtd Módulos</label>
                            <input
                              type="number"
                              min={1}
                              value={str.moduleCount}
                              onChange={(e) =>
                                updateString(str.id, {
                                  moduleCount: Math.max(1, Number(e.target.value) || 1),
                                })
                              }
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label className={labelClass}>Potência (Wp)</label>
                            <input
                              type="number"
                              min={50}
                              value={str.modulePowerWp}
                              onChange={(e) =>
                                updateString(str.id, {
                                  modulePowerWp: Math.max(50, Number(e.target.value) || 550),
                                })
                              }
                              className={inputClass}
                            />
                          </div>
                          <div>
                            <label className={labelClass}>Marca</label>
                            <input
                              type="text"
                              value={str.moduleBrand}
                              onChange={(e) =>
                                updateString(str.id, { moduleBrand: e.target.value })
                              }
                              className={inputClass}
                              placeholder="ERA"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className={labelClass}>Voc módulo (V) [opc.]</label>
                            <input
                              type="number"
                              step="0.1"
                              value={str.vocV ?? ''}
                              onChange={(e) =>
                                updateString(str.id, {
                                  vocV: e.target.value ? Number(e.target.value) : undefined,
                                })
                              }
                              className={inputClass}
                              placeholder="Ex: 49.5"
                            />
                          </div>
                          <div>
                            <label className={labelClass}>Isc módulo (A) [opc.]</label>
                            <input
                              type="number"
                              step="0.1"
                              value={str.iscA ?? ''}
                              onChange={(e) =>
                                updateString(str.id, {
                                  iscA: e.target.value ? Number(e.target.value) : undefined,
                                })
                              }
                              className={inputClass}
                              placeholder="Ex: 18.4"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className={labelClass}>MPPT destino</label>
                            <select
                              value={str.mpptIndex}
                              onChange={(e) =>
                                updateString(str.id, {
                                  mpptIndex: Number(e.target.value),
                                  inputIndex: 1,
                                })
                              }
                              className={inputClass}
                            >
                              {draft.inverter.mppts.map((m) => (
                                <option key={m.id} value={m.index}>
                                  MPPT {m.index}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className={labelClass}>Entrada (•) no MPPT</label>
                            <select
                              value={Math.min(str.inputIndex, maxMpptInputs)}
                              onChange={(e) =>
                                updateString(str.id, { inputIndex: Number(e.target.value) })
                              }
                              className={inputClass}
                            >
                              {Array.from({ length: maxMpptInputs }, (_, i) => i + 1).map((n) => (
                                <option key={n} value={n}>
                                  Entrada {n}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className={labelClass}>Cabo String→Caixa (mm²)</label>
                            <div className="flex gap-1">
                              <input
                                type="number"
                                step="0.5"
                                value={str.cableToBox.sectionMm2}
                                onChange={(e) =>
                                  updateString(str.id, {
                                    cableToBox: {
                                      ...str.cableToBox,
                                      sectionMm2: Number(e.target.value) || 4,
                                    },
                                  })
                                }
                                className={inputClass}
                              />
                              <input
                                type="text"
                                value={str.cableToBox.insulation}
                                onChange={(e) =>
                                  updateString(str.id, {
                                    cableToBox: {
                                      ...str.cableToBox,
                                      insulation: e.target.value,
                                    },
                                  })
                                }
                                className={inputClass}
                                placeholder="0,6/1kV"
                              />
                            </div>
                          </div>
                          <div>
                            <label className={labelClass}>Cabo Caixa→Inversor (mm²)</label>
                            <div className="flex gap-1">
                              <input
                                type="number"
                                step="0.5"
                                value={str.cableToInverter.sectionMm2}
                                onChange={(e) =>
                                  updateString(str.id, {
                                    cableToInverter: {
                                      ...str.cableToInverter,
                                      sectionMm2: Number(e.target.value) || 4,
                                    },
                                  })
                                }
                                className={inputClass}
                              />
                              <input
                                type="text"
                                value={str.cableToInverter.insulation}
                                onChange={(e) =>
                                  updateString(str.id, {
                                    cableToInverter: {
                                      ...str.cableToInverter,
                                      insulation: e.target.value,
                                    },
                                  })
                                }
                                className={inputClass}
                                placeholder="0,6/1kV"
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    )
                  })}

                  <div className="space-y-2 rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800/60">
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-gray-800 dark:text-gray-200">
                      <input
                        type="checkbox"
                        checked={draft.arrayEarthing.connected}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            arrayEarthing: { ...prev.arrayEarthing, connected: e.target.checked },
                          }))
                        }
                        className="rounded border-gray-300 text-sky-600 focus:ring-sky-500"
                      />
                      Aterramento dos Módulos FV (Obrigatório NBR 16690)
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className={labelClass}>Bitola Terra (mm²)</label>
                        <input
                          type="number"
                          step="0.5"
                          value={draft.arrayEarthing.sectionMm2}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              arrayEarthing: {
                                ...prev.arrayEarthing,
                                sectionMm2: Number(e.target.value) || 4,
                              },
                            }))
                          }
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Isolação</label>
                        <input
                          type="text"
                          value={draft.arrayEarthing.insulation}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              arrayEarthing: {
                                ...prev.arrayEarthing,
                                insulation: e.target.value,
                              },
                            }))
                          }
                          className={inputClass}
                        />
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* TAB 2: DC Protection Box */}
              {activeTab === 'dcBox' && (
                <>
                  <div className="rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800/60">
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-gray-800 dark:text-gray-200">
                      <input
                        type="checkbox"
                        checked={draft.dcProtectionBox.enabled}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            dcProtectionBox: {
                              ...prev.dcProtectionBox,
                              enabled: e.target.checked,
                            },
                          }))
                        }
                        className="rounded border-gray-300 text-sky-600 focus:ring-sky-500"
                      />
                      Exibir Caixa de Proteção CC (String Box tracejada)
                    </label>
                  </div>

                  {draft.strings.map((str) => {
                    const prot =
                      draft.dcProtectionBox.perString.find((p) => p.stringId === str.id) ??
                      defaultProtectionForString(str.id)
                    return (
                      <div
                        key={str.id}
                        className="space-y-2.5 rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800/60"
                      >
                        <div className="text-xs font-bold text-gray-900 dark:text-white">
                          {str.label} (MPPT {str.mpptIndex})
                        </div>

                        {/* DPS CC */}
                        <div className="space-y-1.5 rounded border border-gray-100 bg-gray-50 p-2 dark:border-gray-700 dark:bg-gray-900/40">
                          <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-gray-800 dark:text-gray-200">
                            <input
                              type="checkbox"
                              checked={prot.spdEnabled}
                              onChange={(e) =>
                                updateStringProtection(str.id, { spdEnabled: e.target.checked })
                              }
                            />
                            DPS Solar CC
                          </label>
                          {prot.spdEnabled && (
                            <div className="grid grid-cols-4 gap-1.5">
                              <div>
                                <label className={labelClass}>Classe</label>
                                <select
                                  value={prot.spdClass}
                                  onChange={(e) =>
                                    updateStringProtection(str.id, {
                                      spdClass: e.target.value as 'I' | 'II' | 'I+II',
                                    })
                                  }
                                  className={inputClass}
                                >
                                  <option value="I">I</option>
                                  <option value="II">II</option>
                                  <option value="I+II">I+II</option>
                                </select>
                              </div>
                              <div>
                                <label className={labelClass}>In (kA)</label>
                                <input
                                  type="number"
                                  value={prot.spdInKa}
                                  onChange={(e) =>
                                    updateStringProtection(str.id, {
                                      spdInKa: Number(e.target.value) || 20,
                                    })
                                  }
                                  className={inputClass}
                                />
                              </div>
                              <div>
                                <label className={labelClass}>Imax (kA)</label>
                                <input
                                  type="number"
                                  value={prot.spdImaxKa}
                                  onChange={(e) =>
                                    updateStringProtection(str.id, {
                                      spdImaxKa: Number(e.target.value) || 40,
                                    })
                                  }
                                  className={inputClass}
                                />
                              </div>
                              <div>
                                <label className={labelClass}>Uc (VDC)</label>
                                <input
                                  type="number"
                                  value={prot.spdUcV ?? ''}
                                  onChange={(e) =>
                                    updateStringProtection(str.id, {
                                      spdUcV: e.target.value ? Number(e.target.value) : undefined,
                                    })
                                  }
                                  className={inputClass}
                                />
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Disjuntor CC 2P */}
                        <div className="space-y-1.5 rounded border border-gray-100 bg-gray-50 p-2 dark:border-gray-700 dark:bg-gray-900/40">
                          <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-gray-800 dark:text-gray-200">
                            <input
                              type="checkbox"
                              checked={prot.breakerEnabled}
                              onChange={(e) =>
                                updateStringProtection(str.id, { breakerEnabled: e.target.checked })
                              }
                            />
                            Disjuntor Solar CC 2 Polos
                          </label>
                          {prot.breakerEnabled && (
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className={labelClass}>Tensão Máx. (VDC)</label>
                                <input
                                  type="number"
                                  value={prot.breakerMaxVdc}
                                  onChange={(e) =>
                                    updateStringProtection(str.id, {
                                      breakerMaxVdc: Number(e.target.value) || 1000,
                                    })
                                  }
                                  className={inputClass}
                                />
                              </div>
                              <div>
                                <label className={labelClass}>Corrente (A)</label>
                                <input
                                  type="number"
                                  value={prot.breakerRatingA}
                                  onChange={(e) =>
                                    updateStringProtection(str.id, {
                                      breakerRatingA: Number(e.target.value) || 20,
                                    })
                                  }
                                  className={inputClass}
                                />
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Modular Fuse + Isolator */}
                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1 rounded border border-gray-100 bg-gray-50 p-2 dark:border-gray-700 dark:bg-gray-900/40">
                            <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-gray-800 dark:text-gray-200">
                              <input
                                type="checkbox"
                                checked={prot.fuseEnabled}
                                onChange={(e) =>
                                  updateStringProtection(str.id, { fuseEnabled: e.target.checked })
                                }
                              />
                              Fusível gPV
                            </label>
                            {prot.fuseEnabled && (
                              <input
                                type="number"
                                value={prot.fuseRatingA ?? 15}
                                onChange={(e) =>
                                  updateStringProtection(str.id, {
                                    fuseRatingA: Number(e.target.value) || 15,
                                  })
                                }
                                className={inputClass}
                                placeholder="A"
                              />
                            )}
                          </div>
                          <div className="space-y-1 rounded border border-gray-100 bg-gray-50 p-2 dark:border-gray-700 dark:bg-gray-900/40">
                            <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-gray-800 dark:text-gray-200">
                              <input
                                type="checkbox"
                                checked={prot.isolatorEnabled}
                                onChange={(e) =>
                                  updateStringProtection(str.id, {
                                    isolatorEnabled: e.target.checked,
                                  })
                                }
                              />
                              Seccionadora CC
                            </label>
                            {prot.isolatorEnabled && (
                              <input
                                type="number"
                                value={prot.isolatorRatingA ?? 32}
                                onChange={(e) =>
                                  updateStringProtection(str.id, {
                                    isolatorRatingA: Number(e.target.value) || 32,
                                  })
                                }
                                className={inputClass}
                                placeholder="A"
                              />
                            )}
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </>
              )}

              {/* TAB 3: Inverter & MPPTs */}
              {activeTab === 'inverter' && (
                <>
                  <div className="space-y-2 rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800/60">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className={labelClass}>Marca do Inversor</label>
                        <input
                          type="text"
                          value={draft.inverter.brand}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              inverter: { ...prev.inverter, brand: e.target.value },
                            }))
                          }
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Modelo</label>
                        <input
                          type="text"
                          value={draft.inverter.model}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              inverter: { ...prev.inverter, model: e.target.value },
                            }))
                          }
                          className={inputClass}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className={labelClass}>Potência Nominal (kW)</label>
                        <input
                          type="number"
                          step="0.1"
                          value={draft.inverter.powerKw}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              inverter: {
                                ...prev.inverter,
                                powerKw: Number(e.target.value) || 1,
                              },
                            }))
                          }
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Tensão CC Máx. (VDC)</label>
                        <input
                          type="number"
                          value={draft.inverter.maxDcVoltageV ?? ''}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              inverter: {
                                ...prev.inverter,
                                maxDcVoltageV: e.target.value ? Number(e.target.value) : undefined,
                              },
                            }))
                          }
                          className={inputClass}
                        />
                      </div>
                    </div>

                    <label className="flex cursor-pointer items-center gap-2 pt-1 text-xs font-semibold text-gray-800 dark:text-gray-200">
                      <input
                        type="checkbox"
                        checked={draft.inverter.integratedDcSwitch}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            inverter: {
                              ...prev.inverter,
                              integratedDcSwitch: e.target.checked,
                            },
                          }))
                        }
                      />
                      CHAVE DC ACOPLADA NO INVERSOR (atende seccionamento NBR 16690)
                    </label>
                  </div>

                  {/* MPPT configuration */}
                  <div className="space-y-2 rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800/60">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-gray-800 dark:text-gray-200">
                        MPPTs e Strings por MPPT (círculos •)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            inverter: {
                              ...prev.inverter,
                              mppts: [
                                ...prev.inverter.mppts,
                                {
                                  id: `mppt_${Date.now().toString(36)}`,
                                  index: prev.inverter.mppts.length + 1,
                                  stringInputs: 1,
                                },
                              ],
                            },
                          }))
                        }
                        className="inline-flex items-center gap-1 rounded bg-sky-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-sky-700"
                      >
                        <Plus className="h-3 w-3" />
                        MPPT
                      </button>
                    </div>

                    {draft.inverter.mppts.map((mppt, idx) => (
                      <div key={mppt.id} className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-gray-700 dark:text-gray-300">
                          MPPT {mppt.index}
                        </span>
                        <div className="flex items-center gap-2">
                          <select
                            value={mppt.stringInputs}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                inverter: {
                                  ...prev.inverter,
                                  mppts: prev.inverter.mppts.map((m) =>
                                    m.id === mppt.id
                                      ? { ...m, stringInputs: Number(e.target.value) }
                                      : m,
                                  ),
                                },
                              }))
                            }
                            className="rounded border border-gray-300 bg-white px-2 py-1 text-xs dark:border-gray-600 dark:bg-gray-800 dark:text-gray-100"
                          >
                            {[1, 2, 3, 4].map((count) => (
                              <option key={count} value={count}>
                                {count} {count === 1 ? 'string (•)' : 'strings (•)'}
                              </option>
                            ))}
                          </select>
                          {draft.inverter.mppts.length > 1 && idx === draft.inverter.mppts.length - 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setDraft((prev) => ({
                                  ...prev,
                                  inverter: {
                                    ...prev.inverter,
                                    mppts: prev.inverter.mppts.slice(0, -1),
                                  },
                                }))
                              }
                              className="rounded p-1 text-red-600 hover:bg-red-50 dark:text-red-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Inverter AC output & mass earthing */}
                  <div className="space-y-2 rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800/60">
                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className={labelClass}>Saída CA</label>
                        <select
                          value={draft.inverter.acPhases}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              inverter: {
                                ...prev.inverter,
                                acPhases: Number(e.target.value) as 1 | 2 | 3,
                              },
                            }))
                          }
                          className={inputClass}
                        >
                          <option value={1}>Monofásico (1F)</option>
                          <option value={2}>Bifásico (2F)</option>
                          <option value={3}>Trifásico (3F)</option>
                        </select>
                      </div>
                      <div>
                        <label className={labelClass}>Tensão CA (V)</label>
                        <input
                          type="number"
                          value={draft.inverter.acVoltageV}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              inverter: {
                                ...prev.inverter,
                                acVoltageV: Number(e.target.value) || 220,
                              },
                            }))
                          }
                          className={inputClass}
                        />
                      </div>
                      <div className="flex items-end pb-1">
                        <label className="flex cursor-pointer items-center gap-1.5 text-xs text-gray-700 dark:text-gray-200">
                          <input
                            type="checkbox"
                            checked={draft.inverter.acHasNeutral}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                inverter: { ...prev.inverter, acHasNeutral: e.target.checked },
                              }))
                            }
                          />
                          Neutro (N)
                        </label>
                      </div>
                    </div>

                    <label className="flex cursor-pointer items-center gap-2 pt-1 text-xs font-semibold text-gray-800 dark:text-gray-200">
                      <input
                        type="checkbox"
                        checked={draft.inverter.massEarthingEnabled}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            inverter: {
                              ...prev.inverter,
                              massEarthingEnabled: e.target.checked,
                            },
                          }))
                        }
                      />
                      Aterramento da Massa do Inversor integrado ao PE
                    </label>
                    {draft.inverter.massEarthingEnabled && (
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className={labelClass}>Bitola PE (mm²)</label>
                          <input
                            type="number"
                            step="0.5"
                            value={draft.inverter.massEarthingCable.sectionMm2}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                inverter: {
                                  ...prev.inverter,
                                  massEarthingCable: {
                                    ...prev.inverter.massEarthingCable,
                                    sectionMm2: Number(e.target.value) || 10,
                                  },
                                },
                              }))
                            }
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>Isolação</label>
                          <input
                            type="text"
                            value={draft.inverter.massEarthingCable.insulation}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                inverter: {
                                  ...prev.inverter,
                                  massEarthingCable: {
                                    ...prev.inverter.massEarthingCable,
                                    insulation: e.target.value,
                                  },
                                },
                              }))
                            }
                            className={inputClass}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* TAB 4: AC Protection, Consumer Load & Conductors */}
              {activeTab === 'ac' && (
                <>
                  <div className="space-y-2 rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800/60">
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-gray-800 dark:text-gray-200">
                      <input
                        type="checkbox"
                        checked={draft.acProtectionBox.enabled}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            acProtectionBox: {
                              ...prev.acProtectionBox,
                              enabled: e.target.checked,
                            },
                          }))
                        }
                      />
                      Caixa de Proteção CA (Disjuntor + DPS CA)
                    </label>

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className={labelClass}>Polos DJ CA</label>
                        <select
                          value={draft.acProtectionBox.breakerPoles}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              acProtectionBox: {
                                ...prev.acProtectionBox,
                                breakerPoles: Number(e.target.value) as 1 | 2 | 3,
                              },
                            }))
                          }
                          className={inputClass}
                        >
                          <option value={1}>Monopolar (1P)</option>
                          <option value={2}>Bipolar (2P)</option>
                          <option value={3}>Tripolar (3P)</option>
                        </select>
                      </div>
                      <div>
                        <label className={labelClass}>In (A)</label>
                        <input
                          type="number"
                          value={draft.acProtectionBox.breakerRatingA}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              acProtectionBox: {
                                ...prev.acProtectionBox,
                                breakerRatingA: Number(e.target.value) || 40,
                              },
                            }))
                          }
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Curva</label>
                        <select
                          value={draft.acProtectionBox.breakerCurve}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              acProtectionBox: {
                                ...prev.acProtectionBox,
                                breakerCurve: e.target.value as 'B' | 'C' | 'D',
                              },
                            }))
                          }
                          className={inputClass}
                        >
                          <option value="B">Tipo B</option>
                          <option value="C">Tipo C</option>
                          <option value="D">Tipo D</option>
                        </select>
                      </div>
                    </div>

                    <label className="flex cursor-pointer items-center gap-2 pt-1 text-xs font-semibold text-gray-800 dark:text-gray-200">
                      <input
                        type="checkbox"
                        checked={draft.acProtectionBox.spdEnabled}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            acProtectionBox: {
                              ...prev.acProtectionBox,
                              spdEnabled: e.target.checked,
                            },
                          }))
                        }
                      />
                      DPS CA na Caixa de Proteção
                    </label>
                    {draft.acProtectionBox.spdEnabled && (
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className={labelClass}>Tipo / Classe</label>
                          <input
                            type="text"
                            value={draft.acProtectionBox.spdTypeLabel}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                acProtectionBox: {
                                  ...prev.acProtectionBox,
                                  spdTypeLabel: e.target.value,
                                },
                              }))
                            }
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>Tensão (V)</label>
                          <input
                            type="number"
                            value={draft.acProtectionBox.spdVoltageV}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                acProtectionBox: {
                                  ...prev.acProtectionBox,
                                  spdVoltageV: Number(e.target.value) || 275,
                                },
                              }))
                            }
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>In (kA)</label>
                          <input
                            type="number"
                            value={draft.acProtectionBox.spdInKa}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                acProtectionBox: {
                                  ...prev.acProtectionBox,
                                  spdInKa: Number(e.target.value) || 10,
                                },
                              }))
                            }
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>Imax (kA)</label>
                          <input
                            type="number"
                            value={draft.acProtectionBox.spdImaxKa}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                acProtectionBox: {
                                  ...prev.acProtectionBox,
                                  spdImaxKa: Number(e.target.value) || 20,
                                },
                              }))
                            }
                            className={inputClass}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Consumer Load */}
                  <div className="space-y-2 rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800/60">
                    <div className="grid grid-cols-3 gap-2">
                      <div className="col-span-2">
                        <label className={labelClass}>Texto da Carga do Consumidor</label>
                        <input
                          type="text"
                          value={draft.consumerLoad.label}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              consumerLoad: { ...prev.consumerLoad, label: e.target.value },
                            }))
                          }
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Forma</label>
                        <select
                          value={draft.consumerLoad.shape}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              consumerLoad: {
                                ...prev.consumerLoad,
                                shape: e.target.value as 'ellipse' | 'rect',
                              },
                            }))
                          }
                          className={inputClass}
                        >
                          <option value="ellipse">Elipse</option>
                          <option value="rect">Retângulo</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  {/* AC Conductors per segment */}
                  <div className="space-y-2 rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800/60">
                    <div className="text-xs font-bold text-gray-800 dark:text-gray-200">
                      Condutores CA (Fases / Neutro / PE)
                    </div>
                    {AC_SEGMENT_LABELS.map(({ key, label }) => {
                      const spec = draft.acConductors[key]
                      const resolved = resolveAcConductorMarks(draft, key)
                      const marksSummary = `${resolved.phases}F${resolved.hasNeutral ? '+N' : ''}${resolved.hasPe ? '+PE' : ''}`
                      return (
                        <div
                          key={key}
                          className="space-y-1.5 rounded border border-gray-100 bg-gray-50 p-2 dark:border-gray-700 dark:bg-gray-900/40"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-gray-700 dark:text-gray-300">
                              {label}
                            </span>
                            <span className="rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-800 dark:bg-sky-900/40 dark:text-sky-300">
                              {marksSummary}
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-1.5">
                            <input
                              type="number"
                              step="0.5"
                              value={spec.sectionMm2}
                              onChange={(e) =>
                                setDraft((prev) => ({
                                  ...prev,
                                  acConductors: {
                                    ...prev.acConductors,
                                    [key]: {
                                      ...prev.acConductors[key],
                                      sectionMm2: Number(e.target.value) || 10,
                                    },
                                  },
                                }))
                              }
                              className={inputClass}
                              title="Bitola (mm²)"
                            />
                            <input
                              type="text"
                              value={spec.insulation}
                              onChange={(e) =>
                                setDraft((prev) => ({
                                  ...prev,
                                  acConductors: {
                                    ...prev.acConductors,
                                    [key]: {
                                      ...prev.acConductors[key],
                                      insulation: e.target.value,
                                    },
                                  },
                                }))
                              }
                              className={inputClass}
                              title="Isolação"
                            />
                            <label className="flex cursor-pointer items-center gap-1 text-[11px] text-gray-700 dark:text-gray-300">
                              <input
                                type="checkbox"
                                checked={Boolean(spec.overrideMarks)}
                                onChange={(e) =>
                                  setDraft((prev) => ({
                                    ...prev,
                                    acConductors: {
                                      ...prev.acConductors,
                                      [key]: {
                                        ...prev.acConductors[key],
                                        overrideMarks: e.target.checked,
                                        phases: spec.phases ?? resolved.phases,
                                        hasNeutral: spec.hasNeutral ?? resolved.hasNeutral,
                                        hasPe: spec.hasPe ?? resolved.hasPe,
                                      },
                                    },
                                  }))
                                }
                              />
                              Manual
                            </label>
                          </div>
                          {spec.overrideMarks && (
                            <div className="flex items-center gap-3 pt-1 text-[11px]">
                              <select
                                value={spec.phases ?? resolved.phases}
                                onChange={(e) =>
                                  setDraft((prev) => ({
                                    ...prev,
                                    acConductors: {
                                      ...prev.acConductors,
                                      [key]: {
                                        ...prev.acConductors[key],
                                        phases: Number(e.target.value) as 1 | 2 | 3,
                                      },
                                    },
                                  }))
                                }
                                className="rounded border border-gray-300 bg-white px-1.5 py-0.5 dark:border-gray-600 dark:bg-gray-800"
                              >
                                <option value={1}>1F</option>
                                <option value={2}>2F</option>
                                <option value={3}>3F</option>
                              </select>
                              <label className="flex items-center gap-1">
                                <input
                                  type="checkbox"
                                  checked={spec.hasNeutral ?? resolved.hasNeutral}
                                  onChange={(e) =>
                                    setDraft((prev) => ({
                                      ...prev,
                                      acConductors: {
                                        ...prev.acConductors,
                                        [key]: {
                                          ...prev.acConductors[key],
                                          hasNeutral: e.target.checked,
                                        },
                                      },
                                    }))
                                  }
                                />
                                Neutro
                              </label>
                              <label className="flex items-center gap-1">
                                <input
                                  type="checkbox"
                                  checked={spec.hasPe ?? resolved.hasPe}
                                  onChange={(e) =>
                                    setDraft((prev) => ({
                                      ...prev,
                                      acConductors: {
                                        ...prev.acConductors,
                                        [key]: {
                                          ...prev.acConductors[key],
                                          hasPe: e.target.checked,
                                        },
                                      },
                                    }))
                                  }
                                />
                                PE
                              </label>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </>
              )}

              {/* TAB 5: Equatorial Utility Entry */}
              {activeTab === 'equatorial' && (
                <>
                  <div className="space-y-2 rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800/60">
                    <div>
                      <label className={labelClass}>Tabela Equatorial</label>
                      <select
                        value={draft.voltageSystem}
                        onChange={(e) =>
                          handleVoltageSystemChange(e.target.value as EquatorialVoltageSystem)
                        }
                        className={inputClass}
                      >
                        <option value="127/220V">Tabela 2 — 127/220V (14 faixas)</option>
                        <option value="220/380V">Tabela 1 — 220/380V (9 faixas)</option>
                      </select>
                    </div>

                    <div>
                      <label className={labelClass}>Distância da Orla Marítima</label>
                      <select
                        value={draft.utilityEntry.coastalZone}
                        onChange={(e) => {
                          const zone = e.target.value as EquatorialCoastalZone
                          setDraft((prev) =>
                            applyEquatorialEntryToConfig(
                              prev,
                              prev.utilityEntry.tableEntryId,
                              zone,
                            ),
                          )
                        }}
                        className={inputClass}
                      >
                        <option value="over_2km">A partir de 2 km da orla (Alumínio Multiplexado)</option>
                        <option value="up_to_2km">Até 2 km da orla (Cobre Concêntrico / Multiplexado)</option>
                      </select>
                    </div>

                    <div>
                      <label className={labelClass}>Faixa da Tabela Equatorial</label>
                      <select
                        value={draft.utilityEntry.tableEntryId}
                        onChange={(e) =>
                          setDraft((prev) => applyEquatorialEntryToConfig(prev, e.target.value))
                        }
                        className={inputClass}
                      >
                        {equatorialTable.map((row) => (
                          <option key={row.id} value={row.id}>
                            {formatEquatorialSupplyLabel(row.supplyType)} · {row.loadRangeLabel} · DJ{' '}
                            {row.breakerA}A ({row.breakerPoles}P)
                          </option>
                        ))}
                      </select>
                    </div>

                    {selectedEqRow && (
                      <div className="rounded bg-sky-50 p-2 text-[11px] text-sky-900 dark:bg-sky-950/40 dark:text-sky-200">
                        <div>
                          <strong>Referência Equatorial:</strong> Eletroduto entrada{' '}
                          {selectedEqRow.conduitInches} · Cliente mín.{' '}
                          {selectedEqRow.clientPhaseMinMm2}({selectedEqRow.clientNeutralMinMm2}) mm²
                          · Aterramento mín. {selectedEqRow.earthingMinMm2} mm² (eletroduto{' '}
                          {selectedEqRow.earthingConduitInches})
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Manual edits for existing utility entries */}
                  <div className="space-y-2 rounded-lg border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-gray-800/60">
                    <div className="text-xs font-bold text-gray-800 dark:text-gray-200">
                      Edição Manual do Padrão (para padrões existentes)
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className={labelClass}>Fornecimento</label>
                        <select
                          value={draft.utilityEntry.supplyType}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              utilityEntry: {
                                ...prev.utilityEntry,
                                supplyType: e.target.value as EquatorialSupplyType,
                              },
                            }))
                          }
                          className={inputClass}
                        >
                          <option value="MONOFASICO">Monofásico</option>
                          <option value="BIFASICO">Bifásico</option>
                          <option value="TRIFASICO">Trifásico</option>
                        </select>
                      </div>
                      <div>
                        <label className={labelClass}>Ramal de Conexão</label>
                        <input
                          type="text"
                          value={draft.utilityEntry.serviceCableLabel}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              utilityEntry: {
                                ...prev.utilityEntry,
                                serviceCableLabel: e.target.value,
                              },
                            }))
                          }
                          className={inputClass}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div>
                        <label className={labelClass}>Polos DJ Padrão</label>
                        <select
                          value={draft.utilityEntry.mainBreakerPoles}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              utilityEntry: {
                                ...prev.utilityEntry,
                                mainBreakerPoles: Number(e.target.value) as 1 | 2 | 3,
                              },
                            }))
                          }
                          className={inputClass}
                        >
                          <option value={1}>1P</option>
                          <option value={2}>2P</option>
                          <option value={3}>3P</option>
                        </select>
                      </div>
                      <div>
                        <label className={labelClass}>DJ Padrão (A)</label>
                        <input
                          type="number"
                          value={draft.utilityEntry.mainBreakerRatingA}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              utilityEntry: {
                                ...prev.utilityEntry,
                                mainBreakerRatingA: Number(e.target.value) || 63,
                              },
                            }))
                          }
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Curva</label>
                        <select
                          value={draft.utilityEntry.mainBreakerCurve}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              utilityEntry: {
                                ...prev.utilityEntry,
                                mainBreakerCurve: e.target.value as 'B' | 'C' | 'D',
                              },
                            }))
                          }
                          className={inputClass}
                        >
                          <option value="B">B</option>
                          <option value="C">C</option>
                          <option value="D">D</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className={labelClass}>Cabo Cliente (mm²)</label>
                        <input
                          type="number"
                          step="0.5"
                          value={draft.utilityEntry.clientCableSectionMm2}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              utilityEntry: {
                                ...prev.utilityEntry,
                                clientCableSectionMm2: Number(e.target.value) || 10,
                              },
                            }))
                          }
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <label className={labelClass}>Aterramento Padrão (mm²)</label>
                        <input
                          type="number"
                          step="0.5"
                          value={draft.utilityEntry.earthingSectionMm2}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              utilityEntry: {
                                ...prev.utilityEntry,
                                earthingSectionMm2: Number(e.target.value) || 10,
                              },
                            }))
                          }
                          className={inputClass}
                        />
                      </div>
                    </div>

                    <div>
                      <label className={labelClass}>Título do Quadro do Padrão</label>
                      <input
                        type="text"
                        value={draft.utilityEntry.titleText}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            utilityEntry: { ...prev.utilityEntry, titleText: e.target.value },
                          }))
                        }
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Subtítulo (Medidor)</label>
                      <input
                        type="text"
                        value={draft.utilityEntry.subtitleText}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            utilityEntry: { ...prev.utilityEntry, subtitleText: e.target.value },
                          }))
                        }
                        className={inputClass}
                      />
                    </div>
                    <label className="flex cursor-pointer items-center gap-2 text-xs text-gray-700 dark:text-gray-200">
                      <input
                        type="checkbox"
                        checked={draft.utilityEntry.showDeliveryPoint}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            utilityEntry: {
                              ...prev.utilityEntry,
                              showDeliveryPoint: e.target.checked,
                            },
                          }))
                        }
                      />
                      Exibir divisão Ponto de Entrega (Distribuidora / Acessante)
                    </label>
                  </div>
                </>
              )}
            </div>
          </aside>

          {/* Right: Live SVG Preview + Live ABNT Validation + Actions */}
          <main className="flex min-h-0 flex-col bg-slate-100 dark:bg-slate-950">
            {/* Toolbar */}
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-gray-200 bg-white px-4 py-2 dark:border-gray-700 dark:bg-gray-900">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.35, Number((z - 0.15).toFixed(2))))}
                  className="rounded border border-gray-300 p-1 text-gray-700 hover:bg-gray-100 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-800"
                  title="Diminuir zoom"
                >
                  <ZoomOut className="h-4 w-4" />
                </button>
                <span className="min-w-[46px] text-center text-xs font-semibold text-gray-700 dark:text-gray-200">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(2, Number((z + 0.15).toFixed(2))))}
                  className="rounded border border-gray-300 p-1 text-gray-700 hover:bg-gray-100 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-800"
                  title="Aumentar zoom"
                >
                  <ZoomIn className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoom(0.55)}
                  className="ml-1 rounded border border-gray-300 px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-100 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-800"
                >
                  Ajustar
                </button>
                <label className="ml-2 flex cursor-pointer items-center gap-1 rounded border border-gray-200 bg-gray-50 px-2 py-1 text-[11px] font-medium text-gray-700 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-200">
                  <input
                    type="checkbox"
                    checked={snapToGrid}
                    onChange={(e) => setSnapToGrid(e.target.checked)}
                    className="rounded border-gray-300 text-sky-600 focus:ring-sky-500"
                  />
                  Grade 10px
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      layoutOffsets: undefined,
                    }))
                  }
                  disabled={!hasCustomOffsets}
                  className="inline-flex items-center gap-1 rounded border border-gray-300 px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-45 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-800"
                  title="Restaurar posição padrão dos símbolos"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Resetar posições
                </button>
                <span className="hidden items-center gap-1 pl-1 text-[11px] text-gray-500 xl:inline-flex dark:text-gray-400">
                  <Move className="h-3 w-3" />
                  Arraste os blocos no diagrama
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleInstallSymbols}
                  className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                >
                  <Sun className="h-3.5 w-3.5" />
                  Instalar Símbolos na Biblioteca
                </button>
                <button
                  type="button"
                  onClick={handleExportSvg}
                  className="inline-flex items-center gap-1 rounded border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-100 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  Exportar SVG
                </button>
                <button
                  type="button"
                  onClick={() => void handleExportPdf()}
                  disabled={exportingPdf}
                  className="inline-flex items-center gap-1 rounded border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-100 disabled:opacity-60 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200 dark:hover:bg-gray-700"
                >
                  <FileDown className="h-3.5 w-3.5" />
                  {exportingPdf ? 'Exportando...' : 'Exportar PDF'}
                </button>
                <button
                  type="button"
                  onClick={handleSaveToProject}
                  className="inline-flex items-center gap-1.5 rounded bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
                >
                  <Save className="h-3.5 w-3.5" />
                  Salvar no Projeto
                </button>
              </div>
            </div>

            {statusNotice && (
              <div className="shrink-0 border-b border-emerald-200 bg-emerald-50 px-4 py-1.5 text-xs font-medium text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
                {statusNotice}
              </div>
            )}

            {/* SVG Canvas Viewport */}
            <div className="min-h-0 flex-1 overflow-auto p-4">
              <div
                className="relative inline-block rounded-lg border border-gray-200 bg-white shadow-sm"
                style={{
                  width: Math.round(rendered.width * zoom),
                  height: Math.round(rendered.height * zoom),
                }}
              >
                <img
                  src={svgPreviewUrl}
                  alt="Preview Unifilar Solar Fotovoltaico"
                  className="pointer-events-none h-full w-full select-none object-contain"
                />
                <svg
                  viewBox={`0 0 ${rendered.width} ${rendered.height}`}
                  className="absolute inset-0 h-full w-full select-none"
                >
                  {rendered.hitBoxes.map((box) => {
                    const active = dragging?.id === box.id
                    const hovered = hoveredBlockId === box.id
                    const off = draft.layoutOffsets?.[box.id]
                    const dx = off?.dx ?? 0
                    const dy = off?.dy ?? 0
                    const labelText =
                      dx !== 0 || dy !== 0
                        ? `${box.label} (${dx >= 0 ? '+' : ''}${dx}, ${dy >= 0 ? '+' : ''}${dy})`
                        : box.label

                    return (
                      <g
                        key={box.id}
                        style={{ cursor: active ? 'grabbing' : 'grab' }}
                        onPointerEnter={() => setHoveredBlockId(box.id)}
                        onPointerLeave={() =>
                          setHoveredBlockId((curr) => (curr === box.id ? null : curr))
                        }
                        onPointerDown={(event) => {
                          event.preventDefault()
                          event.currentTarget.setPointerCapture(event.pointerId)
                          setDragging({
                            id: box.id,
                            startClientX: event.clientX,
                            startClientY: event.clientY,
                            startDx: dx,
                            startDy: dy,
                          })
                        }}
                        onPointerMove={(event) => {
                          if (!dragging || dragging.id !== box.id) return
                          const rawDx =
                            dragging.startDx + (event.clientX - dragging.startClientX) / zoom
                          const rawDy =
                            dragging.startDy + (event.clientY - dragging.startClientY) / zoom
                          const step = snapToGrid ? 10 : 1
                          const nextDx = Math.round(rawDx / step) * step
                          const nextDy = Math.round(rawDy / step) * step
                          setDraft((prev) => ({
                            ...prev,
                            layoutOffsets: {
                              ...(prev.layoutOffsets ?? {}),
                              [box.id]: { dx: nextDx, dy: nextDy },
                            },
                          }))
                        }}
                        onPointerUp={(event) => {
                          if (dragging?.id === box.id) {
                            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                              event.currentTarget.releasePointerCapture(event.pointerId)
                            }
                            setDragging(null)
                          }
                        }}
                        onPointerCancel={() => {
                          if (dragging?.id === box.id) setDragging(null)
                        }}
                      >
                        <rect
                          x={box.x}
                          y={box.y}
                          width={box.width}
                          height={box.height}
                          rx={8}
                          fill={
                            active
                              ? 'rgba(14, 165, 233, 0.12)'
                              : hovered
                                ? 'rgba(14, 165, 233, 0.06)'
                                : 'transparent'
                          }
                          stroke={active || hovered ? '#0284c7' : 'transparent'}
                          strokeWidth={active ? 2.5 : 1.8}
                          strokeDasharray="8 5"
                          pointerEvents="all"
                        />
                        {(active || hovered) && (
                          <g pointerEvents="none">
                            <rect
                              x={box.x + 6}
                              y={Math.max(4, box.y - 24)}
                              width={Math.max(120, labelText.length * 7.2 + 16)}
                              height={22}
                              rx={4}
                              fill="#0284c7"
                            />
                            <text
                              x={box.x + 14}
                              y={Math.max(19, box.y - 9)}
                              fontSize={12}
                              fontWeight={600}
                              fill="#ffffff"
                            >
                              {labelText}
                            </text>
                          </g>
                        )}
                      </g>
                    )
                  })}
                </svg>
              </div>
            </div>

            {/* Live ABNT NBR 16690 / NBR 5410 / Equatorial Diagnostics */}
            <div className="shrink-0 border-t border-gray-200 bg-white px-4 py-2 dark:border-gray-700 dark:bg-gray-900">
              <button
                type="button"
                onClick={() => setShowIssuesList((v) => !v)}
                className="flex w-full items-center justify-between text-left"
              >
                <div className="flex items-center gap-2 text-xs font-semibold">
                  {issues.length === 0 ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      <span className="text-emerald-700 dark:text-emerald-400">
                        Conforme ABNT NBR 16690, NBR 5410 e Tabela Equatorial selecionada
                      </span>
                    </>
                  ) : (
                    <>
                      <AlertTriangle
                        className={`h-4 w-4 ${errorCount > 0 ? 'text-red-600' : 'text-amber-600'}`}
                      />
                      <span className="text-gray-800 dark:text-gray-200">
                        Validação ABNT / Equatorial: {errorCount} erro(s), {warningCount} alerta(s)
                      </span>
                    </>
                  )}
                </div>
                {issues.length > 0 && (
                  <span className="text-[11px] text-sky-600 dark:text-sky-400">
                    {showIssuesList ? 'Ocultar detalhes' : 'Ver detalhes'}
                  </span>
                )}
              </button>

              {showIssuesList && issues.length > 0 && (
                <div className="mt-2 max-h-32 space-y-1 overflow-y-auto pr-1">
                  {issues.map((issue) => (
                    <div
                      key={issue.ruleId}
                      className={`rounded border px-2.5 py-1.5 text-[11px] ${
                        issue.severity === 'error'
                          ? 'border-red-200 bg-red-50 text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200'
                          : 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200'
                      }`}
                    >
                      <span className="font-bold">[{issue.standard}]</span> {issue.title} —{' '}
                      {issue.description}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </main>
        </div>
      </div>
    </div>,
    document.body,
  )
}
