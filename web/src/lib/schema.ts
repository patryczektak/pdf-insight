import { z } from 'zod'

/** Dokładnie YYYY-MM-DD i prawdziwa data kalendarzowa (np. odrzuca 2026-02-30). */
export const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Data musi mieć format ISO 8601 (RRRR-MM-DD)')
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`)
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
  }, 'Nieistniejąca data')

export const DOCUMENT_TYPES = ['faktura', 'umowa', 'oferta', 'raport', 'inne'] as const

const nonEmpty = z.string().trim().min(1)

export const analysisSchema = z.looseObject({
  document: z.looseObject({
    fileName: nonEmpty,
    pages: z.number().int().positive(),
    language: z.string().regex(/^[a-z]{2}$/, 'Kod języka ISO 639-1 (2 małe litery)'),
    type: z.enum(DOCUMENT_TYPES),
    title: nonEmpty.nullable(),
    date: isoDate.nullable(),
  }),
  summary: nonEmpty,
  keyPoints: z.array(nonEmpty).min(3).max(7),
  entities: z.looseObject({
    organizations: z.array(nonEmpty),
    people: z.array(nonEmpty),
  }),
  amounts: z
    .array(
      z.looseObject({
        value: z.number().finite(),
        currency: z.string().regex(/^[A-Z]{3}$/, 'Kod waluty ISO 4217 (3 wielkie litery)'),
        context: nonEmpty,
      }),
    )
    .max(15),
  dates: z.array(z.looseObject({ date: isoDate, context: nonEmpty })).max(15),
  keywords: z.array(nonEmpty),
  // Dozwolone rozszerzenia schematu
  extraction: z
    .looseObject({
      method: z.enum(['text', 'ocr', 'mixed']),
      pagesWithoutText: z.array(z.number().int().positive()),
    })
    .optional(),
  warnings: z.array(z.string()).optional(),
})

export type Analysis = z.infer<typeof analysisSchema>

export type ValidationResult = { ok: true; data: Analysis } | { ok: false; issues: string[] }

export function validateAnalysis(input: unknown): ValidationResult {
  const r = analysisSchema.safeParse(input)
  if (r.success) return { ok: true, data: r.data }
  return {
    ok: false,
    issues: r.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`),
  }
}
