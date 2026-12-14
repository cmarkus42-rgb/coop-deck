<!-- Erzeugt aus anleitung/de/ mit `npm run anleitung`. Dort ändern, nicht hier. -->

# Daten und Sicherheit

## Wo was liegt

| Ort | Inhalt |
|---|---|
| `<projekt>/.coop/` | Artefakte, Rückmeldungen, Hinweise, Fragen und Lieferungen des Projekts. Lesbare Dateien, mit git versionierbar. |
| Sammelordner der Designsysteme | Die Systeme selbst, je ein Ordner. Projekte nennen nur ihre Kennung. |
| `~/Library/Application Support/coop-deck/` (Linux: `~/.local/share/coop-deck/`) | Laufzeitzustand: Register der Projekte und Sessions, Briefings, Einstellungen, der Befehl `coop`, die Inhaltsverzeichnisse der Projektordner (`inhalt/`) und die Pfade der weiteren Ordner. |

Das Deck kopiert keine Projekte und schreibt nicht in `CLAUDE.md` oder `AGENTS.md`. Es hält die Ausgabe der Sessions nicht fest.

Ist eine Datendatei gerade nicht lesbar, etwa halb abgeglichen, schreibt `coop` nichts hinein und meldet es. Liegt ein Projekt in einem abgeglichenen Ordner und arbeiten zwei Rechner gleichzeitig daran, können Konfliktkopien entstehen. Das Deck zeigt sie nicht an und führt sie nicht zusammen; das bleibt Handarbeit.

## Was den Rechner verlässt

Von sich aus nichts. Artefakte laden nichts aus dem Netz. Ausnahmen richtest du selbst ein:

- **Telegram**: Was eine Session meldet, geht an Telegram.
- **Handy und Tablet**: Der Zugang lauscht nur auf diesem Rechner; nach außen bringt ihn erst dein Weiterleiter.
- **Hilfsmodell für Inhaltsverzeichnisse**: Das Modell bekommt Auszüge der Dateien, bis 3000 Zeichen je Datei, bei Ordnern die Namen der Einträge. Ein lokales Modell behält sie im eigenen Netz. Ein Gateway kann sie an einen Anbieter weitergeben. Dateien wie `.env` und Schlüssel liest der Helfer nie.
- Die CLIs sprechen mit ihren Anbietern wie sonst auch.

## Inhalt aus einem Projekt gilt als fremd

Ein geöffnetes Repository kann HTML enthalten, das du nicht geschrieben hast. Deshalb gibt es Vertrauensstufen:

- Die Ansichten der Typen gehören zum Deck und dürfen dessen Schnittstelle benutzen.
- Freie Artefakte, Projektdateien und HTML von Varianten laufen abgeschottet und erreichen die Schnittstelle nicht.
- Nichts, was eine Seite schickt, wird wörtlich in eine Session getippt. Seiten nennen nur, was geschehen soll; den Text setzt das Deck selbst zusammen.
- Der Zugang fürs Handy ist eine eigene, engere Stufe mit eigenem Schlüssel.
- Der Dateibrowser liest und schreibt nur im Projektordner. `.git/` und Dateien, deren Name auf Zugangsdaten deutet, liefert er nie aus; Markdown aus dem Projekt setzt er ohne dessen HTML, SVG zeigt er nur als Bild. Die Prüfung gilt dem Namen: ein Schlüssel in einer Datei mit harmlosem Namen wird gezeigt.

## Sessions ohne Rückfragen

In der Vorgabe führen Sessions Befehle aus, ohne zu fragen. Das ist bequem und heißt: Was die Session liest, kann sie zu Handlungen bewegen. Öffne fremde Repositories mit Rückfragen, bis du ihnen traust (siehe [Sessions](02-sessions.md)).

## Startbefehle von Diensten

Ein Projekt kann einen Startbefehl hinterlegen. Das Deck führt ihn erst aus, nachdem du genau diese Fassung bestätigt hast (siehe [Dienste](09-dienste.md)).
