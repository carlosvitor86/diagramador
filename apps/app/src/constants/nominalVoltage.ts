import type { Installation } from '@/types/schema'
import { getValidationJurisdiction } from '@/lib/validation/core/jurisdiction'

/** Internal codes for supply voltage systems. */
export type NominalVoltageSystem = '1~' | '2~' | '1N~' | '3~' | '3N~' | 'DC'

/** Selectable supply systems in UI (excludes DC and legacy `1~`). */
export const SUPPLY_VOLTAGE_SYSTEMS = ['2~', '3~', '3N~', '1N~'] as const satisfies readonly NominalVoltageSystem[]

export type SupplyVoltageSystem = (typeof SUPPLY_VOLTAGE_SYSTEMS)[number]

export type NominalVoltagePreset = {
  id: string
  system: SupplyVoltageSystem
  uLineToNeutral: number
  uLineToLine: number
  code: string
  labelKey: string
  fallbackLabel: string
}

export const EUROPEAN_VOLTAGE_PRESETS: readonly NominalVoltagePreset[] = [
  {
    id: 'eu-2x230',
    system: '2~',
    uLineToNeutral: 230,
    uLineToLine: 230,
    code: '2~',
    labelKey: 'installation.voltage_2x230',
    fallbackLabel: '2×230V',
  },
  {
    id: 'eu-3x230',
    system: '3~',
    uLineToNeutral: 230,
    uLineToLine: 230,
    code: '3~',
    labelKey: 'installation.voltage_3x230',
    fallbackLabel: '3×230V',
  },
  {
    id: 'eu-3n400',
    system: '3N~',
    uLineToNeutral: 230,
    uLineToLine: 400,
    code: '3N~',
    labelKey: 'installation.voltage_3n400',
    fallbackLabel: '3N400V',
  },
  {
    id: 'eu-1n400',
    system: '1N~',
    uLineToNeutral: 230,
    uLineToLine: 400,
    code: '1N~',
    labelKey: 'installation.voltage_1n400',
    fallbackLabel: '1N400V',
  },
]

export const BRAZIL_VOLTAGE_PRESETS: readonly NominalVoltagePreset[] = [
  {
    id: 'br-1n-127',
    system: '1N~',
    uLineToNeutral: 127,
    uLineToLine: 220,
    code: '1N~',
    labelKey: 'installation.voltage_br_1n127',
    fallbackLabel: '127V (F+N)',
  },
  {
    id: 'br-2-127-220',
    system: '2~',
    uLineToNeutral: 127,
    uLineToLine: 220,
    code: '2~',
    labelKey: 'installation.voltage_br_2x127_220',
    fallbackLabel: '127/220V (2F+N)',
  },
  {
    id: 'br-3n-127-220',
    system: '3N~',
    uLineToNeutral: 127,
    uLineToLine: 220,
    code: '3N~',
    labelKey: 'installation.voltage_br_3n127_220',
    fallbackLabel: '127/220V (3F+N)',
  },
  {
    id: 'br-1n-220',
    system: '1N~',
    uLineToNeutral: 220,
    uLineToLine: 380,
    code: '1N~',
    labelKey: 'installation.voltage_br_1n220',
    fallbackLabel: '220V (F+N)',
  },
  {
    id: 'br-2-220-380',
    system: '2~',
    uLineToNeutral: 220,
    uLineToLine: 380,
    code: '2~',
    labelKey: 'installation.voltage_br_2x220_380',
    fallbackLabel: '220/380V (2F+N)',
  },
  {
    id: 'br-3n-220-380',
    system: '3N~',
    uLineToNeutral: 220,
    uLineToLine: 380,
    code: '3N~',
    labelKey: 'installation.voltage_br_3n220_380',
    fallbackLabel: '220/380V (3F+N)',
  },
]

export function isBrazilCountry(country: string | null | undefined): boolean {
  return getValidationJurisdiction(country) === 'BR'
}

export function getVoltagePresetsForCountry(country: string | null | undefined): readonly NominalVoltagePreset[] {
  return isBrazilCountry(country) ? BRAZIL_VOLTAGE_PRESETS : EUROPEAN_VOLTAGE_PRESETS
}

export function defaultNominalVoltageForCountry(
  country: string | null | undefined,
): Installation['nominalVoltage'] {
  const jurisdiction = getValidationJurisdiction(country)
  if (jurisdiction === 'BR') {
    return { system: '1N~', uLineToNeutral: 127, uLineToLine: 220 }
  }
  if (jurisdiction === 'DE') {
    return { system: '3N~', uLineToNeutral: 230, uLineToLine: 400 }
  }
  return { system: DEFAULT_SUPPLY_VOLTAGE_SYSTEM, uLineToNeutral: 230, uLineToLine: 230 }
}

export function findVoltagePreset(
  country: string | null | undefined,
  nominalVoltage: Pick<Installation['nominalVoltage'], 'system' | 'uLineToNeutral' | 'uLineToLine'>,
): NominalVoltagePreset | undefined {
  const normalized = normalizeNominalVoltageSystem(nominalVoltage.system)
  return getVoltagePresetsForCountry(country).find(
    (preset) =>
      preset.system === normalized &&
      preset.uLineToNeutral === nominalVoltage.uLineToNeutral &&
      preset.uLineToLine === nominalVoltage.uLineToLine,
  )
}

/** Default when no system is set or legacy monophase is migrated. */
export const DEFAULT_SUPPLY_VOLTAGE_SYSTEM: SupplyVoltageSystem = '2~'

export function normalizeNominalVoltageSystem(system: string): NominalVoltageSystem {
  if (system === '1~') return DEFAULT_SUPPLY_VOLTAGE_SYSTEM
  if (system === '2~' || system === '1N~' || system === '3~' || system === '3N~' || system === 'DC') {
    return system
  }
  return DEFAULT_SUPPLY_VOLTAGE_SYSTEM
}

export function defaultVoltagesForSystem(
  system: NominalVoltageSystem,
): Pick<Installation['nominalVoltage'], 'uLineToNeutral' | 'uLineToLine'> {
  switch (system) {
    case '2~':
    case '3~':
      return { uLineToNeutral: 230, uLineToLine: 230 }
    case '1N~':
    case '3N~':
      return { uLineToNeutral: 230, uLineToLine: 400 }
    case '1~':
    case 'DC':
    default:
      return { uLineToNeutral: 230, uLineToLine: 230 }
  }
}

/** Active supply conductors, including neutral where present; PE is wired separately. */
export function supplyCableConductorsForSystem(system: NominalVoltageSystem): number {
  switch (system) {
    case '1~':
    case '2~':
    case '1N~':
    case 'DC':
      return 2
    case '3~':
      return 3
    case '3N~':
      return 4
  }
}

export function voltageLocaleKey(system: NominalVoltageSystem): string {
  switch (system) {
    case '2~':
      return 'installation.voltage_2x230'
    case '3~':
      return 'installation.voltage_3x230'
    case '3N~':
      return 'installation.voltage_3n400'
    case '1N~':
      return 'installation.voltage_1n400'
    case '1~':
      return 'installation.voltage_1x230'
    default:
      return 'installation.voltage_2x230'
  }
}

export function hidesLineToNeutralField(
  system: NominalVoltageSystem,
  nominalVoltage?: Pick<Installation['nominalVoltage'], 'uLineToNeutral' | 'uLineToLine'>,
): boolean {
  if (
    system === '2~' &&
    nominalVoltage &&
    nominalVoltage.uLineToNeutral > 0 &&
    nominalVoltage.uLineToNeutral !== nominalVoltage.uLineToLine
  ) {
    return false
  }
  return system === '2~' || system === '3~'
}

/**
 * One-time migration from pre-thread supply options (`1~`, `2~`, `3~`, `3N~`) to current
 * (`2~`, `3~`, `3N~`, `1N~`). Only `1~` (removed 1×230V) maps to `2~`; other legacy codes
 * are unchanged. Aligns L–N / L–L when the system code changes.
 */
export function normalizeInstallationNominalVoltage(installation: Installation): boolean {
  const raw = installation.nominalVoltage.system as string
  const system = normalizeNominalVoltageSystem(raw)
  const defaults = defaultVoltagesForSystem(system)
  let changed = false

  if (raw !== system) {
    installation.nominalVoltage.system = system
    changed = true
  }

  if (raw === '1~' || (changed && system !== 'DC')) {
    installation.nominalVoltage.uLineToNeutral = defaults.uLineToNeutral
    installation.nominalVoltage.uLineToLine = defaults.uLineToLine
    changed = true
  }

  return changed
}

export function applyNominalVoltageSystem(
  current: Installation['nominalVoltage'],
  system: SupplyVoltageSystem,
): Installation['nominalVoltage'] {
  return {
    ...current,
    system,
    ...defaultVoltagesForSystem(system),
  }
}

export function applyNominalVoltagePreset(
  current: Installation['nominalVoltage'],
  preset: Pick<NominalVoltagePreset, 'system' | 'uLineToNeutral' | 'uLineToLine'>,
): Installation['nominalVoltage'] {
  return {
    ...current,
    system: preset.system,
    uLineToNeutral: preset.uLineToNeutral,
    uLineToLine: preset.uLineToLine,
  }
}
