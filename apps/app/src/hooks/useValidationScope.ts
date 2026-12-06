import { useTranslation } from 'react-i18next'
import { useInstallationCountry } from '@/hooks/useInstallationCountry'
import { getValidationJurisdiction, hasValidationRules } from '@/lib/validation/core/jurisdiction'
import { useProjectStore } from '@/stores/projectStore'

/** How the validation panel presents itself for the project's installation country. */
export function useValidationScope(): {
  title: string
  unavailable: boolean
  basicOnly: boolean
  basicNotice?: string
} {
  const { t } = useTranslation()
  const hasProject = useProjectStore((state) => state.currentProject != null)
  const country = useInstallationCountry()
  const jurisdiction = getValidationJurisdiction(country)
  const isGermany = hasProject && jurisdiction === 'DE'
  const isBrazil = hasProject && jurisdiction === 'BR'
  const basicOnly = isGermany || isBrazil

  const title = isBrazil
    ? t('validation.titleBrazil', { defaultValue: 'Validação NBR 5410' })
    : isGermany
      ? t('validation.titleGermany')
      : t('validation.title', { defaultValue: 'Validation Results' })

  const basicNotice = isBrazil
    ? t('validation.basicChecksOnlyBrazil')
    : isGermany
      ? t('validation.basicChecksOnly')
      : undefined

  return {
    title,
    unavailable: hasProject && !hasValidationRules(country),
    basicOnly,
    basicNotice,
  }
}
