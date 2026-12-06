import { BrowserRouter as Router, Route, Routes } from 'react-router-dom'
import { lazy, Suspense } from 'react'
import './i18n'
import Home from '@/editions/community/CommunityHome'
import ProjectPage from '@/editions/community/CommunityProjectPage'
import DemoProjectPage from '@/editions/community/CommunityDemoProjectPage'
import { Dialog } from '@/components/common'
import { DeployRefreshBanner } from '@/components/deploy/DeployRefreshBanner'
import { OfflineConnectivityNotice } from '@/components/connectivity/OfflineConnectivityNotice'
import {
  LanguageRouteShell,
  UnprefixedLanguageRedirect,
} from '@/components/routing/LanguageRouteShell'
import { useBaseAppEffects } from '@/hooks/useBaseAppEffects'
import { useCommunitySymbolFavoritesSync } from '@/editions/community/communitySymbolFavorites'
import { useCommunityEditorPreferencesSync } from '@/editions/community/communityEditorPreferences'
import { useCommunityCustomSymbolsSync } from '@/editions/community/communityCustomSymbols'

const SymbolEditorModal = lazy(() => import('@/components/symbolEditor/SymbolEditorModal'))

const OneWireForkDevPage = import.meta.env.DEV
  ? lazy(() => import('./pages/dev/OneWireForkDevPage'))
  : null

export default function CommunityApp() {
  useBaseAppEffects()
  useCommunitySymbolFavoritesSync()
  useCommunityEditorPreferencesSync()
  useCommunityCustomSymbolsSync()
  const basename = import.meta.env.BASE_URL ?? '/'

  return (
    <Router basename={basename}>
      <OfflineConnectivityNotice />
      <DeployRefreshBanner />
      <Routes>
        <Route path="/:lang" element={<LanguageRouteShell />}>
          <Route index element={<Home />} />
          <Route path="demo" element={<DemoProjectPage />} />
          <Route path="project/:id" element={<ProjectPage />} />
          {OneWireForkDevPage ? (
            <Route path="dev/onewire-forks" element={<Suspense fallback={null}><OneWireForkDevPage /></Suspense>} />
          ) : null}
        </Route>
        <Route path="*" element={<UnprefixedLanguageRedirect />} />
      </Routes>
      <Dialog />
      <Suspense fallback={null}>
        <SymbolEditorModal />
      </Suspense>
    </Router>
  )
}
