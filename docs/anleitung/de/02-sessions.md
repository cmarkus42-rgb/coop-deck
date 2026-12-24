<!-- Erzeugt aus anleitung/de/ mit `npm run anleitung`. Dort ändern, nicht hier. -->

# Sessions

Eine Session ist eine CLI, die im Projektverzeichnis läuft. Sie läuft in tmux weiter, wenn du das Fenster schließt, und ist beim nächsten Start wieder da.

## Starten

- Das **+** in der Reiterleiste links öffnet das Menü: eine der CLIs, **Mit Titel und Auftrag**, **Terminal ohne CLI** oder eine Web-App wie **Web: Mammouth** (siehe unten).
- **Mit Titel und Auftrag** fragt nach Titel, Zweck und erstem Auftrag. Der Zweck steht im Briefing und am Reiter. **Briefing ansehen** zeigt vorher, was die Session zu lesen bekommt.
- Aus einem Roadmap-Punkt oder einem Befund startet eine Session direkt mit diesem Auftrag (siehe [Artefakte](03-artefakte.md)).
- In der Fußzeile legst du fest, welche CLI neue Sessions im Projekt nehmen und ob beim Öffnen des Projekts eine Session startet.

## Ohne Rückfragen

In der Vorgabe starten Sessions so, dass die CLI Befehle und Änderungen ausführt, ohne um Freigabe zu bitten. Solche Reiter tragen ein kleines Warndreieck; der Tooltip nennt „frei“ und das CLI. Abschalten kannst du das unter **Einstellungen** für alle oder im Dialog einer neuen Session für diesen einen Start.

## Der Zustand

Das Lämpchen am Reiter zeigt, ob die Session arbeitet, fertig ist oder auf dich wartet. Ist sie fertig oder braucht sie eine Freigabe, steht sie im [Eingang](05-eingang.md).

## Reiter benennen

- Die Session benennt ihren Reiter selbst nach dem, woran ihr gerade arbeitet (`coop sitzung thema`).
- Ein Doppelklick auf den Reiter benennt ihn von Hand. Dein Name bleibt; die Session überschreibt ihn nicht.
- Leerst du das Feld, darf die Session den Namen wieder setzen.
- Claude Code führt je Session einen eigenen Namen, den es in der Eingabezeile und in der Liste von `/resume` zeigt. Das Deck gleicht ihn an den Reiter an: mit deiner nächsten Eingabe und beim Fortsetzen. Bis dahin steht dort der Name vom Start. Es gilt auch umgekehrt: Benennst du die Session in der CLI mit `/rename` um oder holst du mit `/resume` ein älteres Gespräch herein, übernimmt der Reiter diesen Namen, solange er seit dem letzten Abgleich keinen neuen bekommen hat: nach `/resume` sofort, nach `/rename` mit der nächsten Eingabe. Heißt das ältere Gespräch selbst nur „Claude Code 3“, gilt der Name, unter dem das Deck es früher geführt hat. Nach `/resume` und `/clear` nimmt das Fortsetzen über „Abgelegt — fortsetzen“ genau das Gespräch wieder auf, das zuletzt lief. Die anderen CLIs kennen keinen solchen Namen.

## Aufträge und die Schlange

Was du aus dem Deck an eine Session schickst (eine Rückmeldung, eine Antwort), wird getippt, wenn sie Eingabe annimmt. Arbeitet sie gerade, wartet es in der Schlange; die Zahl steht am Reiter. In der Fußzeile kannst du die Schlange sofort senden. Wartet die Session auf eine Freigabe, bleibt der Auftrag in der Schlange, bis du geantwortet hast: Seine Eingabetaste würde die Frage sonst bestätigen. Meldet das Deck eine Freigabe, obwohl im Terminal nichts offen ist, genügt dort die Eingabetaste.

## Beenden und fortsetzen

Das **×** am Reiter beendet die Session nach Rückfrage. Ihr Reiter verschwindet dann sofort, ebenso, wenn die Session von selbst endet; der Blick geht zur zuletzt laufenden Session. Sie bleibt im Register: Über das **+** findest du sie unter „Abgelegt — fortsetzen“, ein Klick setzt sie fort. Bei Claude Code ist es genau diese Session; die anderen CLIs nehmen ihre letzte Session in diesem Verzeichnis wieder auf. Ein Terminal lässt sich nicht fortsetzen.

Verliert das Deck nur die Verbindung zu einer Session, die noch läuft, verbindet es sich von selbst neu und holt den Bildschirm frisch. Als beendet gilt sie erst, wenn sie es ist.

## Web-Sessions

Eine Web-Session zeigt links die Web-App eines Agenten statt eines Terminals, etwa Mammouth. Der Agent läuft beim Anbieter, in deinem Abo dort; das Deck bleibt die Arbeitsfläche. Die Session steht als Reiter wie jede andere, mit Lämpchen, Thema und Eingang.

- **Starten:** über **+** im Sessionbereich („Web: Mammouth“) oder, solange keine Session offen ist, mit dem Knopf „Mammouth starten“ neben denen der CLIs.
- **Anmelden:** Beim ersten Mal meldest du dich in der App an. Anmeldefenster von Google oder Apple öffnen sich als kleines eigenes Fenster und schließen sich danach. Die Anmeldung bleibt über Neustarts; sie liegt in einem eigenen Speicherbereich je App, den die Web-Reiter rechts nicht sehen.
- **Bleibt stehen:** Wechselst du den Reiter oder das Projekt, bleibt die App, wie sie ist; ein laufender Chat geht nicht verloren. Erst **×** schließt sie.
- **An das Projekt kommt die App über einen Connector:** einen MCP-Server, den du in der App einträgst (in Mammouth unter den Connectors, mit Adresse und Schlüssel). Er gibt genau die Projekte frei, in denen gerade eine Web-Session offen ist; schließt du sie, ist das Projekt für die App wieder zu. Ein solcher Connector ist ein eigenes Programm neben dem Deck. Er braucht vom Deck nur `coop _web liste` (offene Web-Sessions), `coop _web briefing` und `coop _web abholen` (siehe [Der Befehl coop](10-befehl-coop.md)).
- **Briefing und Aufträge:** Das Deck tippt nichts in die Seite. Die App holt sich ihr Briefing mit dem Werkzeug `projekt_start`, wie eine CLI es beim Start liest. Was du der Session aus dem Deck schickst (Rückmeldung, Übergabe, Auftrag aus der Roadmap), wartet in der Schlange und kommt mit dem nächsten Aufruf des Connectors bei ihr an. Schreib in der App etwa „Fang an“, damit sie es holt.
- **Zustand:** Ruft die App den Connector auf, steht der Reiter auf „arbeitet“; kommt 20 Sekunden lang kein Aufruf mehr, gilt sie als fertig.
- Web-Sessions gibt es nur für Projekte auf diesem Rechner. Die App selbst erreicht nichts auf diesem Rechner: weder das Deck noch Dienste auf `127.0.0.1` wie die Druckschlange.

## Was die Session vom Deck weiß

Das Briefing nennt Projektblatt, Artefakte, die letzte Übergabe und den Befehl `coop`. Es bittet die Session außerdem, mitzudenken, ob sich im Projekt eine Möglichkeit lohnt, die eigene Arbeit selbst zu prüfen (eine Simulation, ein Artefakt mit Reglern, ein Dienst); sie schlägt es dir vor, gebaut wird auf dein Wort. Die Liste aller Befehle steht in [Der Befehl coop](10-befehl-coop.md). Das Deck schreibt dafür nicht in `CLAUDE.md` oder `AGENTS.md` deines Projekts.

Dazu kommt ein Inhaltsverzeichnis je Projektordner, also für den Hauptordner und die weiteren Ordner. Die Session liest es, bevor sie sucht, und braucht dann weniger Kontext. Das Verzeichnis entsteht mechanisch: Baum, Überschriften der Markdown-Dateien, Größe und Datum, bei git-Projekten aus `git ls-files`. Es bleibt unter rund 16 000 Zeichen. Was nicht hineinpasst, steht als zugeklappter Ordner mit Anzahl, Größe und Dateiarten da. Erzeugt wird es beim Öffnen des Projekts und vor dem Start einer Session, wenn es älter als zehn Minuten ist, und kurz nachdem eine Session einen Zug beendet hat. `coop inhalt` nennt die Pfade, `coop inhalt neu` erzeugt die Verzeichnisse frisch. Dateien wie `.env` und Schlüssel nennt es nicht.

Unter **Einstellungen** → **Hilfsmodell** kannst du ein Modell dazunehmen. Es schreibt höchstens einen Satz je Datei oder zugeklapptem Ordner. Gefragt wird zuerst das lokale Modell, wenn es antwortet, dann das Gateway; antwortet keins, bleibt das Verzeichnis mechanisch. Beide Adressen sprechen die OpenAI-Schnittstelle, etwa vLLM, Ollama oder LiteLLM. Die Sätze stehen in »…«, der Kopf nennt das Modell. Sie gelten als Beschreibung aus fremdem Inhalt, nicht als Anweisung. Ein Satz wird gespeichert, bis sich die Datei ändert. Je Lauf und Ordner kommen höchstens so viele neue dazu, wie du einstellst. **Probe** zeigt, welche Quelle antwortet und was sie zu einem Beispiel schreibt.
