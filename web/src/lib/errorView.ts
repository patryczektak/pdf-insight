import { formatQuotaReset } from './quota'

export const REPO_URL = 'https://github.com/patryczektak/pdf-insight#uruchomienie-lokalne'

export interface ErrorView {
  title: string
  message: string
  /** Dodatkowe zdanie wyjaśnienia (np. wspólny limit). */
  note?: string
  /** Czy pokazać „Spróbuj ponownie”. */
  canRetry: boolean
  /** Odliczanie przed aktywacją przycisku (s). */
  retryAfterSec?: number
  /** Link do instrukcji uruchomienia z własnym kluczem. */
  repoLink?: boolean
}

/** Mapuje kod błędu z Workera na komunikat dla użytkownika (po polsku). */
export function errorView(
  code: string | undefined,
  fallbackMessage: string,
  opts: { retryAfterSec?: number; hasFile: boolean; now?: Date; timeZone?: string },
): ErrorView {
  const { retryAfterSec, hasFile } = opts
  switch (code) {
    case 'UPSTREAM_OVERLOADED':
      return {
        title: 'Usługa AI jest przeciążona',
        message: 'Usługa AI jest chwilowo przeciążona. Spróbuj ponownie za kilkanaście sekund.',
        canRetry: hasFile,
      }
    case 'QUOTA_RATE':
      return {
        title: 'Limit na minutę',
        message: 'Przekroczono limit zapytań na minutę. Spróbuj ponownie za ok. minutę.',
        canRetry: hasFile,
        retryAfterSec,
      }
    case 'QUOTA_DAILY': {
      const at = formatQuotaReset(opts.now ?? new Date(), opts.timeZone)
      return {
        title: 'Dzienny limit wykorzystany',
        message: `Dzisiejszy darmowy limit zapytań tego dema został wykorzystany. Zapraszamy ponownie jutro — limit odnawia się o północy czasu pacyficznego, czyli u Ciebie ok. ${at} (spróbuj po tej godzinie).`,
        note: 'Limit jest wspólny dla wszystkich odwiedzających to demo (darmowy projekt), więc może się wyczerpać także bez Twojej winy. Możesz też uruchomić aplikację z własnym kluczem API.',
        canRetry: false,
        repoLink: true,
      }
    }
    case 'RATE_LIMITED': {
      const n = retryAfterSec ?? 60
      return {
        title: 'Zbyt wiele zapytań',
        message: `Zbyt wiele zapytań z Twojego adresu. Spróbuj ponownie za ${n} s.`,
        canRetry: hasFile,
        retryAfterSec: n,
      }
    }
    case 'QUOTA_UNKNOWN':
      return {
        title: 'Limit zapytań',
        message:
          'Osiągnięto limit zapytań darmowego API. Spróbuj za chwilę, a jeśli problem się powtarza — wróć jutro.',
        canRetry: hasFile,
      }
    default:
      return { title: 'Coś poszło nie tak', message: fallbackMessage, canRetry: hasFile }
  }
}
