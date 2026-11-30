# Klient MCP LocalCommander

Połącz **Claude Desktop, Claude Code, Cursor lub Codex** z urządzeniami przypisanymi do Twojego konta [LocalCommander](https://localcommander.com.pl).

[English](README.md) · [Połącz urządzenie](https://localcommander.com.pl/connect) · [Wydania](https://github.com/Arcix3122/localcommander-mcp/releases)

## Szybki start

Potrzebujesz **Node.js 22.12 lub nowszego**, konta LocalCommander oraz zainstalowanego i połączonego agenta na urządzeniu, które jest online. Pakiet konfiguruje klienta AI — aplikację na urządzeniu instalujesz i łączysz przez [oficjalną stronę](https://localcommander.com.pl/connect).

Wersja **0.1.0** jest udostępniana przez GitHub Releases. Publikacja w rejestrze npm oczekuje na autoryzację; krótka komenda `npx localcommander@0.1.0` nie jest jeszcze drogą instalacji. Użyj paczki konkretnego wydania:

```sh
npx -y https://github.com/Arcix3122/localcommander-mcp/releases/download/v0.1.0/localcommander-0.1.0.tgz setup
```

Wybierz klienta w menu. Możesz też podać go od razu:

```sh
npx -y https://github.com/Arcix3122/localcommander-mcp/releases/download/v0.1.0/localcommander-0.1.0.tgz setup --client cursor
```

Aby mieć krótkie polecenie na stałe:

```sh
npm install -g https://github.com/Arcix3122/localcommander-mcp/releases/download/v0.1.0/localcommander-0.1.0.tgz
localcommander setup
localcommander doctor
```

### Homebrew na macOS i Linux

Publiczny tap projektu instaluje klienta wraz z wymaganą wersją Node:

```sh
brew install arcix3122/localcommander/localcommander
localcommander setup
```

Formuła korzysta z konkretnego wydania GitHub i pliku blokującego wersje zależności; oba pliki mają sprawdzane sumy kontrolne. Instalacja, testy CLI i konfiguracji, ścisły audyt online oraz kontrola stylu przeszły na macOS arm64 i Linux x86_64. [Repozytorium tapu i wyniki weryfikacji](https://github.com/Arcix3122/homebrew-localcommander). Te kontrole nie obejmują logowania na konto ani wykonywania narzędzi urządzenia.

### Wybierz klienta AI

| Klient | Polecenie po instalacji | Co następuje dalej |
| --- | --- | --- |
| Claude Desktop | `localcommander setup --client claude-desktop` | Konfiguracja mostka stdio; zamknij i otwórz Claude, następnie zaloguj się w przeglądarce |
| Claude Code | `localcommander setup --client claude-code` | Konfiguracja HTTP przez zainstalowane CLI Claude, dla użytkownika; zaloguj się przez `/mcp` |
| Cursor | `localcommander setup --client cursor` | Konfiguracja HTTP w `~/.cursor/mcp.json`; włącz serwer i zaloguj się w ustawieniach MCP |
| Codex | `localcommander setup --client codex` | Konfiguracja przez zainstalowane CLI Codex; dokończ logowanie lub uruchom `codex mcp login localcommander` |

Zaloguj się na **to samo konto LocalCommander**, z którym połączone jest urządzenie. Jako pierwszy test poproś AI o pokazanie urządzeń LocalCommander. Zapis konfiguracji nie jest jeszcze potwierdzeniem działania urządzenia.

Sam klient uruchamia się na Windows, macOS i Linux. Możliwości urządzenia zależą od jego osobnego agenta: Windows jest główną wersją desktopową, macOS i Linux mają osobne wersje beta, a Android jest osobnym prototypem. Klient na Linuxie nie dodaje do niego funkcji interfejsu Windows.

## Podgląd zmian i ochrona konfiguracji

```sh
localcommander setup --client cursor --dry-run
localcommander config --client claude-desktop
localcommander config --client codex
localcommander setup --client cursor --config /sciezka/do/mcp.json
localcommander setup --client cursor --open
```

`--dry-run` niczego nie zapisuje, nie uruchamia CLI klienta ani przeglądarki. `config` wypisuje samą konfigurację lub polecenie. `--open` otwiera oficjalną stronę łączenia urządzenia po wykonaniu konfiguracji.

Dla Claude Desktop i Cursor zachowujemy pozostałe ustawienia i serwery. Przed zmianą istniejącego pliku powstaje prywatna kopia zapasowa. Uszkodzony JSON, dowiązanie symboliczne lub inny wpis o nazwie `localcommander` zatrzymują operację. Jeżeli świadomie chcesz zastąpić tylko ten wpis JSON, dodaj `--replace`. Konfigurację Claude Code i Codex obsługują ich własne CLI; istniejący inny wpis nie jest automatycznie zastępowany.

## Bezpośrednie połączenie HTTP

Claude Code, Cursor i Codex mogą korzystać bezpośrednio z adresu:

```text
https://localcommander-public.smartnajeminfo.workers.dev/mcp
```

Wówczas ten pakiet nie musi pozostawać zainstalowany. Przykłady ręcznej konfiguracji wszystkich klientów znajdują się w [README po angielsku](README.md#native-http-connection).

## Diagnostyka

```sh
localcommander doctor
localcommander doctor --json
```

Doctor sprawdza dostępność bramki, metadane OAuth, PKCE S256 i oczekiwaną odpowiedź wymagającą logowania. Wysyła jedno żądanie inicjalizacji **bez uwierzytelnienia**. Nie loguje się, nie rejestruje klienta OAuth, nie wywołuje narzędzi urządzenia i nie przegląda Twoich plików. Wynik PASS dotyczy tylko tych kontroli; konto, parowanie i wykonanie zadania sprawdź w swoim kliencie AI.

## Mostek stdio i Docker

`localcommander serve` oraz samo `localcommander` uruchamiają mostek przez przypiętą wersję `mcp-remote`. Standardowe wyjście zawiera wyłącznie protokół MCP, a diagnostyka trafia na standardowe wyjście błędów. Tokeny OAuth przechowuje `mcp-remote` w `~/.mcp-auth` lub w katalogu wskazanym przez `MCP_REMOTE_CONFIG_DIR` — chroń go jak dane logowania.

W repozytorium jest Dockerfile dla **zdalnego łącznika**. Kontener korzysta z urządzenia już połączonego z LocalCommanderem i nie uzyskuje automatycznie dostępu do pulpitu hosta. Pierwsze logowanie wymaga przeglądarki na komputerze z Dockerem, portu callback opublikowanego wyłącznie na localhost oraz zachowania wolumenu z tokenami. Szczegółowa komenda jest w [instrukcji Docker](README.md#docker-remote-connector-only). Przepis lokalnego budowania pozostaje dostępny.

Publiczny [obraz GHCR](https://github.com/users/Arcix3122/packages/container/package/localcommander-mcp) powstaje z wydania `v0.1.0`:

```sh
docker pull ghcr.io/arcix3122/localcommander-mcp:0.1.0
```

[Pipeline publikacji](https://github.com/Arcix3122/localcommander-mcp/actions/runs/46432964433) potwierdził pobranie po digest i kontrole wersji, użytkownika bez uprawnień root, licencji i zależności transportu. [Niezależny dowód](distribution/evidence/ghcr-0.1.0.json) potwierdza anonimowy dostęp do manifestu z tym samym digestem. Polecenie uruchomienia z lokalnym callbackiem OAuth i wolumenem tokenów jest w instrukcji Docker powyżej.

## Kod i weryfikacja

```sh
npm ci --ignore-scripts
npm run check
npm run verify:pack
npm pack
```

Testy pracują na tymczasowych plikach i lokalnej imitacji bramki. Nie zmieniają ustawień prawdziwego klienta AI. Lista dopuszczonych plików ogranicza zawartość paczki npm do klienta i dokumentacji. Licencja MIT obejmuje kod tego repozytorium, bez zmiany warunków usługi LocalCommander i jej aplikacji na urządzenia.

Źródła dokumentacji integracji: [Claude Code](https://code.claude.com/docs/en/mcp), [Claude Desktop/MCP](https://modelcontextprotocol.io/docs/develop/connect-local-servers), [Cursor](https://cursor.com/docs/mcp), [Codex](https://developers.openai.com/codex/mcp/), [mcp-remote](https://github.com/punkpeye/mcp-remote).
