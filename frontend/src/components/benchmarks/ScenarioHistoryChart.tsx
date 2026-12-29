import { useLiveChartPlugins } from '../../hooks/useLiveChartPlugins'
import { useMemo } from 'react'
import { Line } from 'react-chartjs-2'
import { useChartTheme } from '../../hooks/useChartTheme'
import { makeRankZonesPlugin } from '../../lib/benchmarks/rankZones'
import { RankDef, ScenarioScore } from '../../types/ipc'
import { useChartBoxContext } from '../shared/ChartBox'

type ScenarioHistoryChartProps = {
  scores: ScenarioScore[]
  ranks?: RankDef[]
  thresholds?: number[]
}

export function ScenarioHistoryChart({ scores, ranks, thresholds }: ScenarioHistoryChartProps) {
  const colors = useChartTheme()
  const { isExpanded } = useChartBoxContext()

  const data = useMemo(() => {
    // Sort by date ascending for the chart (backend returns newest first)
    // We want oldest to newest left to right
    const sorted = [...scores].reverse()

    const labels = sorted.map(s => {
      if (!s.datePlayed) return 'Unknown'
      const d = new Date(s.datePlayed)
      return isNaN(d.getTime()) ? s.datePlayed : d.toLocaleDateString()
    })
    const scoreData = sorted.map(s => s.score)

    return {
      labels,
      datasets: [
        {
          label: 'Score',
          data: scoreData,
          borderColor: colors.success,
          backgroundColor: colors.successSoft,
          tension: 0.25,
          pointRadius: 4,
          pointHoverRadius: 6,
        }
      ]
    }
  }, [scores, colors])

  const overlays = useMemo(() => {
    if (!ranks || !thresholds) return []
    return [makeRankZonesPlugin({ ranks, thresholds, axis: 'y', zoneAlpha: 0.15 })]
  }, [ranks, thresholds])

  const { plugins, chartRef } = useLiveChartPlugins(overlays)

  const options = useMemo(() => ({
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: { display: false },
      tooltip: {
        mode: 'index' as const,
        intersect: false,
        callbacks: {
          title: (items: any[]) => {
            if (!items.length) return ''
            // Use the original date string if possible or formatted
            return items[0].label
          }
        }
      },
    },
    scales: {
      x: {
        display: true, // Always show dates
        grid: { display: false },
        ticks: {
          color: colors.textSecondary,
          maxTicksLimit: isExpanded ? 20 : 5
        }
      },
      y: {
        grid: { color: colors.grid },
        ticks: { color: colors.textSecondary }
      }
    }
  }), [colors, isExpanded])

  return <Line ref={chartRef as any} data={data} options={options} plugins={plugins} />
}
