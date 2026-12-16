import {
  formatEquatorialServiceCableLabel,
  getEquatorialEntryById,
  getEquatorialTable,
  type EquatorialCoastalZone,
  type EquatorialSupplyType,
  type EquatorialVoltageSystem,
} from './equatorialTables'

export interface SolarCableSpec {
  sectionMm2: number
  insulation: string
}

export interface SolarPvStringConfig {
  id: string
  label: string
  moduleCount: number
  modulePowerWp: number
  moduleBrand: string
  /** Optional open-circuit voltage per module (STC) for NBR 16690 Voc_max validation. */
  vocV?: number
  /** Optional short-circuit current per module (STC) for NBR 16690 current validation. */
  iscA?: number
  /** Assigned MPPT index (1-based). */
  mpptIndex: number
  /** Assigned string terminal input index within that MPPT (1-based). */
  inputIndex: number
  cableToBox: SolarCableSpec
  cableToInverter: SolarCableSpec
}

export interface SolarDcStringProtection {
  stringId: string
  spdEnabled: boolean
  spdClass: 'I' | 'II' | 'I+II'
  spdInKa: number
  spdImaxKa: number
  spdUcV?: number
  breakerEnabled: boolean
  breakerPoles: 2
  breakerMaxVdc: number
  breakerRatingA: number
  fuseEnabled: boolean
  fuseRatingA?: number
  fuseMaxVdc?: number
  isolatorEnabled: boolean
  isolatorRatingA?: number
  isolatorMaxVdc?: number
}

export interface SolarInverterMpptConfig {
  id: string
  index: number
  stringInputs: number
}

export interface SolarAcConductorSpec extends SolarCableSpec {
  /** When true, uses manual phases/neutral/PE marks instead of deriving from voltage & topology. */
  overrideMarks?: boolean
  phases?: 1 | 2 | 3
  hasNeutral?: boolean
  hasPe?: boolean
}

export type SolarAcSegmentKey =
  | 'inverterToAcBox'
  | 'acBoxToTap'
  | 'tapToConsumer'
  | 'tapToEntry'
  | 'entryInternal'

export type SolarLayoutBlockId =
  | 'strings'
  | 'dcBox'
  | 'inverter'
  | 'acBox'
  | 'consumerLoad'
  | 'utilityEntry'

export interface SolarBlockOffset {
  dx: number
  dy: number
}

export interface SolarPvSystemConfig {
  enabled: boolean
  voltageSystem: EquatorialVoltageSystem
  /** Optional per-block visual offsets (dx, dy in SVG canvas coordinates) from interactive dragging. */
  layoutOffsets?: Partial<Record<SolarLayoutBlockId, SolarBlockOffset>>
  strings: SolarPvStringConfig[]
  arrayEarthing: {
    connected: boolean
    sectionMm2: number
    insulation: string
  }
  dcProtectionBox: {
    enabled: boolean
    perString: SolarDcStringProtection[]
  }
  inverter: {
    brand: string
    model: string
    powerKw: number
    maxDcVoltageV?: number
    integratedDcSwitch: boolean
    mppts: SolarInverterMpptConfig[]
    acPhases: 1 | 2 | 3
    acHasNeutral: boolean
    acVoltageV: number
    massEarthingEnabled: boolean
    massEarthingCable: SolarCableSpec
  }
  acProtectionBox: {
    enabled: boolean
    breakerPoles: 1 | 2 | 3
    breakerRatingA: number
    breakerCurve: 'B' | 'C' | 'D'
    spdEnabled: boolean
    spdTypeLabel: string
    spdClass: 'I' | 'II' | 'I+II'
    spdInKa: number
    spdImaxKa: number
    spdVoltageV: number
  }
  acConductors: Record<SolarAcSegmentKey, SolarAcConductorSpec>
  consumerLoad: {
    label: string
    shape: 'ellipse' | 'rect'
  }
  utilityEntry: {
    utility: 'EQUATORIAL'
    tableEntryId: string
    coastalZone: EquatorialCoastalZone
    supplyType: EquatorialSupplyType
    serviceCableLabel: string
    mainBreakerPoles: 1 | 2 | 3
    mainBreakerRatingA: number
    mainBreakerCurve: 'B' | 'C' | 'D'
    clientCableSectionMm2: number
    clientCableInsulation: string
    earthingSectionMm2: number
    earthingInsulation: string
    titleText: string
    subtitleText: string
    showDeliveryPoint: boolean
  }
}

export function formatSolarCableLabel(spec: SolarCableSpec): string {
  const sec = Number.isFinite(spec.sectionMm2) ? spec.sectionMm2 : 4
  const ins = spec.insulation.trim() || '0,6/1kV'
  return `#${sec}mm²-${ins}`
}

export function resolveAcConductorMarks(
  config: SolarPvSystemConfig,
  segment: SolarAcSegmentKey,
): { phases: 1 | 2 | 3; hasNeutral: boolean; hasPe: boolean } {
  const spec = config.acConductors[segment]
  if (spec.overrideMarks) {
    return {
      phases: spec.phases ?? config.inverter.acPhases,
      hasNeutral: spec.hasNeutral ?? false,
      hasPe: spec.hasPe ?? true,
    }
  }

  const supplyPhases: 1 | 2 | 3 =
    config.utilityEntry.supplyType === 'TRIFASICO'
      ? 3
      : config.utilityEntry.supplyType === 'BIFASICO'
        ? 2
        : 1

  if (segment === 'inverterToAcBox' || segment === 'acBoxToTap') {
    return {
      phases: config.inverter.acPhases,
      hasNeutral: config.inverter.acHasNeutral,
      hasPe: true,
    }
  }

  if (segment === 'tapToConsumer') {
    return {
      phases: supplyPhases,
      hasNeutral: true,
      hasPe: true,
    }
  }

  if (segment === 'tapToEntry') {
    return {
      phases: supplyPhases,
      hasNeutral: true,
      hasPe: true,
    }
  }

  // entryInternal (between utility breaker and consumer tap: phases + neutral)
  return {
    phases: supplyPhases,
    hasNeutral: true,
    hasPe: false,
  }
}

export function applyEquatorialEntryToConfig(
  config: SolarPvSystemConfig,
  tableEntryId: string,
  coastalZone: EquatorialCoastalZone = config.utilityEntry.coastalZone,
): SolarPvSystemConfig {
  const entry = getEquatorialEntryById(tableEntryId) ?? getEquatorialTable(config.voltageSystem)[0]!
  return {
    ...config,
    voltageSystem: entry.voltageSystem,
    utilityEntry: {
      ...config.utilityEntry,
      tableEntryId: entry.id,
      coastalZone,
      supplyType: entry.supplyType,
      serviceCableLabel: formatEquatorialServiceCableLabel(entry, coastalZone),
      mainBreakerPoles: entry.breakerPoles,
      mainBreakerRatingA: entry.breakerA,
      clientCableSectionMm2: entry.clientPhaseMinMm2,
      earthingSectionMm2: entry.earthingMinMm2,
    },
  }
}

export function createDefaultSolarPvSystemConfig(
  voltageSystem: EquatorialVoltageSystem = '127/220V',
): SolarPvSystemConfig {
  const defaultEntryId = voltageSystem === '220/380V' ? 'eq_220_380_tri_40' : 'eq_127_220_bi_63'
  const entry = getEquatorialEntryById(defaultEntryId)!
  const acPhases: 1 | 2 | 3 = voltageSystem === '220/380V' ? 3 : 2
  const acHasNeutral = voltageSystem === '220/380V'

  return {
    enabled: true,
    voltageSystem,
    strings: [
      {
        id: 'str_1',
        label: 'STRING 1',
        moduleCount: 6,
        modulePowerWp: 710,
        moduleBrand: 'ERA',
        mpptIndex: 1,
        inputIndex: 1,
        cableToBox: { sectionMm2: 4, insulation: '0,6/1kV' },
        cableToInverter: { sectionMm2: 4, insulation: '0,6/1kV' },
      },
      {
        id: 'str_2',
        label: 'STRING 2',
        moduleCount: 6,
        modulePowerWp: 710,
        moduleBrand: 'ERA',
        mpptIndex: 2,
        inputIndex: 1,
        cableToBox: { sectionMm2: 4, insulation: '0,6/1kV' },
        cableToInverter: { sectionMm2: 4, insulation: '0,6/1kV' },
      },
    ],
    arrayEarthing: {
      connected: true,
      sectionMm2: 4,
      insulation: '0,6/1kV',
    },
    dcProtectionBox: {
      enabled: true,
      perString: [
        {
          stringId: 'str_1',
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
        },
        {
          stringId: 'str_2',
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
        },
      ],
    },
    inverter: {
      brand: 'SOLPLANET',
      model: 'ASW7500-S',
      powerKw: 7.5,
      maxDcVoltageV: 1100,
      integratedDcSwitch: true,
      mppts: [
        { id: 'mppt_1', index: 1, stringInputs: 1 },
        { id: 'mppt_2', index: 2, stringInputs: 1 },
        { id: 'mppt_3', index: 3, stringInputs: 1 },
      ],
      acPhases,
      acHasNeutral,
      acVoltageV: 220,
      massEarthingEnabled: true,
      massEarthingCable: { sectionMm2: 10, insulation: '750V' },
    },
    acProtectionBox: {
      enabled: true,
      breakerPoles: acPhases,
      breakerRatingA: 40,
      breakerCurve: 'C',
      spdEnabled: true,
      spdTypeLabel: 'DPS-CA-CLASSE II',
      spdClass: 'II',
      spdInKa: 10,
      spdImaxKa: 20,
      spdVoltageV: 275,
    },
    acConductors: {
      inverterToAcBox: { sectionMm2: 10, insulation: '750V' },
      acBoxToTap: { sectionMm2: 10, insulation: '750V' },
      tapToConsumer: { sectionMm2: 10, insulation: '1kV' },
      tapToEntry: { sectionMm2: 10, insulation: '1kV' },
      entryInternal: { sectionMm2: 10, insulation: '1kV' },
    },
    consumerLoad: {
      label: 'CARGA DO CONSUMIDOR',
      shape: 'ellipse',
    },
    utilityEntry: {
      utility: 'EQUATORIAL',
      tableEntryId: entry.id,
      coastalZone: 'over_2km',
      supplyType: entry.supplyType,
      serviceCableLabel: 'TRIPLEX 10MM²',
      mainBreakerPoles: entry.breakerPoles,
      mainBreakerRatingA: entry.breakerA,
      mainBreakerCurve: 'C',
      clientCableSectionMm2: entry.clientPhaseMinMm2,
      clientCableInsulation: '1kV',
      earthingSectionMm2: entry.earthingMinMm2,
      earthingInsulation: '750V',
      titleText: 'PADRÃO DE ENTRADA EXISTENTE DA CONCESSIONÁRIA',
      subtitleText: 'MEDIDOR BIDIRECIONAL A SER INSTALADO',
      showDeliveryPoint: true,
    },
  }
}
