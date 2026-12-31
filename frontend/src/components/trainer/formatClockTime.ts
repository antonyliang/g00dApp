/** Local wall-clock time, for moments within the current session where the date is noise. */
export function formatClockTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}
