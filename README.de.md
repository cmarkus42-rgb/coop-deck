# Coop Deck

Arbeitsfläche für die Zusammenarbeit mit Coding-CLIs an Dingen, die länger halten als ein Chat. Links läuft die Session (Claude Code, Codex, opencode oder pi). Rechts steht das Artefakt, an dem ihr beide arbeitet: eine Roadmap, ein Projektblatt, ein Dokument, eine laufende Seite. Du zeigst, was du meinst, der Agent zeigt, was er meint, und was ihr entscheidet, bleibt als lesbare Datei im Projekt.

![Das Deck: links eine Session, rechts die Roadmap des Projekts](docs/bilder/de/deck.png)

![Ein Anforderungsdokument mit zwei nummerierten Marken; darunter die Rückmeldung, die an die Session geht](docs/bilder/de/rueckmeldung.png)

Die Bilder zeigen ein Vorführprojekt; ein gewöhnliches Terminal steht für eine CLI-Session. `npm run bildschirmfotos` erzeugt sie neu, deutsch und englisch (`docs/bilder/`). Die ausführliche Fassung steht in [README.md](README.md).

English: [README.md](README.md). Sicherheit: [SECURITY.md](SECURITY.md). Mitmachen: [CONTRIBUTING.md](CONTRIBUTING.md).

## Die Idee

Die Arbeit mit einem Agenten im Terminal ist ein Gespräch, und Gespräche laufen aus dem Bild. Der Plan von heute Morgen, die drei Entscheidungen von gestern und die Liste des Offenen stehen in einem Verlauf, den die nächste Session nicht sieht und den ein anderes Werkzeug nicht lesen kann.

Das Deck hält diese Dinge als **Artefakte**: lesbare Dateien im Projekt unter `.coop/`, jede mit einer Ansicht neben der Session.

- **Sie überdauern die Session.** Eine neue Session beginnt mit einem Briefing, das Projektblatt, Artefakte und die letzte Übergabe nennt.
- **Sie hängen an keinem Werkzeug.** Einen Roadmap-Punkt heute mit Claude Code beginnen und morgen mit Codex fortsetzen: beide lesen und schreiben dieselben Dateien über denselben kleinen Befehl.
- **Zeigen statt beschreiben.** Eine Stelle in der Ansicht markieren und einen Satz dazu sagen. Die Session bekommt einen Text, der nennt, was gemeint ist, wo, und was du dazu sagst.
- **Der Agent meldet sich.** Mit dem Befehl `coop` (oder denselben Funktionen als MCP-Tools) öffnet er ein Artefakt an einer Stelle, setzt einen Hinweis, stellt eine Frage mit Optionen oder schreibt die Roadmap fort. Was auf dich wartet, steht in einem Eingang über alle Projekte.
- **Alles ist Datei.** Keine Datenbank, kein Konto. Artefakte lassen sich lesen, vergleichen und versionieren wie der Rest des Projekts.

Dazu, seit Kurzem:

- **Mehrere Rechner.** Einen anderen Mac oder Linux-Rechner über SSH anbinden und an seinen Projekten und Sessions von hier aus arbeiten. Jedes Projekt hat einen Heimatrechner, an beiden Fenstern vereinbart, damit nie zwei Rechner dieselben Dateien schreiben; auf Reisen zieht die Heimat mit, und an der Heimat geht alles auch ohne Netz.
- **Werkzeuge auf jedem Rechner.** Ein Projekt als Werkzeug kennzeichnen: Jede seiner Arbeiten bekommt eine eigene Heimat, das Werkzeug und seine Dienste laufen auf jedem Rechner. Sessions im Ordner eines Werkzeugs starten an jedem Rechner; abseits des Rechners, an dem es entwickelt wird, sagt das Briefing es.
- **Aktualisierung von einem anderen Rechner.** Ein Rechner folgt der App, die auf einem verbundenen läuft: Er holt deren Commit über die bestehende Verbindung, baut ihn mit eigener Signatur und bietet **Jetzt tauschen** an; eine Rückfallfassung bleibt neben der App. `coop aktualisierung` tut dasselbe aus dem Terminal.
- **Web-Sessions.** Neben den CLIs kann links statt eines Terminals die Web-App eines Agenten stehen, zuerst Mammouth. Sie erreicht das Projekt über einen Konnektor, den man in der App einträgt; das Deck tippt nichts in die Seite.
- **Unterwegs am Handy.** Fragen einer Session mit einer Option, eigenem Text oder Diktat beantworten, Artefakte eines Projekts lesen, eine laufende Session mitlesen.
- **Zwei Fenster, wenn du willst.** Den Artefaktbereich als eigenes Fenster lösen, auf einen zweiten Bildschirm ziehen und wieder magnetisch andocken. Am Notebook holt ein Knopf das andere Fenster nach vorn.
- **Fünf Farbschemen** aus dem Designsystem NeonCipher: Nacht, Dämmer, Glut, Tag und Tauchgang, ein gelbes Fenster um dunkle Terminals. Werkzeugprojekte tragen in jedem eine eigene Farbe.
- **Kompakte Darstellung für kleine Schirme**, in jedem Farbschema: kleine Titel, Zeilen statt Kacheln, Tasten als Text. Auf Wunsch eingeschaltet oder automatisch, solange das Fenster auf einem Bildschirm bis Full HD steht.
- **Dienste und Projekte per Rechtsklick verwalten.** Einen Dienst starten, stoppen, neu starten, ausschalten oder entfernen und seine letzte Ausgabe lesen; ein Projekt umbenennen, als Favorit markieren, ausblenden oder aus der Liste nehmen, ohne seine Dateien anzufassen.

## Coop Deck und cipher-mux

Das Deck hat ein Geschwister: [cipher-mux](https://github.com/cmarkus42-rgb/cipher-mux-electron), ein Cockpit, das viele Agenten-Sessions nebeneinander in einem Raster führt, mit Rollen, Entwicklungsprozess und Sprache.

| | cipher-mux | Coop Deck |
|---|---|---|
| Frage | Wie führe und koordiniere ich viele Sessions? | Wie arbeiten ein Agent und ich an derselben Sache? |
| Im Fenster | Raster mit bis zu 21 Sessions | Eine Session neben einem Artefakt |
| Schwerpunkt | Sessions, Rollen, Prozess | Artefakte, die als Dateien im Projekt bleiben |
| Richtung | Du beauftragst, Agenten arbeiten parallel | Beide Seiten zeigen, fragen und antworten |

Das Deck ist eine neue Codebasis, kein Fork. Aus cipher-mux stammen der Parser für den tmux-Control-Mode und die Erfahrung mit dem Tippen in ein pty. Die beiden hängen nicht voneinander ab und lassen sich nebeneinander benutzen.

## Stand

Version 0.0.8, gebaut und täglich benutzt von einer Person. Entwickelt unter macOS; unter Linux laufen die Kerntests in der CI, das Fenster selbst ist dort noch nicht von Hand ausprobiert. Die App ist nicht mit einer Entwickler-Kennung signiert, einen Download gibt es noch nicht: gebaut wird aus dem Quelltext.

## Starten

Der kurze Weg: Füge das in die Coding-CLI deiner Wahl ein (Claude Code, Codex, opencode, pi).

```text
Richte mir Coop Deck auf diesem Rechner ein, mit allem, was es kann.
Quelltext: https://github.com/cmarkus42-rgb/coop-deck
Frag mich zuerst nur, wohin der Quelltext soll, und klone ihn dorthin.
Lies dann SETUP.md im Wurzelordner und folge ihr Schritt für Schritt.
Sprich Deutsch mit mir.
```

[SETUP.md](SETUP.md) ist für den Agenten geschrieben. Er prüft die Voraussetzungen, stellt alle Fragen in einer Runde, baut und installiert dann die App, startet den Kern beim Anmelden, trägt deine Projektordner ein und richtet auf Wunsch Diktat, Vorlesen, Telegram, den Zugang fürs Handy und weitere Rechner ein. Er hält nur an, wo es dich braucht: ein Passwort, eine Freigabe, ein Geheimnis, ein Klick im Fenster des Decks. Dieselbe Einrichtung für Menschen, Schritt für Schritt, ist das erste Kapitel der Anleitung: [Einrichtung](docs/anleitung/de/00-einrichtung.md).

Von Hand:

```bash
export PATH="/opt/homebrew/opt/node@22/bin:$PATH"   # nur wenn Node 22 über Homebrew neben einem anderen Node liegt
npm install        # einmal
npm start          # baut und öffnet das Fenster
npm test           # Kerntests, braucht tmux
npm run typecheck
```

Voraussetzungen: macOS oder Linux, Node 22, tmux, mindestens eine der vier CLIs im Pfad. Entwickelt wird unter macOS. Unter Linux laufen die Kerntests in der CI; das Fenster selbst ist dort noch nicht von Hand erprobt. Windows nur über WSL, dort ist das Deck ein Linux-Programm. Unter Linux liegt der Laufzeitzustand in `$XDG_DATA_HOME/coop-deck/` (sonst `~/.local/share/coop-deck/`), die Befehlstaste ist Strg+Umschalt statt ⌘ (Strg+Umschalt+K, Strg+Umschalt+D, Strg+Alt+1–3), und `npm run app:linux` baut ein AppImage.

Als App:

```bash
npm run app        # baut release/mac-arm64/Coop Deck.app (ad hoc signiert)
npm run dmg        # Abbild zum Weitergeben
npm run symbol     # zeichnet das App-Symbol neu (scripts/symbol.mjs)
```

Liegt das Projekt in einem abgeglichenen Ordner (iCloud, Dropbox, OneDrive), leg die Ausgabe nach draußen: ein Build schreibt weit über tausend Dateien auf einmal. `COOP_DECK_RELEASE=<ordner> npm run app` nimmt den Ordner für einen Lauf; dauerhaft steht er in der ersten Zeile der Datei `release.lokal` im Projekt, die nicht ins Repository gehört.

Ad hoc signiert ist für macOS jeder Neubau ein neues Programm, und es vergisst die Freigaben der App (Lokales Netzwerk, Mikrofon, Mitteilungen). Mit einer eigenen, selbst ausgestellten Identität für die Code-Signatur (`COOP_DECK_SIGNATUR=<name>` oder die erste Zeile von `signatur.lokal`) bleiben sie über Neubauten erhalten; wie, steht in der Anleitung, Kapitel „Erste Schritte“.

Die App bringt ihr eigenes Node mit; der Befehl `coop` läuft darüber. Sie ist nicht mit einer Entwickler-Kennung signiert: Auf einem fremden Mac öffnet man sie beim ersten Mal über Rechtsklick → Öffnen.

Beim ersten Start kennt das Deck kein Projekt. „Verzeichnis hinzufügen“ nimmt ein einzelnes Projekt auf; in den Einstellungen nennt man die Ordner, in denen Projekte liegen.

## Benutzen

Die Anleitung steckt im Deck: Der Knopf **Anleitung** oben rechts öffnet sie als Reiter neben der Session, in der Sprache der Oberfläche. Dieselben Kapitel stehen hier: [Anleitung auf Deutsch](docs/anleitung/de/README.md), [guide in English](docs/anleitung/en/README.md).

Beide entstehen aus einer Quelle (`anleitung/`). Namen von Knöpfen und die Befehlsliste werden aus den Texten der Oberfläche gefüllt, und ein Test schlägt fehl, wenn die Oberfläche etwas bekommt, das die Anleitung nicht nennt.

## Wo was liegt

| Ort | Inhalt |
|---|---|
| `<projekt>/.coop/` | Artefakte, Rückmeldungen, Hinweise, Fragen eines Projekts. Lesbare Dateien, mit git versionierbar. |
| `~/Library/Application Support/coop-deck/` (Linux: `~/.local/share/coop-deck/`) | Laufzeit: Projektregister, Sitzungsregister, Briefings je Session (`runs/`), der Befehl `coop` (`bin/`). Außerhalb synchronisierter Ordner. |
| `src/core/` | Kern ohne Electron, als eigener Prozess: Projekte, Sessions (tmux), Protokoll, Roadmap, lokaler Server, andere Rechner (`src/core/fern/`). |
| `src/shell/` | Electron-Hülle und die Markier-Ebene, die in jeder Ansicht läuft. |
| `src/ui/` | Oberfläche (Preact, xterm.js). |
| `src/cli/` | Der Befehl `coop`. |
| `mobil/` | Die Seite fürs Handy, ausgeliefert von einem eigenen kleinen Server (`src/core/mobil.ts`). |
| `typen/` | Typbibliothek der Artefakte: je Typ Vorlage, Darstellung und Kurzanleitung für Agenten (`AGENT.md`). |

## Der Befehl coop

In jeder Session des Decks im Pfad. `coop hilfe` zeigt alles; die wichtigsten:

```
coop zeigen <artefakt|datei|adresse> [--ref <bezug>]
coop hinweis "<text>" [--artefakt <id>] [--ref <bezug>]
coop frage "<titel>" --option "A::Titel::Erläuterung" … [--warten]
coop bild <artefakt|adresse>
coop melden "<ein, zwei Sätze>"
coop anfordern "<was du brauchst>" [--art foto|ton|beides] [--warten]
coop dienst liste | starte <name>
coop rechner liste
coop projekt heimat [hier|<rechner>]
coop einstellung liste | zeige <schlüssel> | setze <schlüssel> <wert>
coop roadmap liste | zeige R-3 | status R-3 in-arbeit --notiz "…" | neu "<titel>"
coop rueckmeldung erledigt <kennung> --notiz "…"
```

Dieselben Funktionen gibt es als MCP-Server (`coop mcp`, Tools mit dem Präfix `coop_`). Das Deck gibt ihn Claude Code, Codex und opencode beim Start mit, ohne deren Konfiguration anzufassen.

Außerhalb einer Deck-Session wirkt `coop` auf das Projekt in `COOP_PROJEKT` oder auf das nächste Verzeichnis mit `.coop/` oberhalb des Arbeitsverzeichnisses.

## Einen Artefakttyp ergänzen

Ein Ordner unter `typen/<name>/` mit `typ.json` (Name, Zweck), `index.html` samt Skript, `vorlage.json` und `AGENT.md`. Die Seite bindet `/lib/basis.css` und `/lib/coop.js` ein, liest ihre Daten mit `coop.laden()` und schreibt mit `coop.aendern(fn)`. Inhalte, auf die man zeigen können soll, tragen `data-coop-ref` und `data-coop-label`.

## Lizenz

MIT, siehe `LICENSE`. Mitgelieferte Fremdsoftware und Schriften: `NOTICE`.

## Herkunft

Der tmux-Parser (`src/core/tmux/parser.ts`) stammt aus cipher-mux-electron, ebenso die Erfahrungswerte zum Eintippen in ein pty. Das Muster aus Markieren, Senden, Zeigen und Abfragen stammt aus dem CAD-Cockpit.
