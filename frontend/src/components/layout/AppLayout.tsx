import { Suspense, useEffect } from 'react'
import { Link, NavLink, Outlet, useLocation, useMatch } from 'react-router-dom'
import { Settings } from 'lucide-react'
import product from '../../../../product.json'
import { useAppInitialization } from '../../hooks/useAppInitialization'
import { useUIState } from '../../hooks/useUIState'
import { useThresholdTracker } from '../../hooks/useThresholdTracker'
import { TrainingProgressContext, useTrainingProgress } from '../../hooks/useTrainingProgress'
import { useTrainingWindow } from '../../hooks/useTrainingWindow'
import { Loading } from '../shared/Loading'
import { TrainingDock } from './TrainingDock'
import './workspace.css'

function Header() {
  const { pathname } = useLocation()
  const [lastReview, setLastReview] = useUIState('review:lastTab', '/sessions')
  const review = ['/sessions', '/scenarios', '/stats'].includes(pathname)
  useEffect(() => {
    if (review) setLastReview(pathname)
  }, [pathname, review, setLastReview])

  return (
    <header className="workspace-bar workspace-header">
      <Link to="/trainer" aria-label={product.name} className="flex items-center gap-2 text-xl font-bold tracking-tight">
        <span className="workspace-mark" aria-hidden="true" />
        <span className="hidden sm:block">{product.name}</span>
      </Link>
      <nav aria-label="Main" className="flex h-full gap-4 sm:gap-7 ml-2 lg:ml-8">
        <NavLink to="/trainer">Train</NavLink>
        <NavLink to="/benchmarks">Benchmarks</NavLink>
        <Link to={review ? pathname : lastReview} aria-current={review ? 'page' : undefined}>Review</Link>
      </nav>
      <NavLink to="/settings" aria-label="Settings" title="Settings" className="workspace-settings ml-auto flex items-center gap-3">
        <span className="hidden sm:block text-xs tabular-nums">v{product.version}</span>
        <Settings size={19} />
      </NavLink>
    </header>
  )
}

export function AppLayout() {
  useAppInitialization()
  const { tracked, clearedAt, latchAchieved } = useThresholdTracker()
  const { progressWindow, period } = useTrainingWindow(clearedAt)
  const live = useTrainingProgress(tracked, progressWindow)
  const onTrain = useMatch('/trainer') != null

  // Bank qualifying runs even while the player is looking at another page.
  useEffect(() => {
    if (onTrain) return
    if (live.progresses.some(p => p.goals.some(g => g.complete && g.achievedAt == null))) {
      latchAchieved(new Map(live.progresses.map(p => [p.name, p])), Date.now())
    }
  }, [live, latchAchieved, onTrain])

  return (
    <TrainingProgressContext.Provider value={live}>
      <div className="flex flex-col h-screen bg-surface text-primary">
        <Header />
        <div className="flex-1 min-w-0 min-h-0 overflow-hidden">
          <Suspense fallback={<Loading />}><Outlet /></Suspense>
        </div>
        {onTrain && tracked.length > 0 && <TrainingDock progresses={live.progresses} period={period} />}
      </div>
    </TrainingProgressContext.Provider>
  )
}
