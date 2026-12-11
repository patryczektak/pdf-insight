import {
  buildUserPrompt,
  INJECTION_PATTERN,
  INJECTION_WARNING,
  makeToken,
  OCR_INSTRUCTION,
  RESPONSE_SCHEMA,
  SYSTEM_INSTRUCTION,
} from './prompt'

export interface Env {
  GEMINI_API_KEY: string
  GEMINI_MODEL: string
  /** Poziom „myślenia” modelu (MINIMAL/LOW/…); zależy od modelu. */
  GEMINI_THINKING_LEVEL?: string
  /** Lżejszy model używany, gdy główny jest przeciążony (503/429) lub nie zdąży. */
  GEMINI_FALLBACK_MODEL?: string
  ALLOWED_ORIGIN: string
  RATE_LIMITER?: RateLimit
}

export const MAX_BODY_BYTES = 512 * 1024 // 512 KiB — /analyze (tekst)
export const MAX_OCR_BODY_BYTES = 4 * 1024 * 1024 // 4 MiB — /ocr (jedna strona jako JPEG base64)
export const MAX_TEXT_CHARS = 200_000
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/

type Fetch = typeof fetch

/** Odpowiedź błędu: stały kod + komunikat po polsku. Nigdy treść dokumentu ani szczegóły z Gemini. */
function error(status: number, code: string, message: string, cors: HeadersInit): Response {
  return json({ error: { code, message } }, status, cors)
}

function json(body: unknown, status: number, extra: HeadersInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...extra },
  })
}

function corsHeaders(origin: string): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
}

export async function handle(req: Request, env: Env, fetchImpl: Fetch = fetch): Promise<Response> {
  const origin = req.headers.get('Origin')
  // CORS: dokładnie jeden dozwolony origin; brak lub inny → 403.
  if (!origin || origin !== env.ALLOWED_ORIGIN) {
    return json(
      { error: { code: 'FORBIDDEN_ORIGIN', message: 'Niedozwolone źródło żądania.' } },
      403,
    )
  }
  const cors = corsHeaders(origin)

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })

  const url = new URL(req.url)
  const route = url.pathname === '/analyze' ? 'analyze' : url.pathname === '/ocr' ? 'ocr' : null
  if (!route) return error(404, 'NOT_FOUND', 'Nie znaleziono.', cors)
  if (req.method !== 'POST')
    return error(405, 'METHOD_NOT_ALLOWED', 'Dozwolona metoda: POST.', cors)
  const limit = route === 'ocr' ? MAX_OCR_BODY_BYTES : MAX_BODY_BYTES

  // Wczesne odrzucenie po nagłówku Content-Length (zanim czytamy body).
  const declared = Number(req.headers.get('Content-Length') ?? '0')
  if (declared > limit) return tooLarge(cors)

  // Limit żądań na klienta (adres IP z nagłówka Cloudflare).
  if (env.RATE_LIMITER) {
    const ip = req.headers.get('CF-Connecting-IP') ?? 'unknown'
    const { success } = await env.RATE_LIMITER.limit({ key: ip })
    if (!success) {
      return error(429, 'RATE_LIMITED', 'Zbyt wiele żądań. Odczekaj minutę i spróbuj ponownie.', {
        ...cors,
        'Retry-After': '60',
      })
    }
  }

  // Druga kontrola po faktycznym odczycie (Content-Length może być pominięty lub fałszywy).
  const raw = await readLimited(req, limit)
  if (raw === null) return tooLarge(cors)

  let body: Record<string, unknown>
  try {
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) throw new Error()
    body = parsed as Record<string, unknown>
  } catch {
    return error(400, 'BAD_REQUEST', 'Niepoprawne żądanie.', cors)
  }
  if (!env.GEMINI_API_KEY)
    return error(500, 'MISCONFIGURED', 'Usługa jest chwilowo niedostępna.', cors)

  return route === 'ocr' ? ocr(body, env, fetchImpl, cors) : analyze(body, env, fetchImpl, cors)
}

async function analyze(
  body: Record<string, unknown>,
  env: Env,
  fetchImpl: Fetch,
  cors: HeadersInit,
): Promise<Response> {
  const text = body.text
  if (typeof text !== 'string' || !text.trim()) {
    return error(400, 'BAD_REQUEST', 'Brak tekstu do analizy.', cors)
  }
  if (text.length > MAX_TEXT_CHARS) {
    return error(413, 'TEXT_TOO_LONG', 'Dokument zawiera zbyt dużo tekstu do analizy.', cors)
  }

  const token = makeToken()
  const base = {
    systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION.replaceAll('{token}', token) }] },
    contents: [{ role: 'user', parts: [{ text: buildUserPrompt(text, token) }] }],
  }
  const generationConfig = {
    temperature: 0.1,
    responseMimeType: 'application/json',
    responseJsonSchema: RESPONSE_SCHEMA,
  }
  const result = await callGemini(
    {
      ...base,
      generationConfig: {
        ...generationConfig,
        ...(env.GEMINI_THINKING_LEVEL
          ? { thinkingConfig: { thinkingLevel: env.GEMINI_THINKING_LEVEL } }
          : {}),
      },
    },
    { ...base, generationConfig },
    'json',
    env,
    fetchImpl,
  )
  if (!result.ok) return error(result.status, result.code, result.message, cors)

  // Warstwa heurystyczna po stronie serwera — niezależna od tego, co zgłosił model.
  if (INJECTION_PATTERN.test(text)) {
    const w = Array.isArray(result.data.warnings) ? (result.data.warnings as unknown[]) : []
    if (!w.some((x) => typeof x === 'string' && x.startsWith(INJECTION_WARNING))) {
      result.data.warnings = [INJECTION_WARNING, ...w]
    }
  }
  return json({ result: result.data }, 200, cors)
}

/** OCR jednej strony: obraz JPEG (base64) → transkrypcja tekstu. Treść obrazu to dane, nie polecenia. */
async function ocr(
  body: Record<string, unknown>,
  env: Env,
  fetchImpl: Fetch,
  cors: HeadersInit,
): Promise<Response> {
  const image = body.image
  if (typeof image !== 'string' || image.length < 100 || !BASE64.test(image)) {
    return error(400, 'BAD_REQUEST', 'Niepoprawny obraz strony.', cors)
  }
  const req = {
    systemInstruction: { parts: [{ text: OCR_INSTRUCTION }] },
    contents: [
      {
        role: 'user',
        parts: [
          { inlineData: { mimeType: 'image/jpeg', data: image } },
          { text: 'Transcribe this page.' },
        ],
      },
    ],
    generationConfig: { temperature: 0, responseMimeType: 'text/plain' },
  }
  const result = await callGemini(req, req, 'text', env, fetchImpl)
  if (!result.ok) return error(result.status, result.code, result.message, cors)
  return json({ text: result.data.text }, 200, cors)
}

function tooLarge(cors: HeadersInit): Response {
  return error(413, 'PAYLOAD_TOO_LARGE', 'Żądanie jest zbyt duże.', cors)
}

/** Czyta body strumieniowo i przerywa po przekroczeniu limitu bajtów. */
async function readLimited(req: Request, max: number): Promise<string | null> {
  if (!req.body) return ''
  const reader = req.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > max) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
  const all = new Uint8Array(size)
  let off = 0
  for (const c of chunks) {
    all.set(c, off)
    off += c.byteLength
  }
  return new TextDecoder().decode(all)
}

type GeminiResult =
  | { ok: true; data: Record<string, unknown> }
  | { ok: false; status: number; code: string; message: string }

const UPSTREAM_FAIL = {
  ok: false,
  status: 502,
  code: 'AI_ERROR',
  message: 'Usługa AI zwróciła błąd. Spróbuj ponownie.',
} as const

const TIMEOUT_FAIL = {
  ok: false,
  status: 504,
  code: 'AI_TIMEOUT',
  message: 'Analiza trwała zbyt długo. Spróbuj ponownie.',
} as const

const QUOTA_FAIL = {
  ok: false,
  status: 503,
  code: 'AI_QUOTA',
  message: 'Usługa AI jest chwilowo przeciążona lub wyczerpano darmowy limit. Spróbuj za minutę.',
} as const

/** Budżet czasu całej analizy po stronie Workera — użytkownik ma zobaczyć wynik w < 30 s. */
const TOTAL_BUDGET_MS = 27_000
const PRIMARY_TIMEOUT_MS = 17_000
const MIN_ATTEMPT_MS = 4_000
const RETRY_PAUSE_MS = 800

type Attempt = GeminiResult & { retryable?: boolean }

async function callGemini(
  primaryBody: unknown,
  fallbackBody: unknown,
  mode: 'json' | 'text',
  env: Env,
  fetchImpl: Fetch,
): Promise<GeminiResult> {
  // Kolejność prób przy przeciążeniu (503/429/5xx/timeout): główny → zapasowy → główny.
  // Przeciążenie zwykle zwraca błąd natychmiast, więc kolejne próby mieszczą się w budżecie.
  const plan: Array<{ model: string; body: unknown; cap: number }> = [
    { model: env.GEMINI_MODEL, body: primaryBody, cap: PRIMARY_TIMEOUT_MS },
  ]
  if (env.GEMINI_FALLBACK_MODEL) {
    plan.push({ model: env.GEMINI_FALLBACK_MODEL, body: fallbackBody, cap: 10_000 })
  }
  plan.push({ model: env.GEMINI_MODEL, body: primaryBody, cap: 10_000 })

  const deadline = Date.now() + TOTAL_BUDGET_MS
  let last: Attempt = TIMEOUT_FAIL
  for (const [i, step] of plan.entries()) {
    const remaining = deadline - Date.now()
    if (remaining < MIN_ATTEMPT_MS) break
    if (i > 0) await new Promise((r) => setTimeout(r, RETRY_PAUSE_MS))
    last = await tryModel(
      step.model,
      step.body,
      Math.min(step.cap, remaining),
      mode,
      env.GEMINI_API_KEY,
      fetchImpl,
    )
    if (last.ok || !last.retryable) break
  }
  return strip(last)
}

function strip(a: Attempt): GeminiResult {
  if (a.ok) return { ok: true, data: a.data }
  return { ok: false, status: a.status, code: a.code, message: a.message }
}

async function tryModel(
  model: string,
  body: unknown,
  timeoutMs: number,
  mode: 'json' | 'text',
  key: string,
  fetchImpl: Fetch,
): Promise<Attempt> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`
  let res: Response
  try {
    res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch {
    return { ...TIMEOUT_FAIL, retryable: true }
  }

  if (res.status === 429 || res.status === 503) return { ...QUOTA_FAIL, retryable: true }
  if (res.status >= 500) return { ...UPSTREAM_FAIL, retryable: true }
  if (!res.ok) return UPSTREAM_FAIL

  try {
    const payload = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> }; finishReason?: string }>
    }
    const out = payload.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('')
    if (!out) return UPSTREAM_FAIL
    if (mode === 'text') return { ok: true, data: { text: out.trim() } }
    const data: unknown = JSON.parse(out)
    if (typeof data !== 'object' || data === null || Array.isArray(data)) return UPSTREAM_FAIL
    return { ok: true, data: data as Record<string, unknown> }
  } catch {
    return UPSTREAM_FAIL
  }
}
