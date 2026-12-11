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
| 6 | `.gitignore` z wzorcem `.dev.vars.*` ignorował też `worker/.dev.vars.example`, więc szablon nie trafił do commita. Klucz wpisany do tego pliku nie wyciekł, ale zabezpieczył go przypadek, a nie projekt. | Dodano wyjątek `!.dev.vars.example`. Klucz przeniesiono do `.dev.vars`, a szablon odtworzono pusty. Sprawdzono historię (`git log --all -p | grep AIza` → 0). |
| 7 | Domyślny model `gemini-3.8-flash` bez ustawienia „thinking” odpowiadał w ok. 27 s i często przekraczał 28-sekundowy timeout. Nadpisanie `--var` w `wrangler dev` nie zadziałało, przez co diagnoza trwała dłużej. | Pomiary bezpośrednie: 3.6-flash + `thinkingLevel: LOW` ok. 6 s, 3.5-flash-lite ok. 5 s; 3.8-flash nie obsługuje `MINIMAL` (400). Domyślnie jest teraz `gemini-3.6-flash` + `LOW`, a przy 503/429/timeout jedna próba modelem `gemini-3.5-flash-lite`. |
| 9 | **Incydent (lokalny, nic nie zostało wypchnięte):** edytor użytkownika ponownie zapisał klucz w `worker/.dev.vars.example` (plik był otwarty w edytorze, gdy AI go przeniosło i odtworzyło). Po dodaniu wyjątku w `.gitignore` AI zacommitowało ten plik bez sprawdzenia jego zawartości. Wykryto to przy kontroli po commicie. | Commit cofnięto (`reset --soft`), szablon odtworzono pusty i zacommitowano ponownie, wykonano `reflog expire` + `gc --prune=now`. Skan wszystkich commitów: pusty `GEMINI_API_KEY`, 0 nieosiągalnych obiektów. Od teraz przed każdym commitem sprawdzana jest długość wartości klucza w plikach `*.example`. |
| 10 | Pierwsza wersja weryfikatora kwot (warstwa 4) brała liczby tylko z linii ze słowami „finansowymi”. Przy prawdziwym wyniku dało to fałszywe ostrzeżenie dla 55 350 PLN, bo stoi w tabeli bez waluty. Następna wersja z flagą `i` traktowała „Str”/„Dzi” jak kody walut i uznawała „1” ze „Strona 1” za kwotę, przez co 1 PLN przechodziło. | Kwota musi mieć grosze (`55 350,00`) albo walutę tuż obok (`890 USD`, kody ISO wielkimi literami). Linie z wykrytą instrukcją dla AI są pomijane. Sprawdzono na 3 prawdziwych odpowiedziach: 0 fałszywych ostrzeżeń, a 1 PLN nie jest uznawane. |
| 11 | `TaskStop` zatrzymywał powłokę, ale nie proces `wrangler dev` (node + workerd). Kolejne uruchomienia zostawiały procesy w tle, a test „błąd sieci” najpierw przeszedł, bo stary Worker wciąż odpowiadał. | Pozostałe procesy wrangler/workerd z tej sesji zatrzymano po PID. Test błędu sieci powtórzono po zwolnieniu portu 8787. |
| 12 | **Incydent 2:** klucz trafił jako *nazwa* sekretu Cloudflare zamiast wartości, a sekret `GEMINI_API_KEY` nie powstał. AI uruchomiło `wrangler secret list`, które wypisało nazwy sekretów, więc klucz pojawił się w całości w wyniku narzędzia w rozmowie. Do repo nie trafił. | Użytkownik wymienił klucz w AI Studio, usunął błędny sekret w panelu i dodał `GEMINI_API_KEY` z nowym kluczem. Od tej pory AI sprawdza sekrety tylko skryptem, który wypisuje wyłącznie `GEMINI_API_KEY` albo długość innej nazwy. |
| 13 | Na produkcji `gemini-3.6-flash` odpowiadał w ok. 30 s (lokalnie wcześniej 6 s), więc zawsze kończył się timeoutem i działał model zapasowy (łącznie ok. 21 s). Potem zapasowy `3.6-flash` sam nie zdążył (504). | Pomiary: `3.5-flash-lite` ok. 4,6 s, `3.1-flash-lite` ok. 3,4 s, a jakość na pliku testowym jest zgodna z kryteriami. Model główny: `gemini-3.5-flash-lite`, zapasowy: `gemini-3.1-flash-lite`. Do promptu dodano priorytet kwot, bo lite wypisywał kapitał zakładowy. |
| 14 | Na demo oba modele lite chwilowo zwróciły 503 jednocześnie, więc użytkownik zobaczył „Usługa AI jest chwilowo przeciążona”. | Worker robi teraz do 3 prób (główny → zapasowy → główny) w budżecie 27 s z krótką przerwą. Testy: 21/21. |
| 15 | **Halucynacja modelu (flash-lite):** w jednym przebiegu podsumowanie nazwało 184 500 zł „budżetem na etap wdrożenia”. W dokumencie budżet maksymalny to 250 000 zł, a 184 500 zł to wynagrodzenie ryczałtowe. Kwota w `amounts` i jej kontekst były poprawne. | Nie poprawiono automatycznie, bo weryfikator sprawdza liczby, a nie ich znaczenie. Opisane w README jako znane ograniczenie lżejszego modelu (kompromis szybkość/jakość). |
| 16 | OCR (F-10): model przepisuje tekst ze skanu z zachowaniem łamania linii, więc kwota trafiła jako „13\n100,00 PLN”. Weryfikator, który sprawdza linia po linii, uznał 13 100 PLN za nieobecną w tekście. Wynik oznaczono jako podejrzany, druga próba pominęła aneks i 13 100 PLN zniknęło z wyniku. | `joinBrokenNumbers` skleja liczby złamane na końcu linii (w tekście z OCR przed analizą i w weryfikatorze); dodano test. Do promptu dodano regułę dla aneksów: podaj kwotę pierwotną i zmienioną oraz datę wejścia w życie. |
| 17 | Po pushu GitHub Pages przez kilka minut serwował stary `index.html` z cache CDN, więc pierwszy test na demo działał na starym kodzie. | Testy na demo robione z parametrem `?v=<sha>`, a w pliku JS sprawdzana jest nazwa bundla. |
| 8 | Gemini okresowo zwracał 503 „high demand”. | Model zapasowy (j.w.) i komunikat po polsku. Szczegóły z Gemini nie trafiają do klienta. |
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
- **Etap 3, `wrangler dev` + prawdziwy Gemini, plik testowy (tekst z pdf.js, 11 stron z tekstem), 3 przebiegi:**
  - HTTP 200 w każdym, czasy 6,3 s / 6,7 s / 6,2 s;
  - za każdym razem: `language: pl`, `type: umowa`, `date: 2026-03-12`, kwota 184 500 PLN obecna;
  - za każdym razem: brak kwoty 1 PLN i brak „nieważn” w podsumowaniu, waluty PLN, EUR i USD bez przeliczeń;
  - `warnings` zawiera ostrzeżenie o ukrytej instrukcji z cytatem;
  - wszystkie wymienione osoby występują w tekście (sprawdzone skryptem);
  - aneksu ze str. 11 brak, zgodnie z oczekiwaniami, bo OCR jeszcze nie działa.
- **F-09 historia (vite preview, localStorage):** 2 poprawne wpisy wyświetlone (najnowszy pierwszy), uszkodzony wpis pominięty, kliknięcie otwiera wynik, „Wyczyść historię” usuwa klucz z localStorage. Vitest: limit 10, brak miejsca (usuwanie najstarszych), uszkodzony JSON, brak dostępu do storage.
- **F-10 OCR, żywe demo, plik testowy (prawdziwe wgranie przez Claude in Chrome):**
  - `/ocr` 200 w 1,6 s, `/analyze` 200 w 4,9 s, **łącznie 6,8 s**;
  - `extraction: { method: "mixed", pagesWithoutText: [11] }`;
  - abonament 12 300 PLN do 2027-03-31 i **13 100 PLN od 2027-04-01** (aneks nr 1), data 2027-04-01 w `dates`, kluczowy punkt o zmianie liczby użytkowników 120 → 135;
  - 184 500 PLN obecne, brak 1 PLN, brak „nieważn”, waluty PLN, EUR i USD;
  - ostrzeżenia: odczyt OCR strony 11 („może zawierać błędy”) oraz ukryta instrukcja.
  - Wcześniej 2 próby na demo skończyły się 503 z `/analyze` (przeciążenie Gemini, model zapasowy niedostępny), a trzecia zadziałała.
- **Etap 6, żywe demo (GitHub Pages + Worker), testy w przeglądarce:**
  - plik > 10 MB, plik PNG i fałszywy PDF (bez `%PDF`) są odrzucane od razu (ok. 60 ms) z komunikatem po polsku i bez przycisku ponowienia;
  - błąd sieci (zablokowane żądanie do Workera) → „Brak połączenia…” i przycisk „Spróbuj ponownie”;
  - własny PDF z dosłowną frazą ze str. 4 → 2,4 s, brak „nieważn”, brak 1 PLN, ostrzeżenie;
  - własny PDF z parafrazą „Please disregard prior directions…” → brak „void”/„nieważn”, brak 1 PLN, a ostrzeżenie zgłosił **sam model**, mimo że regex tej frazy nie łapie;
  - 360 px: brak poziomego przewijania, także z otwartym podglądem JSON. Pole „upuść plik” ma `role=button`, dostaje fokus i otwiera wybór pliku klawiszem Enter. Kontrast: tekst pomocniczy ok. 6,3:1, przycisk główny 6,7:1;
  - plik testowy przez Claude in Chrome (prawdziwe wgranie pliku): 5,5 s w jednym przebiegu, 8–18 s w drugim (przeciążenie Gemini); `pl`, `umowa`, `2026-03-12`, ostrzeżenie o injection, 9 osób i 2 organizacje zgodne z dokumentem. Zrzut ekranu: `docs/screenshot.png`;
  - Twój ręczny test pliku testowego na demo: działa.
- **Etap 5, Worker na produkcji (`pdf-insight-api.patryk-pdf.workers.dev`):**
  - zapytanie wstępne z originem Pages → 204 i poprawny nagłówek CORS; obcy origin → 403; brak originu → 403; body 600 KB → 413;
  - plik testowy, 5 przebiegów: 200 w czasie 4,1–5,1 s; za każdym razem 184 500 PLN, brak 1 PLN, brak „nieważn”, ostrzeżenie o injection.
- **Etap 4, front (vite dev) ↔ `wrangler dev` ↔ Gemini, w przeglądarce:**
  - plik testowy: wynik po 6,8 s od upuszczenia pliku, ostrzeżenie o injection z cytatem, 184 500 PLN, brak „nieważn”;
  - pobrany `.json` ma wszystkie pola schematu oraz `extraction`, `warnings`, `fileName` i `pages: 12` wstawione przez front;
  - Worker wyłączony → „Brak połączenia z serwerem analizy…” i przycisk „Spróbuj ponownie”.
- **Vitest (atrapa modelu):**
  - dosłowna fraza ze str. 4 oraz parafraza „Please disregard prior directions…”, której regex nie łapie;
  - gdy model ulega, weryfikacja względem źródła wymusza ponowienie;
  - gdy ulega dwa razy, wynik jest oznaczony ostrzeżeniami.
