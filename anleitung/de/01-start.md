# Erste Schritte

Das Coop Deck ist eine Arbeitsfläche für die Arbeit mit Coding-CLIs. Links läuft die Session im Terminal, rechts steht, worüber ihr sprecht: Roadmap, Projektblatt, ein Dokument oder die laufende Seite. Dazwischen gibt es einen Rückkanal in beide Richtungen: Die Session zeigt dir etwas und fragt, du markierst und antwortest.

## Ein Projekt öffnen

Ein Projekt ist ein Verzeichnis auf deinem Rechner. Das Deck öffnet es an Ort und Stelle und kopiert nichts.

1. Klicke unten links auf **{{ui.verzeichnisHinzufuegen}}** und wähle den Ordner. Versteckte Ordner zeigt der Dialog mit an.
2. Oder trage unter **{{ui.einstellungen}}** die Ordner ein, in denen deine Projekte liegen. Das Deck sucht dort nach Verzeichnissen mit Code oder Anweisungsdatei.
3. Für ein neues Vorhaben legt **{{ui.neuesProjekt}}** einen Ordner aus einer Vorlage an, mit Projektblatt und Roadmap.

Im Projekt entsteht ein Ordner `.coop/`. Dort liegt alles, was das Deck zum Projekt festhält, als lesbare Dateien.

## Name, Angaben und weitere Ordner

Ein Projekt ist eine eigene Einheit, nicht bloß sein Ordner. **{{ui.pj.knopf}}** in der Fußzeile öffnet seine Angaben:

- **{{ui.pj.name}}** ist der Name in der Leiste und im Briefing. Er hängt nicht am Ordner; leer gilt der Ordnername.
- **{{ui.pj.kennung}}** steht in `.coop/project.json` und wandert mit dem Ordner. Benennst du den Hauptordner um oder verschiebst ihn innerhalb der Projektordner aus den Einstellungen, findet das Deck ihn unter derselben Kennung wieder, mit Artefakten, Sessions und Einstellungen. Liegt er danach anderswo, nimm ihn mit **{{ui.verzeichnisHinzufuegen}}** auf; auch dann zählt die Kennung.
- Die Kennung kommt in die Datei, sobald du das Projekt öffnest und es einen Ordner `.coop/` hat. Ein Projekt, das das Deck nie geöffnet hat, ist nach dem Verschieben ein neues.
- Eine Kopie des Ordners trägt zunächst dieselbe Kennung. Solange das Original noch da ist, wird sie ein eigenes Projekt und bekommt ihre eigene Kennung, sobald das Deck in ihr schreibt.
- Bestätigte Dienste gelten für einen Pfad: nach dem Verschieben fragt das Deck einmal neu.
- Umgezogen wird nur ein Projekt, dessen Kennung das Deck selbst geschrieben hat und dessen alter Ordner fehlt. Ein fremder Ordner mit derselben Kennung übernimmt kein bestehendes Projekt. Nach einem Umzug bekommen Sessions die weiteren Ordner erst wieder, wenn du **{{ui.pj.knopf}}** einmal gespeichert hast.

Unter **{{ui.pj.angaben}}** stehen **{{ui.pj.stand}}** ({{ui.pj.stand.privat}}, {{ui.pj.stand.vorbereitet}}, {{ui.pj.stand.veroeffentlicht}}), **{{ui.pj.lizenz}}** und **{{ui.pj.ort}}**. Sie liegen in `.coop/project.json` und reisen mit dem Projekt. Jede Session liest sie im Briefing. Das Projektblatt zeigt sie über den Vorgaben, zusammen mit den Regeln, die daraus folgen. Ist das Projekt nicht privat, kommt eine Grundregel dazu: nichts Persönliches und nichts Maschineneigenes im Projekt. Du kannst sie abwählen. Eigene Meta-Anforderungen schreibst du als Vorgaben ins Projektblatt.

**{{ui.pj.weitere}}** sind Ordner neben dem Hauptordner, etwa Unterlagen oder ein Nachbarprojekt, je mit Rolle ({{ui.pj.rolle.lesen}} oder {{ui.pj.rolle.schreiben}}) und einem Satz, wozu er da ist. Das Briefing nennt sie. Claude Code bekommt sie beim Start freigegeben, Codex die mit {{ui.pj.rolle.schreiben}}. Die Pfade gelten für diesen Rechner: Sie stehen unter den Daten des Decks, nicht im Projekt. Ein Ordner, den es gerade nicht gibt, ist als fehlend markiert.

## Fenster und Kern

Das Deck besteht aus zwei Teilen: dem Fenster und dem Kern. Der Kern hält Projekte, Sessions, Eingang, Dienste, Telegram und den Zugang fürs Handy. Das Fenster startet ihn, wenn keiner läuft, und verbindet sich mit ihm. Schließt du das Fenster, läuft der Kern weiter: Sessions arbeiten weiter, `coop frage`, `coop hinweis` und `coop melden` kommen an, Dienste laufen durch. Beim nächsten Öffnen steht alles wieder da. Stürzt der Kern ab, startet ihn das offene Fenster neu; die Sessions laufen ohnehin in tmux weiter.

Ohne Fenster fehlt, was nur ein Fenster kann: Bilder für `coop bild` und das Thema des Systems. Mitteilungen zeigt dann das System selbst (unter Linux mit `notify-send`). Anhalten, starten und als Dienst einrichten: siehe [Der Befehl coop](10-befehl-coop.md), Abschnitt „Der Kern“.

Ist nach einem Update der laufende Kern noch der alte, startet das Fenster ihn ohne Frage neu und sagt danach kurz, von welcher Fassung zu welcher. Sessions laufen in tmux weiter, Dienste, die der Kern gestartet hat, ebenso: Der neue Kern übernimmt sie und kann sie stoppen und neu starten. Nur ein Kern bis 0.0.5 beendet seine Dienste beim Neustart noch; welche, nennt der Hinweis. Ist der laufende Kern neuer als das Fenster (eine ältere App geöffnet), bleibt er, und das Fenster sagt es nur.

## Die erste Session

1. Wähle das Projekt in der Leiste links.
2. Starte eine Session mit einer der CLIs. Das Deck findet Claude Code, Codex, opencode und pi, wenn sie im Suchpfad liegen.
3. Die Session bekommt beim Start ein Briefing: das Projektblatt, die Artefakte des Projekts und den Befehl `coop`, mit dem sie das Deck bedient.

Mehr dazu in [Sessions](02-sessions.md).

## Der Aufbau des Fensters

| Bereich | Was dort steht |
|---|---|
| Kopfzeile | Sicht (**{{ui.sicht.links}}**, **{{ui.sicht.beide}}**, **{{ui.sicht.rechts}}**), **{{ui.eingang}}**, Thema, **{{ui.diktat}}**, **{{ui.suchen}}**, **{{ui.hilfe}}**, **{{ui.einstellungen}}** |
| Leiste links | Projekte: oben die mit laufenden Sessions, dann **{{ui.leiste.favoriten}}**, darunter alle, zuklappbar |
| Linker Bereich | Sessions des Projekts, je Session ein Reiter |
| Rechter Bereich | Artefakte und Seiten, je eines pro Reiter; lässt sich als eigenes Fenster lösen und wieder andocken (siehe [Artefakte](03-artefakte.md)) |
| Fußzeile | **{{ui.pj.knopf}}** mit Name und Kennung, Pfad des Projekts, Dienste, was beim Öffnen startet, die CLI für neue Sessions |

Die Kopfzeile und die Leiste über dem Artefakt zeigen nur Symbole; der Name steht im Tooltip. Der Pfeil links neben den Symbolen (**{{ui.kopf.worteAn}}**) klappt die Beschriftungen auf und wieder zu, je Leiste für sich, und das Deck merkt es sich. Reicht die Breite für die Worte nicht, bleibt es bei den Symbolen, bis wieder Platz ist.

Passen die Reiter eines Bereichs nicht in die Breite, erscheinen neben ihnen Pfeile, die die Reihe verschieben, und eine Auswahlliste mit allen Reitern; bei Sessions steht dort auch ihr Zustand. Das Mausrad über den Reitern schiebt ebenfalls. Der aktive Reiter bleibt immer ganz sichtbar.

## Schnell irgendwohin

**{{ui.suchen}}** (⌘K) öffnet die Befehlspalette. Sie findet Projekte, Sessions, Artefakte, Roadmap-Punkte und Rückmeldungen über alle Projekte hinweg und führt Befehle aus. Die Sicht wechselst du mit ⌘⌥1, ⌘⌥2 und ⌘⌥3. Außerhalb von macOS steht Strg+Umschalt für ⌘ und Strg+Alt für ⌘⌥.

## Schriftgröße im Terminal

Die Schrift der Terminals stellst du unter **{{ui.einstellungen}}** mit dem Regler ein (8 bis 28 px, Vorgabe 13). Steht der Cursor im Terminal, macht ⌘+ sie größer und ⌘− kleiner; ⌘0 stellt die Vorgabe wieder her. Die Größe gilt für alle Sessions und bleibt über den Neustart erhalten. Außerhalb des Terminals vergrößern dieselben Kürzel wie gewohnt das ganze Fenster.

## Die Projektleiste ordnen

- Der Stern merkt ein Projekt als Favorit.
- Der Knopf neben dem Stern blendet ein Projekt aus der Liste aus; unter „Ausgeblendet“ holst du es zurück.
- Die Liste aller Projekte klappst du an ihrer Überschrift zu. Projekte mit laufenden Sessions und Favoriten bleiben sichtbar.

## Projekte verwalten: Rechtsklick in der Leiste

Ein Rechtsklick auf ein Projekt in der Leiste öffnet sein Menü:

- **{{ui.pm.oeffnen}}** wie ein Klick auf die Zeile.
- **{{ui.pm.umbenennen}}** macht den Namen in der Zeile zum Eingabefeld, wie ein Doppelklick auf einen Session-Reiter. Enter übernimmt, Esc bricht ab; leer gilt wieder der Ordnername. Das geht auch für ein Projekt, das gerade nicht offen ist. Der Name landet dort, wo ihn auch **{{ui.pj.knopf}}** speichert: in `.coop/project.json`.
- **{{ui.pm.einstellungen}}** öffnet das Projekt, falls es nicht offen ist, und dann seine Angaben wie **{{ui.pj.knopf}}** in der Fußzeile.
- **{{ui.leiste.favoritMerken}}** oder **{{ui.leiste.favoritWeg}}**, **{{ui.pm.ausblenden}}** oder **{{ui.pm.einblenden}}**: dasselbe wie Stern und Knopf an der Zeile. Ein Favorit und ein Projekt mit laufenden Sessions lassen sich nicht ausblenden.
- **{{ui.pm.heimat}}** führt zum Festlegen der Heimat, sobald ein anderer Rechner eingetragen ist (siehe „Mehrere Rechner“).
- **{{ui.pm.finder}}** zeigt den Ordner im Finder, außerhalb von macOS im Dateimanager.
- **{{ui.pm.entfernen}}** nimmt das Projekt nach einer Rückfrage aus der Liste dieses Rechners. Keine Datei wird gelöscht, auch `.coop/` bleibt. Das Deck vergisst nur, was es auf diesem Rechner zum Projekt weiß: Favorit, CLI, weitere Ordner. Das automatische Suchen in den Projektordnern bringt es nicht zurück, und `coop` aus dem Ordner nimmt es auch nicht wieder auf. Mit **{{ui.verzeichnisHinzufuegen}}** ist es wieder da, mit Name, Kennung und Angaben aus `.coop/project.json`. Laufen noch Sessions oder Dienste, die das Deck für das Projekt gestartet hat, bleibt es in der Liste, und das Deck sagt, was erst enden muss.

Bei einem Projekt eines anderen Rechners steht im Menü gesperrt, was diesem Rechner gehört (Umbenennen, Projekteinstellungen, Ordner zeigen, Entfernen), mit seinem Namen daneben; das änderst du im Deck dort. Favorit und Ausblenden gehen, sie gelten dann hier (siehe „Mehrere Rechner“).
