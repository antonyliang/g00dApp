import { X } from 'lucide-react'
import { useState } from 'react'
import { LaunchScenario } from '../../wailsjs/go/main/App'

export function useScenarioLaunch() {
  const [launching, setLaunching] = useState<string | null>(null)
  const [error, setError] = useState('')

  async function play(name: string) {
    setLaunching(name)
    setError('')
    try { await LaunchScenario(name) }
    catch (reason) { setError(`Could not open ${name} in KovaaK’s. ${String(reason)}`) }
    finally { setLaunching(null) }
  }

  const dismissError = () => setError('')
  const launchError = error && (
    <div role="alert" className="flex items-center gap-2 text-sm text-danger mt-2">
      {error}
      <button type="button" aria-label="Dismiss launch error" onClick={dismissError}><X size={16} /></button>
    </div>
  )

  return { launching, play, launchError, dismissError }
}
