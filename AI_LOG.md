# AI_LOG — PDF Insight

Dziennik prowadzony na bieżąco w trakcie pracy.

## Narzędzia

- **Claude Code (Claude Desktop, model Claude Opus 5.5)** — generowanie kodu, uruchamianie lint/test/build, testy w przeglądarce wbudowanej w aplikację.
- **Google Gemini API (AI Studio)** — model analizujący dokumenty (od etapu 3).

## Kluczowe prompty

1. Zlecenie główne `02_Prompt_dla_Claude_Desktop.md` (architektura, schemat, wymagania MUST/SHOULD, kolejność etapów).
2. Druga wersja zlecenia, w której doszła warstwowa obrona przed prompt injection. Pierwsza wersja nie uwzględniała ukrytej instrukcji na str. 4 pliku testowego, więc ten test dopisano później.
3. Uwagi do etapu 2: sprawdzać kwoty względem tekstu **po** scaleniu z OCR. W teście Vitest użyć dosłownej frazy ze str. 4 oraz parafrazy bez słów z regexa.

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
