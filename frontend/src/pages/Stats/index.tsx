import { useMemo } from 'react'
import { RankProgression } from '../../components/stats/RankProgression'
import { ScenarioTrainingTable } from '../../components/stats/ScenarioTrainingTable'
import { StatTile } from '../../components/stats/StatTile'
import { WeeklyPlaytimeChart } from '../../components/stats/WeeklyPlaytimeChart'
import { useNow } from '../../hooks/useNow'
import { useTrainingStats } from '../../hooks/useTrainingStats'
import { localDateKey, recentWeeks, summarizeTraining } from '../../lib/analysis/training'
import { formatDate, formatDuration, formatFraction, formatNumber, pluralize } from '../../lib/utils'
import type { TrainingStats } from '../../types/ipc'

const WEEKS_SHOWN = 12

const time = (seconds: number) => formatDuration(seconds * 1000)

export function StatsPage() {
  const { stats, error } = useTrainingStats()
  if (error) {
    return <Message>Couldn't read your stats folder. Check the stats folder path in Settings. ({error})</Message>
  }
  if (!stats) return <Message>Reading your stats files. The first time can take a while.</Message>
  return <TrainingOverview stats={stats} />
}

function Message({ children }: { children: React.ReactNode }) {
  return <div className="p-8 text-center text-sm text-secondary">{children}</div>
}

function TrainingOverview({ stats }: { stats: TrainingStats }) {
  const today = localDateKey(useNow())
  const summary = useMemo(() => summarizeTraining(stats.days, today), [stats, today])
  const weeks = useMemo(() => recentWeeks(stats.days, today, WEEKS_SHOWN), [stats, today])
  const skipped = stats.skippedFiles > 0
    ? `${pluralize(stats.skippedFiles, 'stats file')} couldn't be read and ${stats.skippedFiles === 1 ? "isn't" : "aren't"} counted.`
    : null

  if (!summary) return <Message>No runs yet. Play a scenario in KovaaK's to see your stats here. {skipped}</Message>

  return (
    <div className="h-full overflow-y-auto">
      <div className="p-4 space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <StatTile label="Total time" value={time(summary.totalSeconds)} detail={`since ${formatDate(summary.firstDate)}`} />
          <StatTile label="Average per day" value={time(summary.perDay.calendar)} detail={`${time(summary.perDay.active)} per day played`} />
          <StatTile label="Average per week" value={time(summary.perWeek.calendar)} detail={`${time(summary.perWeek.active)} per week played`} />
          <StatTile label="Average per month" value={time(summary.perMonth.calendar)} detail={`${time(summary.perMonth.active)} per month played`} />
          <StatTile label="Unique scenarios" value={formatNumber(stats.scenarios.length)} />
          <StatTile label="Total runs" value={formatNumber(summary.totalRuns)} detail={`${time(summary.averageRunSeconds)} average run`} />
          <StatTile
            label="Days played"
            value={formatNumber(summary.activeDays)}
            detail={`${formatFraction(summary.activeDays / summary.calendarDays, 0)} of ${pluralize(summary.calendarDays, 'day')}`}
          />
          <StatTile label="Longest streak" value={pluralize(summary.longestStreak, 'day')} detail={`${pluralize(summary.currentStreak, 'day')} current streak`} />
        </div>
        <p className="text-xs text-secondary">
          Averages cover every day from your first run to your latest, including days off. The figure under each counts only the days, weeks or months you played in.
          Time excludes pauses. Busiest day: {formatDate(summary.busiestDay.date)} ({time(summary.busiestDay.seconds)}, {pluralize(summary.busiestDay.runs, 'run')}).
          {skipped && ` ${skipped}`}
        </p>
        <WeeklyPlaytimeChart weeks={weeks} />
        <RankProgression stats={stats} totalSeconds={summary.totalSeconds} />
        <ScenarioTrainingTable scenarios={stats.scenarios} totalSeconds={summary.totalSeconds} />
      </div>
    </div>
  )
}

export default StatsPage
