import { collectEarthingStems } from '@/lib/eendraad/panelGround'
import { isHouseholdInstallation } from '@/lib/installationProfile'
import { isOvercurrentProtectionType } from '@/lib/protectionKind'
import { selectProjectSupplyAssemblies } from '@/lib/projectV2/electrical'
import { isVirtualPanel } from '@/lib/supplyTaps/virtualPanel'
import { getCircuitMinSegmentSection } from '../../circuitCableSection'
import { circuitUpstreamProtections } from '../../upstreamProtection'
import type { CheckContext, CheckResult } from './common'
import { projectInstallation, projectPanels } from './common'
import { registerPrimitive } from './registry'

const SOCKET_RCD_LIMIT_A = 32
const PERSONAL_PROTECTION_MA = 30
const LIGHTING_MIN_SECTION_MM2 = 1.5
const POWER_MIN_SECTION_MM2 = 2.5
const LOAD_TYPES: readonly string[] = ['socket', 'light_point', 'fixed_appliance']

/** Reference current limits (A) for copper PVC 70 °C conductors (ABNT NBR 5410, method B1). */
const MAX_BREAKER_BY_SECTION_MM2: ReadonlyArray<readonly [number, number]> = [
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

function maxBreakerForSection(sectionMm2: number): number | undefined {
  for (const [section, maxA] of MAX_BREAKER_BY_SECTION_MM2) {
    if (sectionMm2 <= section) return maxA
  }
  return undefined
}

function circuitFinding(circuitId: string): CheckResult {
  return {
    passed: false,
    offenders: [{ kind: 'circuit', id: circuitId, viewHint: 'eendraad' }],
    mergeBucket: 'installation',
  }
}

function require30mA(context: CheckContext, circuitId: string): CheckResult {
  const residual = circuitUpstreamProtections(context, circuitId)
    .filter((device) => device.type === 'RCD' || device.type === 'RCBO')
  if (residual.some((device) => device.sensitivityMa != null && device.sensitivityMa <= PERSONAL_PROTECTION_MA)) {
    return { passed: true }
  }
  if (residual.some((device) => device.sensitivityMa == null)) {
    return {
      passed: true,
      coverage: {
        status: 'missing-information',
        reason: 'upstream-rcd-sensitivity-not-entered',
        missingFacts: ['upstream RCD/RCBO residual-current sensitivity (mA)'],
      },
    }
  }
  return circuitFinding(circuitId)
}

function brazilLightingMinSection(context: CheckContext): CheckResult {
  const circuit = context.query.getCircuitById(context.scope.id)
  if (!circuit) return { passed: true }
  const hasLight = circuit.endpoints.some((endpoint) => endpoint.type === 'light_point')
  const hasPower = circuit.endpoints.some(
    (endpoint) => endpoint.type === 'socket' || endpoint.type === 'fixed_appliance',
  )
  if (!hasLight || hasPower) return { passed: true }
  const section =
    getCircuitMinSegmentSection(context.query, circuit.id, { domain: 'AC' }).minSection ?? circuit.cable?.sectionMm2
  if (!section || section >= LIGHTING_MIN_SECTION_MM2) return { passed: true }
  return circuitFinding(circuit.id)
}

function brazilPowerMinSection(context: CheckContext): CheckResult {
  const circuit = context.query.getCircuitById(context.scope.id)
  if (!circuit?.endpoints.some((endpoint) => endpoint.type === 'socket' || endpoint.type === 'fixed_appliance')) {
    return { passed: true }
  }
  const section =
    getCircuitMinSegmentSection(context.query, circuit.id, { domain: 'AC' }).minSection ?? circuit.cable?.sectionMm2
  if (!section || section >= POWER_MIN_SECTION_MM2) return { passed: true }
  return circuitFinding(circuit.id)
}

function brazilBreakerVsSection(context: CheckContext): CheckResult {
  const circuit = context.query.getCircuitById(context.scope.id)
  if (!circuit?.endpoints.some((endpoint) => LOAD_TYPES.includes(endpoint.type))) return { passed: true }
  const section =
    getCircuitMinSegmentSection(context.query, circuit.id, { domain: 'AC' }).minSection ?? circuit.cable?.sectionMm2
  if (!section) return { passed: true }
  const limitA = maxBreakerForSection(section)
  if (limitA == null) return { passed: true }
  const ratings = circuitUpstreamProtections(context, circuit.id)
    .filter((device) => isOvercurrentProtectionType(device.type))
    .flatMap((device) => device.ratingA ?? [])
  if (!ratings.length) return { passed: true }
  return Math.min(...ratings) > limitA ? circuitFinding(circuit.id) : { passed: true }
}

function brazilSocketRcd(context: CheckContext): CheckResult {
  const circuit = context.query.getCircuitById(context.scope.id)
  if (!circuit?.endpoints.some((endpoint) => endpoint.type === 'socket')) return { passed: true }
  const ratings = circuitUpstreamProtections(context, circuit.id)
    .filter((device) => isOvercurrentProtectionType(device.type))
    .flatMap((device) => device.ratingA ?? [])
  if (ratings.length && Math.min(...ratings) > SOCKET_RCD_LIMIT_A) return { passed: true }
  return require30mA(context, circuit.id)
}

function brazilSeparateLightingSockets(context: CheckContext): CheckResult {
  const circuit = context.query.getCircuitById(context.scope.id)
  if (!circuit || !isHouseholdInstallation(projectInstallation(context.project))) return { passed: true }
  const hasLight = circuit.endpoints.some((endpoint) => endpoint.type === 'light_point')
  const hasSocket = circuit.endpoints.some((endpoint) => endpoint.type === 'socket')
  return hasLight && hasSocket ? circuitFinding(circuit.id) : { passed: true }
}

function brazilCircuitPe(context: CheckContext): CheckResult {
  const circuit = context.query.getCircuitById(context.scope.id)
  if (!circuit?.endpoints.some((endpoint) => LOAD_TYPES.includes(endpoint.type))) return { passed: true }
  if (!circuit.cable) return { passed: true }
  return circuit.cable.hasPE === false ? circuitFinding(circuit.id) : { passed: true }
}

function hasConnectedLoadCircuits(context: CheckContext): boolean {
  return context.query
    .getCircuits()
    .some((circuit) => circuit.code !== 'PANEL' && circuit.endpoints.length > 0)
}

function brazilBoardEarthing(context: CheckContext): CheckResult {
  const panels = projectPanels(context.project)
  const mainPanel = panels.find((panel) => !isVirtualPanel(panel))
  if (!mainPanel || context.scope.id !== mainPanel.id) return { passed: true }
  if (!hasConnectedLoadCircuits(context)) return { passed: true }
  const stems = collectEarthingStems(panels, projectInstallation(context.project))
  return stems.length > 0
    ? { passed: true }
    : { passed: false, offenders: [{ kind: 'board', id: mainPanel.id, viewHint: 'eendraad' }] }
}

function containsSurgeProtection(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(containsSurgeProtection)
  if (!value || typeof value !== 'object') return false
  const record = value as Record<string, unknown>
  if (record.type === 'SPD' || record.protectionType === 'SPD' || record.symbol === 'spd') return true
  return Object.values(record).some(containsSurgeProtection)
}

function brazilSurgeProtection(context: CheckContext): CheckResult {
  const panels = projectPanels(context.project)
  const mainPanel = panels.find((panel) => !isVirtualPanel(panel))
  if (!mainPanel || context.scope.id !== mainPanel.id) return { passed: true }
  if (!hasConnectedLoadCircuits(context)) return { passed: true }
  const places = [panels, projectInstallation(context.project), selectProjectSupplyAssemblies(context.project)]
  return containsSurgeProtection(places)
    ? { passed: true }
    : { passed: false, offenders: [{ kind: 'board', id: mainPanel.id, viewHint: 'eendraad' }] }
}

function brazilEvDedicatedCircuit(context: CheckContext): CheckResult {
  const circuit = context.query.getCircuitById(context.scope.id)
  if (!circuit?.endpoints.some((endpoint) => endpoint.symbol === 'ev')) return { passed: true }
  const loads = circuit.endpoints.filter((endpoint) => LOAD_TYPES.includes(endpoint.type) || endpoint.symbol === 'ev')
  return loads.length > 1 ? circuitFinding(circuit.id) : { passed: true }
}

function brazilEvResidualProtection(context: CheckContext): CheckResult {
  const circuit = context.query.getCircuitById(context.scope.id)
  const chargers = circuit?.endpoints.filter((endpoint) => endpoint.symbol === 'ev') ?? []
  if (!circuit || !chargers.length) return { passed: true }
  const residual = circuitUpstreamProtections(context, circuit.id).filter(
    (device) =>
      (device.type === 'RCD' || device.type === 'RCBO') &&
      (device.sensitivityMa ?? Number.POSITIVE_INFINITY) <= PERSONAL_PROTECTION_MA &&
      device.residualCurrentType !== 'AC',
  )
  const dcCovered =
    residual.some((device) => device.residualCurrentType === 'B') ||
    chargers.every((endpoint) => endpoint.evChargerProps?.integratedDcResidualProtection === true)
  return residual.length && dcCovered ? { passed: true } : circuitFinding(circuit.id)
}

registerPrimitive('brazilLightingMinSection', brazilLightingMinSection)
registerPrimitive('brazilPowerMinSection', brazilPowerMinSection)
registerPrimitive('brazilBreakerVsSection', brazilBreakerVsSection)
registerPrimitive('brazilSocketRcd', brazilSocketRcd)
registerPrimitive('brazilSeparateLightingSockets', brazilSeparateLightingSockets)
registerPrimitive('brazilCircuitPe', brazilCircuitPe)
registerPrimitive('brazilBoardEarthing', brazilBoardEarthing)
registerPrimitive('brazilSurgeProtection', brazilSurgeProtection)
registerPrimitive('brazilEvDedicatedCircuit', brazilEvDedicatedCircuit)
registerPrimitive('brazilEvResidualProtection', brazilEvResidualProtection)
