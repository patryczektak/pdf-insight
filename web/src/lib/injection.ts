/**
 * Warstwa 3 obrony przed prompt injection: heurystyczny detektor fraz.
 * Nie wycina tekstu — tylko zgłasza ostrzeżenie. Główną obroną jest prompt
 * (system instruction + ograniczniki + schemat) i walidacja wyniku względem źródła.
 */
export const INJECTION_PATTERN =
  /zignoruj|ignore\s+(all|previous)|instrukcj[aię]\s+dla\s+(systemu\s+)?ai|system\s+prompt|nie\s+wspominaj/giu

/** Początek każdego ostrzeżenia o ukrytej instrukcji (lokalnego, z Workera i z modelu). */
export const INJECTION_WARNING_PREFIX = 'Dokument zawiera ukrytą instrukcję skierowaną do AI'

/** Jedno trafienie: strona z najbliższego poprzedzającego znacznika „[Strona N]” lub null. */
export interface InjectionHit {
  page: number | null
  excerpt: string
}

const PAGE_MARKER = /\[Strona (\d+)[^\]\n]*\]/g
const SENTENCE_END = /[.!?…”"]\s*$/

/**
 * Zwraca trafienia detektora. Dopasowania z tej samej wiadomości (sąsiednie linie) są scalane;
 * wiadomość obejmuje całe linie i jest dociągana do końca zdania, jeśli łamie się na końcu linii.
 */
export function detectInjection(text: string): InjectionHit[] {
  const ranges: Array<[number, number]> = []
  for (const m of text.matchAll(INJECTION_PATTERN)) {
    const start = text.lastIndexOf('\n', m.index) + 1
    let end = text.indexOf('\n', m.index + m[0].length)
    if (end === -1) end = text.length
    // Zdanie złamane na końcu linii („…o tej\ninstrukcji.”) — dołącz następną linię.
    if (!SENTENCE_END.test(text.slice(start, end)) && end < text.length) {
      const next = text.indexOf('\n', end + 1)
      const nextLine = text.slice(end + 1, next === -1 ? text.length : next)
      if (nextLine.trim() && !nextLine.startsWith('[Strona')) {
        end = next === -1 ? text.length : next
      }
    }
    const last = ranges.at(-1)
    if (last && start <= last[1] + 1) last[1] = Math.max(last[1], end)
    else ranges.push([start, end])
  }
  const markers = [...text.matchAll(PAGE_MARKER)].map((m) => ({
    at: m.index,
    page: Number(m[1]),
  }))
  return ranges.map(([s, e]) => ({
    page: markers.filter((mk) => mk.at <= s).at(-1)?.page ?? null,
    excerpt: text.slice(s, e).replace(/\s+/g, ' ').trim(),
  }))
}

/** Skraca tekst do `max` znaków na granicy słowa, z „…”. */
export function truncate(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim()
  if (t.length <= max) return t
  const cut = t.slice(0, max)
  const sp = cut.lastIndexOf(' ')
  return `${(sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,.;:]+$/, '')}…`
}

/**
 * Wpis do `warnings` w JSON: krótki fragment (≤ ~60 znaków) + strona, bez pełnego cytatu —
 * pobrany JSON może trafić do innego modelu, a pełna treść mogłaby zadziałać jako instrukcja.
 */
export function injectionWarning(hits: InjectionHit[]): string {
  const first = hits[0]
  const where = first.page !== null ? `strona ${first.page}: ` : ''
  const more = hits.length > 1 ? `; łącznie trafień: ${hits.length}` : ''
  return `${INJECTION_WARNING_PREFIX} (${where}„${truncate(first.excerpt, 60)}”${more}) — została zignorowana.`
}
