# Mehrere Rechner

Ein Deck kann andere Rechner (macOS oder Linux) über SSH anbinden. Es hält dann zu jedem eingetragenen Rechner eine Verbindung zu dessen Kern. Projekte und Sessions dort bedienst du im Fenster hier fast wie die eigenen: Projektleiste, Sessions, Artefakte, Rückmeldungen, Fragen und Eingang.

## Voraussetzungen

- **SSH mit Schlüssel.** `ssh <ziel>` muss ohne Passwortfrage gehen, etwa mit `ssh-copy-id` oder einem Schlüssel im ssh-agent. Das Deck fragt nie nach einem Passwort. Den Hostschlüssel des anderen Rechners bestätigst du einmal von Hand mit `ssh <ziel>`.
- **Ein Deck dort, das sich mit diesem versteht.** Verbunden wird, wenn beide Kerne dasselbe Fernprotokoll sprechen; die Fassungen dürfen verschieden sein (siehe „Verschiedene Fassungen“). Das Deck lädt nichts nach und installiert nichts; es sagt, was fehlt.
- **tmux dort**, und die CLIs, mit denen du dort arbeiten willst.

Gefunden wird das Deck dort in dieser Reihenfolge: am Ort, den du angibst; über den Befehl `coop`, den jeder Kern in seinem Zustandsordner anlegt; als App in `/Applications` oder `~/Applications`. Unter Linux gibt es keinen festen Ort: gib den Ordner an, in dem das gebaute Deck liegt (der mit `dist/kern/coop-deck-kern.js`). Was dort im PATH liegt, prüft das Deck in einer Anmeldeshell, so wie ein Terminal sie bekommt; ein Kern, den es dort startet, bekommt denselben PATH.

## Rechner hinzufügen und testen

In den Einstellungen unter **{{ui.einst.b.rechner}}**: SSH-Ziel eintragen (`nutzer@rechner` oder ein Alias aus `~/.ssh/config`) und **{{einst.rechner.hinzufuegen}}**. Das Deck testet sofort. Dasselbe im Terminal:

```
coop rechner neu nutzer@rechner
coop rechner neu nutzer@rechner --deck /pfad/zum/deck
coop rechner test rechner
```

Der Test prüft der Reihe nach und nennt genau, was fehlt: SSH erreichbar ohne Passwortfrage; Deck dort gefunden und in welcher Fassung; tmux und welche der CLIs `claude`, `codex`, `opencode`, `pi` im PATH liegen; ob der Kern dort läuft oder sich starten lässt; ob der Rechner dort derselbe ist wie beim ersten Verbinden.

`--zustand` und `--socket` setzen Zustandsordner und tmux-Server dort, wenn das Deck dort nicht mit seinen Vorgaben läuft, etwa ein zweites Deck neben dem gewohnten. Im Fenster stehen sie unter **{{einst.rechner.weitere}}**. Ohne sie trifft das Deck den Zustand und die Sessions des Decks im Alltag dort.

**{{einst.rechner.aendern}}** (`coop rechner aendern <name> --deck … --zustand … --socket …`) ändert die Orte eines eingetragenen Rechners; ein leerer Wert (`--deck=`) heißt Vorgabe. Das gilt ab dem nächsten Verbinden.

Verstehen sich die Fassungen nicht, nennt die Meldung, welches Deck dort gefunden wurde und woher: aus der Angabe des Orts, über den Befehl `coop` im Zustandsordner (er zeigt auf das Deck, das dort zuletzt einen Kern gestartet hat), als installierte App, oder ein Kern, der dort schon läuft. Ohne Angabe des Orts findet das Deck so leicht eine ältere App.

## Verbinden und trennen

**{{einst.rechner.verbinden}}** oder `coop rechner verbinden <name>`. Läuft der Kern dort nicht, startet das Deck ihn. Die Verbindung hält sich selbst: Nach Schlaf, Netzwechsel oder einem abgerissenen Tunnel baut das Deck sie ohne Zutun wieder auf, zuerst nach einer Sekunde, dann in wachsendem Abstand bis zu einer Minute. Ein Puls erkennt einen Tunnel, der still hängt. Startet der Kern hier neu, verbindet er wieder, was verbunden war.

`coop rechner verbinden <name>` beginnt sofort einen Versuch und wartet auf sein Ergebnis, höchstens 90 Sekunden; gemeldet wird, was dieser Versuch ergab, nicht was ein früherer fand. Hast du am anderen Rechner etwas behoben, während er auf {{fern.zustand.gestoert}} stand, versucht **{{einst.rechner.jetzt}}** es gleich wieder, statt auf den nächsten geplanten Versuch zu warten.

`coop rechner projekte <name>` holt die Projekte des Kerns dort über die Verbindung, als Probe, dass sie steht.

**{{einst.rechner.trennen}}** (`coop rechner trennen <name>`) beendet die Verbindung. Einen Kern, den das Deck dort gestartet hat, beendet es nur auf Wunsch (`--stoppen`, im Fenster eine Rückfrage). Ein Kern, der schon lief, als das Deck verband, läuft immer weiter. **{{einst.rechner.entfernen}}** (`coop rechner entfernen <name>`) trennt und streicht den Rechner aus der Liste.

### Verschiedene Fassungen

Jeder neue Stand des Decks hat eine eigene Fassung (`coop kern status` zeigt sie). Zwei Rechner müssen nicht denselben Stand haben, um sich zu verbinden: Es genügt dasselbe **Fernprotokoll**, eine Nummer, die nur steigt, wenn sich die Verbindung zwischen zwei Rechnern unverträglich ändert. So bleiben die Rechner verbunden, während du einen nach dem anderen auf den neuen Stand bringst.

Die Fassung dort steht in den Einstellungen unter **{{ui.einst.b.rechner}}** bei jedem verbundenen Rechner und in `coop rechner liste`. Weicht sie von der hier ab, ist das ruhig markiert, in der Projektleiste mit „{{ui.fern.fassungAnders}}“ neben dem Namen des Rechners. Das ist kein Fehler.

Kann der Rechner dort etwas noch nicht, weil sein Deck älter ist, sagt das Deck es an der Stelle, an der du es brauchst: „Dafür ist das Deck auf … zu alt“, mit seiner Fassung. Es wartet dann auf nichts, und alles andere geht weiter. Nach einem Update dort geht es. Was dem Rechner dort fehlt, nennen die Einstellungen unter **{{ui.einst.b.rechner}}**.

Passt das Fernprotokoll nicht, steht die Verbindung auf {{fern.zustand.gestoert}}. Die Meldung nennt beide Fassungen mit ihrem Fernprotokoll und sagt, welches Deck älter ist und dort oder hier auf den neuen Stand muss. Was der andere Rechner hier darf, bestimmt weiter nur die Freigabe dieses Decks, gleich welche Fassung er hat; umgekehrt ebenso.

Ältere Decks, die noch kein Fernprotokoll kennen, vergleichen noch die Fassung selbst und lehnen jede andere ab. Von einem neueren Deck aus erreichst du sie; ein solches Deck erreicht ein neueres nicht. Bring deshalb einmal beide Rechner auf einen Stand mit Fernprotokoll; danach genügt es, einen nach dem anderen zu aktualisieren.

### Ein älterer Kern dort

Nach einem neuen Stand läuft am anderen Rechner oft noch der Kern von vorher. Meist versteht er sich mit hier, und die Verbindung steht. Wenn nicht, steht sie auf {{fern.zustand.gestoert}}. Spricht das Deck dort schon das Fernprotokoll von hier, hilft ein Neustart des Kerns dort, und das Deck bietet ihn an: **{{einst.rechner.kernNeu}}** in den Einstellungen unter **{{ui.einst.b.rechner}}**, **{{ui.fern.kernNeu}}** neben dem Namen des Rechners in der Projektleiste und im Band über dem Terminal eines Projekts dort. Im Terminal:

```
coop rechner verbinden <name> --kern-neu
```

Das Deck beendet den Kern dort, wie `coop kern stop` es dort täte, startet einen neuen aus dem Deck dort und verbindet. Anmelden musst du dich dort nicht. Sessions dort laufen in tmux weiter, Dienste ebenso; der neue Kern dort übernimmt sie. Nur ein Kern bis 0.0.5 beendet seine Dienste dabei noch.

Hat dieses Deck den Kern dort nicht gestartet (er lief schon, etwa für ein Fenster dort oder ein anderes Deck), beendet es ihn nur nach ausdrücklicher Bestätigung: im Fenster nach einer Rückfrage, im Terminal nur zusätzlich mit `--auch-fremd`. Versteht sich auch das Deck dort nicht mit hier, bietet das Deck keinen Neustart an, denn er brächte wieder dasselbe; dann zuerst dort den neuen Stand bauen oder installieren.

## Projekte und Sessions dort

In der Projektleiste steht unter den eigenen Projekten je verbundenem Rechner ein Abschnitt mit seinem Namen und seinen Projekten. Ist ein Rechner nicht verbunden, steht der Zustand neben dem Namen, und seine Projekte bleiben ausgegraut so stehen, wie sie zuletzt waren; öffnen lassen sie sich, sobald die Verbindung wieder steht.

Favorit und Ausblenden gehen auch bei Projekten dort, mit dem Stern an der Zeile oder per Rechtsklick. Sie gelten hier, auf diesem Rechner, und das Deck hier merkt sie sich; am Rechner dort ändert sich nichts, und was dort als Favorit markiert ist, gilt hier nicht. Ein Favorit dort steht hier unter **{{ui.leiste.favoriten}}**, mit dem Namen des Rechners an der Zeile. Ist der Rechner getrennt, bleibt er ausgegraut stehen, auch nach einem Neustart des Decks hier. Erkannt wird das Projekt an Rechnername und Kennung aus `.coop/project.json`. Was du hier ausblendest, findet die Suche.

Ein Projekt dort öffnest du wie ein eigenes. Die Kopfzeile nennt Projekt und Rechner, die Reiter der Sessions tragen den Namen des Rechners. Sessions startest, bedienst, nimmst wieder auf und beendest du wie hier; sie laufen dort, im tmux dort, mit den CLIs, die dort liegen. Reißt die Verbindung ab, bleibt das Terminal stehen, gedämpft, mit dem Hinweis {{ui.fern.terminalGetrennt}} Tasten gehen dann nirgends hin. Steht die Verbindung wieder, kommt der Bildschirm neu.

Artefakte öffnen sich rechts wie gewohnt; die Seiten kommen über die Verbindung vom Kern dort. Markieren und Rückmeldung senden gehen wie hier, die Rückmeldung landet in der Session dort. Fragen und Hinweise von Sessions dort stehen im Eingang, der Rechner steht am Posten. Beantworten kannst du eine Frage hier oder dort; es gilt die erste Antwort, eine zweite bekommt eine klare Meldung.

### Einen Ordner dort als Projekt aufnehmen

Kennt der Kern dort noch kein Projekt, oder soll ein weiterer Ordner dort eines werden: in den Einstellungen unter **{{ui.einst.b.rechner}}** bei einem verbundenen Rechner den Pfad dort eintragen und **{{einst.rechner.aufnehmen}}**. Im Terminal:

```
coop rechner projekt <name> '~/pfad/dort'
```

Der Pfad gilt am anderen Rechner: absolut oder mit `~/`, im Terminal dann in Anführungszeichen, sonst setzt die Shell hier ihr eigenes Heimatverzeichnis ein. Aufgenommen wird nur ein Ordner, den es dort schon gibt. Das Deck legt nichts an und schreibt nichts in den Ordner, nur den Eintrag in die Projektliste dort, so wie wenn du ihn dort im Fenster hinzufügst. Das Heimatverzeichnis und Ordner darüber, der Zustandsordner des Decks dort und `~/.ssh` gehen nicht. Das Projekt erscheint gleich in der Projektleiste. Eine Heimat legt das nicht fest: Liegt derselbe Ordner auch hier, zeigt die Leiste das wie sonst an.

Zeigt eine Session dort etwas (`coop zeigen`), während du ein anderes Projekt offen hast, wechselt das Deck nicht von selbst: Es bietet an, hinzusehen ({{ui.fern.zeigenOeffnen}}), wie bei einer Session hier. Ist das Projekt dort schon offen, öffnet sich der Reiter sofort.

### Was nur am Rechner dort geht

Das Deck hier hat keine Kopie der Dateien dort und benutzt nie Pfade von dort auf diesem Rechner. Darum geht dort und nicht hier:

- Einstellungen des Projekts, Dienste hinterlegen, bearbeiten und starten (ansehen, stoppen, deaktivieren und entfernen geht auch von hier, siehe [Dienste](09-dienste.md); ein- und ausschalten gilt dann dort), Ordner im Finder zeigen,
- Dateien und Bilder ins Terminal oder in die Ablage ziehen, Lieferungen speichern.

Das Fenster blendet diese Bedienelemente bei Projekten dort aus oder sagt ruhig, dass es nur am Rechner dort geht. Läuft dort schon ein Dienst mit Adresse, öffnet ihn der Fuß wie gewohnt.

### Seiten von dort

Seiten von dort sind fremder Inhalt. Jeder Rechner bekommt einen eigenen Speicher für seine Seiten, getrennt von den Seiten hier und von Webseiten. Eine Seite von dort erreicht nur ihre eigene Herkunft, nichts auf diesem Rechner, auch nicht über eine Weiterleitung. Verweise nach außen öffnet das Deck im Browser des Systems, nicht in einem Reiter hier. Hintergrund-Skripte (Service Worker, Worker) laufen in Seiten von dort nicht.

## Heimat eines Projekts

Liegt dasselbe Projekt auf zwei Rechnern (eine Kopie, ein abgeglichener Ordner), könnten beide Kerne in sein `.coop/` schreiben und dort Sessions führen. Dafür gibt es die Heimat: Nur der Kern des Heimatrechners schreibt `.coop/` des Projekts, und nur dort laufen seine Sessions. Am anderen Rechner öffnet das Deck das Projekt über die Verbindung, wie ein Projekt, das nur dort liegt.

Ohne Festlegung ist jedes Projekt dort beheimatet, wo es liegt, und alles bleibt wie bisher, auch ohne Netz. Liegt dasselbe Projekt hier und auf einem verbundenen Rechner, ohne dass eine Heimat festgelegt ist, trägt seine Zeile in der Projektleiste einen ruhigen Hinweis; ein Klick darauf führt zum Dialog **{{ui.heimat.titel}}**. Dasselbe Projekt erkennt das Deck an der Kennung in `.coop/project.json`, nicht am Pfad.

### Festlegen

Im Fuß eines offenen Projekts steht, sobald andere Rechner eingetragen sind, **{{ui.heimat.titel}}** oder **{{ui.heimat.hierSetzen}}**. Der Dialog nennt die Lage hier und auf jedem verbundenen Rechner. Oben unter **{{ui.heimat.wege}}** stehen die Wege, das Projekt mit seinem Stand umziehen zu lassen (siehe unten). Abgesetzt darunter, nur wenn das Projekt auf beiden Rechnern liegt, steht **{{ui.wechsel.nurTitel}}**: dort legst du die Heimat fest, ohne etwas zu kopieren, mit **{{ui.heimat.hierSetzen}}** oder der Heimat auf dem anderen Rechner. Im Terminal:

```
coop projekt heimat              # zeigt die Heimat
coop projekt heimat hier         # dieser Rechner soll Heimat werden
coop projekt heimat <rechner>    # der andere Rechner soll Heimat werden
```

Wirksam wird eine Festlegung erst, wenn an beiden Rechnern jemand im Fenster zugestimmt hat: Wer sie hier auslöst, stimmt damit zu; am anderen Rechner steht sie als Frage im Eingang, mit **{{ui.heimat.ja}}** und **{{ui.heimat.nein}}**. Bis dahin gilt, was vorher galt; **{{ui.heimat.zurueckziehen}}** nimmt einen Vorschlag zurück. Der andere Rechner muss beim Festlegen verbunden sein. Ist er es nicht, ändert sich nichts: Sonst hätte das Projekt zwei Heimaten.

Kommt der Befehl `coop projekt heimat` aus einer Session, legt er nichts fest, sondern stellt die Frage im Eingang dieses Decks; erst dein Klick dort gilt. Das Ergebnis bekommt die Session als Zeile, die das Deck schreibt. Die Heimat woandershin legen geht nur, solange hier keine Session des Projekts läuft.

Die Zuordnung steht im Zustandsordner beider Rechner (`heimat.json`), mit Zeitpunkt und Gegenstelle; das Projekt selbst ändert sich dabei nicht. Festlegen trägt keine Dateien: Ist die Kopie am neuen Heimatrechner älter, gilt ihr Stand. Soll das Projekt mit seinem Stand umziehen, hol es oder gib es ab.

### Projekt hierher holen, Projekt an einen anderen Rechner geben

Für Projekte, die du mal am einen, mal am anderen Rechner bearbeitest, etwa auf Reisen ohne Netz: Das Projekt wird einmal vollständig über die bestehende Verbindung kopiert, und danach arbeitet nur noch der Zielrechner daran. Er ist ab dann die Heimat und braucht dafür keine Verbindung mehr. Der bisherige Rechner ist gesperrt: Die Dateien bleiben dort lesbar liegen, aber es laufen keine Sessions dafür, und das Deck schreibt nichts hinein. Zurück geht es auf demselben Weg in die andere Richtung; Ausleihen und Zurückgeben sind zweimal derselbe Vorgang. Es bleibt bei einem schreibenden Rechner, nichts wird zusammengeführt.

Beide Richtungen stehen im Menü der Projektleiste (Rechtsklick auf das Projekt), mit dem Namen des anderen Rechners:

- **Projekt an … geben …** an einem Projekt, dessen Heimat dieser Rechner ist, für jeden verbundenen Rechner ein Punkt.
- **Projekt von … hierher holen …** an einem Projekt, dessen Heimat ein verbundener anderer Rechner ist.

Dieselben Wege stehen im Dialog **{{ui.heimat.titel}}** unter **{{ui.heimat.wege}}**. Der Dialog, der sich öffnet, sagt in einem Satz, was geschieht, und nennt:

- was mitreist: das ganze Projekt samt `.coop/`, auch `.env` und andere Dateien mit Zugangsdaten; kopiert wird nur durch die SSH-Verbindung;
- was nicht kopiert wird: die Muster aus `.coop/heimat-ausschluss.txt` (siehe unten);
- was zurückbleibt: die Gesprächsverläufe der CLIs;
- dass beide Rechner zustimmen müssen.

Laufen noch Sessions des Projekts, hier oder dort, nennt der Dialog sie; erst wenn sie beendet sind, lässt er den Vorgang zu. Beim Holen wählst du den **{{ui.wechsel.ziel}}**. Liegt das Projekt schon auf beiden Rechnern, steht abgesetzt darunter **{{ui.wechsel.nurKnopf}}**, für den Fall, dass beide Stände schon gleich sind: Dann ändert sich keine Datei.

Nach dem Klick wartet der Vorgang auf die Zustimmung am anderen Rechner. Ist dort kein Fenster des Decks offen, sagt der Dialog das: Die Bestätigung wartet dort im Eingang, bis du es öffnest. Kennt der andere Rechner diesen Vorgang noch nicht, weil dort eine ältere Fassung des Decks läuft, sagt der Dialog, dass er das noch nicht kann, und lässt den Vorgang nicht zu. Die Verbindung bleibt davon unberührt, es entsteht kein Posten im Eingang; aktualisiere das Deck dort und versuche es dann.

Im Terminal:

```
coop projekt heimat wechseln <rechner> [<projekt> …]   # von hier zu diesem Rechner
coop projekt heimat wechseln hier [<projekt> …] [--von <rechner>] [--ziel <ordner>]   # hierher holen
coop projekt heimat wechseln … --warten                 # zeigt Fortschritt und Endstand
coop projekt heimat stand                               # laufende Wechsel
```

Ohne Projektnamen gilt das Projekt, in dessen Ordner der Befehl läuft. Wie beim Festlegen gilt der Befehl erst nach deinem Klick im Eingang dieses Decks, und am anderen Rechner stimmst du ebenfalls im Fenster zu (**{{ui.wechsel.zustimmen}}** oder **{{ui.wechsel.ablehnen}}**). Beide Rechner müssen dafür verbunden sein.

Wohin das Projekt am Ziel kommt: Liegt es dort schon, an dieselbe Stelle; sonst in den **{{ui.wechsel.ordnerEinstellung}}** unter seinem Namen. Den stellst du unter **{{ui.einstellungen}}** → **{{ui.einst.b.ordner}}** ein (Einstellung `heimatOrdner`). Den Ordner kannst du vor der Zustimmung ändern. An einem Ordner, in dem etwas anderes liegt, legt das Deck nichts ab.

Vorher müssen die Sessions des Projekts beendet sein, an beiden Rechnern, sonst verweigert das Deck den Vorgang. Gesprächsverläufe der CLIs wandern nicht mit; eine Session am neuen Rechner beginnt ohne sie, und Fortsetzen über den Wechsel hinweg ist nicht zugesagt.

Was nicht mitkopiert wird, steht im Projekt in `.coop/heimat-ausschluss.txt`, einem Muster je Zeile; die Datei entsteht beim ersten Wechsel mit `node_modules`, `.venv*`, `dist` und `release`. Die `.gitignore` zählt dafür nicht. Am Ziel nennt ein Hinweis im Eingang, was fehlt und neu entstehen muss (etwa mit `npm ci`), dazu Verweise, die aus dem Projekt hinausführen; die kommen nicht mit.

So läuft der Vorgang, und so steht es, wenn er an einer Stelle abbricht (Verbindung reißt, ein Kern endet, Platte voll):

1. Zustimmung an beiden Rechnern. Ab jetzt ist das Projekt an der Heimat gesperrt. Abbruch: Die Sperre fällt, sonst ist nichts geschehen.
2. Kopie in einen versteckten Nebenordner neben dem Zielordner, Datei für Datei. Abbruch: Der Nebenordner wird verworfen (spätestens beim nächsten Kontakt), die Heimat bleibt, wo sie war, mit unverändertem Stand.
3. Prüfung am Ziel: jede Datei, Größe und Prüfsumme, nichts Zusätzliches. Abbruch wie 2.
4. Abgabe an der bisherigen Heimat, nur wenn sich dort seit der Kopie nichts geändert hat. Hat sich etwas geändert, bricht der Wechsel ab; versuche es später noch einmal.
5. Annahme am Ziel: Ein vorhandener alter Stand wird Sicherung daneben (`<name>.coop-sicherung-<zeit>`), die Kopie tritt an seine Stelle, der Rechner ist Heimat. Reißt es zwischen 4 und 5, ist für eine Weile keiner Heimat, nie beide; beim nächsten Kontakt geht es weiter.

Während des Wechsels trägt das Projekt in der Projektleiste die Marke **{{ui.wechsel.marke}}**; der Dialog zeigt den Fortschritt und **{{ui.wechsel.abbrechen}}**, solange abbrechen noch geht. Laufende Vorgänge, Fragen vom anderen Rechner und das Zurücknehmen stehen im Dialog **{{ui.heimat.titel}}** unter **{{ui.wechsel.titel}}**.

#### Wenn der andere Rechner wegbleibt

Ist das Projekt auf einen Rechner gewechselt, der nicht wiederkommt (vergessen, kaputt, ohne Netz), kannst du an der bisherigen Heimat ohne Verbindung **{{ui.wechsel.zuruecknehmen}}**, mit ausdrücklicher Bestätigung. Dann gilt dort wieder der Stand von vor dem Wechsel, sofort bedienbar. Was am anderen Rechner inzwischen geändert wurde, kommt nicht mit. Beim nächsten Kontakt zeigt der andere Rechner seine Kopie als verwaist: gesperrt, nichts verworfen, nichts zurückgespielt. Dort sicherst du sie mit **{{ui.wechsel.sichern}}** als Ordner (`<name>.coop-verwaist-<zeit>`); was du davon brauchst, übernimmst du von Hand. Ist der andere Rechner verbunden, geht Zurücknehmen nicht: Dann wechselst du regulär zurück, und sein Stand kommt mit.

### Am Rechner, der nicht Heimat ist

- Die Projektleiste zeigt das Projekt einmal, im Abschnitt seines Heimatrechners. Ist die Heimat nicht verbunden, steht die Zeile hier ausgegraut da; geöffnet wird sie nicht, und hier entsteht keine lesende Kopie.
- Der Befehl `coop` in diesem Projekt, auch in einem gewöhnlichen Terminal, schreibt nichts und reicht nichts weiter. Er sagt, wo die Heimat ist; nur `coop projekt heimat` geht.
- Fragen, Hinweise, Roadmap und Übergabe stehen an der Heimat; der Eingang hier zeigt sie über die Verbindung, beantworten kannst du sie hier oder dort.

### Widerspruch

Kennen die beiden Rechner verschiedene Heimaten, etwa weil einer einen älteren Zustandsordner zurückbekommen hat, schreibt keiner der beiden mehr in `.coop/` des Projekts. Die Zeile in der Projektleiste sagt es ruhig. Aufgelöst wird das nur, indem du die Heimat neu festlegst; das Deck entscheidet nicht selbst, welche Seite recht hat.

## Werkzeugprojekte und ihre Arbeiten

Manche Projekte sind eher ein Werkzeug als eine einzelne Arbeit: eine Umgebung mit Skripten, Diensten und Anweisungen, in der viele Arbeiten entstehen, jede in ihrem eigenen Unterordner. Ein solches Werkzeug soll an jedem Rechner nutzbar sein, jede Arbeit aber hat ihre eigene Heimat.

Ein Werkzeug kennzeichnest du in seiner `.coop/project.json`:

```json
{
  "format": 1,
  "id": "…",
  "art": "werkzeug",
  "arbeiten": ["projekte/*", "welten"]
}
```

`arbeiten` ist ein Muster oder eine Liste von Mustern, relativ zum Werkzeugordner: Ordnernamen, mit `/` getrennt, `*` steht für einen beliebigen Namen. Jeder passende Unterordner ist eine Arbeit. Versteckte Ordner, `node_modules` und Ähnliches zählen nicht, ebenso wenig Pfade mit `..`. Ohne `art` ist ein Projekt ein gewöhnliches Projekt wie bisher.

- **Arbeiten** sind Projekte mit eigener Kennung in ihrem eigenen `.coop/` (sie entsteht beim ersten Öffnen mit `.coop/` oder beim Festlegen der Heimat). Artefakte, Rückmeldungen und Roadmap einer Arbeit liegen dort. Jede Arbeit hat höchstens eine Heimat, festgelegt und gewechselt wie bei jedem Projekt, mit Zustimmung an beiden Rechnern. Eine Session zu einer Arbeit startet im Ordner der Arbeit, an ihrer Heimat; Claude Code liest die Anweisungen des Werkzeugs im Ordner darüber selbst mit, und das Briefing nennt das Werkzeug und seine Dienste.
- **Das Werkzeug** hat keine Heimat zum Benutzen: Es öffnet sich an jedem Rechner, auf dem es liegt, seine Dienste starten dort, und Sessions im Werkzeugordner laufen dort auch. Legst du für ein Werkzeug eine Heimat fest (**{{ui.pm.entwicklungsHeimat}}**), ist das seine Entwicklungs-Heimat: Nur dort wird das Werkzeug geändert, und nur ihr Kern schreibt sein `.coop/` (Name und Angaben, Artefakte, Roadmap, Übergaben, Rückmeldungen, Dienste hinterlegen, bearbeiten und entfernen).

### Ein Werkzeug an einem anderen Rechner benutzen

An den anderen Rechnern steht in der leeren Sessionfläche **{{ui.werkzeug.nurNutzen}}**, mit dem Namen der Entwicklungs-Heimat und denselben Knöpfen zum Starten wie bei jedem Projekt. Eine Session dort ist eine Nutz-Session: Sie arbeitet mit dem Werkzeug, ändert es aber nicht. Ihr Briefing sagt das, nennt die Entwicklungs-Heimat und die Muster der Arbeiten. Was du am Werkzeug selbst änderst (Skripte, Anweisungen, `.coop/`), gehört an die Entwicklungs-Heimat; hier geht es beim nächsten Abgleich verloren.

- Rechts stehen die Artefakte des Werkzeugs aus der Kopie hier, zum Lesen. Wer sie ändern will (Daten, Marken, Rückmeldungen, Antworten, Roadmap), bekommt den Hinweis, das Werkzeug an seiner Entwicklungs-Heimat zu öffnen. Dateibrowser und Dienste gehen wie gewohnt; der Dateibrowser schreibt ohnehin nie unter `.coop/`.
- `coop` geht in einer Nutz-Session für `zeigen`, `bild`, `hinweis`, `frage`, `antwort`, `sitzung thema` und `sitzung ergebnis`, `melden`, `sagen`, `anfordern`, `anfrage`, `dienst`, `inhalt`, `einstellung`, `design`, `uebergabe --an <anderes Projekt>` und zum Lesen `artefakt liste`, `roadmap liste`, `roadmap zeige`, `rueckmeldung liste`. Hinweise, Fragen, Anfragen, Bilder und die Ablage legt das Deck dabei im eigenen Zustandsordner ab (`nutzen/` darin), nicht im Werkzeug. Was das Werkzeug ändert (`artefakt neu`, `roadmap neu`, `roadmap status`, `roadmap notiz`, die eigene `uebergabe`, `rueckmeldung erledigt`, `aufraeumen erledigen`), lehnt `coop` ab und nennt die Entwicklungs-Heimat.
- Ist die Entwicklungs-Heimat verbunden, öffnet der Punkt „An *Rechner* öffnen“ mit dem Namen der Entwicklungs-Heimat (im Projektmenü des Werkzeugs und in der leeren Sessionfläche) das Werkzeug dort, über die Verbindung: Sessions laufen dort, Artefakte kommen von dort, alles ist beschreibbar. In der Projektleiste steht das Werkzeug trotzdem nur einmal, hier, mit seinen Arbeiten darunter.

Im Wechsel der Entwicklungs-Heimat und im Widerspruch ist das Werkzeug gesperrt wie jedes Projekt.

Ein Werkzeug hat in der Projektleiste eine eigene Hintergrundfarbe, in jedem Thema eine passende (Violett in Nacht, Dämmerung und Tag, Bernstein in Glut, Bojen-Orange auf dem Gelb des Tauchgangs, ein helles Gelb in BlueCollar). Seine Arbeiten sind zunächst zugeklappt; der Pfeil neben dem Namen nennt, wie viele es sind, und klappt sie auf und wieder zu, gemerkt je Werkzeug. Die geöffnete Arbeit bleibt auch zugeklappt sichtbar. Aufgeklappt stehen die Arbeiten eingerückt unter ihrem Werkzeug, auch Arbeiten, deren Heimat ein anderer Rechner ist; diese tragen dessen Namen und öffnen sich über die Verbindung. Läuft eine Session einer Arbeit oder ist sie Favorit, steht sie wie jedes Projekt vorn. Ein neuer Unterordner erscheint nach wenigen Sekunden, spätestens beim Öffnen des Werkzeugs. Nimmst du das Werkzeug aus der Liste, gehen seine Arbeiten mit.

Wie der Ordner auf beide Rechner kommt (ein abgeglichener Ordner, Git), ist dem Deck gleich: Es erkennt Werkzeug und Arbeiten an ihren Kennungen.

## Aktualisieren

Es gibt keine fertigen Pakete: Jeder Rechner baut seine App aus dem Quelltext und signiert sie mit seiner eigenen Identität (siehe [Einrichtung](00-einrichtung.md)). Das Deck kann diesen Weg für dich gehen: Quelltext holen, bauen, die Signatur prüfen, die App tauschen und den Kern neu starten. Sessions laufen dabei in tmux weiter.

Einstellen kannst du das unter **{{ui.einstellungen}} → {{ui.einst.b.aktualisierung}}**. Oben stehen zwei Anzeigen: **{{ui.akt.hier}}** nennt den Commit, aus dem die laufende App gebaut ist, **{{ui.akt.quelleStand}}** den der Quelle. Denselben Commit nennt `coop kern status` in der Zeile „Gebaut aus“.

### Die Quelle

- **{{ui.akt.q.keine}}**: Das Deck sieht nur nach, wenn der **{{ui.akt.ordner}}** gesetzt ist, und vergleicht die laufende App mit `main` dieses Repositories. Ist `main` neuer, bietet es den Bau an. So bringst du den Rechner auf den Stand, den du dort entwickelst.
- **{{ui.akt.q.rechner}}**: Dieser Rechner folgt dem Stand, der **dort gerade läuft**, nicht `main`. Er holt den Quelltext dieses Commits als git-Bündel über die bestehende Verbindung, prüft, dass genau dieser Commit darin steckt, und baut ihn. Die Quelle muss ein Rechner aus deiner Liste unter **{{ui.einst.b.rechner}}** sein, und die Verbindung muss stehen.
- **{{ui.akt.q.github}}**: Das Deck vergleicht die eigene Fassung mit dem neuesten Tag des Repositories aus `package.json` (`git ls-remote --tags`) und sagt, ob eine neuere veröffentlicht ist. Gebaut wird nichts. Ins Netz geht das Deck dafür nur, wenn GitHub gewählt ist und du nachsehen lässt.

Die Quelle festzulegen ist eine heikle Einstellung: Aus einer Session (`coop einstellung setze aktualisierung.quelle …`) wirkt sie erst nach deiner Bestätigung im Fenster. Dasselbe gilt für den Rechner, den Ordner des Quelltexts und das Einschalten der Automatik.

Ein Rechner als Quelle ist an seine feste Kennung gebunden (siehe „Ein anderer Rechner unter demselben Namen“ unten), nicht nur an seinen Namen. In dem Moment, in dem du ihn im Fenster wählst oder die Frage einer Session bestätigst, merkt sich das Deck die Kennung, die es für diesen Rechner kennt; die Einstellungen zeigen sie gekürzt an („{{ui.akt.kennung}}“). Vor jedem Nachsehen und vor jedem Holen prüft es, dass unter dem Namen noch genau dieser Rechner steht. Hast du den Eintrag gelöscht und unter demselben Namen neu angelegt, oder steht ein anderer Rechner dahinter, holt und baut das Deck nichts, auch die Automatik nicht, und sagt, dass die Quelle neu bestätigt werden muss. Prüfe dann, ob es der richtige Rechner ist, und klicke **{{ui.akt.bestaetigen}}**. Einen anderen Namen zu wählen bindet die Quelle an dessen Kennung; die alte gilt nicht weiter.

- War der Rechner noch nie verbunden, kennt das Deck seine Kennung nicht: Die Quelle ist dann nicht eingerichtet. Verbinde ihn erst, dann bestätige die Quelle.
- Eine Quelle, die du vor dieser Bindung gewählt hast, hat noch keine Kennung. Das Deck trägt sie nicht still nach, sondern holt nichts, bis du sie an diesem Rechner einmal mit **{{ui.akt.bestaetigen}}** bestätigst.
- Die gebundene Kennung kann eine Session weder setzen noch leeren; sie steht nicht unter `coop einstellung`.

### Der Ordner des Quelltexts

Das ist das git-Repository dieses Rechners, aus dem du die App gebaut hast. Er gehört zu diesem Rechner und steht nur hier.

- **Am Rechner, der folgt**, holt und baut das Deck dort hinein: Es holt den Commit unter `refs/coop-deck/quelle`, checkt ihn für den Bau losgelöst aus und stellt danach den vorigen Zweig wieder her. Gibt es dort ungesicherte Änderungen an verfolgten Dateien, bricht es ab, bevor es etwas holt, und nennt die Dateien. Laufende Arbeit überschreibt es nie. `npm ci` läuft nur, wenn sich `package-lock.json` geändert hat; dafür braucht der Rechner Netz.
- **Am Quellrechner** gibt das Deck nur dann Quelltext heraus, wenn dieser Ordner gesetzt ist, und nur den Commit der dort laufenden App. Ist sie aus einem Baum mit ungesicherten Änderungen gebaut oder ohne bekannten Commit (etwa aus dem Quelltext gestartet), sagt der andere Rechner „nicht übertragbar“ und baut nichts.

### Nach Updates sehen, holen, tauschen

**{{ui.akt.sehen}}** fragt die Quelle nach ihrem Stand und sagt, ob es Neues gibt. Bei einem Rechner als Quelle sieht das Deck außerdem alle 15 Minuten selbst nach. Gibt es Neues, baut **{{ui.akt.holen}}** die neue Fassung in einen eigenen Ordner, ohne die laufende App anzufassen. Erst wenn sie fertig gebaut, fest signiert und aus genau dem erwarteten Commit ist, steht „{{ui.akt.bereit}}“ mit dem Knopf **{{ui.akt.tauschen}}** im Fenster.

Beim Tausch schließt sich das Fenster, die alte App wird beiseitegelegt, die neue tritt an ihre Stelle, und der neue Kern startet; danach öffnet sich das Fenster wieder. Die vorige App bleibt als **genau eine** Rückfallfassung daneben liegen (`Coop Deck.app.vorige`); eine noch ältere löscht das Deck erst, wenn die neue läuft. Startet die neue App nicht oder meldet einen anderen Commit, stellt das Deck die vorige wieder an ihren Platz und startet sie. Der Tausch läuft in einem eigenen Prozess, der ein Tagebuch führt; endet er mittendrin, stellt der nächste Kern anhand des Tagebuchs den vorigen Zustand her.

Schlägt der Bau oder die Signatur fehl, läuft die bisherige App weiter, und die Einstellungen sagen unter **{{ui.akt.fehler}}**, woran es lag: etwa eine fehlende Signatur-Identität im Schlüsselbund, ein gescheiterter Bau (mit dem Ende des Protokolls) oder ein Bündel, das nicht den angekündigten Commit enthält.

Bauen geht nur unter macOS, tauschen nur aus der gebauten App, nicht wenn das Deck aus dem Quelltext gestartet ist.

### Automatik

Mit **{{ui.akt.automatik}}** baut das Deck im Hintergrund, sobald die Quelle einen neuen Stand hat, aber nur am Netzteil. Die fertige Fassung tauscht es ein, wenn das Fenster zu ist oder zehn Minuten nicht bedient wurde. Wird es bedient, erscheint „{{ui.akt.bereit}}“ mit **{{ui.akt.tauschen}}** und **{{ui.akt.spaeter}}**. Ohne Automatik (die Vorgabe) bekommst du nur den Hinweis auf einen neuen Stand und tauschst selbst.

### Ein Rechner ohne diese Funktion

Kennt das Deck am Quellrechner die Aktualisierung noch nicht, bleibt die Verbindung stehen, und das Deck sagt „… kann das noch nicht“ mit der Fassung dort. Bring dann zuerst den Quellrechner einmal von Hand auf den neuen Stand.

### Im Terminal

```
coop aktualisierung stand
coop aktualisierung sehen
coop aktualisierung holen
coop aktualisierung tauschen
```

`stand` zeigt den Commit hier, die Quelle mit der gebundenen Kennung und was zuletzt gesehen wurde. Nach einem Tausch steht dort kein Vergleich mit der vorigen App mehr, bis wieder nachgesehen wird. Aus einer Session tauscht `tauschen` nur, wenn das Fenster zu ist oder zehn Minuten Ruhe war; sonst sagt es, dass jemand am Fenster arbeitet.

## Was die Zustände heißen

| Zustand | Bedeutung |
|---|---|
| {{fern.zustand.verbunden}} | Die Verbindung zum Kern dort steht. |
| {{fern.zustand.verbindet}} | Das Deck baut die Verbindung gerade auf oder wieder auf. |
| {{fern.zustand.getrennt}} | Nicht verbunden: entweder so gewollt, oder der Rechner ist gerade nicht erreichbar (ausgeschaltet, unterwegs). Das ist kein Fehler; das Deck versucht es still weiter. |
| {{fern.zustand.gestoert}} | Etwas steht im Weg, das du beheben musst: Passwortfrage, unbekannter Hostschlüssel, kein Deck dort, ein Fernprotokoll, das nicht passt, oder ein anderer Rechner unter diesem Namen. Die Meldung sagt, was. Das Deck versucht es selten weiter. Läuft dort nur ein älterer Kern, bietet es an, ihn neu zu starten. |

## Ein anderer Rechner unter demselben Namen

Jeder Rechner hat eine feste, zufällige Kennung. Beim ersten Verbinden merkt sich das Deck die Kennung des anderen Rechners. Meldet sich unter demselben SSH-Ziel später ein Rechner mit anderer Kennung, verbindet das Deck nicht und sendet nichts. War das gewollt (neu aufgesetzt), entferne den Rechner und füge ihn neu hinzu.

Wie die Verbindung geschützt ist, steht in [Daten und Sicherheit](11-daten-und-sicherheit.md).
