import {
  DEFAULT_SUPPLY_VOLTAGE_SYSTEM,
  SUPPLY_VOLTAGE_SYSTEMS,
  defaultNominalVoltageForCountry,
  defaultVoltagesForSystem,
  findVoltagePreset,
  isBrazilCountry,
  type SupplyVoltageSystem,
} from '@/constants/nominalVoltage'
import { DEFAULT_INSTALLATION_PROFILE } from '@/lib/installationProfile'
import { DEFAULT_CONNECTION_CURRENT_A } from '@/lib/electrical/supplyConnection'
import {
  SELECTABLE_INSTALLATION_COUNTRIES,
  type SelectableInstallationCountry,
} from '@/lib/properties/addressCountry'
import type { InstallationProfile } from '@/types/schema'

export const NEW_PROJECT_DRAFT_STORAGE_KEY = 'eendra.newProjectDraft.v1'

export type NewProjectDraft = {
  projectName: string
  yearOfConstruction: string
  meterEanCode: string
  address: {
    street: string
    postalCode: string
    city: string
    country: SelectableInstallationCountry
  }
  voltageSystem: SupplyVoltageSystem
  uLineToNeutral: number
  uLineToLine: number
  connectionCurrentA?: number
  installationProfile: InstallationProfile
}

export function createEmptyNewProjectDraft(
  defaultCountry: SelectableInstallationCountry = 'BE',
): NewProjectDraft {
  const initialVoltage = defaultNominalVoltageForCountry(defaultCountry)
  return {
    projectName: '',
    yearOfConstruction: '',
    meterEanCode: '',
    address: {
      street: '',
      postalCode: '',
      city: '',
      country: defaultCountry,
    },
    voltageSystem: initialVoltage.system as SupplyVoltageSystem,
    uLineToNeutral: initialVoltage.uLineToNeutral,
    uLineToLine: initialVoltage.uLineToLine,
    connectionCurrentA: DEFAULT_CONNECTION_CURRENT_A,
    installationProfile: DEFAULT_INSTALLATION_PROFILE,
  }
}

/** Adjust default supply voltage when switching countries unless already compatible. */
export function withDraftCountry<
  T extends Pick<NewProjectDraft, 'address' | 'voltageSystem' | 'uLineToNeutral' | 'uLineToLine'>,
>(
  draft: T,
  country: NewProjectDraft['address']['country'],
): T {
  const wasBrazil = isBrazilCountry(draft.address.country)
  const nextIsBrazil = isBrazilCountry(country)

  if (nextIsBrazil) {
    const compatible = findVoltagePreset('BR', {
      system: draft.voltageSystem,
      uLineToNeutral: draft.uLineToNeutral,
      uLineToLine: draft.uLineToLine,
    })
    if (compatible) {
      return { ...draft, address: { ...draft.address, country } }
    }
    const brDefault = defaultNominalVoltageForCountry('BR')
    return {
      ...draft,
      voltageSystem: brDefault.system as SupplyVoltageSystem,
      uLineToNeutral: brDefault.uLineToNeutral,
      uLineToLine: brDefault.uLineToLine,
      address: { ...draft.address, country },
    }
  }

  if (wasBrazil) {
    const euDefault = defaultNominalVoltageForCountry(country)
    return {
      ...draft,
      voltageSystem: euDefault.system as SupplyVoltageSystem,
      uLineToNeutral: euDefault.uLineToNeutral,
      uLineToLine: euDefault.uLineToLine,
      address: { ...draft.address, country },
    }
  }

  let voltageSystem = draft.voltageSystem
  if (country === 'DE' && voltageSystem === DEFAULT_SUPPLY_VOLTAGE_SYSTEM) voltageSystem = '3N~'
  else if (country !== 'DE' && draft.address.country === 'DE' && voltageSystem === '3N~') {
    voltageSystem = DEFAULT_SUPPLY_VOLTAGE_SYSTEM
  }
  const euVoltages = defaultVoltagesForSystem(voltageSystem)
  return {
    ...draft,
    voltageSystem,
    uLineToNeutral: euVoltages.uLineToNeutral,
    uLineToLine: euVoltages.uLineToLine,
    address: { ...draft.address, country },
  }
}

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function isSupplyVoltageSystem(value: unknown): value is SupplyVoltageSystem {
  return SUPPLY_VOLTAGE_SYSTEMS.includes(value as SupplyVoltageSystem)
}

function isPositiveVoltage(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}

function isSelectableCountry(value: unknown): value is SelectableInstallationCountry {
  return SELECTABLE_INSTALLATION_COUNTRIES.includes(value as SelectableInstallationCountry)
}

export function readNewProjectDraft(
  defaultCountry: SelectableInstallationCountry = 'BE',
): NewProjectDraft {
  const fallback = createEmptyNewProjectDraft(defaultCountry)
  if (typeof window === 'undefined') return fallback

  try {
    const raw = window.sessionStorage.getItem(NEW_PROJECT_DRAFT_STORAGE_KEY)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const address =
      parsed.address && typeof parsed.address === 'object'
        ? (parsed.address as Record<string, unknown>)
        : {}

    const country = isSelectableCountry(address.country) ? address.country : defaultCountry
    const voltageSystem = isSupplyVoltageSystem(parsed.voltageSystem)
      ? parsed.voltageSystem
      : (defaultNominalVoltageForCountry(country).system as SupplyVoltageSystem)
    const fallbackVoltages = isBrazilCountry(country)
      ? defaultNominalVoltageForCountry('BR')
      : defaultVoltagesForSystem(voltageSystem)

    return {
      projectName: stringValue(parsed.projectName),
      yearOfConstruction: stringValue(parsed.yearOfConstruction),
      meterEanCode: stringValue(parsed.meterEanCode),
      address: {
        street: stringValue(address.street),
        postalCode: stringValue(address.postalCode),
        city: stringValue(address.city),
        country,
      },
      voltageSystem,
      uLineToNeutral: isPositiveVoltage(parsed.uLineToNeutral)
        ? parsed.uLineToNeutral
        : fallbackVoltages.uLineToNeutral,
      uLineToLine: isPositiveVoltage(parsed.uLineToLine)
        ? parsed.uLineToLine
        : fallbackVoltages.uLineToLine,
      ...(typeof parsed.connectionCurrentA === 'number' && Number.isSafeInteger(parsed.connectionCurrentA) && parsed.connectionCurrentA > 0
        ? { connectionCurrentA: parsed.connectionCurrentA }
        : {}),
      installationProfile:
        parsed.installationProfile === 'non_household'
          ? 'non_household'
          : DEFAULT_INSTALLATION_PROFILE,
    }
  } catch {
    return fallback
  }
}

export function writeNewProjectDraft(draft: NewProjectDraft): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.setItem(NEW_PROJECT_DRAFT_STORAGE_KEY, JSON.stringify(draft))
  } catch {
    // Draft persistence is best-effort and must never block project creation.
  }
}

export function clearNewProjectDraft(): void {
  if (typeof window === 'undefined') return
  try {
    window.sessionStorage.removeItem(NEW_PROJECT_DRAFT_STORAGE_KEY)
  } catch {
    // Ignore unavailable browser storage.
  }
}
