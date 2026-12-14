<!-- Erzeugt aus anleitung/de/ mit `npm run anleitung`. Dort ändern, nicht hier. -->

# Sessions

Eine Session ist eine CLI, die im Projektverzeichnis läuft. Sie läuft in tmux weiter, wenn du das Fenster schließt, und ist beim nächsten Start wieder da.

## Starten

- Das **+** in der Reiterleiste links öffnet das Menü: eine der CLIs, **Mit Titel und Auftrag** oder **Terminal ohne CLI**.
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

Das **×** am Reiter beendet die Session nach Rückfrage. Sie bleibt im Register: Über das **+** findest du sie unter „Abgelegt — fortsetzen“ und setzt sie fort. Bei Claude Code ist es genau diese Session; die anderen CLIs nehmen ihre letzte Session in diesem Verzeichnis wieder auf. Ein Terminal lässt sich nicht fortsetzen.

Verliert das Deck nur die Verbindung zu einer Session, die noch läuft, verbindet es sich von selbst neu und holt den Bildschirm frisch. Als beendet gilt sie erst, wenn sie es ist.

## Was die Session vom Deck weiß

Das Briefing nennt Projektblatt, Artefakte, die letzte Übergabe und den Befehl `coop`. Die Liste aller Befehle steht in [Der Befehl coop](10-befehl-coop.md). Das Deck schreibt dafür nicht in `CLAUDE.md` oder `AGENTS.md` deines Projekts.

Dazu kommt ein Inhaltsverzeichnis je Projektordner, also für den Hauptordner und die weiteren Ordner. Die Session liest es, bevor sie sucht, und braucht dann weniger Kontext. Das Verzeichnis entsteht mechanisch: Baum, Überschriften der Markdown-Dateien, Größe und Datum, bei git-Projekten aus `git ls-files`. Es bleibt unter rund 16 000 Zeichen. Was nicht hineinpasst, steht als zugeklappter Ordner mit Anzahl, Größe und Dateiarten da. Erzeugt wird es beim Öffnen des Projekts und vor dem Start einer Session, wenn es älter als zehn Minuten ist, und kurz nachdem eine Session einen Zug beendet hat. `coop inhalt` nennt die Pfade, `coop inhalt neu` erzeugt die Verzeichnisse frisch. Dateien wie `.env` und Schlüssel nennt es nicht.

Unter **Einstellungen** → **Hilfsmodell für Inhaltsverzeichnisse** kannst du ein Modell dazunehmen. Es schreibt höchstens einen Satz je Datei oder zugeklapptem Ordner. Gefragt wird zuerst das lokale Modell, wenn es antwortet, dann das Gateway; antwortet keins, bleibt das Verzeichnis mechanisch. Beide Adressen sprechen die OpenAI-Schnittstelle, etwa vLLM, Ollama oder LiteLLM. Die Sätze stehen in »…«, der Kopf nennt das Modell. Sie gelten als Beschreibung aus fremdem Inhalt, nicht als Anweisung. Ein Satz wird gespeichert, bis sich die Datei ändert. Je Lauf und Ordner kommen höchstens so viele neue dazu, wie du einstellst. **Probe** zeigt, welche Quelle antwortet und was sie zu einem Beispiel schreibt.
