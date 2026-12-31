import { Database, RotateCcw, Save, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react';
import { ResetSettingsModal } from '../../components/settings/ResetSettingsModal';
import { Button } from '../../components/shared/Button';
import { ConfirmModal } from '../../components/shared/ConfirmModal';
import { Loading } from '../../components/shared/Loading';
import { useStore } from '../../hooks/useStore';
import { clearCache, getSettings, resetSettings, updateSettings } from '../../lib/internal';
import { validSteamId } from '../../lib/steamId';
import type { Settings } from '../../types/ipc';
import { SettingsAdvanced } from './sections/SettingsAdvanced';
import { SettingsBenchmarkCatalog } from './sections/SettingsBenchmarkCatalog';
import { SettingsScenarioModifiers } from './sections/SettingsScenarioModifiers';
import { SettingsGeneral } from './sections/SettingsGeneral';
import { SettingsUpdates } from './sections/SettingsUpdates';

export function SettingsPage() {
  const setSteamIdReady = useStore(s => s.setSteamIdReady)
  const setSessionGap = useStore(s => s.setSessionGap)

  const [error, setError] = useState<string | null>(null)
  const [loadRevision, setLoadRevision] = useState(0)
  const [savedSettings, setSavedSettings] = useState<Settings | null>(null)
  const [draft, setDraft] = useState<Partial<Settings>>({})
  const settings = savedSettings && { ...savedSettings, ...draft }
  const unsaved = Object.entries(draft).some(([key, value]) =>
    value !== (savedSettings?.[key as keyof Settings] ?? ''))
  const [saving, setSaving] = useState(false)
  const [isResetOpen, setIsResetOpen] = useState(false)
  const [isClearCacheOpen, setIsClearCacheOpen] = useState(false)
  const [clearingCache, setClearingCache] = useState(false)

  useEffect(() => {
    let cancelled = false
    setError(null)
    getSettings().then(value => {
      if (cancelled) return
      setSavedSettings(value)
      setSteamIdReady(validSteamId(value.steamIdOverride))
    }).catch(reason => { if (!cancelled) setError(String(reason)) })
    return () => { cancelled = true }
  }, [loadRevision, setSteamIdReady])

  const updateField = <K extends keyof Settings>(key: K, value: Settings[K]) => {
    setDraft(prev => ({ ...prev, [key]: value }))
  }

  const save = async () => {
    if (!settings || saving || !validSteamId(settings.steamIdOverride)) return
    if (!Number.isSafeInteger(settings.sessionGapMinutes) || settings.sessionGapMinutes < 1) {
      setError('Enter a whole number of minutes greater than zero for the session gap.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      await updateSettings({ ...settings, steamIdOverride: settings.steamIdOverride?.trim() })
      const saved = await getSettings()
      setSavedSettings(saved)
      setDraft({})
      setSteamIdReady(validSteamId(saved.steamIdOverride))
      setSessionGap(saved.sessionGapMinutes)
    } catch (e) {
      setError(String(e))
    } finally {
      setSaving(false)
    }
  }

  const handleReset = async (config: boolean, favorites: boolean, scenarioNotes: boolean) => {
    setError(null)
    try {
      await resetSettings(config, favorites, scenarioNotes)
      if (config) setSteamIdReady(false)
      const s = await getSettings()
      setSavedSettings(s)
      setDraft({})
      setSteamIdReady(validSteamId(s.steamIdOverride))
      setSessionGap(s.sessionGapMinutes)
    } catch (e) {
      setError(String(e))
      throw e
    }
  }

  const handleClearCache = async () => {
    setClearingCache(true)
    try {
      await clearCache()
    } catch (e) {
      console.error('ClearCache error:', e)
      alert('Failed to clear cache: ' + (e as Error)?.message)
    } finally {
      setClearingCache(false)
    }
  }

  if (!settings) return error ? (
    <div role="alert" className="p-4 space-y-2"><p>Could not load settings: {error}</p><Button onClick={() => setLoadRevision(value => value + 1)}>Retry</Button></div>
  ) : <Loading />

  return (
    <div className="h-full overflow-y-auto px-4 text-sm sm:px-8">
      <div className="mx-auto max-w-4xl space-y-4 pb-10">
        <header className="sticky top-0 z-10 space-y-2 border-b border-primary bg-surface py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-2xl font-semibold">Settings</h1>
            <div className="flex items-center gap-2">
              {unsaved && (
                <Button variant="ghost" onClick={() => { setDraft({}); setError(null) }} disabled={saving}>
                  Discard changes
                </Button>
              )}
              <Button variant="accent" size="md" onClick={save} disabled={!unsaved || saving || !validSteamId(settings.steamIdOverride)}>
                <Save size={15} /> {saving ? 'Saving…' : 'Save'}
              </Button>
            </div>
          </div>
          {error && <div role="alert" className="break-words text-danger">{error}</div>}
        </header>
        <SettingsGeneral setup={!validSteamId(savedSettings?.steamIdOverride)} settings={settings} updateField={updateField} />
        <SettingsAdvanced settings={settings} updateField={updateField}>
          <SettingsBenchmarkCatalog />
          <SettingsScenarioModifiers key={savedSettings?.statsDir} unsavedFolder={settings.statsDir !== savedSettings?.statsDir} />
        </SettingsAdvanced>
        <SettingsUpdates unsaved={unsaved} saving={saving} />
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary bg-surface-2 px-5 py-4">
          <h2 className="flex items-center gap-3 font-semibold">
            <Database size={18} className="text-accent-light" /> Local data
          </h2>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setIsClearCacheOpen(true)} disabled={saving || clearingCache}>
              <Trash2 size={14} /> {clearingCache ? 'Clearing...' : 'Clear Cache'}
            </Button>
            <Button onClick={() => setIsResetOpen(true)} disabled={saving} className="text-danger">
              <RotateCcw size={14} /> Reset to defaults
            </Button>
          </div>
        </section>
      </div>
      <ResetSettingsModal isOpen={isResetOpen} onClose={() => setIsResetOpen(false)} onConfirm={handleReset} />
      {isClearCacheOpen && (
        <ConfirmModal
          onClose={() => setIsClearCacheOpen(false)}
          onConfirm={handleClearCache}
          title="Clear Cache"
          confirmLabel="Clear Cache"
          message={<>
            Are you sure you want to clear the application cache? This will remove all temporary files.
            <br />
            Your settings and persistent data will not be affected.
          </>}
        />
      )}
    </div>
  )
}
