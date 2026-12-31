import { useEffect, useState } from 'react';
import { ResetSettingsModal } from '../../components/settings/ResetSettingsModal';
import { Button } from '../../components/shared/Button';
import { ConfirmModal } from '../../components/shared/ConfirmModal';
import { Loading } from '../../components/shared/Loading';
import { useStore } from '../../hooks/useStore';
import { clearCache, getSettings, quitApp, resetSettings, updateSettings } from '../../lib/internal';
import { validSteamId } from '../../lib/steamId';
import { setFont, setTheme } from '../../lib/theme';
import type { Settings } from '../../types/ipc';
import { SettingsAdvanced } from './sections/SettingsAdvanced';
import { SettingsBenchmarkCatalog } from './sections/SettingsBenchmarkCatalog';
import { SettingsScenarioModifiers } from './sections/SettingsScenarioModifiers';
import { SettingsAppearance } from './sections/SettingsAppearance';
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
  // Autostart is applied immediately. Other changes would be lost on restart.
  const unsaved = Object.entries(draft).some(([key, value]) =>
    key !== 'autostartEnabled' && value !== (savedSettings?.[key as keyof Settings] ?? ''))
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
      setTheme(saved.theme)
      setFont(saved.font)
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

      setTheme(s.theme)
      setFont(s.font)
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
    <div className="space-y-4 h-full overflow-auto p-4">
      <div className="text-lg font-medium">Settings</div>
      {error && <div role="alert" className="text-sm text-secondary">{error}</div>}
      <div className="space-y-6 max-w-5xl">
        <SettingsGeneral settings={settings} updateField={updateField} />
        <SettingsAppearance settings={settings} updateField={updateField} />
        <SettingsBenchmarkCatalog />
        <SettingsScenarioModifiers key={savedSettings?.statsDir} unsavedFolder={settings.statsDir !== savedSettings?.statsDir} />
        <SettingsAdvanced settings={settings} updateField={updateField} />
        <SettingsUpdates unsaved={unsaved} saving={saving} />

        <section className="sticky bottom-0 bg-surface py-2">
          <div className="flex items-center gap-2">
            <Button variant="accent" size="md" onClick={save} disabled={saving || !validSteamId(settings.steamIdOverride)}>{saving ? 'Saving...' : 'Save'}</Button>
            <Button variant="secondary" size="md" onClick={() => setIsResetOpen(true)} disabled={saving}>Reset to defaults</Button>
            <Button variant="secondary" size="md" onClick={() => setIsClearCacheOpen(true)} disabled={saving || clearingCache}>{clearingCache ? 'Clearing...' : 'Clear Cache'}</Button>
            {settings.autostartEnabled && (
              <Button variant="danger" size="md" onClick={() => quitApp()}>Quit App</Button>
            )}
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
