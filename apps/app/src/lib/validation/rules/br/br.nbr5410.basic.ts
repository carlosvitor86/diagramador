import type { RuleDef, RulePack, ScopeType, Severity } from '../../core/types'

const definitions: Array<[string, string, ScopeType, Severity, string, string]> = [
  ['lighting-min-section', 'brazilLightingMinSection', 'circuit', 'error', 'ABNT NBR 5410', 'NBR 5410, 6.2.6.1.1'],
  ['power-min-section', 'brazilPowerMinSection', 'circuit', 'error', 'ABNT NBR 5410', 'NBR 5410, 6.2.6.1.1'],
  ['breaker-vs-section', 'brazilBreakerVsSection', 'circuit', 'warning', 'ABNT NBR 5410', 'NBR 5410, 5.3.4 / 6.2.5'],
  ['socket-rcd', 'brazilSocketRcd', 'circuit', 'warning', 'ABNT NBR 5410', 'NBR 5410, 5.1.3.2.2'],
  ['separate-lighting-sockets', 'brazilSeparateLightingSockets', 'circuit', 'warning', 'ABNT NBR 5410', 'NBR 5410, 9.5.3.2'],
  ['circuit-pe', 'brazilCircuitPe', 'circuit', 'error', 'ABNT NBR 5410', 'NBR 5410, 5.1.2.2.3.6'],
  ['board-earthing', 'brazilBoardEarthing', 'board', 'warning', 'ABNT NBR 5410', 'NBR 5410, 6.4.1'],
  ['surge-protection', 'brazilSurgeProtection', 'board', 'warning', 'ABNT NBR 5410', 'NBR 5410, 5.4.2.1'],
  ['ev-dedicated-circuit', 'brazilEvDedicatedCircuit', 'circuit', 'warning', 'ABNT NBR 5410 / NBR 17019', 'NBR 5410, 9.5.3.1 / NBR 17019'],
  ['ev-residual-protection', 'brazilEvResidualProtection', 'circuit', 'warning', 'ABNT NBR 5410 / NBR 17019', 'NBR 5410 / NBR 17019'],
  ['pv-module-earthing', 'brazilPvModuleEarthing', 'board', 'error', 'ABNT NBR 16690', 'NBR 16690, 5.4'],
  ['pv-dc-isolator', 'brazilPvDcIsolator', 'board', 'error', 'ABNT NBR 16690', 'NBR 16690, 7.3.6'],
  ['pv-dc-spd', 'brazilPvDcSpd', 'board', 'warning', 'ABNT NBR 16690', 'NBR 16690, 7.3.8'],
  ['pv-string-overcurrent', 'brazilPvStringOvercurrent', 'board', 'error', 'ABNT NBR 16690', 'NBR 16690, 7.3.3'],
  ['pv-dc-voltage-rating', 'brazilPvDcVoltageRating', 'board', 'error', 'ABNT NBR 16690', 'NBR 16690, 5.2'],
  ['pv-dc-cable-min-section', 'brazilPvDcCableMinSection', 'board', 'warning', 'ABNT NBR 16690 / NBR 16612', 'NBR 16690 / NBR 16612'],
  ['pv-inverter-earthing', 'brazilPvInverterEarthing', 'board', 'error', 'ABNT NBR 16690 / NBR 5410', 'NBR 16690, 5.4 / NBR 5410'],
  ['pv-inverter-dedicated-ac', 'brazilPvInverterDedicatedAc', 'circuit', 'warning', 'ABNT NBR 5410 / NBR 16690', 'NBR 5410, 5.3.4 / 9.5.3.1'],
  ['pv-ac-spd', 'brazilPvAcSpd', 'board', 'warning', 'ABNT NBR 5410', 'NBR 5410, 5.4.2.1'],
  ['pv-equatorial-entry-compliance', 'brazilPvEquatorialEntryCompliance', 'board', 'warning', 'Equatorial NT — Tabelas 1 e 2', 'Equatorial 127/220V e 220/380V'],
]

const rules: RuleDef[] = definitions.map(([id, check, scope, severity, standard, section]) => ({
  id: `br.nbr5410.basic.${id}`,
  title: id,
  severity,
  appliesTo: [scope],
  checks: [{ name: check }],
  message: `validation.rules.br.nbr5410.basic.${id}.message`,
  details: `validation.rules.br.nbr5410.basic.${id}.details`,
  remediation: `validation.rules.br.nbr5410.basic.${id}.remediation`,
  citations: [{ code: 'NBR5410', title: standard, section }],
  tags: ['brazil', 'nbr5410', 'basic'],
}))

/** Practical ABNT NBR 5410 checks for Brazilian installations. */
export const brNbr5410Basic: RulePack = {
  id: 'br.nbr5410.basic',
  jurisdiction: 'BR',
  version: '1',
  effectiveFrom: 1900,
  metadata: {
    name: 'Brazil, ABNT NBR 5410 checks',
    description: 'Minimum conductor sections, breaker coordination, 30 mA RCD, SPD, earthing, and EV charging',
    author: 'Condui',
    source: 'ABNT NBR 5410',
  },
  rules,
}
