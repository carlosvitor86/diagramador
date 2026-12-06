import { loadRulePack } from '../core/rulepack-loader'
import type { RulePack } from '../core/types'
import { beAreiBook1_2025 } from './be/be.areibook1.2025'
import { brNbr5410Basic } from './br/br.nbr5410.basic'
import { deVdeBasic } from './de/de.vde0100.basic'

/** Every rule pack the editor, its worker and headless validation run. */
export function validationRulePacks(): RulePack[] {
  return [loadRulePack(beAreiBook1_2025), loadRulePack(deVdeBasic), loadRulePack(brNbr5410Basic)]
}
