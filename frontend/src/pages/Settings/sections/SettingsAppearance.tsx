import { Dropdown } from '../../../components/shared/Dropdown';
import { FONTS, THEMES, type Font, type Theme } from '../../../lib/theme';
import type { Settings } from '../../../types/ipc';
import { Field } from './Field';

type Props = {
  settings: Settings
  updateField: <K extends keyof Settings>(key: K, value: Settings[K]) => void
}

export function SettingsAppearance({ settings, updateField }: Props) {
  return (
    <section className="space-y-3">
      <h3 className="text-sm font-semibold text-secondary uppercase tracking-wider">Appearance</h3>
      <div className="space-y-3 p-3 rounded border border-primary bg-surface-2">
        <Field label="Theme">
          <Dropdown
            value={settings.theme}
            onChange={(v: string) => updateField('theme', v as Theme)}
            options={THEMES.map(t => ({
              label: t.split('-').map(s => s.charAt(0).toUpperCase() + s.slice(1)).join(' '),
              value: t,
            }))}
            size="md"
          />
        </Field>
        <Field label="Font">
          <Dropdown
            value={settings.font}
            onChange={(v: string) => updateField('font', v as Font)}
            options={FONTS.map(f => ({ label: f.label, value: f.id }))}
            size="md"
          />
        </Field>
      </div>
    </section>
  )
}
