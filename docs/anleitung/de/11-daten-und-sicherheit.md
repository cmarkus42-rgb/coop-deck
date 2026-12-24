<!-- Erzeugt aus anleitung/de/ mit `npm run anleitung`. Dort ändern, nicht hier. -->

# Daten und Sicherheit

## Wo was liegt

| Ort | Inhalt |
|---|---|
| `<projekt>/.coop/` | Artefakte, Rückmeldungen, Hinweise, Fragen und Lieferungen des Projekts. Lesbare Dateien, mit git versionierbar. |
| Sammelordner der Designsysteme | Die Systeme selbst, je ein Ordner. Projekte nennen nur ihre Kennung. |
| `~/Library/Application Support/coop-deck/` (Linux: `~/.local/share/coop-deck/`) | Laufzeitzustand: Register der Projekte und Sessions, Briefings, Einstellungen, der Befehl `coop`, die Inhaltsverzeichnisse der Projektordner (`inhalt/`), die Pfade der weiteren Ordner und das Protokoll der Unterbrechungen (`protokolle/unterbrechungen.jsonl`: wann eine Session eine Freigabe braucht, einen Zug beendet, eine Frage stellt oder weiterarbeitet; mit Werkzeug und gekürztem Befehl der Freigabe, ohne Gesprächsinhalt, nur für dich lesbar). |

Im Zustandsordner liegen auch zwei Dateien für die Verbindung zum Kern, beide nur für deinen Benutzer lesbar: `verbindung.json` mit Port und Token für den Befehl `coop` und `oberflaeche-zugang.json` mit dem Schlüssel, mit dem das Fenster den Kern bedient. Sessions bekommen nur das Token, und es öffnet nur den Befehl `coop` (samt MCP-Server): zeigen, Hinweise, Fragen, Roadmap und die übrigen Befehle. Seiten des Decks, ihre Daten und den Dateibrowser öffnet es nicht, weder lesend noch schreibend. Dafür gibt es einen zweiten Schlüssel, den Schlüssel der Seiten. Er entsteht bei jedem Start des Kerns neu, steht in keiner Datei und geht nur über den Kanal des Fensters an dieses; das Fenster hängt ihn an die Adressen seiner Ansichten. Eine Session kann also über das Deck keine Projektdatei schreiben, auch nicht in einem anderen Projekt.

Der Schlüssel des Fensters steht nicht in der Umgebung der Sessions, aber eine Session mit deinen Rechten kann `oberflaeche-zugang.json` lesen, wie jede andere deiner Dateien, und sich damit als Fenster ausgeben. Das verhindert ohne Sandbox nichts: dieselbe Session kann deine Dateien auch direkt ändern. Für Claude Code gibt das Deck jeder Session ein Leseverbot für `oberflaeche-zugang.json` und `fern-zugang.json` mit (`permissions.deny`). Das Lese-Werkzeug von Claude Code hält sich immer daran. Befehle in der Shell hält es nur auf, wenn du die Sandbox von Claude Code eingeschaltet hast (`sandbox.enabled` in deinen Einstellungen von Claude Code); das Deck schaltet sie nicht selbst ein. In einer solchen Session geht dann auch `coop rechner` nicht, weil es dieselbe Datei liest; im eigenen Terminal geht es wie immer. Für Codex, opencode und pi gibt es dieses Verbot nicht. Jeder Kern führt in `rechner.json` eine feste, zufällige Kennung und einen Namen; die Kennung steht nie in einem Projekt. Den Namen des Rechners stellst du in den Einstellungen unter **Name dieses Rechners (leer: Rechnername des Systems)** ein (ohne Eintrag gilt der Rechnername des Systems). Er steht unten rechts im Fenster, und andere Decks zeigen den Rechner später unter diesem Namen. Dazu kommen `kern.sperre` (welcher Kern läuft; ein zweiter im selben Ordner endet), `dienst-prozesse.json` (welche Dienste der Kern gestartet hat, mit Prozessnummer und Startzeit, damit der nächste Kern sie übernimmt; nur für deinen Benutzer lesbar) und `kern.log`, dazu `fenster.log` mit Fehlern des Fensters (über 1 MB wird es zu `fenster.log.1`). Welcher Rechner Heimat welches Projekts ist, steht in `heimat.json`, ebenfalls nur für deinen Benutzer lesbar und nie im Projekt. Ein Wechsel der Heimat führt seinen Stand in `wechsel.json` und das Verzeichnis einer laufenden Kopie unter `wechsel/`, ebenso nur für deinen Benutzer lesbar. Beim Wechsel reist das ganze Projekt mit, auch Dateien wie `.env`, außer was in `.coop/heimat-ausschluss.txt` steht; die Kopie geht nur durch die SSH-Verbindung.

Das Deck kopiert keine Projekte und schreibt nicht in `CLAUDE.md` oder `AGENTS.md`. Es hält die Ausgabe der Sessions nicht fest.

Ist eine Datendatei gerade nicht lesbar, etwa halb abgeglichen, schreibt `coop` nichts hinein und meldet es. Liegt ein Projekt in einem abgeglichenen Ordner und arbeiten zwei Rechner gleichzeitig daran, können Konfliktkopien entstehen. Das Deck zeigt sie nicht an und führt sie nicht zusammen; das bleibt Handarbeit.

## Was den Rechner verlässt

Von sich aus nichts. Artefakte laden nichts aus dem Netz. Ausnahmen richtest du selbst ein:

- **Telegram**: Was eine Session meldet, geht an Telegram.
- **Handy**: Der Zugang lauscht nur auf diesem Rechner; nach außen bringt ihn erst dein Weiterleiter.
- **Hilfsmodell**: Das Modell bekommt Auszüge der Dateien, bis 3000 Zeichen je Datei, bei Ordnern die Namen der Einträge. Ein lokales Modell behält sie im eigenen Netz. Ein Gateway kann sie an einen Anbieter weitergeben. Dateien wie `.env` und Schlüssel liest der Helfer nie.
- **Rechner**: Zu anderen Rechnern, die du einträgst, geht das Deck über SSH (siehe unten).
- Die CLIs sprechen mit ihren Anbietern wie sonst auch.

Eine Session kann diese Ausnahmen mit `coop einstellung` nicht von sich aus einrichten: was Daten nach außen lenkt, gilt erst nach deiner Bestätigung im Deck, siehe [Der Befehl coop](10-befehl-coop.md).

## Andere Rechner über SSH

Die Liste der Rechner mit ihren SSH-Zielen liegt im Zustandsordner (`fernrechner.json`), nicht im Projekt. Das Deck ruft `ssh` immer mit `BatchMode` auf, also ohne Passwortfrage, und die Gegenstelle weist SSH über ihren Hostschlüssel aus. Ein SSH-Ziel, das mit `-` beginnt oder Leer-, Steuer- oder Sonderzeichen wie `;` enthält, nimmt es nicht an; auf der Gegenseite läuft immer dasselbe feste Skript, in das nur geprüfte Orte eingesetzt werden.

Beide Kerne lauschen weiter nur auf `127.0.0.1`. Das Deck liest über SSH Kennung und Schlüssel des Kerns dort aus dessen Zustandsordner und leitet seinen Port mit `ssh -L` weiter, hier aber auf keinen Port, sondern auf eine Datei (Unix-Socket) in `tunnel/` im Zustandsordner, die nur dein Benutzer erreicht. Bevor der Schlüssel hindurchgeht, weisen sich beide Seiten mit einem Nachweis über einen Zufallswert aus: Der Kern dort muss zeigen, dass er den Schlüssel kennt und die erwartete Kennung trägt, und antwortet nur, wer selbst den Schlüssel kennt. Der Schlüssel steht in keiner Befehlszeile und in keinem Protokoll. Der Tunnel endet mit dem Kern hier, auch wenn dieser abstürzt.

Über den Tunnel geht nicht der Schlüssel des Fensters dort, sondern ein eigener für andere Rechner (`fern-zugang.json`). Mit ihm erreicht man dort nur eine feste Liste: Projekte und Sessions bedienen, Terminal, Artefakte, Rückmeldung, Fragen und Eingang, dazu einen bestehenden Ordner dort als Projekt aufnehmen. Dabei entsteht dort nichts außer dem Eintrag in der Projektliste; das Heimatverzeichnis und Ordner darüber, der Zustandsordner des Decks und `~/.ssh` gehen nicht. Einstellungen, Telegram, der Zugang fürs Handy, das Token für `coop` und die Rechner, die jenes Deck selbst anbindet, sind darüber weder lesbar noch setzbar. Fragt eine Session dort nach einer Einstellung, die erst nach Bestätigung gilt, sieht der Eingang hier diese Frage nicht; bestätigen lässt sie sich nur im Fenster des Decks dort. Aufrufe gehen nur in eine Richtung: Der andere Rechner steuert dieses Deck nicht, und nichts, was er schickt, wird hier in eine Session getippt. Sollen beide einander bedienen, trägst du jeden beim anderen ein. Die Heimat eines Projekts gleichen beide Kerne über einen eigenen Aufruf ab; ein anderer Rechner kann sie damit weder an sich ziehen noch wegschieben, denn wirksam wird sie nur, wenn auch hier jemand im Fenster zugestimmt hat. Was er dabei behauptet, steht höchstens als Frage im Eingang.

Seiten eines Projekts dort (Artefakte, Dateien, Roadmap, Designsystem) holt der Kern hier durch denselben Tunnel, unter einer eigenen Adresse je Rechner (`<name>.fern.localhost`, nur auf diesem Rechner). Hier liegt davon keine Datei. Jede dieser Adressen hat ihr eigenes Cookie; weder das Cookie dieses Decks noch das von dort geht an den jeweils anderen oder an einen Dienst. Fremder Inhalt aus einem Projekt dort läuft so abgeschottet wie lokaler.

## Inhalt aus einem Projekt gilt als fremd

Ein geöffnetes Repository kann HTML enthalten, das du nicht geschrieben hast. Deshalb gibt es Vertrauensstufen:

- Die Ansichten der Typen gehören zum Deck und dürfen dessen Schnittstelle benutzen.
- Freie Artefakte, Projektdateien und HTML von Varianten laufen abgeschottet und erreichen die Schnittstelle nicht.
- Nichts, was eine Seite schickt, wird wörtlich in eine Session getippt. Seiten nennen nur, was geschehen soll; den Text setzt das Deck selbst zusammen.
- Der Zugang fürs Handy ist eine eigene, engere Stufe mit eigenem Schlüssel.
- Der Dateibrowser liest und schreibt nur im Projektordner. `.git/` und Dateien, deren Name auf Zugangsdaten deutet, liefert er nie aus; Zugangsdaten legt er nur leer an und gibt sie an den Texteditor des Systems. Das schützt vor dem Weg über das Deck, nicht vor der Session selbst: was ihre CLI lesen darf, kann sie im Terminal lesen. Markdown aus dem Projekt setzt er ohne dessen HTML, SVG zeigt er nur als Bild. Die Prüfung gilt dem Namen: ein Schlüssel in einer Datei mit harmlosem Namen wird gezeigt.

## Sessions ohne Rückfragen

In der Vorgabe führen Sessions Befehle aus, ohne zu fragen. Das ist bequem und heißt: Was die Session liest, kann sie zu Handlungen bewegen. Öffne fremde Repositories mit Rückfragen, bis du ihnen traust (siehe [Sessions](02-sessions.md)).

## Startbefehle von Diensten

Ein Projekt kann einen Startbefehl hinterlegen. Das Deck führt ihn erst aus, nachdem du genau diese Fassung bestätigt hast (siehe [Dienste](09-dienste.md)).
