import { mockAnalyze, mockOcr } from './mock'
import type { AnalyzeFn, Api, OcrFn } from './types'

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

async function postJson(url: string, payload: unknown, signal?: AbortSignal): Promise<unknown> {
  const timeout = AbortSignal.timeout(CLIENT_TIMEOUT_MS)
  let res: Response
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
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
  if (typeof body !== 'object' || body === null) {
    throw new ApiError('Serwer zwrócił nieoczekiwaną odpowiedź.', res.status)
  }
  return body
}

export function createHttpApi(baseUrl: string): Api {
  const root = baseUrl.replace(/\/+$/, '')
  const analyze: AnalyzeFn = async (req, signal) => {
    const body = await postJson(`${root}/analyze`, req, signal)
    if (!('result' in (body as object))) {
      throw new ApiError('Serwer zwrócił nieoczekiwaną odpowiedź.', 200)
    }
    return (body as { result: unknown }).result
  }
  const ocr: OcrFn = async (image, signal) => {
    const body = (await postJson(`${root}/ocr`, { image }, signal)) as { text?: unknown }
    if (typeof body.text !== 'string') {
      throw new ApiError('Serwer zwrócił nieoczekiwaną odpowiedź.', 200)
    }
    return body.text
  }
  return { analyze, ocr }
}

const apiUrl = import.meta.env.VITE_API_URL as string | undefined

/** W produkcji wymagany VITE_API_URL; bez niego (lokalnie) działa atrapa. */
export const api: Api = apiUrl ? createHttpApi(apiUrl) : { analyze: mockAnalyze, ocr: mockOcr }
export const isMockApi = !apiUrl
