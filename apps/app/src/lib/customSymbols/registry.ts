import type { SymbolMetadata } from '@/lib/symbols'
import type { ElectricalDomain } from '@/types/schema'
import { sanitizeSymbolSvg } from './sanitizeSymbolSvg'
import {
  customSymbolSvgPath,
  isCustomSymbolId,
  type CustomSymbolAbntRole,
  type CustomSymbolDefinition,
  type CustomSymbolEndpointType,
  type CustomSymbolScope,
  type CustomSymbolsPayload,
  type NativeSymbolOverride,
} from './types'

const customSymbolsById = new Map<string, CustomSymbolDefinition>()
const overridesById = new Map<string, NativeSymbolOverride>()
const svgOverrideByPath = new Map<string, string>()

const ENDPOINT_TYPES = new Set<CustomSymbolEndpointType>([
  'fixed_appliance',
  'socket',
  'switch',
  'light_point',
])

const SCOPES = new Set<CustomSymbolScope>(['both', 'eendraad', 'situatieplan'])

const ABNT_ROLES = new Set<CustomSymbolAbntRole>([
  'none',
  'pv_string',
  'pv_string_box_dc',
  'pv_spd_dc',
  'pv_dc_breaker',
  'pv_dc_fuse',
  'pv_dc_isolator',
  'pv_inverter',
  'pv_ac_protection_box',
  'pv_spd_ac',
  'pv_consumer_load',
  'pv_utility_entry',
])

const ELECTRICAL_DOMAINS = new Set<ElectricalDomain>(['AC', 'DC'])

export function syncCustomSymbolsRegistry(
  payload: CustomSymbolsPayload,
  resolveNativePaths?: (symbolId: string) => string[],
): string[] {
  const affectedPaths = new Set<string>(svgOverrideByPath.keys())

  customSymbolsById.clear()
  overridesById.clear()
  svgOverrideByPath.clear()

  for (const def of payload.customSymbols) {
    customSymbolsById.set(def.id, def)
    const path = customSymbolSvgPath(def.id)
    svgOverrideByPath.set(path, def.svg)
    affectedPaths.add(path)
  }

  for (const [symbolId, override] of Object.entries(payload.overrides)) {
    overridesById.set(symbolId, override)
    if (override.svg && resolveNativePaths) {
      for (const path of resolveNativePaths(symbolId)) {
        if (path) {
          svgOverrideByPath.set(path, override.svg)
          affectedPaths.add(path)
        }
      }
    }
  }

  return Array.from(affectedPaths)
}

export function getCustomSymbolDefinitions(): CustomSymbolDefinition[] {
  return Array.from(customSymbolsById.values())
}

export function getCustomSymbolDefinition(id: string): CustomSymbolDefinition | undefined {
  return customSymbolsById.get(id)
}

export function getNativeSymbolOverride(id: string): NativeSymbolOverride | undefined {
  return overridesById.get(id)
}

export function getAllNativeSymbolOverrides(): Record<string, NativeSymbolOverride> {
  return Object.fromEntries(overridesById.entries())
}

export function getRegisteredCustomSvgText(svgPath: string): string | undefined {
  return svgOverrideByPath.get(svgPath)
}

export function hasNativeSymbolSvgOverride(symbolId: string): boolean {
  return Boolean(overridesById.get(symbolId)?.svg)
}

export function getCustomSymbolAbntRole(symbolId: string | undefined): CustomSymbolAbntRole | undefined {
  if (!symbolId || !isCustomSymbolId(symbolId)) return undefined
  const role = customSymbolsById.get(symbolId)?.abntRole
  return role && role !== 'none' ? role : undefined
}

export function customDefinitionToMetadata(def: CustomSymbolDefinition): SymbolMetadata {
  return {
    id: def.id,
    name: def.name,
    nameNL: def.name,
    nameFR: def.name,
    category: def.category,
    scope: def.scope,
    svgPath: customSymbolSvgPath(def.id),
    tags: def.tags,
    ...(def.inputDomain ? { inputDomain: def.inputDomain } : {}),
    ...(def.outputDomain ? { outputDomain: def.outputDomain } : {}),
    ...(def.inputDomain && def.outputDomain
      ? { portDomains: [def.inputDomain, def.outputDomain] as [ElectricalDomain, ElectricalDomain] }
      : {}),
  }
}

export function normalizeCustomSymbolsPayload(raw: unknown): CustomSymbolsPayload {
  const empty: CustomSymbolsPayload = { version: 1, customSymbols: [], overrides: {} }
  if (!raw || typeof raw !== 'object') return empty
  const obj = raw as Record<string, unknown>

  const customSymbols: CustomSymbolDefinition[] = []
  const seenIds = new Set<string>()
  if (Array.isArray(obj.customSymbols)) {
    for (const item of obj.customSymbols) {
      if (!item || typeof item !== 'object') continue
      const record = item as Record<string, unknown>
      if (!isCustomSymbolId(record.id as string) || seenIds.has(record.id as string)) continue
      if (typeof record.name !== 'string' || !record.name.trim()) continue
      if (typeof record.svg !== 'string') continue
      const sanitized = sanitizeSymbolSvg(record.svg)
      if (!sanitized.ok) continue

      const endpointType: CustomSymbolEndpointType = ENDPOINT_TYPES.has(
        record.endpointType as CustomSymbolEndpointType,
      )
        ? (record.endpointType as CustomSymbolEndpointType)
        : 'fixed_appliance'
      const scope: CustomSymbolScope = SCOPES.has(record.scope as CustomSymbolScope)
        ? (record.scope as CustomSymbolScope)
        : 'both'
      const category =
        typeof record.category === 'string' && record.category.trim()
          ? record.category.trim()
          : 'appliances'
      const tags = Array.isArray(record.tags)
        ? record.tags.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        : []
      const abntRole = ABNT_ROLES.has(record.abntRole as CustomSymbolAbntRole)
        ? (record.abntRole as CustomSymbolAbntRole)
        : undefined
      const inputDomain = ELECTRICAL_DOMAINS.has(record.inputDomain as ElectricalDomain)
        ? (record.inputDomain as ElectricalDomain)
        : undefined
      const outputDomain = ELECTRICAL_DOMAINS.has(record.outputDomain as ElectricalDomain)
        ? (record.outputDomain as ElectricalDomain)
        : undefined
      const inBetween = typeof record.inBetween === 'boolean' ? record.inBetween : undefined

      seenIds.add(record.id as string)
      customSymbols.push({
        id: record.id as `custom_${string}`,
        name: record.name.trim(),
        ...(typeof record.shortName === 'string' && record.shortName.trim()
          ? { shortName: record.shortName.trim() }
          : {}),
        ...(typeof record.tooltip === 'string' && record.tooltip.trim()
          ? { tooltip: record.tooltip.trim() }
          : {}),
        category,
        endpointType,
        scope,
        tags,
        svg: sanitized.svg,
        ...(Array.isArray(record.shapes) ? { shapes: record.shapes } : {}),
        ...(abntRole && abntRole !== 'none' ? { abntRole } : {}),
        ...(inputDomain ? { inputDomain } : {}),
        ...(outputDomain ? { outputDomain } : {}),
        ...(inBetween !== undefined ? { inBetween } : {}),
        updatedAt:
          typeof record.updatedAt === 'string' && record.updatedAt
            ? record.updatedAt
            : new Date().toISOString(),
      })
    }
  }

  const overrides: Record<string, NativeSymbolOverride> = {}
  if (obj.overrides && typeof obj.overrides === 'object' && !Array.isArray(obj.overrides)) {
    for (const [symbolId, rawOverride] of Object.entries(
      obj.overrides as Record<string, unknown>,
    )) {
      if (!symbolId || isCustomSymbolId(symbolId) || !rawOverride || typeof rawOverride !== 'object') {
        continue
      }
      const record = rawOverride as Record<string, unknown>
      let cleanSvg: string | undefined
      if (typeof record.svg === 'string' && record.svg.trim()) {
        const sanitized = sanitizeSymbolSvg(record.svg)
        if (sanitized.ok) cleanSvg = sanitized.svg
      }
      const name =
        typeof record.name === 'string' && record.name.trim() ? record.name.trim() : undefined
      const shortName =
        typeof record.shortName === 'string' && record.shortName.trim()
          ? record.shortName.trim()
          : undefined
      const tooltip =
        typeof record.tooltip === 'string' && record.tooltip.trim()
          ? record.tooltip.trim()
          : undefined

      if (!cleanSvg && !name && !shortName && !tooltip) continue
      overrides[symbolId] = {
        symbolId,
        ...(cleanSvg ? { svg: cleanSvg } : {}),
        ...(Array.isArray(record.shapes) ? { shapes: record.shapes } : {}),
        ...(name ? { name } : {}),
        ...(shortName ? { shortName } : {}),
        ...(tooltip ? { tooltip } : {}),
        updatedAt:
          typeof record.updatedAt === 'string' && record.updatedAt
            ? record.updatedAt
            : new Date().toISOString(),
      }
    }
  }

  return { version: 1, customSymbols, overrides }
}
