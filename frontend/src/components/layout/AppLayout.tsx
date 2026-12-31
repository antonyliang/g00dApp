import { Suspense, useEffect } from 'react'
import { Link, Navigate, NavLink, Outlet, useLocation, useMatch } from 'react-router-dom'
import { Settings } from 'lucide-react'
import product from '../../../../product.json'
import { useAppInitialization } from '../../hooks/useAppInitialization'
import { useStore } from '../../hooks/useStore'
import { useUIState } from '../../hooks/useUIState'
import { useThresholdTracker } from '../../hooks/useThresholdTracker'
import { TrainingProgressContext, useTrainingProgress } from '../../hooks/useTrainingProgress'
import { useTrainingWindow } from '../../hooks/useTrainingWindow'
import { Loading } from '../shared/Loading'
import './workspace.css'

function Header({ locked }: { locked: boolean }) {
  const { pathname } = useLocation()
  const [lastReview, setLastReview] = useUIState('review:lastTab', '/sessions')
  const review = ['/sessions', '/scenarios', '/aim-rating', '/training-insights', '/stats'].includes(pathname)
  useEffect(() => {
    if (!locked && review) setLastReview(pathname)
  }, [locked, pathname, review, setLastReview])

  return (
    <header className="workspace-bar workspace-header">
      {locked ? <span className="text-xl font-bold">{product.name}</span> : <>
        <Link to="/trainer" aria-label={product.name} className="flex items-center gap-2 text-xl font-bold tracking-tight">
          <span className="workspace-mark" aria-hidden="true" />
          <span className="hidden sm:block">{product.name}</span>
        </Link>
        <nav aria-label="Main" className="flex h-full gap-4 sm:gap-7 ml-2 lg:ml-8">
          <NavLink to="/trainer">Train</NavLink>
          <NavLink to="/benchmarks">Benchmarks</NavLink>
          <Link to={review ? pathname : lastReview} aria-current={review ? 'page' : undefined}>Review</Link>
        </nav>
      </>}
      <NavLink to="/settings" aria-label="Settings" title="Settings" className="workspace-settings ml-auto flex items-center gap-3">
        <span className="hidden sm:block text-xs tabular-nums">v{product.version}</span>
        <Settings size={19} />
      </NavLink>
    </header>
  )
}

export function AppLayout() {
  useAppInitialization()
  const ready = useStore(s => s.steamIdReady)
  const onSettings = useMatch('/settings') != null
  const { tracked, clearedAt, latchAchieved } = useThresholdTracker()
  const { progressWindow } = useTrainingWindow(clearedAt)
  const live = useTrainingProgress(ready ? tracked : [], progressWindow)
  const onTrain = useMatch('/trainer') != null

  // Bank qualifying runs even while the player is looking at another page.
  useEffect(() => {
    if (!ready || onTrain) return
    if (live.progresses.some(p => p.goals.some(g => g.complete && g.achievedAt == null))) {
      latchAchieved(new Map(live.progresses.map(p => [p.name, p])), Date.now())
    }
  }, [live, latchAchieved, onTrain, ready])

  if (ready === null) return <Loading />
  if (!ready && !onSettings) return <Navigate to="/settings" replace />

  return (
    <TrainingProgressContext.Provider value={live}>
      <div className="flex flex-col h-screen bg-surface text-primary">
        <Header locked={!ready} />
        <div className="flex-1 min-w-0 min-h-0 overflow-hidden">
          <Suspense fallback={<Loading />}><Outlet /></Suspense>
        </div>
      </div>
    </TrainingProgressContext.Provider>
  )
}
