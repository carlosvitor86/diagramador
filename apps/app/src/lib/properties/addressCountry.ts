import { z } from 'zod'

export const SELECTABLE_INSTALLATION_COUNTRIES = ['BE', 'FR', 'NL', 'DE', 'BR'] as const
export type SelectableInstallationCountry = (typeof SELECTABLE_INSTALLATION_COUNTRIES)[number]

/** Keep free-text foreign addresses intact while canonicalizing supported names and codes. */
export function normalizeAddressCountry(country: string): string {
  const trimmed = country.trim()
  const name = trimmed.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  if (['belgium', 'belgie', 'belgique', 'belgien', 'belgia'].includes(name)) return 'BE'
  if (['germany', 'deutschland', 'duitsland', 'allemagne', 'niemcy', 'germania'].includes(name)) return 'DE'
  if (['brazil', 'brasil', 'bresil', 'brazilie', 'brasilien', 'brazylia', 'brazilia'].includes(name)) return 'BR'
  return /^[a-z]{2}$/i.test(trimmed) ? trimmed.toUpperCase() : trimmed
}

export const addressCountrySchema = z.string()
  .describe('Country code, for example BE for Belgium. Belgian and German names in the supported editor languages are normalized to BE and DE; other country names are preserved and may have no validation rules.')
  .transform(normalizeAddressCountry)
