import { useEffect } from 'react'
import { normalizeCustomSymbolsPayload } from '@/lib/customSymbols/registry'
import type { CustomSymbolsPayload } from '@/lib/customSymbols/types'
import { logger } from '@/lib/logger'
import { useCustomSymbolsStore } from '@/stores/customSymbolsStore'
import { getServerSetting, isServerStorageEnabled, putServerSetting } from './communityServerStorage'

const CUSTOM_SYMBOLS_SETTING_KEY = 'customSymbols'
const SAVE_DEBOUNCE_MS = 400

function hasAnyEntries(payload: CustomSymbolsPayload): boolean {
  return payload.customSymbols.length > 0 || Object.keys(payload.overrides).length > 0
}

function mergePayloads(
  server: CustomSymbolsPayload,
  local: CustomSymbolsPayload,
): CustomSymbolsPayload {
  const customMap = new Map(local.customSymbols.map((item) => [item.id, item]))
  for (const item of server.customSymbols) {
    const existing = customMap.get(item.id)
    if (!existing || item.updatedAt >= existing.updatedAt) {
      customMap.set(item.id, item)
    }
  }

  const overrides = { ...local.overrides }
  for (const [key, item] of Object.entries(server.overrides)) {
    const existing = overrides[key]
    if (!existing || item.updatedAt >= existing.updatedAt) {
      overrides[key] = item
    }
  }

  return {
    version: 1,
    customSymbols: Array.from(customMap.values()),
    overrides,
  }
}

/** With server storage (`/data`), custom symbols and overrides sync via `/api/storage/settings/customSymbols`. */
export function useCommunityCustomSymbolsSync(): void {
  useEffect(() => {
    let cancelled = false
    let unsubscribe: (() => void) | null = null
    let saveTimer: ReturnType<typeof setTimeout> | null = null
    let lastSavedJson = ''

    void isServerStorageEnabled().then(async (enabled) => {
      if (!enabled || cancelled) return

      try {
        const rawServer = await getServerSetting<unknown>(CUSTOM_SYMBOLS_SETTING_KEY)
        if (cancelled) return

        const serverPayload = normalizeCustomSymbolsPayload(rawServer)
        const localPayload = useCustomSymbolsStore.getState().exportLibraryPayload()
        const serverHasData = hasAnyEntries(serverPayload)
        const localHasData = hasAnyEntries(localPayload)

        if (serverHasData) {
          const merged = localHasData ? mergePayloads(serverPayload, localPayload) : serverPayload
          const mergedJson = JSON.stringify(merged)
          lastSavedJson = JSON.stringify(serverPayload)
          if (mergedJson !== JSON.stringify(localPayload)) {
            useCustomSymbolsStore.getState().replaceAllFromSync(merged)
          }
          if (mergedJson !== lastSavedJson) {
            await putServerSetting(CUSTOM_SYMBOLS_SETTING_KEY, merged)
            lastSavedJson = mergedJson
          }
        } else if (localHasData) {
          lastSavedJson = JSON.stringify(localPayload)
          await putServerSetting(CUSTOM_SYMBOLS_SETTING_KEY, localPayload)
        } else {
          lastSavedJson = JSON.stringify(serverPayload)
        }
      } catch (error) {
        logger.warn('[communityCustomSymbols] initial sync failed:', error)
      }

      if (cancelled) return

      unsubscribe = useCustomSymbolsStore.subscribe(() => {
        const payload = useCustomSymbolsStore.getState().exportLibraryPayload()
        const serialized = JSON.stringify(payload)
        if (serialized === lastSavedJson) return

        if (saveTimer) clearTimeout(saveTimer)
        saveTimer = setTimeout(() => {
          void putServerSetting(CUSTOM_SYMBOLS_SETTING_KEY, payload)
            .then(() => {
              lastSavedJson = serialized
            })
            .catch((error) => {
              logger.warn('[communityCustomSymbols] save failed:', error)
            })
        }, SAVE_DEBOUNCE_MS)
      })
    })

    return () => {
      cancelled = true
      if (saveTimer) clearTimeout(saveTimer)
      unsubscribe?.()
    }
  }, [])
}
