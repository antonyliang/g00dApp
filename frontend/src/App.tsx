import { lazy, Suspense, useEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AppErrorBoundary } from './components/layout/AppErrorBoundary'
import { AppLayout } from './components/layout/AppLayout'
import { Loading } from './components/shared/Loading'
import { StoreProvider } from './hooks/useStore'
import { applyFont, applyTheme, getSavedFont, getSavedTheme } from './lib/theme'

const BenchmarksPage = lazy(() => import('./pages/Benchmarks').then(m => ({ default: m.BenchmarksPage })))
const ScenariosPage = lazy(() => import('./pages/Scenarios').then(m => ({ default: m.ScenariosPage })))
const SessionsPage = lazy(() => import('./pages/Sessions').then(m => ({ default: m.SessionsPage })))
const SettingsPage = lazy(() => import('./pages/Settings').then(m => ({ default: m.SettingsPage })))
const StatsPage = lazy(() => import('./pages/Stats').then(m => ({ default: m.StatsPage })))
const TrainerPage = lazy(() => import('./pages/Trainer').then(m => ({ default: m.TrainerPage })))

export default function App() {
  const location = useLocation()
  // Simple theme bootstrap: read localStorage and set class on <html>.
  useEffect(() => {
    applyTheme(getSavedTheme())
    applyFont(getSavedFont())
  }, [])

  return (
    <StoreProvider>
      <AppErrorBoundary>
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route path="/" element={<AppLayout />}>
              <Route index element={<Navigate to={location.search ? "/sessions" + location.search : "/trainer"} replace />} />
              <Route path="sessions" element={<SessionsPage />} />
              <Route path="scenarios" element={<ScenariosPage />} />
              <Route path="benchmarks" element={<BenchmarksPage />} />
              <Route path="trainer" element={<TrainerPage />} />
              <Route path="stats" element={<StatsPage />} />
              <Route path="settings" element={<SettingsPage />} />
            </Route>
          </Routes>
        </Suspense>
      </AppErrorBoundary>
    </StoreProvider>
  )
}
