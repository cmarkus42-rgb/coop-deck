# Artefakte

Ein Artefakt ist etwas, worüber du mit der Session sprichst und das bleibt: eine Roadmap, das Projektblatt, ein Dokument, eine Seite. Es liegt als Datei im Projekt und wird rechts in einem Reiter gezeigt. Verschiedene CLIs arbeiten nacheinander am selben Artefakt, weil die Daten im Projekt liegen und nicht in einer Session.

## Öffnen und anlegen

- Das **+** in der Reiterleiste rechts listet die Artefakte des Projekts und legt mit **{{ui.menue.neuesArtefakt}}** ein neues an.
- In die Adresszeile kannst du eine Adresse, den Namen eines Artefakts oder den Pfad einer Datei im Projekt schreiben.
- Die Session öffnet Reiter mit `coop zeigen` und springt dabei an eine Stelle.
- Ein Klick auf eine Adresse oder einen Dateipfad im Terminal öffnet sie als Reiter rechts, auch wenn die CLI sie als Verweis ausgibt. Das Deck öffnet dafür kein eigenes Fenster.

## Die Typen

Typisierte Artefakte trennen Daten und Darstellung. Die Session ändert die Datendatei; die Ansicht lädt von selbst nach.

| Typ | Wozu |
|---|---|
| **{{typ.projektblatt}}** | Der maßgebliche Ort für Vorgaben, Fakten, Entscheidungen und Offenes. Jede Session bekommt es im Briefing. |
| **{{typ.roadmap}}** | Meilensteine und Punkte mit Zustand, Abnahmekriterien und Abhängigkeiten. Aus jedem Punkt startet eine Session. |
| **{{typ.dokument}}** | Eine Markdown-Datei des Projekts, lesbar gesetzt. Jede Stelle ist mit Datei und Zeile ansprechbar. |
| **{{typ.fragebogen}}** | Mehrere Fragen der Session auf einmal, jede mit Vorschlag. Die Antworten gehen gesammelt zurück. |
| **{{typ.variantenwahl}}** | Zwei bis drei Entwürfe nebeneinander: wählen und begründen. |
| **{{typ.review}}** | Befunde mit Schwere, Fundstelle und Zustand. Aus jedem Befund startet eine Session. |
| **{{typ.uebergabe}}** | Stand, Offenes und nächster Schritt am Ende einer Session. Die nächste Session liest die neueste offene im Briefing; was sich erledigt hat, klickst du mit **{{typ.uebergabe.erledigt}}** weg. |
| **{{typ.web}}** | Eine laufende Seite, etwa ein Dev-Server, als Reiter zum Markieren und Zeigen. |
| **{{typ.frei}}** | Eigenes HTML im Artefaktordner, wenn kein Typ passt. |
| **{{typ.designsystem}}** | Ordnet dem Projekt ein Designsystem zu und zeigt Farben, Schrift, Maße und Bausteine. |

Hast du im Fragebogen oder in der Variantenwahl gesendet, ist der Knopf gesperrt und daneben steht, wann abgeschickt wurde. Die Session liest es, sobald ihr laufender Schritt endet; so lange passiert sichtbar nichts. Änderst du eine Antwort oder die Wahl, kannst du erneut senden. Derselbe Auftrag wartet in einer Session nie zweimal.

## Die Roadmap

Den Zustand eines Punktes änderst du in der Ansicht, die Session mit `coop roadmap status`. „Erledigt“ setzt nur du: Meldet die Session einen Punkt als erledigt, ist das ein Vorschlag, den du bestätigst. Änderst du etwas in der Ansicht, erfährt es die Session, die an der Roadmap arbeitet.

## Designsysteme

Ein Designsystem ist ein eigener Ordner außerhalb der Projekte: `tokens.json`, `tokens.css`, ein `README.md` als Markenbuch und Bausteine unter `components/<Name>/` mit je `README.md` und `preview.html`, dazu Schriften und Icons. Mehrere Projekte können dasselbe System nutzen.

- Unter **{{ui.einstellungen}}** nennst du bei **{{ui.einst.design}}** die Ordner, in denen die Systeme liegen. Jeder Unterordner mit `tokens.json` ist ein System.
- Zuordnen: über **{{ui.menue.neuesArtefakt}}** den Typ **{{typ.designsystem}}** wählen und das System aussuchen. Die Session kann es mit `coop artefakt neu designsystem "<Name>" --system <kennung>`; `coop design liste` nennt die Systeme.
- Im Reiter siehst du die Farben je Thema, die Schriftstile mit Probe, die Maße und jeden Baustein mit seiner Vorschau und Anleitung.
- **{{typ.design.loesen}}** im Reiter (oder `coop artefakt loesen <id>`) nimmt die Zuordnung aus dem Projekt. Der Ordner des Systems bleibt unberührt.
- Jede Session im Projekt erfährt im Briefing, wo das System liegt und wo Tokens und Bausteine stehen. Das Projekt nennt dafür nur die Kennung des Systems; den Ort kennt allein das Deck.
- Die Vorschauen der Bausteine laufen abgeschottet wie fremder Inhalt.

Das Deck selbst folgt dem Designsystem NeonCipher: Oberfläche, Ansichten der Typen und die Seite fürs Handy nehmen Farben und Schriften aus seinen Tokens. **{{ui.thema.nacht}}**, **{{ui.thema.daemmer}}**, **{{ui.thema.glut}}** und **{{ui.thema.tag}}** in den Einstellungen sind die Themes night, dusk, ember und day des Systems; die Dämmerung ist eine gedämpfte zweite Nacht in Grau-Blau-Grün, die Glut eine warme dritte in Umbra und Sand, auf der das Cyan als Gegenfarbe steht. Der Schalter in der Kopfzeile zeigt das aktuelle Thema und geht reihum durch alle vier.

## Eigene Dienste anbinden (Konnektor)

Ein Artefakt vom Typ **{{typ.web}}** zeigt eine Seite, die ein eigener Dienst ausliefert, zum Beispiel ein CAD-Cockpit auf `http://127.0.0.1:8740`. Normalerweise kann die Seite nur markiert werden. Meldet das Artefakt sich an, spricht sie mit dem Deck:

- **{{ui.verkn.knopf}}** in der Leiste über einem Artefakt merkt sich dessen Stand für die Session, die gerade vorne ist. Kommt diese Session später wieder nach vorn, holt das Deck das Artefakt nach vorn und stellt den Stand wieder her. Hat die Seite einen Bezug gemeldet, springt es zu diesem Bezug; sonst lädt es die gemerkte Adresse. Ein zweiter Klick auf **{{ui.verkn.an}}** löst die Verknüpfung wieder. Das geht bei jedem Artefakt, auch ohne Anmeldung, dann aber nur über die Adresse.
- Eine Session steuert die Seite mit `coop zeigen <artefakt> --ref "<bezug>"`.
- Bietet die Seite selbst „Rückmeldung“ oder „Ansicht senden“ an, füllt sie damit nur die Rückmeldung des Decks vor: Text, Bezüge als Marken und auf Wunsch ein Bild. Das Bild der Seite siehst du dort und kannst es weglassen. Abgeschickt wird sie erst, wenn du auf **{{ui.rueck.senden}}** klickst. Sie geht an die Session, die vorne ist, oder an die, die du auswählst.

**Anmelden:** Trage in `.coop/artefakte/<id>/artefakt.json` Folgendes ein: `"konnektor": { "version": 1, "refs": "<präfix>:" }`. Antworten bekommt nur eine Seite, die von derselben Herkunft (Schema, Rechner, Port) kommt wie die `url` des Artefakts. Das prüft das Deck bei jedem Aufruf.

**In der Seite** gibt es `window.coopDeck`. Außerhalb des Decks fehlt es, also immer danach fragen:

| Aufruf | Wirkung |
|---|---|
| `await coopDeck.bereit()` | `{ version, projekt, artefakt, sitzung: {id, titel, verknuepft} \| null, thema: night\|dusk\|ember\|day, sichtbar }`, oder `null`, wenn die Seite nicht angemeldet ist |
| `coopDeck.on(name, fn)` | Ereignisse: `springe` `{ref}`, `sitzung` `{id, titel, verknuepft}` (bei jedem Wechsel der vorderen Session), `thema` `{thema}`, `sichtbar` `{sichtbar}`. Ein Sprung, der vor dem `on('springe')` kommt, wird nachgereicht |
| `coopDeck.bezug(ref, label)` | „Das zeige ich gerade.“ Aufrufen, wenn sich der Stand ändert. Der Bezug ist ein undurchsichtiger Text bis 4000 Zeichen |
| `coopDeck.verknuepfen()` | wie der Knopf **{{ui.verkn.knopf}}** |
| `coopDeck.rueckmeldung({ text, refs: [{ref, label}], bild })` | füllt die Rückmeldung vor; `bild` als `data:image/png;base64,…`. Nur wenn der Reiter vorne ist |
| `coopDeck.hinweis(text)` | ein Band über der Ansicht, höchstens drei auf einmal |

Alle Aufrufe geben ein Promise zurück und werfen keine Fehler; ist die Seite nicht angemeldet, liefern sie `false`. Rechnen bleibt im Dienst: Das Deck liefert nur Fokus, Bezüge, Rückmeldungen und das Thema.

## Fremder Inhalt

Freie Artefakte, Projektdateien und HTML von Varianten gelten als Inhalt des Projekts und damit als fremd. Sie laufen abgeschottet und erreichen die Schnittstelle des Decks nicht. Mehr dazu in [Daten und Sicherheit](11-daten-und-sicherheit.md).
