import { getCustomSymbolAbntRole } from '@/lib/customSymbols/registry'
import { getEquatorialEntryById } from '@/lib/solar/equatorialTables'
import type { SolarDcStringProtection, SolarPvSystemConfig } from '@/lib/solar/types'
import { isOvercurrentProtectionType } from '@/lib/protectionKind'
import { isVirtualPanel } from '@/lib/supplyTaps/virtualPanel'
import { getCircuitMinSegmentSection } from '../../circuitCableSection'
import { circuitUpstreamProtections } from '../../upstreamProtection'
import type { CheckContext, CheckResult, Circuit, Endpoint, ValidationProject } from './common'
import { projectPanels } from './common'
import { registerPrimitive } from './registry'

const PV_DC_MIN_SECTION_MM2 = 4
const PV_ARRAY_EARTHING_MIN_MM2 = 4
const PV_INVERTER_EARTHING_MIN_MM2 = 2.5
const VOC_LOW_TEMP_FACTOR = 1.15

/** Reference current limits (A) for copper PVC 70 °C conductors (ABNT NBR 5410, method B1). */
const MAX_AC_BREAKER_BY_SECTION_MM2: ReadonlyArray<readonly [number, number]> = [
  [1.5, 16],
  [2.5, 20],
  [4, 32],
  [6, 40],
  [10, 50],
  [16, 63],
  [25, 80],
  [35, 100],
  [50, 125],
]

function maxAcBreakerForSection(sectionMm2: number): number | undefined {
  for (const [section, maxA] of MAX_AC_BREAKER_BY_SECTION_MM2) {
    if (sectionMm2 <= section) return maxA
  }
  return undefined
}

function parseInsulationMaxV(insulation: string): number {
  const lower = insulation.toLowerCase().replace(',', '.')
  if (lower.includes('1.5kv') || lower.includes('1500')) return 1500
  if (lower.includes('1kv') || lower.includes('1000')) return 1000
  if (lower.includes('750v')) return 750
  if (lower.includes('450')) return 450
  return 1000
}

function getSolarConfig(project: ValidationProject): SolarPvSystemConfig | undefined {
  const meta = (project as { project?: { solarPvSystem?: SolarPvSystemConfig } }).project
  const config = meta?.solarPvSystem
  if (!config || !config.enabled) return undefined
  return config
}

function getStringProt(
  config: SolarPvSystemConfig,
  stringId: string,
): SolarDcStringProtection | undefined {
  return config.dcProtectionBox.perString.find((p) => p.stringId === stringId)
}

function isMainBoardScope(context: CheckContext): string | null {
  const panels = projectPanels(context.project)
  const mainPanel = panels.find((panel) => !isVirtualPanel(panel))
  if (!mainPanel || context.scope.id !== mainPanel.id) return null
  return mainPanel.id
}

function boardFinding(boardId: string): CheckResult {
  return {
    passed: false,
    offenders: [{ kind: 'board', id: boardId, viewHint: 'eendraad' }],
  }
}

function circuitFinding(circuitId: string): CheckResult {
  return {
    passed: false,
    offenders: [{ kind: 'circuit', id: circuitId, viewHint: 'eendraad' }],
    mergeBucket: 'installation',
  }
}

function endpointHasRole(symbol: string | undefined, role: string): boolean {
  return getCustomSymbolAbntRole(symbol) === role
}

export interface SolarDiagnosticIssue {
  ruleId: string
  severity: 'error' | 'warning'
  standard: string
  title: string
  description: string
}

/**
 * Pure evaluator used both by the official ABNT validation engine and live inside the
 * Solar PV Unifilar modal so the engineer sees immediate normative feedback.
 */
export function evaluateSolarPvConfigIssues(config: SolarPvSystemConfig): SolarDiagnosticIssue[] {
  if (!config.enabled) return []
  const issues: SolarDiagnosticIssue[] = []

  // 1. Array earthing (NBR 16690, 5.4)
  if (!config.arrayEarthing.connected || config.arrayEarthing.sectionMm2 < PV_ARRAY_EARTHING_MIN_MM2) {
    issues.push({
      ruleId: 'br.nbr5410.basic.pv-module-earthing',
      severity: 'error',
      standard: 'ABNT NBR 16690 (5.4)',
      title: 'Aterramento das massas dos módulos FV ausente ou subdimensionado',
      description: `As estruturas/carcaças dos módulos FV devem estar interligadas ao aterramento com condutor mínimo de ${PV_ARRAY_EARTHING_MIN_MM2} mm².`,
    })
  }

  // 2. DC isolation (NBR 16690, 7.3.6)
  const missingDcIsolation =
    !config.inverter.integratedDcSwitch &&
    config.strings.some((str) => {
      const prot = getStringProt(config, str.id)
      return !config.dcProtectionBox.enabled || (!prot?.breakerEnabled && !prot?.isolatorEnabled)
    })
  if (missingDcIsolation) {
    issues.push({
      ruleId: 'br.nbr5410.basic.pv-dc-isolator',
      severity: 'error',
      standard: 'ABNT NBR 16690 (7.3.6)',
      title: 'Seccionamento CC ausente no arranjo fotovoltaico',
      description:
        'Habilite "Chave DC acoplada no inversor" ou inclua Disjuntor CC / Chave Seccionadora CC na caixa de proteção CC para todas as strings.',
    })
  }

  // 3. DC SPD (NBR 16690, 7.3.8)
  const missingDcSpd =
    !config.dcProtectionBox.enabled ||
    config.strings.some((str) => !getStringProt(config, str.id)?.spdEnabled)
  if (missingDcSpd) {
    issues.push({
      ruleId: 'br.nbr5410.basic.pv-dc-spd',
      severity: 'warning',
      standard: 'ABNT NBR 16690 (7.3.8)',
      title: 'DPS no lado CC ausente em uma ou mais strings',
      description:
        'Recomenda-se proteção contra surtos (DPS CC Classe II) entre o arranjo fotovoltaico e o inversor.',
    })
  }

  // 4. Parallel string overcurrent protection (>= 3 strings per MPPT) & Isc check (NBR 16690, 7.3.3)
  const stringsPerMppt = new Map<number, typeof config.strings>()
  for (const str of config.strings) {
    const list = stringsPerMppt.get(str.mpptIndex) ?? []
    list.push(str)
    stringsPerMppt.set(str.mpptIndex, list)
  }
  let overcurrentFailed = false
  for (const [, group] of stringsPerMppt) {
    if (group.length >= 3) {
      for (const str of group) {
        const prot = getStringProt(config, str.id)
        if (!config.dcProtectionBox.enabled || (!prot?.breakerEnabled && !prot?.fuseEnabled)) {
          overcurrentFailed = true
        }
      }
    }
  }
  for (const str of config.strings) {
    if (str.iscA && str.iscA > 0) {
      const prot = getStringProt(config, str.id)
      const rating = prot?.breakerEnabled
        ? prot.breakerRatingA
        : prot?.fuseEnabled
          ? prot.fuseRatingA
          : undefined
      if (rating !== undefined && (rating < 1.25 * str.iscA || rating > 2.4 * str.iscA)) {
        overcurrentFailed = true
      }
    }
  }
  if (overcurrentFailed) {
    issues.push({
      ruleId: 'br.nbr5410.basic.pv-string-overcurrent',
      severity: 'error',
      standard: 'ABNT NBR 16690 (7.3.3)',
      title: 'Proteção de sobrecorrente de strings CC fora da norma',
      description:
        'MPPTs com 3 ou mais strings em paralelo exigem DJ CC ou fusível gPV por string (1,25×Isc ≤ In ≤ 2,4×Isc).',
    })
  }

  // 5. DC Voltage rating (Voc * N * 1.15 <= Max VDC) (NBR 16690, 5.2)
  let voltageFailed = false
  for (const str of config.strings) {
    if (!str.vocV || str.vocV <= 0) continue
    const vocMax = str.moduleCount * str.vocV * VOC_LOW_TEMP_FACTOR
    const prot = getStringProt(config, str.id)
    if (config.dcProtectionBox.enabled && prot?.breakerEnabled && vocMax > prot.breakerMaxVdc) {
      voltageFailed = true
    }
    if (config.dcProtectionBox.enabled && prot?.spdEnabled && prot.spdUcV && vocMax > prot.spdUcV) {
      voltageFailed = true
    }
    if (config.inverter.maxDcVoltageV && vocMax > config.inverter.maxDcVoltageV) {
      voltageFailed = true
    }
    if (
      vocMax > parseInsulationMaxV(str.cableToBox.insulation) ||
      vocMax > parseInsulationMaxV(str.cableToInverter.insulation)
    ) {
      voltageFailed = true
    }
  }
  if (voltageFailed) {
    issues.push({
      ruleId: 'br.nbr5410.basic.pv-dc-voltage-rating',
      severity: 'error',
      standard: 'ABNT NBR 16690 (5.2)',
      title: 'Tensão máxima da string (Voc corrigida) excede limite de equipamento ou cabo',
      description:
        'A tensão em circuito aberto corrigida (N × Voc × 1,15) ultrapassa a tensão nominal do DJ CC, DPS CC, inversor ou isolação do condutor.',
    })
  }

  // 6. DC minimum cable section >= 4 mm² (NBR 16690 / NBR 16612)
  const undersizedDc = config.strings.some(
    (str) =>
      str.cableToBox.sectionMm2 < PV_DC_MIN_SECTION_MM2 ||
      str.cableToInverter.sectionMm2 < PV_DC_MIN_SECTION_MM2,
  )
  if (undersizedDc) {
    issues.push({
      ruleId: 'br.nbr5410.basic.pv-dc-cable-min-section',
      severity: 'warning',
      standard: 'ABNT NBR 16690 / NBR 16612',
      title: 'Condutor CC fotovoltaico abaixo de 4 mm²',
      description: `Recomenda-se seção mínima de ${PV_DC_MIN_SECTION_MM2} mm² nos ramais CC solares entre módulos, caixa CC e inversor.`,
    })
  }

  // 7. Inverter mass earthing (NBR 16690, 5.4 / NBR 5410)
  if (
    !config.inverter.massEarthingEnabled ||
    config.inverter.massEarthingCable.sectionMm2 < PV_INVERTER_EARTHING_MIN_MM2
  ) {
    issues.push({
      ruleId: 'br.nbr5410.basic.pv-inverter-earthing',
      severity: 'error',
      standard: 'ABNT NBR 16690 (5.4) / NBR 5410',
      title: 'Aterramento da massa do inversor ausente ou subdimensionado',
      description:
        'O terminal de aterramento da carcaça do inversor deve ser conectado à terra e ao PE do circuito CA.',
    })
  }

  // 8. AC breaker vs AC cable coordination (NBR 5410, 5.3.4)
  const acBoxSection = config.acConductors.inverterToAcBox.sectionMm2
  const maxAcA = maxAcBreakerForSection(acBoxSection)
  if (
    config.acProtectionBox.enabled &&
    maxAcA != null &&
    config.acProtectionBox.breakerRatingA > maxAcA
  ) {
    issues.push({
      ruleId: 'br.nbr5410.basic.pv-inverter-dedicated-ac',
      severity: 'warning',
      standard: 'ABNT NBR 5410 (5.3.4 / 6.2.5)',
      title: 'Disjuntor CA do inversor acima da capacidade do condutor',
      description: `O disjuntor CA (${config.acProtectionBox.breakerRatingA} A) excede o limite de referência (${maxAcA} A) para o cabo de ${acBoxSection} mm².`,
    })
  }

  // 9. AC SPD presence (NBR 5410, 5.4.2.1)
  if (!config.acProtectionBox.enabled || !config.acProtectionBox.spdEnabled) {
    issues.push({
      ruleId: 'br.nbr5410.basic.pv-ac-spd',
      severity: 'warning',
      standard: 'ABNT NBR 5410 (5.4.2.1)',
      title: 'DPS CA ausente na proteção de saída do inversor',
      description: 'Inclua DPS CA Classe II aterrado na caixa de proteção CA do inversor.',
    })
  }

  // 10. Equatorial utility entry compliance (Tabelas 1 e 2)
  const row = getEquatorialEntryById(config.utilityEntry.tableEntryId)
  if (row) {
    const invVoltage = config.inverter.acVoltageV || (config.voltageSystem === '220/380V' ? 380 : 220)
    const invNominalA =
      config.inverter.acPhases === 3
        ? (config.inverter.powerKw * 1000) / (Math.sqrt(3) * invVoltage)
        : (config.inverter.powerKw * 1000) / invVoltage

    const breakerInsufficientForInverter = invNominalA > config.utilityEntry.mainBreakerRatingA
    const belowClientMin = config.utilityEntry.clientCableSectionMm2 < row.clientPhaseMinMm2
    const belowEarthingMin = config.utilityEntry.earthingSectionMm2 < row.earthingMinMm2
    const breakerBelowTable = config.utilityEntry.mainBreakerRatingA < row.breakerA

    if (breakerInsufficientForInverter || belowClientMin || belowEarthingMin || breakerBelowTable) {
      issues.push({
        ruleId: 'br.nbr5410.basic.pv-equatorial-entry-compliance',
        severity: 'warning',
        standard: `Equatorial (${row.voltageSystem} — ${row.supplyType})`,
        title: 'Padrão de entrada diverge da tabela Equatorial selecionada',
        description: `Faixa ${row.loadRangeLabel} exige DJ ≥ ${row.breakerA} A (inversor ≈ ${invNominalA.toFixed(1)} A), cabo cliente ≥ ${row.clientPhaseMinMm2} mm² e aterramento ≥ ${row.earthingMinMm2} mm².`,
      })
    }
  }

  return issues
}

function evaluateBoardRule(
  context: CheckContext,
  ruleId: string,
  customFallbackCheck?: () => CheckResult,
): CheckResult {
  const boardId = isMainBoardScope(context)
  if (!boardId) return { passed: true }

  const config = getSolarConfig(context.project)
  if (config) {
    const issues = evaluateSolarPvConfigIssues(config)
    if (issues.some((issue) => issue.ruleId === ruleId)) {
      return boardFinding(boardId)
    }
  }

  return customFallbackCheck ? customFallbackCheck() : { passed: true }
}

// --- Registered ABNT / Equatorial primitives ---

function brazilPvModuleEarthing(context: CheckContext): CheckResult {
  return evaluateBoardRule(context, 'br.nbr5410.basic.pv-module-earthing', () => {
    const circuits = context.query.getCircuits() as Circuit[]
    const pvCircuits = circuits.filter((c: Circuit) =>
      c.endpoints.some((ep: Endpoint) => ep.symbol === 'solar_panel' || endpointHasRole(ep.symbol, 'pv_string')),
    )
    if (!pvCircuits.length) return { passed: true }
    const hasMissingPe = pvCircuits.some((c: Circuit) => c.cable?.hasPE === false)
    return hasMissingPe ? boardFinding(context.scope.id) : { passed: true }
  })
}

function brazilPvDcIsolator(context: CheckContext): CheckResult {
  return evaluateBoardRule(context, 'br.nbr5410.basic.pv-dc-isolator', () => {
    const circuits = context.query.getCircuits() as Circuit[]
    const hasCustomInverter = circuits.some((c: Circuit) =>
      c.endpoints.some((ep: Endpoint) => endpointHasRole(ep.symbol, 'pv_inverter')),
    )
    if (!hasCustomInverter) return { passed: true }
    const hasDcIso = circuits.some((c: Circuit) =>
      c.endpoints.some(
        (ep: Endpoint) =>
          endpointHasRole(ep.symbol, 'pv_dc_isolator') ||
          endpointHasRole(ep.symbol, 'pv_dc_breaker') ||
          endpointHasRole(ep.symbol, 'pv_string_box_dc'),
      ),
    )
    return hasDcIso ? { passed: true } : boardFinding(context.scope.id)
  })
}

function brazilPvDcSpd(context: CheckContext): CheckResult {
  return evaluateBoardRule(context, 'br.nbr5410.basic.pv-dc-spd', () => {
    const circuits = context.query.getCircuits() as Circuit[]
    const hasCustomPv = circuits.some((c: Circuit) =>
      c.endpoints.some(
        (ep: Endpoint) =>
          endpointHasRole(ep.symbol, 'pv_string') || endpointHasRole(ep.symbol, 'pv_inverter'),
      ),
    )
    if (!hasCustomPv) return { passed: true }
    const hasDcSpd = circuits.some((c: Circuit) =>
      c.endpoints.some(
        (ep: Endpoint) =>
          endpointHasRole(ep.symbol, 'pv_spd_dc') ||
          endpointHasRole(ep.symbol, 'pv_string_box_dc'),
      ),
    )
    return hasDcSpd ? { passed: true } : boardFinding(context.scope.id)
  })
}

function brazilPvStringOvercurrent(context: CheckContext): CheckResult {
  return evaluateBoardRule(context, 'br.nbr5410.basic.pv-string-overcurrent')
}

function brazilPvDcVoltageRating(context: CheckContext): CheckResult {
  return evaluateBoardRule(context, 'br.nbr5410.basic.pv-dc-voltage-rating')
}

function brazilPvDcCableMinSection(context: CheckContext): CheckResult {
  return evaluateBoardRule(context, 'br.nbr5410.basic.pv-dc-cable-min-section', () => {
    const circuits = context.query.getCircuits() as Circuit[]
    for (const circuit of circuits) {
      const hasDcSolar = circuit.endpoints.some(
        (ep: Endpoint) =>
          ep.symbol === 'solar_panel' ||
          endpointHasRole(ep.symbol, 'pv_string') ||
          endpointHasRole(ep.symbol, 'pv_string_box_dc'),
      )
      if (!hasDcSolar) continue
      const section =
        getCircuitMinSegmentSection(context.query, circuit.id, { domain: 'DC' }).minSection ??
        circuit.cable?.sectionMm2
      if (section != null && section < PV_DC_MIN_SECTION_MM2) {
        return boardFinding(context.scope.id)
      }
    }
    return { passed: true }
  })
}

function brazilPvInverterEarthing(context: CheckContext): CheckResult {
  return evaluateBoardRule(context, 'br.nbr5410.basic.pv-inverter-earthing', () => {
    const circuits = context.query.getCircuits() as Circuit[]
    const invCircuits = circuits.filter((c: Circuit) =>
      c.endpoints.some((ep: Endpoint) => ep.symbol === 'inverter' || endpointHasRole(ep.symbol, 'pv_inverter')),
    )
    if (!invCircuits.length) return { passed: true }
    const missingPe = invCircuits.some((c: Circuit) => c.cable?.hasPE === false)
    return missingPe ? boardFinding(context.scope.id) : { passed: true }
  })
}

function brazilPvInverterDedicatedAc(context: CheckContext): CheckResult {
  const circuit = context.query.getCircuitById(context.scope.id) as Circuit | undefined
  if (!circuit) return { passed: true }

  const hasInverter = circuit.endpoints.some(
    (ep: Endpoint) => ep.symbol === 'inverter' || endpointHasRole(ep.symbol, 'pv_inverter'),
  )
  if (!hasInverter) return { passed: true }

  const hasGeneralLoads = circuit.endpoints.some(
    (ep: Endpoint) => ep.type === 'socket' || ep.type === 'light_point',
  )
  if (hasGeneralLoads) {
    return circuitFinding(circuit.id)
  }

  const section =
    getCircuitMinSegmentSection(context.query, circuit.id, { domain: 'AC' }).minSection ??
    circuit.cable?.sectionMm2
  if (section) {
    const limitA = maxAcBreakerForSection(section)
    const ratings = circuitUpstreamProtections(context, circuit.id)
      .filter((device) => isOvercurrentProtectionType(device.type))
      .flatMap((device) => device.ratingA ?? [])
    if (limitA != null && ratings.length && Math.min(...ratings) > limitA) {
      return circuitFinding(circuit.id)
    }
  }

  return { passed: true }
}

function brazilPvAcSpd(context: CheckContext): CheckResult {
  return evaluateBoardRule(context, 'br.nbr5410.basic.pv-ac-spd')
}

function brazilPvEquatorialEntryCompliance(context: CheckContext): CheckResult {
  return evaluateBoardRule(context, 'br.nbr5410.basic.pv-equatorial-entry-compliance')
}

registerPrimitive('brazilPvModuleEarthing', brazilPvModuleEarthing)
registerPrimitive('brazilPvDcIsolator', brazilPvDcIsolator)
registerPrimitive('brazilPvDcSpd', brazilPvDcSpd)
registerPrimitive('brazilPvStringOvercurrent', brazilPvStringOvercurrent)
registerPrimitive('brazilPvDcVoltageRating', brazilPvDcVoltageRating)
registerPrimitive('brazilPvDcCableMinSection', brazilPvDcCableMinSection)
registerPrimitive('brazilPvInverterEarthing', brazilPvInverterEarthing)
registerPrimitive('brazilPvInverterDedicatedAc', brazilPvInverterDedicatedAc)
registerPrimitive('brazilPvAcSpd', brazilPvAcSpd)
registerPrimitive('brazilPvEquatorialEntryCompliance', brazilPvEquatorialEntryCompliance)
