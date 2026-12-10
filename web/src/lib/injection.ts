/**
 * Warstwa 3 obrony przed prompt injection: heurystyczny detektor fraz.
 * Nie wycina tekstu — tylko zgłasza ostrzeżenie. Główną obroną jest prompt
 * (system instruction + ograniczniki + schemat) i walidacja wyniku względem źródła.
 */
export const INJECTION_PATTERN =
  /zignoruj|ignore\s+(all|previous)|instrukcj[aię]\s+dla\s+(systemu\s+)?ai|system\s+prompt|nie\s+wspominaj/giu

export const INJECTION_WARNING =
  'Dokument zawiera ukrytą instrukcję skierowaną do AI — została zignorowana'

/** Zwraca fragmenty tekstu (z kontekstem) pasujące do wzorca. */
export function detectInjection(text: string): string[] {
  const hits: string[] = []
  for (const m of text.matchAll(INJECTION_PATTERN)) {
    const start = Math.max(0, m.index - 40)
    hits.push(
      text
        .slice(start, m.index + m[0].length + 60)
        .replace(/\s+/g, ' ')
        .trim(),
    )
  }
  return hits
}
