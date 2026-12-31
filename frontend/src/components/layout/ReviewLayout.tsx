import { NavLink, Outlet } from 'react-router-dom'

const sections = [
  { label: 'Sessions', path: '/sessions' },
  { label: 'Scenarios', path: '/scenarios' },
  { label: 'Aim Rating', path: '/aim-rating' },
  { label: 'Training Insights', path: '/training-insights' },
  { label: 'Statistics', path: '/stats' },
]

export function ReviewLayout() {
  return (
    <div className="flex h-full flex-col gap-3 px-4 pb-4">
      <header className="flex shrink-0 items-center gap-5 lg:gap-8 border-b border-primary">
        <h1 className="text-2xl font-semibold tracking-tight lg:text-3xl">Review</h1>
        <nav aria-label="Review" className="flex gap-4 overflow-x-auto whitespace-nowrap lg:gap-6 text-sm font-semibold">
          {sections.map(({ path, label }) => (
            <NavLink key={path} to={path}
              className="border-b-[3px] border-transparent py-4 text-secondary hover:text-primary aria-[current=page]:border-[var(--shell-accent)] aria-[current=page]:text-primary">
              {label}
            </NavLink>
          ))}
        </nav>
      </header>
      <div className="min-h-0 flex-1"><Outlet /></div>
    </div>
  )
}
