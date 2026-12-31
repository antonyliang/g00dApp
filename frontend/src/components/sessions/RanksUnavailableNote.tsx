/** Explains why the benchmark rank overlay is on but shows nothing. */
export function RanksUnavailableNote({ scenarioName, benchName }: { scenarioName: string; benchName: string | null }) {
  return (
    <div className="text-xs text-secondary">
      {benchName
        ? `"${scenarioName}" isn't part of the currently open benchmark (${benchName}).`
        : 'Open a benchmark on the Benchmarks tab to overlay its rank zones.'}
    </div>
  )
}
