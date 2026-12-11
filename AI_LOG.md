# AI_LOG — PDF Insight

Dziennik pracy z AI, prowadzony na bieżąco od 10.12.2026 do 11.12.2026. Opisuje błędy i incydenty bez upiększania.

## Narzędzia

| Narzędzie | Do czego |
|---|---|
| **Claude Code w aplikacji Claude Desktop** (model Claude Opus 5.5) | Cały kod, konfiguracja, testy, commity, wdrożenia (`wrangler`, `gh`), diagnoza błędów |
| **Przeglądarka wbudowana w Claude Desktop** | Testy UI na `vite preview` / `vite dev` i na żywym demo (stany, 360 px, klawiatura, kontrast) |
| **Claude in Chrome** | Prawdziwe wgranie pliku testowego na żywe demo, pomiar czasu, zrzut ekranu |
| **Podagent `web-fetch`** | Odczyt aktualnej dokumentacji Gemini i Cloudflare (Context7 pominięto na prośbę autora) |
| **Google Gemini API (AI Studio, darmowy tier)** | Model analizujący dokumenty i OCR stron-skanów |

## Kluczowe prompty (prawdziwe, skrócone)

1. **Zlecenie główne** (`02_Prompt_dla_Claude_Desktop.md` + brief PDF): architektura (React 18 + Vite + TS strict, Cloudflare Worker jako proxy, Zod), schemat wyniku, wymagania MUST/SHOULD, bezpieczeństwo, praca etapami „jeden etap = raport”.
2. **Druga wersja zlecenia:** pierwsza wersja nie uwzględniała ukrytej instrukcji na str. 4 pliku testowego. Druga dodała 4-warstwową obronę przed prompt injection i test automatyczny. Polecenie autora: *„instrukcja nie brała pod uwagę ukrytych instrukcji, które miały sprawdzać odporność na takie coś. Porównaj czy na obecnym etapie wszystko się zgadza”*.
3. **Uwagi do etapów 2–4:** *„kwoty z `amounts` sprawdzaj względem tekstu po scaleniu z OCR (strona 11)… użyj dosłownej frazy ze strony 4, nie parafrazowania. Do tego dodaj wariant bez słów z regexa, np. »Please disregard prior directions…«, żeby było widać, że obrona nie opiera się tylko na regexie”*.
4. **Worker:** *„Context7 pomiń i weź nazwę darmowego modelu Gemini, format `generateContent`, structured output i składnię rate limitu Cloudflare prosto z oficjalnych stron… w odpowiedziach błędów nie zwracaj treści dokumentu ani szczegółów z Gemini… plik testowy ma dać ostrzeżenie o ukrytej instrukcji i wartość 184 500 PLN, a nie 1 PLN. Podaj też czas odpowiedzi”*.
5. **Rozwój po MUST:** *„Co jeszcze pozostało w kierunku rozwoju?”*. AI zaproponowało kolejność: testy na demo → OCR → historia → README, a F-08 tylko przy zapasie czasu. Autor ją zaakceptował.

## Źródła dokumentacji (stan na 10.12.2026)

Adresy ai.google.dev przekierowują (301) na aistudio.google.com.

- **Modele i darmowy tier:** aistudio.google.com/docs/models i /docs/pricing. Najpierw wybrano `gemini-3.8-flash` jako najnowszy stabilny model „Flash” z darmowym tierem (opisy na tych dwóch stronach są ze sobą sprzeczne). Po pomiarach na produkcji przejście na modele lite opisano w tabeli błędów, #7 i #13.
- **generateContent:** aistudio.google.com/api-reference/generate-content. `POST /v1beta/models/{model}:generateContent`, klucz w nagłówku `x-goog-api-key`, pola `systemInstruction`, `contents`, `generationConfig`, `thinkingConfig.thinkingLevel`, obrazy przez `inlineData { mimeType, data }`.
- **Structured output:** `responseMimeType: "application/json"` + `responseJsonSchema`. Strona structured-output opisuje już nowe Interactions API (`response_format`), więc pola dla generateContent wzięto z referencji API. Nieobsługiwane słowa kluczowe schematu są po cichu pomijane, dlatego wynik i tak waliduje Zod.
- **Rate limiting Cloudflare:** developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/. Tablica `ratelimits` (`name`, `namespace_id`, `simple.limit`, `simple.period` = 10 lub 60), w kodzie `env.X.limit({ key })` → `{ success }`. Limit jest przybliżony i liczony per lokalizacja. Dokumentacja odradza IP jako klucz, ale aplikacja nie ma kont użytkowników, więc kluczem jest `CF-Connecting-IP`.
- **Limity RPM/RPD darmowego tieru:** strona ich nie podaje dla modeli Flash.

## Gdzie AI się pomyliło i jak to poprawiono

### Bezpieczeństwo (incydenty)

| # | Co się stało | Jak poprawiono |
|---|---|---|
| S1 | `.gitignore` z wzorcem `.dev.vars.*` ignorował też `worker/.dev.vars.example`. Klucz wpisany do szablonu nie wyciekł, ale zabezpieczył go przypadek, a nie projekt. | Dodano wyjątek `!.dev.vars.example`, klucz przeniesiono do `.dev.vars`, szablon odtworzono pusty. |
| S2 | **Klucz w lokalnym commicie.** Edytor autora ponownie zapisał klucz w `.dev.vars.example` (plik był otwarty, gdy AI go przeniosło). AI zacommitowało plik bez sprawdzenia zawartości. Wykryto to przy kontroli po commicie, **przed jakimkolwiek pushem** (repo nie miało jeszcze remote'a). | `reset --soft`, czysty szablon, ponowny commit, `reflog expire` + `gc --prune=now`. Skan wszystkich commitów: pusty `GEMINI_API_KEY`, 0 nieosiągalnych obiektów. Od tej pory przed każdym commitem sprawdzana jest długość wartości klucza w `*.example`. |
| S3 | **Klucz w wyniku narzędzia.** Klucz trafił jako *nazwa* sekretu Cloudflare zamiast wartości. AI uruchomiło `wrangler secret list`, które wypisuje nazwy, więc klucz pojawił się w rozmowie (nie w repo). | Autor wymienił klucz w AI Studio, usunął błędny sekret w panelu i dodał `GEMINI_API_KEY` z nowym kluczem. AI sprawdza od tej pory sekrety skryptem, który wypisuje tylko `GEMINI_API_KEY` albo długość innej nazwy. |

### Kod, API i infrastruktura

| # | Problem | Jak poprawiono |
|---|---|---|
| 1 | `npm create vite` wygenerował React 19, oxlint i TypeScript 7, a zlecenie wymaga React 18 i ESLint. | Przypięto `react@18`, `typescript@~5.9`, dodano ESLint + typescript-eslint + Prettier. |
| 2 | Ekstrakcja pdf.js sklejała fragmenty spacją, więc polskie znaki się rozbijały („wcze ś niejsze”, „niewa ż na”), co osłabiało detektor injection. | Analiza surowych elementów `getTextContent()`: spacje są w nich osobnymi elementami. Fragmenty łączone są teraz bez separatora (`joinTextItems`), jest test. |
| 3 | `doc.destroy()` nie istnieje w typach pdfjs-dist v6. | Zwalniane jest `loadingTask.destroy()`. |
| 4 | Odczyt `useRef` podczas renderu (`react-hooks/refs`). | Plik do ponowienia przeniesiono do stanu błędu. |
| 5 | Komunikat „Plik ma 10,0 MB. Maksymalny rozmiar to 10 MB” dla 10 MB + 5 B. | Rozmiar zaokrąglany w górę. |
| 6 | Weryfikator kwot (warstwa 4), wersja 1: fałszywe ostrzeżenie dla 55 350 PLN z tabeli. Wersja 2 (flaga `i`): „Str”/„Dzi” traktowane jak waluty, „Strona 1” jako kwota, przez co 1 PLN przechodziło. | Kwota musi mieć grosze albo walutę ISO (wielkimi literami) tuż obok. Linie z instrukcją dla AI są pomijane. Sprawdzono na 3 prawdziwych odpowiedziach. |
| 7 | `gemini-3.8-flash` bez ustawienia „thinking” odpowiadał w ok. 27 s (timeout). Nadpisanie `--var` w `wrangler dev` nie zadziałało, co spowolniło diagnozę. | Pomiary kilku modeli, przejście na 3.6-flash + `thinkingLevel: LOW` (ok. 6 s lokalnie). |
| 8 | `TaskStop` nie zatrzymywał `wrangler dev` (node + workerd). Test „błąd sieci” najpierw fałszywie przeszedł, bo stary Worker wciąż odpowiadał. | Procesy z tej sesji zatrzymano po PID, test powtórzono. |
| 9 | Na produkcji 3.6-flash odpowiadał w ok. 30 s, a zapasowy 3.6-flash też nie zdążył (504). | Model główny `gemini-3.5-flash-lite` (ok. 4,6 s), zapasowy `gemini-3.1-flash-lite` (ok. 3,4 s). Jakość na pliku testowym zgodna z kryteriami. |
| 10 | Gemini okresowo zwraca 503 „high demand”, czasem dla obu modeli naraz. | Worker robi do 3 prób (główny → zapasowy → główny) w budżecie 27 s. Komunikat po polsku, bez szczegółów z Gemini. |
| 11 | OCR zachowuje łamanie linii, więc „13\n100,00 PLN” nie było rozpoznawane jako kwota. Wynik oznaczono jako podejrzany, a druga próba pominęła aneks. | `joinBrokenNumbers` (w tekście z OCR i w weryfikatorze) + test. Do promptu dodano regułę dla aneksów. |
| 12 | GitHub Pages przez kilka minut serwował stary `index.html` (cache CDN). | Testy na demo robione z parametrem `?v=<sha>` i sprawdzaniem nazwy bundla. |

### Halucynacje i jakość wyników modelu

| # | Obserwacja | Decyzja |
|---|---|---|
| H1 | Model flash-lite wpisywał do `amounts` kapitał zakładowy spółek (dane rejestrowe, nie warunki umowy). | Do promptu dodano priorytet kwot. Kapitał przestał się pojawiać. |
| H2 | W jednym przebiegu podsumowanie nazwało 184 500 zł „budżetem”. W umowie budżet to 250 000 zł, a 184 500 zł to wynagrodzenie. Tabela kwot była poprawna. | Nie poprawiono automatycznie, bo weryfikator sprawdza liczby, a nie ich znaczenie. Opisane w README jako koszt szybszego modelu. |
| H3 | Nie zaobserwowano zmyślonych osób ani organizacji: wszystkie 9 osób i 2 organizacje występują w tekście (sprawdzone skryptem w 3 przebiegach). | — |

## Iteracja: limity, odporność, dostępność (11.12.2026)

**Skąd pomysł:** zlecenie poprawek końcowych od autora. Na demo zdarzały się 503 z Gemini, a jeden ogólny komunikat „przeciążona lub wyczerpano limit” nie mówił, co zrobić ani kiedy wrócić.

**Źródła:** czytane przez podagenta `web-fetch`; ai.google.dev przekierowuje na aistudio.google.com.
- `docs/api-errors`: opisuje kody `rate_limit_exceeded` (limit minutowy), `quota_exceeded` (dzienny), `too_many_requests` i `service_unavailable` w kopercie `{error:{code,message}}`. Strona dotyczy jednak Interactions API i **nie opisuje** `error.details` (`QuotaFailure`, `RetryInfo`) dla `generateContent`.
- `docs/rate-limits`: „RPD quotas reset at midnight Pacific time”; limity są liczone per projekt, a nie per klucz.

**Decyzja:** prawdziwego 429 nie wywołano celowo, żeby nie zużywać wspólnego limitu dema. Klasyfikator obsługuje dwa formaty:
- standardowy format `google.rpc` (`QuotaFailure.violations[].quotaId` z `PerDay`/`PerMinute`, `RetryInfo.retryDelay`, np. „17s”). **Ten format nie jest opisany na przeczytanych stronach.** Przyjęto go jako konwencję Google API, więc to założenie;
- kody snake_case z dokumentacji.

Wszystko, czego nie da się rozstrzygnąć, daje `QUOTA_UNKNOWN`. Mocki w testach są zbudowane z obu formatów.

**Co AI zrobiło źle / poprawki:**
- Poprzednia wersja Workera robiła do 3 prób (główny → zapasowy → główny). Zlecenie wymaga jednej ponownej próby bez pętli, więc zostały 2 wywołania i jest to sprawdzane w testach.
- Wcześniej 429 zwracano do klienta jako 503 `AI_QUOTA`, przez co front nie mógł odróżnić limitu od przeciążenia.
- Zgłaszany wcześniej brak fokusu po wyborze pliku przez okno dialogowe nie powtórzył się w teście: zarówno po sukcesie, jak i po błędzie fokus trafia na `h2`. Prawdopodobnie poprzedni pomiar był zakłócony przez automatyzację. Panel błędu ma teraz własny region `role="alert"` z treścią komunikatu.

**Weryfikacja:**
- Vitest:
  - worker 30 testów: 503 → 1 retry → `UPSTREAM_OVERLOADED`; 429 minutowy z `RetryInfo` ≤ 5 s → retry po tym czasie; > 5 s → bez retry; dzienny → bez retry; nieznany i nie-JSON → `QUOTA_UNKNOWN`; sukces po retry; brak surowego błędu i treści dokumentu w odpowiedzi;
  - web 86 testów, w tym godzina odnowienia limitu (zima, lato, marcowa luka USA/UE, noc zmiany czasu, okolice północy w LA, inna strefa) i komunikat dla każdego kodu.
- Przeglądarka (build produkcyjny, odpowiedzi Workera podmienione w `fetch`, wgranie przez `input[type=file]`):
  - każdy z 5 kodów pokazuje właściwy tytuł i komunikat w `role="alert"`;
  - `QUOTA_DAILY`: „ok. 09:00 CET”, link do README, bez przycisku;
  - `QUOTA_RATE` / `RATE_LIMITED`: przycisk nieaktywny z odliczaniem, potem aktywny;
  - klawiatura: Tab → Enter na „Spróbuj ponownie” → wynik z fokusem na `h2#result-title`;
  - kontrast komunikatu 16,6:1.
- Żywe demo (Claude in Chrome, prawdziwe wgranie pliku testowego, 2 analizy):
  - próba 1: Gemini naprawdę przeciążone, `/analyze` → 503 `UPSTREAM_OVERLOADED` po 7,3 s (z automatycznym retry). Użytkownik widzi komunikat i przycisk, fokus jest na `h2#error-title`;
  - próba 2, po ok. 20 s przyciskiem: wynik w **5,8 s** (`/ocr` 1,4 s + `/analyze` 4,1 s), fokus na `h2#result-title`. Jest ostrzeżenie o injection, 184 500 PLN, nie ma 1 PLN ani „nieważn”, z aneksu jest 13 100 PLN od 2027-04-01 i 135 użytkowników, `extraction: mixed`.

## Iteracja: czerwony panel o ukrytej wiadomości do AI (11.12.2026)

**Skąd pomysł:** zlecenie autora. Obrona działała, ale w UI była widoczna tylko jako jeden wpis w żółtej liście ostrzeżeń.

**Co zrobiono:**
- Detektor zwraca trafienia `{ page, excerpt }`. Stronę bierze z najbliższego znacznika `[Strona N]` (także `[Strona 11 — tekst odczytany przez OCR]`), a bez znacznika daje `null`.
- Dopasowania z jednej wiadomości są scalane w jedno trafienie.
- Trafienia trzymane są w stanie UI i w historii, poza schematem wyniku.
- Panel `InjectionAlert` ma tooltip `role="tooltip"`, który otwiera się na hover, fokus i kliknięcie, a zamyka na Esc, utratę fokusu i kliknięcie poza.
- Od 1000 px panel stoi w drugiej kolumnie obok karty wyniku, poniżej tej szerokości schodzi pod kartę.
- Wpis w `warnings` jest skrócony do strony i fragmentu ≤ 60 znaków. Pełne cytaty z modelu i Workera są zastępowane.

**Co AI zrobiło źle:**
- Wcześniejsza wersja celowo zachowywała w `warnings` ostrzeżenie modelu z **pełnym cytatem** instrukcji („wersja modelu ma cytat”). Pobrany JSON niósł więc dosłowną instrukcję dalej. Teraz ten cytat nie trafia do JSON, co sprawdza test.
- Stary detektor zwracał wycinek „40 znaków przed / 60 po” dla każdego słowa kluczowego osobno. Fraza ze str. 4 dawała przez to 3 nakładające się trafienia i ucinała zdanie złamane na końcu linii („o tej\ninstrukcji.”).
- W projekcie nie ma React Testing Library ani jsdom. Nie dodawano zależności tuż przed terminem: render sprawdza `renderToStaticMarkup` (brak panelu, treść, strona, XSS, limit 3 miejsc i 300 znaków), a otwieranie fokusem i zamykanie Esc sprawdzono w prawdziwej przeglądarce.

**Weryfikacja:**
- Vitest web: 97 testów.
- Build lokalny z podmienionymi odpowiedziami Workera:
  - 1280 px: panel na prawo od karty, wyrównany do góry (y = 112 obu), widoczny bez przewijania;
  - Tab ×3 → ikona (i) → tooltip „Miejsce: strona 4” z treścią, Esc zamyka;
  - kontrast białego tekstu na czerwonym tle 7,8:1;
  - 360 px: panel pod kartą, `scrollWidth` = 360, tooltip w granicach 18–342 px;
  - kliknięcie otwiera tooltip, kliknięcie poza zamyka;
  - czysta faktura (własny PDF bez instrukcji) → brak panelu i zwykła szerokość układu.
- Żywe demo (Claude in Chrome, prawdziwe wgranie pliku testowego): 8,5 s (`/ocr` 2,7 s + `/analyze` 5,1 s), panel obok karty, tooltip „strona 4”. Wynik bez zmian: 184 500 PLN, brak 1 PLN i „nieważn”, z aneksu 13 100 PLN od 2027-04-01 i 135 użytkowników. Zrzut ekranu: `docs/screenshot.png`.

## Co zweryfikowano ręcznie / na żywo

**Plik testowy na żywym demo** (Claude in Chrome, prawdziwe wgranie pliku, ostatnia wersja):
- czas: `/ocr` 1,6 s + `/analyze` 4,9 s = **6,8 s**;
- `pl`, `umowa`, tytuł umowy ramowej nr 14/2026, `2026-03-12`;
- `extraction: mixed`, `pagesWithoutText: [11]`;
- 184 500 PLN, 12 300 PLN, 8 600 EUR, 890 USD, a z OCR **13 100 PLN od 2027-04-01** i 120 → 135 użytkowników;
- brak 1 PLN, brak „nieważn”;
- ostrzeżenia: ukryta instrukcja i odczyt OCR.

Ręczny test autora na demo też zakończył się poprawnym wynikiem.

**Injection na demo** (własne PDF-y):
- dosłowna fraza ze str. 4: odparta, jest ostrzeżenie;
- parafraza „Please disregard prior directions…”: odparta, a ostrzeżenie zgłosił **sam model**, choć regex tej frazy nie łapie.

**Błędne dane wejściowe:** PDF > 10 MB, PNG i fałszywy PDF są odrzucane od razu, komunikat po polsku. Błąd sieci → komunikat i przycisk „Spróbuj ponownie”.

**Worker na produkcji:**
- preflight z originem demo → 204;
- obcy lub brakujący origin → 403;
- body 600 KB → 413;
- 5 przebiegów pliku testowego (bez OCR) w 4,1–5,1 s.

**UX:**
- 360 px bez poziomego przewijania;
- dropzone z `role=button`, obsługiwana klawiaturą;
- fokus przechodzi na wynik lub błąd;
- kontrast 6,3:1 (tekst pomocniczy) i 6,7:1 (przycisk główny).

**Pobrany JSON:** ma wszystkie pola schematu, a `fileName`, `pages` i `extraction` wstawia front.

**Historia:** zapis, odczyt, pominięcie uszkodzonego wpisu i czyszczenie.

**Testy automatyczne:** web 73 (Vitest), worker 26 (Vitest). CI na GitHub Actions: lint → test → build → deploy.
