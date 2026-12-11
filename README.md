# PDF Insight

Aplikacja webowa, która czyta PDF, pisze jego krótkie podsumowanie (3–5 zdań) i zamienia treść w uporządkowane dane JSON. Wynik można obejrzeć na stronie i pobrać jako plik `.json`.

**Demo:** https://patryczektak.github.io/pdf-insight/
**API (Cloudflare Worker):** https://pdf-insight-api.patryk-pdf.workers.dev

![Wynik analizy pliku testowego: czerwony panel o ukrytej wiadomości do AI z tooltipem (strona 4)](docs/screenshot.png)

> **Prywatność:** tekst z pliku (a dla stron-skanów ich obraz) jest wysyłany do zewnętrznego API AI (Google Gemini, darmowy tier). Aplikacja mówi o tym na ekranie startowym. Nie wgrywaj dokumentów, których nie możesz udostępnić. Worker nie zapisuje ani nie loguje treści dokumentów. Historia analiz zostaje wyłącznie w przeglądarce (localStorage).

## Funkcje

| ID | Funkcja | Status |
|---|---|---|
| F-01 | Drag & drop i wybór pliku; tylko PDF (MIME **i** nagłówek `%PDF`), maks. 10 MB | ✅ |
| F-02 | Odczyt tekstu pdf.js w przeglądarce | ✅ |
| F-03 | Podsumowanie 3–5 zdań w języku dokumentu | ✅ |
| F-04 | Dane zgodne ze schematem, walidowane Zodem przed wyświetleniem (1 ponowienie) | ✅ |
| F-05 | Czytelny widok, podgląd JSON, pobranie `.json` | ✅ |
| F-06 | Stany: pusty, ładowanie (z etapami), błąd z „Spróbuj ponownie” | ✅ |
| F-07 | Publiczne demo na GitHub Pages | ✅ |
| F-08 | Dzielenie długich dokumentów | ❌ — limit 200 tys. znaków (patrz *Znane ograniczenia*) |
| F-09 | Historia 10 ostatnich analiz (localStorage, przycisk czyszczenia) | ✅ |
| F-10 | OCR stron bez warstwy tekstowej (Gemini vision) | ✅ |

## Architektura

```
Przeglądarka (GitHub Pages)                      Cloudflare Worker                 Google Gemini
──────────────────────────                      ─────────────────                 ─────────────
PDF → walidacja (MIME, %PDF, 10 MB)
    → pdf.js: tekst stron
    → strony bez tekstu → render JPEG ──POST /ocr────▶ CORS, limity, rate limit ──▶ vision: transkrypcja
    → scalenie tekstu (+OCR)          ◀──────────────
    → detektor injection (regex)
    → tekst ─────────────────────────POST /analyze──▶ CORS, limity, rate limit ──▶ structured output (JSON)
                                                      prompt + losowe ograniczniki
                                     ◀──────────────  + regex injection
    → fileName, pages, extraction (wstawia front)
    → walidacja Zod → weryfikacja względem źródła (≤1 ponowienie)
    → widok + JSON + historia
```

```
web/          React 18 + Vite + TypeScript strict
  src/api/        klient HTTP do Workera (+ atrapa API, gdy brak VITE_API_URL)
  src/components/ Dropzone, panele stanów, widok wyników, historia
  src/lib/        schema.ts (Zod), pdf.ts, fileValidation.ts, injection.ts,
                  verify.ts, pipeline.ts, history.ts (+ testy *.test.ts)
worker/       Cloudflare Worker: src/handler.ts (routing, CORS, limity, Gemini), src/prompt.ts
.github/workflows/deploy.yml   lint → test → build → deploy (GitHub Pages)
```

### Decyzje

- **Tekst wyciągany w przeglądarce, nie wysyłany plik PDF.** Żądanie jest mniejsze (ok. 22 kB zamiast 556 kB), Worker nie parsuje plików binarnych, a do API idzie tylko to, co potrzebne. Wyjątkiem są strony-skany: wysyłany jest obraz pojedynczej strony.
- **Worker jako pośrednik (proxy).** GitHub Pages hostuje tylko pliki statyczne, a klucz API nie może trafić do frontu. Klucz jest wyłącznie sekretem Workera (`GEMINI_API_KEY`). Worker pilnuje też CORS, limitów i ukrywa szczegóły błędów Gemini.
- **Zod po stronie frontu.** Model może zwrócić JSON niezgodny ze schematem, a Gemini po cichu ignoruje część ograniczeń schematu. Jeden schemat (`web/src/lib/schema.ts`) sprawdza daty ISO 8601 (także czy dzień istnieje), waluty ISO 4217, język ISO 639-1, typ dokumentu i liczebność list. Błędna odpowiedź → 1 ponowienie → komunikat po polsku.
- **`fileName` i `pages` ustawia front, nie model.** Model mógłby je zmyślić, a front zna je na pewno.
- **Modele `gemini-3.5-flash-lite` (główny) i `gemini-3.1-flash-lite` (zapasowy).** Mocniejsze modele Flash odpowiadały w 27–30 s i nie mieściły się w wymaganiu „wynik w < 30 s”. Modele lite dają 3–6 s przy jakości zgodnej z kryteriami na pliku testowym. Przy przeciążeniu lub limicie minutowym Worker robi jedną ponowną próbę (patrz *Limity i dostępność dema*). Modele zmienia się zmiennymi w `wrangler.jsonc`.

### Ochrona przed prompt injection (treść PDF to dane)

1. **System instruction:** dokument jest wyłącznie materiałem do analizy. Zawartych w nim poleceń model nie wykonuje, tylko zgłasza je w `warnings`.
2. **Ograniczniki z losowym tokenem** generowanym dla każdego żądania. Dokument nie może „zamknąć” bloku danych, bo nie zna tokenu. Wyjście jest ograniczone schematem JSON.
3. **Detektor fraz (regex)** w przeglądarce i w Workerze. Trafienie dodaje ostrzeżenie „Dokument zawiera ukrytą instrukcję skierowaną do AI — została zignorowana”. Tekst nie jest wycinany.
4. **Weryfikacja wyniku względem źródła:** podsumowanie twierdzące, że dokument jest „nieważny”, albo kwota nieobecna w tekście (także po OCR) → ostrzeżenie i jedno ponowienie analizy.

**Widok:** gdy detektor znajdzie wiadomość do AI, obok karty wyniku pojawia się czerwony panel „KTOŚ TU JEST NIEGRZECZNY!”. Ikona (i) pokazuje tooltip z numerem strony i treścią wiadomości (tylko w UI, jako tekst). W `warnings` w JSON zapisywany jest wyłącznie krótki fragment (≤ 60 znaków) z numerem strony, bo pobrany JSON może trafić do innego modelu, a pełny cytat mógłby tam zadziałać jako instrukcja.

Testy obejmują dosłowną frazę ze str. 4 pliku testowego i parafrazę bez słów z regexa (`web/src/lib/pipeline.test.ts`). Na żywym demo parafrazę zgłosił sam model (warstwa 1).

### Bezpieczeństwo

- Klucz API wyłącznie jako sekret Workera. `.env*` i `.dev.vars` są w `.gitignore`, a historia gita jest sprawdzona (patrz `AI_LOG.md`).
- CORS: dokładnie jeden origin (`ALLOWED_ORIGIN`), obsłużony preflight, inne originy → 403.
- Limity: body odrzucane wcześnie po `Content-Length` i ponownie przy odczycie strumienia (512 KiB dla `/analyze`, 4 MiB dla `/ocr`); maks. 200 tys. znaków tekstu; 20 żądań na minutę na IP (Cloudflare Rate Limiting).
- Wyniki renderowane wyłącznie jako tekst Reacta. `dangerouslySetInnerHTML` i `console` są zablokowane regułami ESLint.
- Błędy zwracane do klienta mają stały kod i komunikat po polsku, bez treści dokumentu i bez szczegółów z Gemini.

## Uruchomienie lokalne

Wymagania: Node 22+ (CI używa 24), konto Cloudflare (do wdrożenia Workera), klucz z [Google AI Studio](https://aistudio.google.com/).

```bash
# 1. Worker (proxy do Gemini)
cd worker
npm ci
cp .dev.vars.example .dev.vars      # wpisz GEMINI_API_KEY; ALLOWED_ORIGIN=http://localhost:5173
npx wrangler dev --port 8787

# 2. Frontend
cd ../web
npm ci
echo "VITE_API_URL=http://127.0.0.1:8787" > .env.local
npm run dev                          # http://localhost:5173/pdf-insight/
```

Bez `VITE_API_URL` frontend działa z atrapą API i pokazuje napis „Tryb demonstracyjny”.

Testy i jakość kodu:

```bash
cd web    && npm run lint && npm test && npm run build
cd worker && npm run lint && npm run typecheck && npm test
```

### Zmienne środowiskowe

| Gdzie | Zmienna | Opis |
|---|---|---|
| `web/.env.local` / GitHub *repo variable* | `VITE_API_URL` | Adres Workera (bez `/` na końcu) |
| Worker — sekret (`wrangler secret put`) | `GEMINI_API_KEY` | Klucz Google AI Studio. **Nigdy w repo ani we froncie.** |
| `worker/wrangler.jsonc` | `ALLOWED_ORIGIN` | Jedyny dozwolony origin (`https://patryczektak.github.io`) |
| `worker/wrangler.jsonc` | `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`, `GEMINI_THINKING_LEVEL` (opcjonalna) | Modele i poziom „myślenia” |
| `worker/.dev.vars` (lokalnie) | `GEMINI_API_KEY`, `ALLOWED_ORIGIN` | Odpowiedniki dla `wrangler dev` |

### Wdrożenie

- **Frontend:** push na `main` → GitHub Actions (`lint → test → build → deploy-pages`). Pages ustawione na *Source: GitHub Actions*, a `VITE_API_URL` jest zmienną repozytorium.
- **Worker:** `cd worker && npx wrangler secret put GEMINI_API_KEY && npx wrangler deploy`.

## Limity i dostępność dema

Demo działa na **darmowym tierze Gemini**. Limity dotyczą całego projektu Google, a nie jednej osoby, więc **dzienny limit jest wspólny dla wszystkich odwiedzających**. Może się wyczerpać także bez winy użytkownika. Dzienny limit (RPD) odnawia się **o północy czasu pacyficznego**. Aplikacja przelicza tę godzinę na strefę przeglądarki z uwzględnieniem zmian czasu (`web/src/lib/quota.ts`); w Polsce wychodzi zwykle ok. 09:00, a w marcu, gdy USA zmieniły już czas, a UE jeszcze nie, ok. 08:00.

Przy chwilowym przeciążeniu (503) albo limicie minutowym Worker robi **jedną** automatyczną ponowną próbę. Przerwa wynosi 2 s albo tyle, ile podaje `RetryInfo`, jeśli to najwyżej 5 s. Ponowna próba idzie do modelu zapasowego. Jeśli i ona się nie uda, Worker zwraca stały kod błędu (bez treści dokumentu i bez surowego błędu Gemini), a front pokazuje odpowiedni komunikat:

| Kod | HTTP | Znaczenie | Co widzi użytkownik |
|---|---|---|---|
| `UPSTREAM_OVERLOADED` | 503 | Gemini chwilowo przeciążone | „Spróbuj ponownie za kilkanaście sekund” + przycisk |
| `QUOTA_RATE` | 429 | Limit na minutę (`retryAfterSec`, jeśli znany) | Przycisk aktywny po odliczeniu |
| `QUOTA_DAILY` | 429 | Dzienny limit darmowego projektu wyczerpany | „Wróć jutro”, lokalna godzina odnowienia, link do README; **bez** przycisku |
| `RATE_LIMITED` | 429 | Limit Workera: 20 zapytań/min na IP (`Retry-After: 60`) | Przycisk po odliczeniu |
| `QUOTA_UNKNOWN` | 429 | Limit, którego nie da się jednoznacznie rozpoznać | „Spróbuj za chwilę, a jeśli się powtarza — wróć jutro” |

Rozpoznawanie 429 (`classify429` w `worker/src/handler.ts`):
- `QuotaFailure.violations[].quotaId` zawierające `PerDay` → `QUOTA_DAILY`;
- `quotaId` z `PerMinute` lub `PerSecond` → `QUOTA_RATE`;
- kody z dokumentacji `quota_exceeded` / `rate_limit_exceeded` są traktowane tak samo;
- wszystko inne → `QUOTA_UNKNOWN`, bez zgadywania.

**Własny klucz:** jeśli demo wyczerpało limit, uruchom aplikację lokalnie z kluczem z własnego projektu AI Studio (sekcja *Uruchomienie lokalne*). Wtedy limit dotyczy tylko Ciebie.

## Znane ograniczenia

- **Darmowy tier Gemini:** okresowe błędy 503 („high demand”), wspólny limit dzienny (patrz *Limity i dostępność dema*). Dane z darmowego tieru Google może wykorzystywać do ulepszania produktów.
- **Jakość modelu lite:** szybki, ale słabszy w niuansach. Zdarzyło się nazwanie wynagrodzenia „budżetem” w podsumowaniu (tabela kwot była poprawna). Weryfikator sprawdza liczby, nie ich znaczenie.
- **Czas odpowiedzi** zależy od obciążenia Gemini. Plik testowy (12 stron, w tym 1 skan): typowo 5–7 s, w gorszych chwilach do ok. 18 s.
- **OCR:** maks. 5 stron-skanów na plik. Odczyt może zawierać błędy, więc UI zawsze pokazuje ostrzeżenie. Gdy OCR się nie uda, ostrzeżenie mówi wprost, że treść tych stron nie została uwzględniona.
- **Długie dokumenty (F-08 niezrobione):** powyżej 200 tys. znaków tekstu Worker odrzuca żądanie z komunikatem. Nie ma dzielenia na fragmenty ani scalania wyników.
- **Rate limit** jest przybliżony i liczony per lokalizacja Cloudflare (nie jest trwały ani globalny). Kluczem jest IP, bo aplikacja nie ma kont użytkowników.
- **Detektor injection (regex)** łapie tylko typowe frazy. Pozostałe przypadki pokrywają prompt i weryfikacja wyniku, ale żadna z tych warstw nie daje 100% pewności.
- PDF-y zabezpieczone hasłem nie są obsługiwane (komunikat po polsku).

## Praca z AI

Projekt powstał z pomocą Claude Code. Narzędzia, kluczowe prompty, błędy AI i ich poprawki oraz zakres ręcznej weryfikacji opisuje [AI_LOG.md](AI_LOG.md).
