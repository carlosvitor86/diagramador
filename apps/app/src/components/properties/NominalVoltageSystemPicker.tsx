import { useTranslation } from 'react-i18next'
import type { Installation } from '@/types/schema'
import { getVoltageSummaryLabel } from '@/utils/voltageLabel'
import {
  findVoltagePreset,
  getVoltagePresetsForCountry,
  normalizeNominalVoltageSystem,
  voltageLocaleKey,
  type NominalVoltageSystem,
  type SupplyVoltageSystem,
} from '@/constants/nominalVoltage'

const pickerButtonClass = (selected: boolean) =>
  `flex min-w-0 w-full flex-col items-center text-center px-2 py-1.5 rounded-md border-2 transition-colors ${
    selected
      ? 'border-sky-500 bg-sky-50 dark:bg-sky-900/20 text-sky-700 dark:text-sky-300 font-medium'
      : 'border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:border-sky-300 font-medium'
  }`

const codeClass = 'h-6 flex w-full items-center justify-center text-base font-bold leading-none'
const labelClass =
  'mt-0.5 w-full max-w-full text-[9px] font-normal leading-none text-center whitespace-nowrap'

type NominalVoltageSystemPickerProps = {
  value: NominalVoltageSystem
  nominalVoltage?: Pick<Installation['nominalVoltage'], 'system' | 'uLineToNeutral' | 'uLineToLine'>
  country?: string | null
  onChange?: (system: SupplyVoltageSystem) => void
  onSelectVoltage?: (next: Installation['nominalVoltage']) => void
  readOnly?: boolean
}

export function NominalVoltageSystemPicker({
  value,
  nominalVoltage,
  country,
  onChange,
  onSelectVoltage,
  readOnly = false,
}: NominalVoltageSystemPickerProps) {
  const { t } = useTranslation()
  const normalized = normalizeNominalVoltageSystem(nominalVoltage?.system ?? value)
  const presets = getVoltagePresetsForCountry(country)
  const matchedPreset = nominalVoltage ? findVoltagePreset(country, nominalVoltage) : undefined

  if (readOnly) {
    const readonlyLabel = matchedPreset
      ? t(matchedPreset.labelKey, matchedPreset.fallbackLabel)
      : nominalVoltage
        ? getVoltageSummaryLabel(nominalVoltage)
        : t(voltageLocaleKey(normalized))
    return (
      <button
        type="button"
        disabled
        className={`${pickerButtonClass(true)} cursor-default opacity-100`}
      >
        <div className={codeClass}>{matchedPreset?.code ?? normalized}</div>
        <div className={labelClass}>{readonlyLabel}</div>
      </button>
    )
  }

  return (
    <div className={presets.length > 4 ? 'grid grid-cols-2 gap-2 sm:grid-cols-3' : 'grid grid-cols-2 gap-2 sm:grid-cols-4'}>
      {presets.map((preset) => {
        const selected = nominalVoltage
          ? preset.system === normalized &&
            preset.uLineToNeutral === nominalVoltage.uLineToNeutral &&
            preset.uLineToLine === nominalVoltage.uLineToLine
          : preset.system === normalized
        return (
          <button
            key={preset.id}
            type="button"
            onClick={() => {
              onSelectVoltage?.({
                system: preset.system,
                uLineToNeutral: preset.uLineToNeutral,
                uLineToLine: preset.uLineToLine,
              })
              onChange?.(preset.system)
            }}
            className={pickerButtonClass(selected)}
          >
            <div className={codeClass}>{preset.code}</div>
            <div className={labelClass}>{t(preset.labelKey, preset.fallbackLabel)}</div>
          </button>
        )
      })}
    </div>
  )
}
