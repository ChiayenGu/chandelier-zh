<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/brand/hero-dark.svg">
    <img alt="Chandelier — light up Illustrator for AI agents" src="docs/assets/brand/hero-light.svg" width="100%">
  </picture>
</h1>

<p align="center">
  <a href="LICENSE"><img alt="MIT licence" src="https://img.shields.io/badge/licence-MIT-0F1B2D"></a>
  <a href="https://www.npmjs.com/package/chandelier-mcp"><img alt="npm" src="https://img.shields.io/npm/v/chandelier-mcp?color=0F1B2D"></a>
  <img alt="macOS and Windows" src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows-0F1B2D">
  <img alt="Adobe Illustrator 2025+" src="https://img.shields.io/badge/Illustrator-2025%2B-0F1B2D">
  <img alt="MCP server" src="https://img.shields.io/badge/MCP-server-0F1B2D">
  <a href="https://glama.ai/mcp/servers/acidka/chandelier"><img alt="Chandelier MCP server on Glama" src="https://glama.ai/mcp/servers/acidka/chandelier/badges/score.svg"></a>
  <a href="https://mcpservers.org/servers/acidka/chandelier"><img alt="Listed on mcpservers.org" src="https://mcpservers.org/badge.svg"></a>
  <a href="https://ko-fi.com/acidka"><img alt="Support on Ko-fi" src="https://img.shields.io/badge/Ko--fi-support-FF5E5B?logo=kofi&logoColor=white"></a>
</p>

<p align="center">
  <a href="README.md">English</a> · <a href="README.uk.md">Українська</a> · <a href="README.zh-CN.md">简体中文</a> · <a href="README.ja.md">日本語</a> · <a href="README.ko.md">한국어</a> · <a href="README.es.md">Español</a> · <a href="README.pt-BR.md">Português</a> · <b>Deutsch</b> · <a href="README.fr.md">Français</a>
</p>

<p align="center">
  <a href="#quick-start"><b>Schnellstart</b></a> ·
  <a href="#features"><b>Funktionen</b></a> ·
  <a href="#what-you-can-ask"><b>Was du fragen kannst</b></a> ·
  <a href="#tools"><b>Werkzeuge</b></a> ·
  <a href="#how-it-works"><b>So funktioniert es</b></a> ·
  <a href="#status"><b>Status</b></a>
</p>

> Übersetzung der englischen [README](README.md); bei Abweichungen gilt die englische Fassung. Die Projektdokumentation
> ist auf Englisch.

**Chandelier** ist ein [MCP](https://modelcontextprotocol.io)-Server, mit dem KI-Agenten (Claude Code, Claude Desktop,
Cursor und andere MCP-Clients) in **Adobe Illustrator** arbeiten: druckfertige Dokumente erstellen, bearbeiten, das
Ergebnis ansehen und exportieren. Er hält **eine dauerhafte Verbindung** zu Illustrator, daher kostet ein Aufruf
**~5 ms statt ~330 ms**, und eine ganze Seite entsteht in **einem Aufruf**. `scene` macht aus einem Bild in einem Aufruf
bearbeitbare Vektorformen (Farben, Flächen, glatte gemeinsame Kanten; Blätter und Stiele als saubere Formen); neu in
0.8: saubereres Nachzeichnen von JPEG-Illustrationen, nah an PerfectVector auf dessen eigenem Benchmark (98,81 % gegen
99,13 % Pixelübereinstimmung, mit weniger Ankerpunkten). Außerdem gibt es ein experimentelles
[Panel in Illustrator](#chandelier-panel-experimental), in dem du mit dem Agenten über deine Auswahl chattest.

> *Chandelier* heißt auf Ukrainisch *люстра* (Kronleuchter), und «люстра» nennen ukrainische Designer Illustrator. Ein
> Projekt, das über Illustrator hängt und es für KI-Agenten erleuchtet.

<p align="center">
  <img alt="Demo: Claude baut mit Chandelier in Illustrator einen 12-seitigen Wandkalender 2027, prüft ihn, korrigiert die Titelfarben und exportiert ein PDF/X-4" src="docs/assets/readme/demo-calendar.gif" width="100%">
</p>

<a id="why"></a>
## Warum

Illustrator von einem Agenten aus zu steuern hieß bisher wählen: ExtendScript-Dateien schreiben (schnell, aber blind
und mühsam) oder einen MCP-Server Werkzeug für Werkzeug aufrufen (bequem, aber Hunderte langsamer Aufrufe). Chandelier
ist beides: typisierte Werkzeuge, Stapel und volle Skriptmöglichkeiten über eine schnelle Verbindung, dazu die
Druckfunktionen, die echte Aufträge brauchen.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/speed-dark.svg">
  <img alt="Bar charts: overhead per call 150 ms (ExtendScript files), 330 ms (ie3 MCP), 5 ms (Chandelier); design from an image 2.5, 5.0 and 1.2 min; 12-page calendar 2.7, 21.4 and 2.0 min" src="docs/assets/readme/speed-light.svg" width="100%">
</picture>

Gemessen mit frischen Claude-Agenten bei denselben Aufgaben (2026-11-22, Illustrator 29.1, Apple M1):

| Aufgabe | ExtendScript-Dateien | [ie3 MCP](https://github.com/ie3jp/illustrator-mcp-server) | **Chandelier** |
|-----|-------------------:|-----------------------:|---------------:|
| **Design aus einem Bild nachbauen** — Zeit | 2,5 min | 5,0 min | **1,2 min** |
| Aufrufe · Eingabe-Tokens | 16 · 0,81 M | 103 · 3,21 M | **11 · 0,42 M** |
| **12-seitiger Kalender aus einem Screenshot** — Zeit | 2,7 min | 21,4 min | **2,0 min** |
| Aufrufe · Eingabe-Tokens | 17 · 0,94 M | 365 · 13,3 M | **17 · 0,78 M** |
| **Aufwand pro Aufruf** | ~150 ms | ~330 ms | **~5 ms** |

Alle Chandelier-Dateien erreichten 9–10 von 10 Punkten in den Qualitäts-Checklisten, mit globalen Farbfeldern,
Absatzformaten und echtem Anschnitt. Methoden, alle Läufe und Einschränkungen: [Benchmarks](docs/research/benchmarks.md).

<a id="quick-start"></a>
## Schnellstart

**Voraussetzungen:** macOS oder Windows 11, laufendes Adobe Illustrator 2025 oder neuer (getestet mit 29.1 unter macOS
und 2027 / 31.0 unter Windows 11 ARM64) und Node.js 22.15 oder neuer für Claude Code und `npx`.

**Claude Code — Plugin (empfohlen):** der MCP-Server, ein Illustrator-Skill und die Befehle `/ai-preview` und
`/ai-preflight`.

```
/plugin install chandelier --marketplace acidka/chandelier
```

Bei Claude Code vor 2.1.275: `/plugin marketplace add acidka/chandelier`, dann `/plugin install chandelier@chandelier`.

**Claude Desktop:** `chandelier-<version>.mcpb` von den [Releases](https://github.com/acidka/chandelier/releases)
herunterladen und öffnen (oder **Settings → Extensions → Install extension**). Es bringt seine Abhängigkeiten mit und
läuft auf dem eingebauten Node von Claude Desktop.

**Jeder MCP-Client — nur der Server:**

```sh
claude mcp add chandelier -- npx -y chandelier-mcp            # Claude Code, macOS
claude mcp add chandelier -- cmd /c npx -y chandelier-mcp     # Claude Code, Windows
```

```json
{ "mcpServers": { "chandelier": { "command": "npx", "args": ["-y", "chandelier-mcp"] } } }
```

Unter Windows `"command": "cmd", "args": ["/c", "npx", "-y", "chandelier-mcp"]` verwenden: Windows hat nur `npx.cmd`.
Plugin und Claude-Desktop-Paket erledigen das selbst.

**Codex, Cursor und andere Agenten:** auch der Server allein bringt den Illustrator-Skill mit; der Agent liest ihn mit
`status {guide: "main"}` oder als Ressourcen `chandelier://skill/<name>`. Beispiel für Codex:
`codex mcp add chandelier -- npx -y chandelier-mcp`. Damit ein Agent den Skill selbst lädt, kopiere ihn mit
`npx chandelier-mcp install-skill` in seinen Skill-Ordner (Codex wird automatisch gefunden; sonst `--dir <Ordner>`).

Chandelier steht in der offiziellen [MCP Registry](https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.acidka/chandelier)
als `io.github.acidka/chandelier`.

Dann bitte deinen Agenten um etwas (siehe [was du fragen kannst](#what-you-can-ask)). macOS-Berechtigungen,
Node-Version, kleinere Werkzeugliste, Debug-Log, Build aus dem Quellcode: [Setup notes](README.md#quick-start) (Englisch).

<a id="features"></a>
## Funktionen

- **Schnell.** Ein langlebiger Brückenprozess und eine Hilfs-Runtime, die einmal in Illustrator geladen wird; jeder
  Aufruf sendet nur einen Befehl und seine Argumente. `batch` führt bis zu 1 000 Schritte in einem Durchlauf aus.
- **Kurzer Ablauf.** Dokument anlegen, ein Stapel für Farbfelder und Formate, einer für den Inhalt, eine Prüfung
  (`preview {reference, preflight: true}`), ein Abschluss (`documents save {export: [...]}`) — etwa acht
  Illustrator-Aufrufe pro Seite.
- **Volle Kraft, wenn Werkzeuge nicht reichen.** `run_script` führt ExtendScript mit einer Hilfsbibliothek aus
  (`AIA.text`, `AIA.swatch`, `AIA.at(artboard, …)` …), wiederholbare `.jsx`-Builder mit Argumenten und fertige Rezepte
  (Kalendermonat, Etikettenbogen, Visitenkarte, Styleguide, Farbmuster, scanbare EAN-13- / QR-Codes).
- **Prüft die eigene Arbeit.** `preview` liefert ein Bild einer Zeichenfläche, von Objekten oder eines Bereichs. Mit
  einem Referenzbild meldet es, wie weit der Inhalt verschoben oder skaliert ist, und listet jeden Unterschied (verschoben
  und um wie viel, fehlend, zusätzlich oder geändert) mit den betroffenen Objekten. Es sieht sich Bilder und PDFs auch
  selbst an (Größe, Zoom mit Koordinatenraster, Farbproben), sodass Agenten keine Python-Bildbibliotheken installieren
  müssen.
- **Vom Bild zum Vektor.** `scene` liest ein Bild (oder einen Teil davon), findet Farben und Flächen, passt jede
  gemeinsame Kante einmal an und baut gestapelte, bearbeitbare Formen mit globalen Farbfeldern in einem Rückgängig-Schritt;
  Bearbeitungen (zusammenführen, umfärben, entfernen, Text, Verläufe) und ein `refine`-Durchgang, der das Ergebnis mit dem
  Bild vergleicht. Auf
  [PerfectVectors öffentlichem Benchmark](docs/research/benchmarks.md#2k-scene-on-perfectvectors-tracer-benchmark--2026-11-28)
  (8 Bilder, 2026-12-02): 7 399 Ankerpunkte und 98,81 % Übereinstimmung in 0.8, von 19 118 und 96,82 % in 0.6
  (PerfectVector: 7 751, 99,13 %). Gedacht für organische Illustrationen; Layouts und Schrift werden weiter nach Maß gebaut.
- **Druckfertig.** CMYK-Dokumente mit echtem Anschnitt, globale Prozess- und Volltonfarbfelder, Absatz- und
  Zeichenformate, PDF/X-4-Export mit exaktem Endformat- und Anschnittrahmen und Output-Intents (FOGRA39, GRACoL…),
  automatische Überfüllung (Illustrators Trap) und überdruckendes Schwarz, Farbkonvertierung. `preflight` prüft, was zählt (RGB in CMYK, fehlende Schriften, Übersatz, Haarlinien,
  niedrig aufgelöste Bilder, überdruckendes Weiß, aussparendes Schwarz, fehlende Überfüllungen, Gesamtfarbauftrag, Stanzkonturen und Veredelungsformen, kleine negative Schrift, Sicherheitsabstand und Falze, nicht druckbare Tonwerte…), und kann Markenregeln prüfen.
- **Drucksachen richtig angelegt.** Vorgaben für 34 Produkte — Visitenkarten, Postkarten, Flyer, Briefbogen,
  Broschüren, Wickel- und Einbruchfalzflyer, Plakate, Roll-ups, Banner, Kalender, Aufkleber, Aufkleberbögen,
  Rollenetiketten, Türhänger, Tischaufsteller, Umschläge für Klebebindung: Endformat, Anschnitt, Sicherheitsabstand, ppi, Falze, Seitenzahl — und ein Aufruf, der alles anlegt:
  benannte Zeichenflächen, nicht druckende Hilfslinien (Sicherheitsabstand, Falze, Bund, Wire-O-Zone, Ösen,
  verdeckter Fuß) und eine `CutContour`-Stanzlinie, auf Wunsch als Kontur um das Motiv.
- **Serienproduktion.** `data_merge` füllt eine Vorlage aus CSV oder JSON (`{{name}}` in jedem Text, getauschte Fotos,
  Farben, optionale Teile): eine Zeichenfläche pro Zeile, Nutzenbögen oder ein PDF/PNG pro Zeile. `batch {files}` wendet
  dieselben Schritte auf einen Ordner an. `swatches {recolor}` richtet jede Farbe an der Markenpalette aus, auch aus einer
  `.ase`-Bibliothek.
- **Effekte und mehr.** Live bearbeitbare Effekte (Schlagschatten, Schein, abgerundete Ecken, Weichzeichnen…), Symbole,
  Bildnachzeichner.
- **Sicher gebaut.** Startet Illustrator nie ungefragt, fasst keine Dokumente an, die es nicht erstellt hat oder ändern
  soll, räumt auf, was ein fehlgeschlagener Aufruf erzeugt hat, wiederholt vorübergehende Illustrator-Fehler und erklärt
  Abstürze und Zeitüberschreitungen in klaren Worten.
- **An deiner Seite** *(experimentell, 0.5)*. Das [Chandelier-Panel](#chandelier-panel-experimental) bringt einen Chat
  in Illustrator: etwas auswählen, «mach das rot» schreiben, und der Agent ändert genau das.
- **Agentenfreundlich.** Kompakte Antworten, Konventionen einmal in den Server-Anweisungen, Fehler, die sagen, was als
  Nächstes zu tun ist, und zwei fertige Prompts: `recreate_design` und `print_export`.

<a id="what-you-can-ask"></a>
## Was du fragen kannst

> Baue das Plakat aus `poster.png` als bearbeitbares CMYK-A3-Dokument mit 3 mm Anschnitt nach, mit globalen Farbfeldern
> und Absatzformaten, und exportiere ein PDF/X-4.

> Lege eine 16-seitige A5-Broschüre und einen runden gestanzten Aufkleber mit unserem Logo druckfertig an.

> Mach einen Wandkalender 2027: 12 Seiten A4 quer, Woche ab Montag, ISO-Kalenderwochen, Wochenenden rot.

> Prüfe das offene Dokument für den Druck, behebe alle Fehler und sag mir, was du geändert hast.

> Ändere die Markenfarbe überall auf `cmyk(100, 60, 0, 10)` und exportiere PNG-Vorschauen aller Zeichenflächen.

> Erstelle für jede Zeile von `attendees.csv` eine Urkunde und exportiere pro Person ein PDF mit ihrem Namen.

> Öffne jede `.ai` in `~/jobs/spring`, richte alle Farben an den Farbfeldern aus `brand.ase` aus und speichere Kopien in `~/jobs/out`.

<a id="tools"></a>
## Werkzeuge

36 Werkzeuge (37 mit dem Panel: `events`); jedes Werkzeug, das ein Dokument ändert, kann auch ein Schritt in `batch` sein.

| Gruppe | Werkzeuge |
|-------|-------|
| Sitzung und Dokumente | `status` · `configure` · `documents` · `document_info` · `history` |
| Untersuchen | `find_items` · `get_items` · `get_tree` · `selection` · `fonts` |
| Erstellen | `create_text` · `create_shape` · `create_path` · `place` · `scene` (Bild → Vektorformen) |
| Bearbeiten | `edit_text` · `modify_items` · `transform_items` · `duplicate_items` · `arrange_items` · `align_items` · `path_ops` · `delete_items` |
| Struktur, Farbe, Effekte | `layers` · `artboards` · `swatches` · `styles` · `effects` |
| Bauen | `batch` (auch über viele Dateien) · `run_script` · `data_merge` · `menu_command` · `symbols` |
| Ansehen, prüfen, ausgeben | `preview` · `preflight` · `export` |
| Nur im Panel-Modus | `events` — was du im [Panel](#chandelier-panel-experimental) auswählst und schreibst; Antworten im Panel |

Koordinaten in allen Werkzeugen: `[x, y, w, h]` ab der linken oberen Ecke der Zeichenfläche, y nach unten, in den
Einheiten der Sitzung (pt, mm, in oder px). Vollständiger Katalog: [plan § 6](docs/plan.md#6-tool-catalogue); wie
Agenten sie nutzen sollen: [agent guide](docs/agent-guide.md).

<a id="chandelier-panel-experimental"></a>
## Chandelier-Panel (experimentell)

Ein Panel in Illustrator, damit du und der Agent Seite an Seite am selben Dokument arbeitet. macOS; unter Windows
braucht es Illustrator x64.

- **Chat** — schreib dem Agenten aus Illustrator. Ist etwas ausgewählt, meint «mach das rot» die Auswahl: Der Agent
  bekommt die Objekt-IDs mit deiner Nachricht und ändert genau diese. Er antwortet im Panel.
- **Bildanhänge** — klicke auf die Bildschaltfläche oder füge einen Screenshot ins Nachrichtenfeld ein. Du kannst das Bild vor dem Senden ansehen und im Chatverlauf wiederfinden.
- **Codex** — installiere die Codex CLI und wähle Codex im Status-Tab des Panels, um die lokale Bridge zu starten. Jede Panel-Nachricht startet einen Codex-Lauf mit der aktuellen Auswahl und dem angehängten Bild. [Einrichtung](docs/panel-plan.md#codex-bridge).
- **Unterhaltungen / Sprache** — mit `+` beginnst du einen neuen Chat; unter **Verlauf** setzt du einen früheren fort. Das Panel spricht die neun Sprachen dieses README: standardmäßig die von Illustrator, änderbar unter **Status**.
- **Ereignisse** — der Agent sieht, was du auswählst, welches Dokument vorne ist und wann du speicherst, und kann auf
  dich warten.
- **Aufwecken** — mit den [Channels](https://code.claude.com/docs/en/channels) von Claude Code weckt eine Nachricht im
  Panel eine ruhende Sitzung.

Installation und Einrichtung: [README](README.md#chandelier-panel-experimental) (Englisch).

<a id="how-it-works"></a>
## So funktioniert es

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/how-it-works-dark.svg">
  <img alt="How a call travels: AI agent ⇄ MCP ⇄ Chandelier server (Node.js) ⇄ bridge (macOS JXA, Windows COM or the panel's socket) ⇄ Adobe Illustrator with the AIA runtime; previews, differences and preflight results go back to the agent" src="docs/assets/readme/how-it-works-light.svg" width="100%">
</picture>

Jeder Werkzeugaufruf wird zu einem Apple Event (macOS) oder COM-Aufruf (Windows), der einen Runtime-Befehl ausführt;
die Runtime lädt sich nach einem Neustart von Illustrator selbst neu. Im Panel-Modus laufen dieselben Befehle über das
Panel (~1,6 ms pro Aufruf), und das Panel schickt dem Server, was du auswählst und schreibst. Architektur und
Entscheidungen: [plan](docs/plan.md).

<a id="status"></a>
## Status

Aktuelle Version: **0.8.8** (2026-12-11) für macOS und Windows — npm, MCP Registry, Claude-Code-Plugin und
Claude-Desktop-Paket. Neu in 0.8.0: saubereres Nachzeichnen mit `scene` — JPEG-Saumstreifen und verstreute dunkle Farben
gehen in ihren Nachbarn auf, dünne Linien und Stiele bleiben ganz, kleine Punkte (Löcher, Glanzlichter) behalten ihre
Größe. PerfectVector-Benchmark: Ankerpunkte 8 324 → 7 399, Übereinstimmung 98,04 → 98,81 %. Außerdem: Vorgaben und Einrichtung für 28 Drucksachen
(Rezept `print-product`). 0.8.1 bringt sechs weitere Produkte (Türhänger, Tischaufsteller, Umschläge für Klebebindung; 34 insgesamt) und behebt, was ein Praxistest gefunden hat: der PDF-Export enthält alle Zeichenflächen, und `preflight` warnt vor variablen Schriften. 0.8.2 korrigiert den Vergleich mit der Vorlage und ergänzt die Anleitung zum Nachbauen. Mit 0.8.3 behält ein Kalender mit eigener Farbe je Monat diese Farben (Rezept `calendar-month`). 0.8.4 bringt Überfüllung: automatische Überfüllungen mit Illustrators Trap auf einer Ebene „Traps“, überdruckendes Schwarz und neue `preflight`-Prüfungen (aussparendes Schwarz, fehlende Überfüllungen). 0.8.5 bringt weitere Druckprüfungen (Farbauftrag, Sonderplatten, negative Kleinschrift, Sicherheitsabstand, Tonwerte, doppelte Sonderfarben, Bildprofile, Barcodes), ein Barcode-/QR-Rezept, Druckmarken, Ausschießen für Rückstichheftung und eine Farbauszugsansicht. 0.8.6 ist ein Fehlerbehebungs-Release: `scene` verliert keine Fläche mehr, die sich nicht als Kontur zeichnen lässt, und die Werkzeugliste ist kleiner. 0.8.7 bringt ein neues Panel (helles/dunkles Design, CJK-Eingabe, Unterhaltungen, Bildanhänge, Chinesisch) und die Codex-Brücke `codex-bridge`. 0.8.8: das Panel in neun Sprachen, darunter Deutsch.

Alle Versionen: [CHANGELOG](CHANGELOG.md); was als Nächstes kommt: [roadmap](docs/roadmap.md); alle Dokumente
(Englisch): [docs](docs/README.md).

<a id="support"></a>
## Mitwirkende

Danke an [ChiayenGu](https://github.com/ChiayenGu) für das neue Panel-Design, Unterhaltungen, Bildanhänge, CJK-Eingabe, helles/dunkles Design,
vereinfachtes Chinesisch und die Codex-Brücke ([#1](https://github.com/acidka/chandelier/pull/1)).

## Unterstützen

Chandelier ist kostenlos und quelloffen, entstanden in der Freizeit. Wenn es dir in Illustrator Zeit spart, kannst du
mir auf Ko-fi einen Kaffee spendieren:

<a href="https://ko-fi.com/acidka"><img alt="Support me on Ko-fi" src="https://storage.ko-fi.com/cdn/kofi3.png?v=6" height="40"></a>

<a id="licence"></a>
## Lizenz

Code: [MIT](LICENSE). Logo und Titelbilder fallen nicht unter die MIT-Lizenz: siehe [brand](docs/brand.md#licence).
Adobe und Illustrator sind Marken von Adobe Inc.; dieses Projekt ist weder mit Adobe verbunden noch von Adobe unterstützt.
