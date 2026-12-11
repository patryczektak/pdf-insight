/** Strefa, w której Gemini odnawia dzienne limity (RPD) — „midnight Pacific time”. */
export const QUOTA_RESET_TZ = 'America/Los_Angeles'

/** Czas ścienny (ms od epoki „jakby UTC”) danej chwili w strefie `tz`. */
function wallClock(t: number, tz: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(new Date(t))
      .map((p) => [p.type, p.value]),
  )
  return Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  )
}

/**
 * Najbliższa północ w strefie Pacyfiku po chwili `now` (z uwzględnieniem zmiany czasu w USA).
 * Północ w Los Angeles nigdy nie wypada w „dziurze” zmiany czasu (ta jest o 2:00).
 */
export function nextQuotaReset(now: Date): Date {
  const wall = new Date(wallClock(now.getTime(), QUOTA_RESET_TZ))
  const targetWall = Date.UTC(wall.getUTCFullYear(), wall.getUTCMonth(), wall.getUTCDate() + 1)
  let t = targetWall
  for (let i = 0; i < 3; i++) t = targetWall - (wallClock(t, QUOTA_RESET_TZ) - t)
  return new Date(t)
}

/** Godzina odnowienia limitu w strefie użytkownika, np. „09:00 CET”. */
export function formatQuotaReset(now: Date, timeZone?: string): string {
  return new Intl.DateTimeFormat('pl-PL', {
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
    ...(timeZone ? { timeZone } : {}),
  }).format(nextQuotaReset(now))
}
