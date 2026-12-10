import { mockAnalyze } from './mock'
import type { AnalyzeFn } from './types'

/** Błąd komunikacji z API — komunikat zawsze po polsku, gotowy do pokazania użytkownikowi. */
export class ApiError extends Error {
  readonly status: number
  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

const CLIENT_TIMEOUT_MS = 45_000

export function createHttpAnalyze(baseUrl: string): AnalyzeFn {
  const url = `${baseUrl.replace(/\/+$/, '')}/analyze`
  return async (req, signal) => {
    const timeout = AbortSignal.timeout(CLIENT_TIMEOUT_MS)
    let res: Response
    try {
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(req),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      })
    } catch (e) {
      if (e instanceof DOMException && e.name === 'TimeoutError') {
        throw new ApiError('Serwer nie odpowiedział w czasie. Spróbuj ponownie.', 0)
      }
      throw new ApiError(
        'Brak połączenia z serwerem analizy. Sprawdź internet i spróbuj ponownie.',
        0,
      )
    }
    let body: unknown = null
    try {
      body = await res.json()
    } catch {
      // brak lub niepoprawny JSON — obsłużone niżej
    }
    if (!res.ok) {
      const msg = (body as { error?: { message?: unknown } } | null)?.error?.message
      throw new ApiError(
        typeof msg === 'string' ? msg : `Serwer analizy zwrócił błąd (${res.status}).`,
        res.status,
      )
    }
    if (typeof body !== 'object' || body === null || !('result' in body)) {
      throw new ApiError('Serwer zwrócił nieoczekiwaną odpowiedź.', res.status)
    }
    return (body as { result: unknown }).result
  }
}

const apiUrl = import.meta.env.VITE_API_URL as string | undefined

/** W produkcji wymagany VITE_API_URL; bez niego (lokalnie) działa atrapa. */
export const analyze: AnalyzeFn = apiUrl ? createHttpAnalyze(apiUrl) : mockAnalyze
export const isMockApi = !apiUrl
