import { Play } from 'lucide-react'
import type { useScenarioLaunch } from '../../hooks/useScenarioLaunch'
import { Button } from './Button'

type Props = { name: string } & Pick<ReturnType<typeof useScenarioLaunch>, 'launching' | 'play'>

export function ScenarioPlayButton({ name, launching, play }: Props) {
  return (
    <Button type="button" variant="accent" className="shrink-0" disabled={launching !== null} onClick={() => play(name)}
      aria-label={`Play ${name} in KovaaK’s`} title="Play in challenge mode">
      <Play size={15} fill="currentColor" />{launching === name ? 'Opening…' : 'Play'}
    </Button>
  )
}
