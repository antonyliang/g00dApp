import { ArrowUpCircle, Download, ExternalLink, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import product from '../../../../../product.json'
import { BrowserOpenURL } from '../../../../wailsjs/runtime'
import { Button } from '../../../components/shared/Button'
import { checkForUpdate, installUpdate } from '../../../lib/internal'
import type { updater } from '../../../../wailsjs/go/models'

type UpdateState =
  | { phase: 'idle' | 'checking' | 'current' | 'installing' }
  | { phase: 'available'; release: updater.Release }
  | { phase: 'error'; message: string }

type Props = { unsaved: boolean; saving: boolean }

export function SettingsUpdates({ unsaved, saving }: Props) {
  const [state, setState] = useState<UpdateState>({ phase: 'idle' })
  const checking = state.phase === 'checking'
  const installing = state.phase === 'installing'

  const check = async () => {
    setState({ phase: 'checking' })
    try {
      const release = await checkForUpdate()
      setState(release.available ? { phase: 'available', release } : { phase: 'current' })
    } catch (e) {
      setState({ phase: 'error', message: 'Couldn’t check for updates. ' + String(e) })
    }
  }

  const install = async () => {
    if (state.phase !== 'available' || unsaved || saving) return
    setState({ phase: 'installing' })
    try {
      // A successful request hands off to the updater and exits this process.
      await installUpdate(state.release.version)
    } catch (e) {
      setState({ phase: 'error', message: 'Couldn’t install the update. ' + String(e) })
    }
  }

  return (
    <section className="rounded-xl border border-primary bg-surface-2 px-5 py-4 text-sm">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <ArrowUpCircle size={18} className="text-accent-light" />
          <div>
            <h2 className="font-semibold">App updates</h2>
            <span className="text-xs text-secondary">{product.name} v{product.version}</span>
          </div>
          <div role="status" className="flex-1 text-secondary">
            {state.phase === 'current' && 'You’re up to date.'}
            {state.phase === 'available' && <span className="font-medium text-success">Version {state.release.version} is available.</span>}
          </div>
          <Button variant="ghost" onClick={() => BrowserOpenURL('https://github.com/' + product.repository + '/releases/latest')}>
            GitHub releases <ExternalLink size={14} />
          </Button>
          <Button variant="primary" onClick={check} disabled={checking || installing}>
            <RefreshCw size={14} className={checking ? 'animate-spin' : ''} />
            {checking ? 'Checking…' : 'Check for updates'}
          </Button>
        </div>
        {state.phase === 'available' && <>
          {state.release.notes && <details>
            <summary className="cursor-pointer text-secondary hover:text-primary">Release notes</summary>
            <p className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words text-sm">{state.release.notes}</p>
          </details>}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-secondary">
              {unsaved ? 'Save your changes before updating.' : 'The app will download and verify the update, then restart automatically.'}
            </span>
            <Button variant="accent" onClick={install} disabled={unsaved || saving}>
              <Download size={14} /> Update and restart
            </Button>
          </div>
        </>}
        {state.phase === 'error' && <div role="alert" className="break-words text-danger">
          {state.message} Try again or download the latest version from GitHub releases.
        </div>}
        {installing && <dialog ref={dialog => dialog?.showModal()} onCancel={event => event.preventDefault()}
          aria-label="Updating app" className="m-auto rounded-xl border border-primary bg-surface-2 p-6 text-primary backdrop:bg-black/50">
          <div role="status" className="flex items-center gap-3">
            <RefreshCw size={16} className="animate-spin" />
            Installing update… The app will restart automatically.
          </div>
        </dialog>}
      </div>
    </section>
  )
}
