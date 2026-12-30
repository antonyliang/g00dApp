// Keep SteamID64 as text because its digits exceed JavaScript's safe integer range.
export function validSteamId(value: string | undefined): boolean {
  return /^[0-9]{17}$/.test(value?.trim() ?? '')
}
