import { normalizeSupportedLanguage, type SupportedLanguage } from '@/utils/languageRouting'
import { getCustomSymbolDefinition, getNativeSymbolOverride } from '@/lib/customSymbols/registry'
import { isCustomSymbolId } from '@/lib/customSymbols/types'
import { symbolTooltipsDE } from '@/locales/symbolTooltips.de'
import { symbolTooltipsPL } from '@/locales/symbolTooltips.pl'
import { symbolTooltipsRo } from '@/locales/symbolTooltips.ro'
import { symbolTooltipsEn } from '@/locales/symbolTooltips.en'
import { symbolTooltipsFrBE } from '@/locales/symbolTooltips.fr-BE'
import { symbolTooltipsNlBE, type SymbolTooltipId } from '@/locales/symbolTooltips.nl-BE'
import { symbolTooltipsPtBR } from '@/locales/symbolTooltips.pt-BR'

type SymbolTooltipCatalog = Record<SymbolTooltipId, string>

const symbolTooltipsByLanguage: Record<SupportedLanguage, SymbolTooltipCatalog> = {
  'nl-BE': symbolTooltipsNlBE,
  'fr-BE': symbolTooltipsFrBE,
  en: symbolTooltipsEn,
  de: symbolTooltipsDE, pl: symbolTooltipsPL, ro: symbolTooltipsRo,
  'pt-BR': symbolTooltipsPtBR,
}

function resolveTooltipCatalog(language: string | undefined): SymbolTooltipCatalog | undefined {
  const lang = normalizeSupportedLanguage(language ?? 'nl-BE')
  return lang ? symbolTooltipsByLanguage[lang] : undefined
}

/** Library hover description for a symbol. */
export function getSymbolLibraryTooltip(
  symbolId: string,
  language: string | undefined,
): string | undefined {
  if (isCustomSymbolId(symbolId)) {
    return getCustomSymbolDefinition(symbolId)?.tooltip
  }
  const overrideTooltip = getNativeSymbolOverride(symbolId)?.tooltip
  if (overrideTooltip) return overrideTooltip
  const catalog = resolveTooltipCatalog(language)
  if (!catalog) return undefined
  return catalog[symbolId as keyof SymbolTooltipCatalog]
}
