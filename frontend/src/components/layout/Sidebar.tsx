import { G00DAPP_SYMBOL } from '../../assets'
import product from '../../../../product.json'
import { ChartColumn, Crosshair, History, Settings, Target, Trophy } from 'lucide-react'
import { NavLink } from 'react-router-dom'

const sections = [
  { label: 'Practice', links: [
    { path: '/trainer', icon: Target, title: 'Train' },
    { path: '/benchmarks', icon: Trophy, title: 'Benchmarks' },
  ] },
  { label: 'Review', links: [
    { path: '/sessions', icon: History, title: 'Sessions' },
    { path: '/scenarios', icon: Crosshair, title: 'Scenarios' },
    { path: '/stats', icon: ChartColumn, title: 'Statistics' },
  ] },
]

export function Sidebar() {
  return <nav className="flex flex-col gap-7 shrink-0 bg-surface-2 border-r border-primary p-2 lg:w-44 overflow-y-auto">
    <div className="flex items-center gap-2 pt-2 lg:px-2 font-semibold">
      <img width={32} height={32} src={G00DAPP_SYMBOL} alt="" />
      <span className="hidden lg:block">{product.name}</span>
    </div>
    {sections.map(section => <section key={section.label} aria-label={section.label} className="space-y-1">
      <div className="hidden lg:block px-3 pb-2 text-xs font-medium text-secondary uppercase tracking-widest">{section.label}</div>
      {section.links.map(({ path, title, icon: Icon }) =>
        <NavLink key={path} to={path} title={title} aria-label={title}
          className={({ isActive }) => 'flex gap-3 items-center rounded-md p-2 lg:px-3 text-sm ' +
            (isActive ? 'bg-surface-3 text-accent font-semibold' : 'text-secondary hover:bg-surface-3 hover:text-primary')}>
          <Icon size={17} /><span className="hidden lg:block">{title}</span>
        </NavLink>)}
    </section>)}
    <NavLink to="/settings" aria-label="Settings" title="Settings"
      className="mt-auto flex items-center gap-2 p-2 text-sm text-secondary hover:text-primary">
      <Settings size={17} /><span className="hidden lg:block">Settings</span>
      <small className="hidden lg:block ml-auto">v{product.version}</small>
    </NavLink>
  </nav>
}
