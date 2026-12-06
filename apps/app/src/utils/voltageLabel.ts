/**
 * Format project nominal voltage as a short summary label for the supply symbol.
 * Examples: 2×230V, 3×230V, 3N400V, 1N400V
 */

import { normalizeNominalVoltageSystem } from '@/constants/nominalVoltage'
import type { Installation } from '@/types/schema'

export function getVoltageSummaryLabel(nominalVoltage: Installation['nominalVoltage']): string {
  const system = normalizeNominalVoltageSystem(nominalVoltage.system)
  const uLn = Math.round(nominalVoltage.uLineToNeutral)
  const uLl = Math.round(nominalVoltage.uLineToLine)

  switch (system) {
    case '1~':
      return `1×${uLl || 230}V`
    case '2~':
      return uLn > 0 && uLl > 0 && uLn !== uLl ? `2~ ${uLn}/${uLl}V` : `2×${uLl || 230}V`
    case '1N~':
      if (uLn === 230 && uLl === 400) return '1N400V'
      return uLn > 0 ? `1N~ ${uLn}V` : `1N${uLl || 400}V`
    case '3~':
      return `3×${uLl || 230}V`
    case '3N~':
      if (uLn === 230 && uLl === 400) return '3N400V'
      return uLn > 0 && uLl > 0 ? `3N~ ${uLn}/${uLl}V` : `3N${uLl || 400}V`
    case 'DC':
      return 'DC'
    default:
      return `${uLl}V`
  }
}
