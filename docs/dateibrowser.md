# Dateibrowser

Der Dateibrowser ist ein eingebautes Artefakt jedes Projekts: links der Baum des Projektordners, rechts ein Betrachter je Dateiart, für Text ein Editor. Er ist als Baustein geschrieben, den ein anderes Programm mit demselben Aufbau (Kern mit lokalem Server, Typseiten als klassische Skripte) ganz übernehmen kann. Diese Seite nennt, was dazugehört, wo er eingehängt ist und was er verspricht.

## Dateien des Bausteins

| Datei | Inhalt |
|---|---|
| `src/core/dateien.ts` | Kern: Pfadprüfung, Liste, Suche, Lesen, Speichern, Stände, die HTTP-Schnittstelle. Braucht nur Node (`fs`, `path`, `crypto`, `http`, `child_process`) und sonst nichts aus dem Deck. |
| `typen/dateien/index.html` | Seite. Lädt genau sechs Skripte, alle vom eigenen Server. |
| `typen/dateien/dateien.js` | Baum, Suche, Betrachter, Editor, Abgleich mit der Platte, Sprung an eine Stelle. |
| `typen/dateien/dateien.css` | Aussehen, nur über Tokens. |
| `typen/dateien/einfaerben.js` | Einfärber für Quelltext: Kommentar, Zeichenkette, Zahl, Schlüsselwort. Keine Bibliothek. |
| `typen/dokument/bloecke.js` | Markdown in Blöcke mit Zeilenbezug, ohne HTML aus der Datei. Das Dokument und der Dateibrowser benutzen dieselbe Fassung. |
| `test/dateien.test.ts` | Tests des Kerns, der Schnittstelle, der Seite und der Einbindung. |

Der Baustein bringt keine Abhängigkeit mit. `marked` (MIT) war schon da und setzt das Markdown.

## Einbindung im Deck

| Stelle | Was dort steht |
|---|---|
| `src/core/server.ts` | `/api/p/<pid>/dateien/<teil>` geht an `dateien.anfrage(req, res, projektordner, teil, url)`. Die Seite liegt wie jede Typseite unter `/p/<pid>/a/dateien/`. |
| `src/core/projekte.ts` | `eingebaute()` liefert das Artefakt `dateien`; es hat keinen Ordner unter `.coop/artefakte/` und lässt sich nicht entfernen. |
| `src/core/deck.ts` | `coop zeigen <datei>` und `coop bild <datei>` lösen Dateien, die weder Markdown noch HTML sind, auf das Artefakt `dateien` mit dem Bezug `datei:<pfad>[:<zeile>]` auf. |
| `src/shell/main.ts` | `papierkorbSetzen()` mit `shell.trashItem`. `pfadZiel()` für Pfade aus dem Terminal (`src/a.ts:12`). Der Netzfilter der eigenen Seiten lässt genau die beiden Adressen der eingebauten PDF-Anzeige durch (`chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/`, `chrome://resources/`), sonst bleibt sie leer. |
| `src/shell/ansicht-preload.ts` | Ein Rahmen über Elemente mit `data-coop-bereich` ergibt einen Bezug `datei:<pfad>:<von>-<bis>`. |
| `src/ui/app.tsx`, `src/ui/stil.css` | Knopf mit dem Ordner in der Reiterleiste rechts. |
| `src/core/basis.ts` | `istGesperrt()` der übrigen Dateiwege (`/f/`, `/md/`, `coop zeigen`) fragt `gesperrterName()` des Bausteins: eine Liste für alle. `src/core/inhalt.ts` nimmt von ihm `GIT_SICHER` und `gitUmgebung()`. |
| `src/texte/*.ts` | Texte `typ.dateien.*`, `artefakt.dateien`, `ui.reiter.dateienTitel` in beiden Sprachen. |

## Schnittstelle

Alle Pfade sind relativ zum Projektordner und mit `/` geschrieben.

| Aufruf | Antwort |
|---|---|
| `GET liste?pfad=&ignoriertes=1` | `{ pfad, git, eintraege[{ name, pfad, art, groesse, zeit, ignoriert, gesperrt }], verborgen, gekuerzt }` |
| `GET suche?q=` | `{ treffer[], mehr }`, Suche im Namen |
| `GET inhalt?pfad=&ab=` | Art (`text`, `bild`, `audio`, `video`, `pdf`, `binaer`), bei Text der Inhalt mit `summe`, `zeilenende`, `ganz`, `schreibbar`, `schreibSperre` |
| `PUT inhalt?pfad=` mit `{ text, summe, zeit, trotzdem }` | `{ ok: true, summe, zeit }` oder 409 mit `grund: 'geaendert'` |
| `GET roh?pfad=` | Die Datei selbst, mit `Range`, abgeschottet durch `Content-Security-Policy: sandbox` |
| `POST neu?pfad=<ordner>` mit `{ name, art: 'datei' \| 'ordner', frei }` | `{ pfad }`; 409 `gibtEs`, wenn es den Namen gibt und `frei` fehlt |
| `POST verschieben?pfad=<von>` mit `{ nach: <ordner>, name }` | `{ pfad }`; verschiebt, mit `name` benennt es um. Überschreibt nie |
| `POST loeschen?pfad=` | `{ ok: true }`; legt in den Papierkorb, den das Programm mit `papierkorbSetzen()` nennt. Ohne ihn 501 |
| `PUT ablage?pfad=<ordner>&name=` mit den Bytes als Körper | `{ pfad, name }`; bei gleichem Namen entsteht „name 2“. Fehlende Ordner auf dem Weg entstehen |
| `GET stand?pfad=…&pfad=…` | Zeit und Größe je Pfad, für den Abgleich alle 2,5 Sekunden |

Fehler: 403 für Sperren (`ausserhalb`, `git`, `geheim`, `verwaltung`), 404 fehlt, 409 Konflikt oder Name vergeben, 413 zu groß, 415 kein Text, 422 Unbrauchbares (auch ein ungültiger Name), 501 kein Papierkorb.

## Was der Baustein verspricht

- Nichts außerhalb des Projektordners: kein `..`, kein absoluter Pfad, kein Symlink, der hinaus oder ins Leere zeigt.
- `.git/` wird weder gelesen noch geschrieben, auch nicht als `.GIT`: Namen werden verglichen, wie ein Dateisystem ohne Groß- und Kleinschreibung vergleicht.
- git wird nur gefragt, was es ignoriert, und läuft dabei mit `core.fsmonitor=false`, `core.untrackedCache=false` und `core.hooksPath=/dev/null`: die Konfiguration eines fremden Repositorys führt nichts aus.
- Dateien, deren Name auf Zugangsdaten deutet (`.env*`, `*.pem`, `*.key`, `id_rsa` und Verwandte, `credentials*`, `secrets*`, `.ssh/`, `.aws/` …), stehen im Baum und werden nie ausgeliefert und nie geschrieben. Die Prüfung gilt dem Namen, nicht dem Inhalt: ein Schlüssel in `notizen.txt` wird gezeigt.
- `.coop/` ist lesbar und nicht schreibbar; dort ändern die Artefakte.
- Speichern ist atomar (Nachbardatei, dann Umbenennen). Zeilenenden, BOM und Rechte der Datei bleiben. Der Text wird gespeichert, wie er im Feld steht; eine Schlusszeile wird nicht ergänzt.
- Anlegen, Verschieben, Umbenennen und Ablegen überschreiben nie etwas. Löschen heißt Papierkorb des Systems; endgültig löscht der Baustein nicht, und ohne Papierkorb gar nicht. Der Projektordner selbst, `.git/` und `.coop/` lassen sich weder verschieben noch löschen. Ein Symlink wird als Symlink verschoben, sein Ziel bleibt liegen; ein relativer Verweis, der am neuen Ort aus dem Projekt zeigte, wird nicht verschoben. Ein Ordner, in dem `.git` oder eine Datei mit dem Namen von Zugangsdaten liegt, wird als Ganzes weder verschoben noch gelöscht (`enthaelt`).
- Vor dem Speichern wird die Prüfsumme des geladenen Stands verglichen. Hat sich die Datei geändert, wird nichts geschrieben, bis der Mensch es ausdrücklich verlangt.
- Markdown aus dem Projekt wird ohne dessen HTML gesetzt, SVG nur als Bild gezeigt, Rohdaten kommen mit `sandbox`. Die Seite lädt nichts aus dem Netz.
- Eine Marke nennt Pfad und Zeilen, bei Quelltext nie den Inhalt: Zeilen, Baum und Fläche tragen `data-coop-ohne-inhalt`, und der Preload schickt dann weder sichtbaren Text noch den Text des getroffenen Teils. Gesetztes Markdown trägt wie das Dokument den Text des Blocks.

## Grenzen

- Text bis 512 KB lässt sich bearbeiten. Größeres wird in Ausschnitten von 256 KB gelesen.
- Ein Ordner zeigt bis zu 2000 Einträge, die Suche 80 Treffer aus höchstens 50 000 Dateien.
- Zeilenumbruch ist schaltbar und gemerkt (`localStorage`, Schlüssel `coop.dateien.umbruch`); beim Bearbeiten mit Umbruch entfallen die Zeilennummern.
- Bearbeiten heißt Textfeld mit Zeilennummern: keine Färbung beim Tippen, kein Suchen und Ersetzen, kein Rückgängig über das des Textfelds hinaus.
- Abgelegt werden Dateien bis 100 MB und höchstens 500 auf einmal. Leere Ordner aus einem abgelegten Ordner entstehen nicht.
- Kopieren im Baum, Mehrfachauswahl und Rückgängig gibt es nicht; was gelöscht wurde, holt man aus dem Papierkorb.
- Nur der Projektordner, mit Absicht.
- Kein UTF-8: lesbar ist nur, was sich als UTF-8 dekodieren lässt, der Rest gilt als binär.

## Übernahme in ein anderes Deck

1. Die sieben Dateien oben kopieren, dazu die Texte `typ.dateien.*`.
2. Die Route im Server eintragen und die Seite als Typ ausliefern; `marked.js`, `texte.js` und `coop.js` müssen unter `/lib/` liegen.
3. Das Artefakt bekannt machen (hier `eingebaute()`), `zeigen` darauf auflösen, im Preload den Zeilenbereich übernehmen.
4. Tokens prüfen. `dateien.css` benutzt `--grund`, `--wanne`, `--flaeche`, `--flaeche-hoch`, `--flaeche-ueber`, `--kante`, `--kante-stark`, `--text`, `--leise`, `--akzent`, `--wahl`, `--focus`, `--space-1` bis `--space-8`, `--font-mono`, `--font-text`, `--success-ink`, `--warning-ink` und dazu `--tiefe`, `--blass` und `--stroke-md`. Die letzten drei gibt es nicht in jedem Token-Satz; wer sie nicht hat, setzt sie am Kopf von `dateien.css`. `--db-linie` und die Farben des Einfärbers (`--f-k`, `--f-s`, `--f-z`, `--f-w`) setzt die Datei selbst.
5. Den Papierkorb nennen: `papierkorbSetzen((pfad) => shell.trashItem(pfad))` beim Start (hier in `src/shell/main.ts`).
6. Die eingebaute PDF-Anzeige von Chromium braucht im Netzfilter ihre beiden Adressen (siehe Einbindung).
7. `test/dateien.test.ts` mitnehmen. Der Test prüft auch, dass die Seite nur die sechs Skripte lädt und keine Adresse im Netz nennt.
