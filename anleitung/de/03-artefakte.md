# Artefakte

Ein Artefakt ist etwas, worüber du mit der Session sprichst und das bleibt: eine Roadmap, das Projektblatt, ein Dokument, eine Seite. Es liegt als Datei im Projekt und wird rechts in einem Reiter gezeigt. Verschiedene CLIs arbeiten nacheinander am selben Artefakt, weil die Daten im Projekt liegen und nicht in einer Session.

## Öffnen und anlegen

- Das **+** in der Reiterleiste rechts listet die Artefakte des Projekts und legt mit **{{ui.menue.neuesArtefakt}}** ein neues an.
- In die Adresszeile kannst du eine Adresse, den Namen eines Artefakts oder den Pfad einer Datei im Projekt schreiben.
- Die Session öffnet Reiter mit `coop zeigen` und springt dabei an eine Stelle.
- Ein Klick auf eine Adresse oder einen Dateipfad im Terminal öffnet sie als Reiter rechts, auch wenn die CLI sie als Verweis ausgibt. Das Deck öffnet dafür kein eigenes Fenster.

## Eigenes Fenster für die Artefakte

Für zwei Bildschirme oder das MacBook lässt sich der Artefaktbereich vom Fenster lösen. Der Knopf mit dem Pfeil nach außen in der Reiterleiste rechts macht daraus ein eigenes Fenster. Am Bildschirm ändert sich zuerst nichts: das Hauptfenster wird so schmal wie die Fläche links vom Bereich, und das Artefaktfenster steht genau dort, wo der Bereich war. Ab jetzt bewegst du beide getrennt und änderst ihre Größe, auch auf einen anderen Bildschirm.

- **Andocken:** Ziehst du eines der Fenster mit einer Kante an die passende Kante des anderen (bis auf etwa 20 px), rastet es beim Loslassen bündig ein. Das geht an allen vier Seiten. Angedockt nimmt das Hauptfenster das Artefaktfenster mit, wenn du es bewegst oder seine Größe änderst; Höhe und Oberkante (oben und unten: Breite und linke Kante) übernimmt das Artefaktfenster. Ziehst du an der gemeinsamen Kante des Artefaktfensters, folgt das Hauptfenster wie einem Teiler. Ein Symbol im Kopf des Artefaktfensters zeigt, ob es **{{ui.ausklinken.angedockt}}** (Kettenglied) oder **{{ui.ausklinken.geloest}}** (Pfeil nach außen) ist. Beide Fenster zeigen im Kopf dieselben drei Sicht-Knöpfe wie das gemeinsame Fenster; der des Fensters, in dem du bist, steht an.
- **Wieder lösen:** Zieh das angedockte Artefaktfenster ein Stück weg.
- **Zurückholen:** **{{ui.sicht.beide}}** im Kopf eines der beiden Fenster, oder schließ das Artefaktfenster. Die Reiter kommen mit zurück. Stand es am Hauptfenster, nimmt das Hauptfenster die Fläche beider ein.
- **Nach vorn holen:** Liegen beide Fenster übereinander, etwa jedes im Vollbild am Notebook, holt **{{ui.sicht.rechts}}** im Hauptfenster das Artefaktfenster nach vorn und **{{ui.sicht.links}}** im Artefaktfenster das Hauptfenster. Auf dem Mac wechselt auch ⌘` zwischen den Fenstern.

Im Artefaktfenster gilt alles wie rechts im Hauptfenster: Reiter, `coop zeigen`, Verweise aus dem Terminal, Hinweise der Session, Markieren und Rückmeldung. Wechselst du im Hauptfenster das Projekt, wechseln die Reiter mit; ebenso Thema und Sprache. Sessions, Terminal, Eingang, Diktat und Vorlesen bleiben im Hauptfenster und laufen nicht doppelt; ein Diktat mit ⌘⇧D im Artefaktfenster nimmt das Hauptfenster auf und schreibt es in das Feld dort. Lage, Größe und ob der Bereich eingebettet, gelöst oder angedockt ist, bleiben über einen Neustart erhalten; ist der Bildschirm von damals nicht mehr da, erscheint das Fenster auf dem Hauptbildschirm.

Markierungen, die beim Lösen oder Zurückholen offen sind, gehen dabei verloren, denn die Ansichten laden im anderen Fenster neu. Ein Reiter, der eine Datei über ihre Adresse zeigt, kommt nach einem Neustart nicht wieder; das gilt auch für das eingebettete Fenster.

## Die Typen

Typisierte Artefakte trennen Daten und Darstellung. Die Session ändert die Datendatei; die Ansicht lädt von selbst nach.

| Typ | Wozu |
|---|---|
| **{{typ.projektblatt}}** | Der maßgebliche Ort für Vorgaben, Fakten, Entscheidungen und Offenes. Jede Session bekommt es im Briefing. |
| **{{typ.roadmap}}** | Meilensteine und Punkte mit Zustand, Abnahmekriterien und Abhängigkeiten. Aus jedem Punkt startet eine Session. |
| **{{typ.dokument}}** | Eine Markdown-Datei des Projekts, lesbar gesetzt. Jede Stelle ist mit Datei und Zeile ansprechbar. |
| **{{typ.fragebogen}}** | Mehrere Fragen der Session auf einmal, jede mit Vorschlag. Die Antworten gehen gesammelt zurück. |
| **{{typ.variantenwahl}}** | Zwei bis drei Entwürfe nebeneinander: wählen und begründen. Mit Reglern stellst du ein, was man sehen muss statt beschreiben (Abstand, Tempo, Farbe); die Entwürfe folgen beim Ziehen, und die Session bekommt die Werte mit der Wahl. |
| **{{typ.review}}** | Befunde mit Schwere, Fundstelle und Zustand. Aus jedem Befund startet eine Session. |
| **{{typ.uebergabe}}** | Stand, Offenes und nächster Schritt am Ende einer Session. Die nächste Session liest die neueste offene im Briefing; was sich erledigt hat, klickst du mit **{{typ.uebergabe.erledigt}}** weg. Übergaben aus anderen Projekten landen hier mit ihrer Herkunft. Jeder offene Eintrag startet eine Session oder geht an eine, die schon läuft. |
| **{{typ.web}}** | Eine laufende Seite, etwa ein Dev-Server, als Reiter zum Markieren und Zeigen. |
| **{{typ.frei}}** | Eigenes HTML im Artefaktordner, wenn kein Typ passt. |
| **{{typ.designsystem}}** | Ordnet dem Projekt ein Designsystem zu und zeigt Farben, Schrift, Maße und Bausteine. |

Hast du im Fragebogen oder in der Variantenwahl gesendet, ist der Knopf gesperrt und daneben steht, wann abgeschickt wurde. Die Session liest es, sobald ihr laufender Schritt endet; so lange passiert sichtbar nichts. Änderst du eine Antwort oder die Wahl, kannst du erneut senden. Derselbe Auftrag wartet in einer Session nie zweimal.

## Aufräumen

Artefakte zeigen den aktuellen Stand und sollen sich nicht stapeln. Was fällig ist, nennt `coop aufraeumen`; im Menü der Artefakte steht es neben dem Typ, etwa „beantwortet, aufräumen“.

- **Fragebogen:** Er lebt eine Runde. Sind die Antworten eingearbeitet, trägt die Session jede als Entscheidung ins Projektblatt ein, mit Datum und Anlass („Fragebogen <Titel>, F3“), und entfernt den Bogen selbst. Ein Bogen ohne Antwort, älter als 14 Tage, wird mit dir geklärt.
- **Berichte** unter `.coop/berichte/`: Sind alle Roadmap-Punkte, die ein Bericht nennt, erledigt oder verworfen, kommt sein Wesentliches ins Projektblatt oder in die Doku. Entfernt wird er erst, wenn du die Liste bestätigt hast.
- **Erledigtes:** Erledigte Rückmeldungen und Übergaben, älter als 14 Tage, räumt `coop aufraeumen erledigen` weg; die neueste Übergabe bleibt stehen.

`coop artefakt entfernen <id>` nimmt ein Artefakt mit seinen Dateien weg, ein Bericht unter `.coop/berichte/` geht mit seiner Datei. Projektblatt, Roadmap und Übergabe bleiben immer. Der alte Stand steht in Git. Vor einem Push arbeitet die Session die Liste ab; so steht es im Briefing jeder Session.

## Dateien

Der Knopf mit dem Ordner in der Reiterleiste rechts ({{ui.reiter.dateienTitel}}) öffnet den Dateibrowser des Projekts. Er gehört zu jedem Projekt und braucht kein Anlegen.

- Links steht der Baum des Projektordners. Pfeiltasten bewegen, rechts und links klappen auf und zu, Eingabe öffnet. Das Feld darüber sucht nach Dateinamen. Was git ignoriert, ist verborgen; der Knopf mit dem Auge blendet es ein.
- Rechts steht die Datei: Markdown gesetzt, Quelltext mit Zeilennummern und Farben, JSON, CSV als Tabelle, Bilder, Ton, Video und PDF. Bei Markdown und Tabellen wechselst du mit **{{typ.dateien.quelltext}}** zur Datei, wie sie ist.
- **{{typ.dateien.umbruch}}** bricht lange Zeilen um, statt zur Seite zu rollen, im Quelltext wie beim Bearbeiten. Der Schalter ist an, bis du ihn ausschaltest; die Wahl bleibt gemerkt. Beim Bearbeiten mit Umbruch stehen keine Zeilennummern daneben.
- **{{typ.dateien.bearbeiten}}** macht aus Text ein Feld zum Tippen, ⌘S speichert. Zeilenenden und Rechte der Datei bleiben. Hat inzwischen jemand anderes die Datei geändert, etwa die Session, wird nichts überschrieben: du wählst zwischen neu laden und deiner Fassung.
- Ändert sich eine offene Datei auf der Platte, lädt die Ansicht von selbst nach. Neue Dateien erscheinen im Baum.
- Markieren geht wie in jedem Artefakt. Ein Rahmen über mehrere Zeilen Quelltext ergibt einen Bezug wie `src/app.ts:13-16`; die Session bekommt Pfad und Zeilen, nicht den Inhalt.
- Eine Session zeigt dir eine Stelle mit `coop zeigen src/app.ts --ref 12`. Ein Pfad mit Zeile im Terminal (`src/app.ts:12`) öffnet dieselbe Stelle per Klick.

Dateien, deren Name auf Zugangsdaten deutet (`.env`, `secrets.yaml`, `*.pem`, `id_rsa` …), tragen im Baum ein Schloss und stehen dort auch, wenn git sie ignoriert. Du kannst sie anlegen; ein Klick öffnet sie in TextEdit statt im Deck (unter Linux zeigt er sie im Dateimanager). So gerät ihr Inhalt nicht in Bildschirmfotos, Marken oder eine Session. Umbenennen, verschieben und löschen kannst du sie nur außerhalb des Decks. `.git/` bleibt ganz zu. Dateien unter `.coop/` sind lesbar, geändert werden sie über ihre Artefakte. Text über 512 KB wird in Ausschnitten gezeigt und lässt sich nicht bearbeiten.

Im Baum arbeitest du wie im Finder:

- Das Plus über dem Baum und die rechte Maustaste bieten **{{typ.dateien.neueDatei}}**, **{{typ.dateien.neuerOrdner}}** und **{{typ.dateien.hinzufuegen}}**; auf einem Eintrag dazu **{{typ.dateien.umbenennen}}** (auch F2) und **{{typ.dateien.loeschen}}** (auch Entf oder ⌘⌫). Neues entsteht im gewählten Ordner.
- **{{typ.dateien.pfadKopieren}}** legt den vollen Pfad in die Zwischenablage; **{{typ.dateien.imFinder}}** zeigt den Eintrag markiert im Finder, unter Linux im Dateimanager. Das geht auch bei Zugangsdaten, denn ihr Inhalt läuft dabei nicht durch das Deck.
- Ziehst du einen Eintrag auf einen Ordner, wird er verschoben; ohne Maus geht dasselbe über **{{typ.dateien.verschiebenNach}}** mit dem Zielpfad; auf die freie Fläche gezogen landet er im Projektordner.
- Dateien und Ordner aus dem Finder legst du durch Ziehen in den Baum ab. ⌘V fügt Dateien oder ein Bild aus der Zwischenablage in den gewählten Ordner ein; ein Bildschirmfoto heißt dann „Bild“ mit Datum und Uhrzeit.
- Überschrieben wird dabei nie: gibt es den Namen schon, entsteht „name 2“, und Umbenennen auf einen vergebenen Namen wird abgelehnt.
- Gelöscht wird nach einer Rückfrage in den Papierkorb des Systems, nie endgültig. Ein Ordner, in dem `.git` oder eine Datei mit dem Namen von Zugangsdaten liegt, lässt sich als Ganzes weder verschieben noch löschen.

Abgelegt werden Dateien bis 100 MB, höchstens 500 auf einmal. Kopieren im Baum, Mehrfachauswahl und Rückgängig gibt es nicht.

## Die Roadmap

Den Zustand eines Punktes änderst du in der Ansicht, die Session mit `coop roadmap status`. „Erledigt“ setzt nur du: Meldet die Session einen Punkt als erledigt, ist das ein Vorschlag, den du bestätigst. Änderst du etwas in der Ansicht, erfährt es die Session, die an der Roadmap arbeitet.

## Designsysteme

Ein Designsystem ist ein eigener Ordner außerhalb der Projekte: `tokens.json`, `tokens.css`, ein `README.md` als Markenbuch und Bausteine unter `components/<Name>/` mit je `README.md` und `preview.html`, dazu Schriften und Icons. Mehrere Projekte können dasselbe System nutzen.

- Unter **{{ui.einstellungen}}** → **{{ui.einst.b.ordner}}** nennst du bei **{{ui.einst.design}}** die Ordner, in denen die Systeme liegen. Jeder Unterordner mit `tokens.json` ist ein System.
- Zuordnen: über **{{ui.menue.neuesArtefakt}}** den Typ **{{typ.designsystem}}** wählen und das System aussuchen. Die Session kann es mit `coop artefakt neu designsystem "<Name>" --system <kennung>`; `coop design liste` nennt die Systeme.
- Im Reiter siehst du die Farben je Thema, die Schriftstile mit Probe, die Maße und jeden Baustein mit seiner Vorschau und Anleitung.
- **{{typ.design.loesen}}** im Reiter (oder `coop artefakt loesen <id>`) nimmt die Zuordnung aus dem Projekt. Der Ordner des Systems bleibt unberührt.
- Jede Session im Projekt erfährt im Briefing, wo das System liegt und wo Tokens und Bausteine stehen. Das Projekt nennt dafür nur die Kennung des Systems; den Ort kennt allein das Deck.
- Die Vorschauen der Bausteine laufen abgeschottet wie fremder Inhalt.

Das Deck selbst folgt dem Designsystem NeonCipher: Oberfläche, Ansichten der Typen und die Seite fürs Handy nehmen Farben und Schriften aus seinen Tokens. **{{ui.thema.nacht}}**, **{{ui.thema.daemmer}}**, **{{ui.thema.glut}}**, **{{ui.thema.tauchgang}}** und **{{ui.thema.tag}}** in den Einstellungen sind die Themes night, dusk, ember, scuba-day mit scuba und day des Systems; die Dämmerung ist eine gedämpfte zweite Nacht in Grau-Blau-Grün, die Glut eine warme dritte in Umbra und Sand, auf der das Cyan als Gegenfarbe steht. Der Tauchgang ist geteilt wie eine Tauchausrüstung: das Fenster ist hell in Signalgelb (scuba-day) mit Schrift und Kanten in Neopren-Schwarz, die Auswahl in tiefem Petrol, der Schriftzug schwarz und dunkelgelb; Terminal und Ansichten der Artefakte bleiben im dunklen Petrol (scuba). Die Seite fürs Handy wählt im Tauchgang nach dem Handy: hell das gelbe, dunkel das Petrol. Der Schalter in der Kopfzeile zeigt das aktuelle Thema und geht reihum durch alle fünf.

Wer es schlichter mag, wählt in den Einstellungen unter **{{ui.einst.b.darstellung}}** → **{{ui.einst.gestaltung}}** statt NeonCipher **BlueCollar**: neutrale Flächen, dünne Linien, eine Akzentfarbe, keine Versalien und keine Schrägen, mit den Themen **{{ui.thema.dunkel}}** und **{{ui.thema.hell}}** (Kennungen `bc-night` und `bc-day`). Text hält dort auf jeder Fläche 7:1 Kontrast. Oberfläche, Ansichten der Typen, Terminal und die Seite fürs Handy wechseln gemeinsam. **{{ui.einst.terminalFarben}}** stellt die Palette des Terminals auf **{{ui.einst.terminalFarben.farbsicher}}**: Rot rückt Richtung Orange, Grün Richtung Blaugrün, beide sind verschieden hell und bleiben bei Rot-Grün-Schwäche auseinanderzuhalten. Das gilt in jeder Gestaltung und jedem Thema.

Auf einem kleinen Schirm (Full HD und darunter) stellst du unter **{{ui.einst.b.darstellung}}** → **{{ui.einst.dichte}}** auf **{{ui.einst.dichte.kompakt}}**, oder auf **{{ui.einst.dichte.auto}}**: dann ist das Deck kompakt, solange der Bildschirm seines Fensters höchstens 1920 × 1080 Punkte hat, und wechselt mit, wenn du das Fenster auf einen anderen Bildschirm ziehst. Kompakt trägt das Deck die Formen von BlueCollar in den Farben deines Themas: Titel in Textschrift und klein, keine Pixelschrift und kein Fehldruck, Zeilen statt Kacheln, Tasten als Text in der Akzentfarbe. Nur die eine Hauptaktion bleibt gefüllt. Kopf, Projektleiste, Reiter und Fuß werden niedriger, die Artefakte zeigen ihre Punkte als Listen: ein Roadmap-Punkt ist eine Zeile, und **{{typ.allg.sitzungStarten}}** ist dort ein Symbol (▶); wie jedes Symbol nennt es seinen Namen in der Quickinfo. Die Darstellungsgröße gilt in jeder Gestaltung und jedem Thema; die Seite fürs Handy bleibt, wie sie ist. Eine Session stellt sie mit `coop einstellung setze oberflaeche.dichte kompakt` (oder `auto`, `normal`) um.

## Eigene Dienste anbinden (Konnektor)

Ein Artefakt vom Typ **{{typ.web}}** zeigt eine Seite, die ein eigener Dienst ausliefert, zum Beispiel ein CAD-Cockpit auf `http://127.0.0.1:8740`. Läuft der Dienst noch nicht, versucht das Deck es in wachsenden Abständen bis 15 Sekunden erneut; du musst nicht neu laden. Normalerweise kann die Seite nur markiert werden. Meldet das Artefakt sich an, spricht sie mit dem Deck:

- **{{ui.verkn.knopf}}** in der Leiste über einem Artefakt merkt sich dessen Stand für die Session, die gerade vorne ist. Kommt diese Session später wieder nach vorn, holt das Deck das Artefakt nach vorn und stellt den Stand wieder her. Hat die Seite einen Bezug gemeldet, springt es zu diesem Bezug; sonst lädt es die gemerkte Adresse. Ein zweiter Klick auf **{{ui.verkn.an}}** löst die Verknüpfung wieder. Das geht bei jedem Artefakt, auch ohne Anmeldung, dann aber nur über die Adresse.
- Eine Session steuert die Seite mit `coop zeigen <artefakt> --ref "<bezug>"`.
- Bietet die Seite selbst „Rückmeldung“ oder „Ansicht senden“ an, füllt sie damit nur die Rückmeldung des Decks vor: Text, Bezüge als Marken und auf Wunsch ein Bild. Das Bild der Seite siehst du dort und kannst es weglassen. Abgeschickt wird sie erst, wenn du auf **{{ui.rueck.senden}}** klickst. Sie geht an die Session, die vorne ist, oder an die, die du auswählst.

**Anmelden:** Trage in `.coop/artefakte/<id>/artefakt.json` Folgendes ein: `"konnektor": { "version": 1, "refs": "<präfix>:" }`. Antworten bekommt nur eine Seite, die von derselben Herkunft (Schema, Rechner, Port) kommt wie die `url` des Artefakts. Das prüft das Deck bei jedem Aufruf.

**In der Seite** gibt es `window.coopDeck`. Außerhalb des Decks fehlt es, also immer danach fragen:

| Aufruf | Wirkung |
|---|---|
| `await coopDeck.bereit()` | `{ version, projekt, artefakt, sitzung: {id, titel, verknuepft} \| null, thema: night\|dusk\|ember\|scuba\|day\|bc-night\|bc-day, sichtbar }`, oder `null`, wenn die Seite nicht angemeldet ist |
| `coopDeck.on(name, fn)` | Ereignisse: `springe` `{ref}`, `sitzung` `{id, titel, verknuepft}` (bei jedem Wechsel der vorderen Session), `thema` `{thema}`, `sichtbar` `{sichtbar}`. Ein Sprung, der vor dem `on('springe')` kommt, wird nachgereicht |
| `coopDeck.bezug(ref, label)` | „Das zeige ich gerade.“ Aufrufen, wenn sich der Stand ändert. Der Bezug ist ein undurchsichtiger Text bis 4000 Zeichen |
| `coopDeck.verknuepfen()` | wie der Knopf **{{ui.verkn.knopf}}** |
| `coopDeck.rueckmeldung({ text, refs: [{ref, label}], bild })` | füllt die Rückmeldung vor; `bild` als `data:image/png;base64,…`. Nur wenn der Reiter vorne ist |
| `coopDeck.hinweis(text)` | ein Band über der Ansicht, höchstens drei auf einmal |

Alle Aufrufe geben ein Promise zurück und werfen keine Fehler; ist die Seite nicht angemeldet, liefern sie `false`. Rechnen bleibt im Dienst: Das Deck liefert nur Fokus, Bezüge, Rückmeldungen und das Thema.

## Fremder Inhalt

Freie Artefakte, Projektdateien und HTML von Varianten gelten als Inhalt des Projekts und damit als fremd. Sie laufen abgeschottet und erreichen die Schnittstelle des Decks nicht. Mehr dazu in [Daten und Sicherheit](11-daten-und-sicherheit.md).
