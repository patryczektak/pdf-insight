# AI_LOG — PDF Insight

Dziennik prowadzony na bieżąco w trakcie pracy.

## Narzędzia

- **Claude Code (Claude Desktop, model Claude Opus 5.5)** — generowanie kodu, uruchamianie lint/test/build, testy w przeglądarce wbudowanej w aplikację.
- **Google Gemini API (AI Studio)** — model analizujący dokumenty (od etapu 3).

## Kluczowe prompty

1. Zlecenie główne `02_Prompt_dla_Claude_Desktop.md` (architektura, schemat, wymagania MUST/SHOULD, kolejność etapów).
2. Druga wersja zlecenia, w której doszła warstwowa obrona przed prompt injection. Pierwsza wersja nie uwzględniała ukrytej instrukcji na str. 4 pliku testowego, więc ten test dopisano później.
3. Uwagi do etapu 2: sprawdzać kwoty względem tekstu **po** scaleniu z OCR. W teście Vitest użyć dosłownej frazy ze str. 4 oraz parafrazy bez słów z regexa.

## Źródła dokumentacji (etap 3, 2026-12-10)

Context7 pominięto na prośbę użytkownika. Strony czytał podagent `web-fetch`. Adresy ai.google.dev przekierowują (301) na aistudio.google.com.

- **Model:** aistudio.google.com/docs/models + /docs/pricing. Wybrano `gemini-3.8-flash`: najnowszy stabilny model „Flash”, który w cenniku ma wejście i wyjście „Free of charge”. Uwaga: strona modeli nazywa go „previous-generation”, a cennik „most intelligent Flash”, czyli opisy są sprzeczne. Model ustawia się zmienną `GEMINI_MODEL`, więc można go zmienić bez zmian w kodzie.
- **Endpoint i nagłówek:** aistudio.google.com/api-reference/generate-content. `POST /v1beta/models/{model}:generateContent`, klucz w nagłówku `x-goog-api-key` (nie w URL), pola `systemInstruction`, `contents`, `generationConfig`, `thinkingConfig.thinkingLevel`.
- **Structured output:** `generationConfig.responseMimeType = "application/json"` + `responseJsonSchema`. Strona structured-output opisuje już nowe Interactions API (`response_format`). Pola dla generateContent wzięto z referencji API. Nieobsługiwane słowa kluczowe schematu (np. `minLength`) są po cichu pomijane, dlatego i tak walidujemy wynik Zodem.
- **Rate limit:** developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/. Tablica `ratelimits` z polami `name`, `namespace_id` (string z liczbą), `simple.limit`, `simple.period` (tylko 10 lub 60 s). W kodzie `env.X.limit({ key })` → `{ success }`. Limit jest przybliżony i liczony per lokalizacja Cloudflare. Dokumentacja odradza IP jako klucz, ale aplikacja nie ma kont użytkowników, więc kluczem jest `CF-Connecting-IP` (zgodnie ze zleceniem). Ograniczenie opisano w README.
- **Limity RPM/RPD darmowego tieru:** strona rate-limits nie podaje liczb dla modeli Flash. Do sprawdzenia w panelu AI Studio.

## Gdzie AI się pomyliło / co trzeba było poprawić

| # | Problem | Jak poprawiono |
|---|---------|----------------|
| 1 | `npm create vite` (react-ts) wygenerował React 19, oxlint i TypeScript 7, a zlecenie wymaga React 18 i ESLint. | Przypięto `react@18`, `typescript@~5.9`, oxlint zastąpiono ESLint + typescript-eslint + Prettier. |
| 2 | Pierwsza ekstrakcja pdf.js sklejała fragmenty spacją, przez co polskie znaki rozbijały się: „wcze ś niejsze”, „niewa ż na”. To osłabiało też detektor injection. | Sprawdzono surowe elementy `getTextContent()`: spacje są w nich osobnymi elementami. Fragmenty łączone są teraz bez separatora (`joinTextItems`), dodano test. |
| 3 | Użyto `doc.destroy()`, którego nie ma w typach pdfjs-dist v6 (błąd TS). | Zwalniane jest teraz `loadingTask.destroy()`. |
| 4 | Odczyt `useRef` podczas renderu (reguła `react-hooks/refs`). | Plik do ponowienia przeniesiono do stanu błędu. |
| 5 | Komunikat dla pliku 10 MB + 5 B brzmiał „Plik ma 10,0 MB. Maksymalny rozmiar to 10 MB” (zaokrąglenie w dół). | Rozmiar zaokrąglany jest w górę do 0,1 MB. |

## Weryfikacja ręczna

- Plik testowy, build produkcyjny pod `/pdf-insight/` (vite preview):
  - worker pdf.js ładuje się poprawnie (import `?url`);
  - odczytano 12 stron, strona 11 wykryta jako pusta (skan);
  - fraza ze str. 4 wykryta i pokazana jako ostrzeżenie.
- Odrzucane pliki:
  - fałszywy PDF (MIME `application/pdf`, ale bez nagłówka `%PDF`);
  - PNG;
  - plik powyżej 10 MB.
- Widok 360 px: brak poziomego przewijania.
