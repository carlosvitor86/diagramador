import { nanoid } from 'nanoid'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import {
  normalizeCustomSymbolsPayload,
  syncCustomSymbolsRegistry,
} from '@/lib/customSymbols/registry'
import { sanitizeSymbolSvg } from '@/lib/customSymbols/sanitizeSymbolSvg'
import { SOLAR_ABNT_CUSTOM_SYMBOL_PRESETS } from '@/lib/solar/solarCustomSymbolPresets'
import type {
  CustomSymbolAbntRole,
  CustomSymbolDefinition,
  CustomSymbolEndpointType,
  CustomSymbolScope,
  CustomSymbolsPayload,
  NativeSymbolOverride,
  VectorShape,
} from '@/lib/customSymbols/types'
import { invalidateSymbolSvgPath } from '@/lib/symbolImage'
import { getAllCatalogSymbols, getNativeSymbolById } from '@/lib/symbols'
import type { ElectricalDomain } from '@/types/schema'
import { useLibraryStore } from '@/stores/libraryStore'

export interface UpsertCustomSymbolInput {
  id?: `custom_${string}`
  name: string
  shortName?: string
  tooltip?: string
  category: string
  endpointType: CustomSymbolEndpointType
  scope: CustomSymbolScope
  tags: string[]
  svg: string
  shapes?: VectorShape[]
  abntRole?: CustomSymbolAbntRole
  inputDomain?: ElectricalDomain
  outputDomain?: ElectricalDomain
  inBetween?: boolean
}

export interface SetNativeSymbolOverrideInput {
  svg?: string
  shapes?: VectorShape[]
  name?: string
  shortName?: string
  tooltip?: string
}

interface CustomSymbolsState {
  customSymbols: CustomSymbolDefinition[]
  overrides: Record<string, NativeSymbolOverride>
  revision: number
  editorOpen: boolean
  editorTargetSymbolId: string | null

  openEditor: (symbolId?: string | null) => void
  closeEditor: () => void
  upsertCustomSymbol: (input: UpsertCustomSymbolInput) => CustomSymbolDefinition
  deleteCustomSymbol: (id: string) => void
  setNativeSymbolOverride: (symbolId: string, input: SetNativeSymbolOverrideInput) => void
  resetNativeSymbolOverride: (symbolId: string) => void
  replaceAllFromSync: (payload: CustomSymbolsPayload) => void
  installSolarAbntPresets: () => number
  importLibraryPayload: (
    raw: unknown,
    mode?: 'merge' | 'replace',
  ) => { importedCustom: number; importedOverrides: number }
  exportLibraryPayload: () => CustomSymbolsPayload
}

function resolveNativePaths(symbolId: string): string[] {
  const native = getNativeSymbolById(symbolId)
  if (!native) return []
  return Array.from(new Set([native.svgPath, native.iconSvgPath].filter((p): p is string => Boolean(p))))
}

function applyRegistryAndRefresh(
  customSymbols: CustomSymbolDefinition[],
  overrides: Record<string, NativeSymbolOverride>,
): void {
  const affectedPaths = syncCustomSymbolsRegistry(
    { version: 1, customSymbols, overrides },
    resolveNativePaths,
  )
  for (const path of affectedPaths) {
    invalidateSymbolSvgPath(path)
  }
  useLibraryStore.getState().loadSymbols(getAllCatalogSymbols())
}

export const useCustomSymbolsStore = create<CustomSymbolsState>()(
  persist(
    (set, get) => ({
      customSymbols: [],
      overrides: {},
      revision: 0,
      editorOpen: false,
      editorTargetSymbolId: null,

      openEditor: (symbolId = null) =>
        set({
          editorOpen: true,
          editorTargetSymbolId: symbolId ?? null,
        }),

      closeEditor: () =>
        set({
          editorOpen: false,
          editorTargetSymbolId: null,
        }),

      upsertCustomSymbol: (input) => {
        const sanitized = sanitizeSymbolSvg(input.svg)
        if (!sanitized.ok) {
          throw new Error(sanitized.error)
        }
        const id: `custom_${string}` = input.id ?? `custom_${nanoid(10)}`
        const trimmedName = input.name.trim()
        if (!trimmedName) {
          throw new Error('Symbol name is required.')
        }
        const entry: CustomSymbolDefinition = {
          id,
          name: trimmedName,
          ...(input.shortName?.trim() ? { shortName: input.shortName.trim() } : {}),
          ...(input.tooltip?.trim() ? { tooltip: input.tooltip.trim() } : {}),
          category: input.category || 'appliances',
          endpointType: input.endpointType || 'fixed_appliance',
          scope: input.scope || 'both',
          tags: input.tags.map((t) => t.trim()).filter(Boolean),
          svg: sanitized.svg,
          ...(input.shapes ? { shapes: input.shapes } : {}),
          ...(input.abntRole && input.abntRole !== 'none' ? { abntRole: input.abntRole } : {}),
          ...(input.inputDomain ? { inputDomain: input.inputDomain } : {}),
          ...(input.outputDomain ? { outputDomain: input.outputDomain } : {}),
          ...(input.inBetween !== undefined ? { inBetween: input.inBetween } : {}),
          updatedAt: new Date().toISOString(),
        }

        const current = get().customSymbols
        const index = current.findIndex((item) => item.id === id)
        const nextCustomSymbols =
          index >= 0
            ? current.map((item, i) => (i === index ? entry : item))
            : [...current, entry]

        applyRegistryAndRefresh(nextCustomSymbols, get().overrides)
        set((state) => ({
          customSymbols: nextCustomSymbols,
          revision: state.revision + 1,
        }))
        return entry
      },

      deleteCustomSymbol: (id) => {
        const nextCustomSymbols = get().customSymbols.filter((item) => item.id !== id)
        applyRegistryAndRefresh(nextCustomSymbols, get().overrides)
        set((state) => ({
          customSymbols: nextCustomSymbols,
          revision: state.revision + 1,
        }))
      },

      setNativeSymbolOverride: (symbolId, input) => {
        let cleanSvg: string | undefined
        if (input.svg !== undefined && input.svg.trim()) {
          const sanitized = sanitizeSymbolSvg(input.svg)
          if (!sanitized.ok) {
            throw new Error(sanitized.error)
          }
          cleanSvg = sanitized.svg
        }
        const name = input.name?.trim() || undefined
        const shortName = input.shortName?.trim() || undefined
        const tooltip = input.tooltip?.trim() || undefined

        const nextOverrides = { ...get().overrides }
        if (!cleanSvg && !name && !shortName && !tooltip) {
          delete nextOverrides[symbolId]
        } else {
          nextOverrides[symbolId] = {
            symbolId,
            ...(cleanSvg ? { svg: cleanSvg } : {}),
            ...(input.shapes ? { shapes: input.shapes } : {}),
            ...(name ? { name } : {}),
            ...(shortName ? { shortName } : {}),
            ...(tooltip ? { tooltip } : {}),
            updatedAt: new Date().toISOString(),
          }
        }

        applyRegistryAndRefresh(get().customSymbols, nextOverrides)
        set((state) => ({
          overrides: nextOverrides,
          revision: state.revision + 1,
        }))
      },

      resetNativeSymbolOverride: (symbolId) => {
        const nextOverrides = { ...get().overrides }
        if (!(symbolId in nextOverrides)) return
        delete nextOverrides[symbolId]
        applyRegistryAndRefresh(get().customSymbols, nextOverrides)
        set((state) => ({
          overrides: nextOverrides,
          revision: state.revision + 1,
        }))
      },

      replaceAllFromSync: (payload) => {
        const normalized = normalizeCustomSymbolsPayload(payload)
        applyRegistryAndRefresh(normalized.customSymbols, normalized.overrides)
        set((state) => ({
          customSymbols: normalized.customSymbols,
          overrides: normalized.overrides,
          revision: state.revision + 1,
        }))
      },

      installSolarAbntPresets: () => {
        const current = get().customSymbols
        const existingIds = new Set(current.map((item) => item.id))
        const toAdd: CustomSymbolDefinition[] = []
        for (const preset of SOLAR_ABNT_CUSTOM_SYMBOL_PRESETS) {
          if (existingIds.has(preset.id)) continue
          const sanitized = sanitizeSymbolSvg(preset.svg)
          if (!sanitized.ok) continue
          toAdd.push({ ...preset, svg: sanitized.svg, updatedAt: new Date().toISOString() })
        }
        if (toAdd.length === 0) return 0
        const nextCustomSymbols = [...current, ...toAdd]
        applyRegistryAndRefresh(nextCustomSymbols, get().overrides)
        set((state) => ({
          customSymbols: nextCustomSymbols,
          revision: state.revision + 1,
        }))
        return toAdd.length
      },

      importLibraryPayload: (raw, mode = 'merge') => {
        const incoming = normalizeCustomSymbolsPayload(raw)
        if (mode === 'replace') {
          applyRegistryAndRefresh(incoming.customSymbols, incoming.overrides)
          set((state) => ({
            customSymbols: incoming.customSymbols,
            overrides: incoming.overrides,
            revision: state.revision + 1,
          }))
          return {
            importedCustom: incoming.customSymbols.length,
            importedOverrides: Object.keys(incoming.overrides).length,
          }
        }

        const mergedById = new Map(get().customSymbols.map((item) => [item.id, item]))
        for (const item of incoming.customSymbols) {
          mergedById.set(item.id, item)
        }
        const nextCustomSymbols = Array.from(mergedById.values())
        const nextOverrides = {
          ...get().overrides,
          ...incoming.overrides,
        }

        applyRegistryAndRefresh(nextCustomSymbols, nextOverrides)
        set((state) => ({
          customSymbols: nextCustomSymbols,
          overrides: nextOverrides,
          revision: state.revision + 1,
        }))
        return {
          importedCustom: incoming.customSymbols.length,
          importedOverrides: Object.keys(incoming.overrides).length,
        }
      },

      exportLibraryPayload: () => ({
        version: 1,
        customSymbols: get().customSymbols,
        overrides: get().overrides,
      }),
    }),
    {
      name: 'eendra-custom-symbols',
      partialize: (state) => ({
        customSymbols: state.customSymbols,
        overrides: state.overrides,
      }),
      onRehydrateStorage: () => (state) => {
        if (!state) return
        const normalized = normalizeCustomSymbolsPayload({
          version: 1,
          customSymbols: state.customSymbols,
          overrides: state.overrides,
        })
        applyRegistryAndRefresh(normalized.customSymbols, normalized.overrides)
        useCustomSymbolsStore.setState((current) => ({
          customSymbols: normalized.customSymbols,
          overrides: normalized.overrides,
          revision: current.revision + 1,
        }))
      },
    },
  ),
)
