import { Outlet } from 'react-router-dom'
import { useAppInitialization } from '../../hooks/useAppInitialization'
import { Sidebar } from './Sidebar'

export function AppLayout() {
  useAppInitialization()

  return (
    <div className="flex h-screen bg-surface text-primary">
      <Sidebar />
      <div className="flex-1 min-w-0 min-h-0 overflow-hidden">
        <Outlet />
      </div>
    </div>
  )
}
