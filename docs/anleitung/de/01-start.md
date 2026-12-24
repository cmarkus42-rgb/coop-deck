<!-- Erzeugt aus anleitung/de/ mit `npm run anleitung`. Dort ändern, nicht hier. -->

# Erste Schritte

Das Coop Deck ist eine Arbeitsfläche für die Arbeit mit Coding-CLIs. Links läuft die Session im Terminal, rechts steht, worüber ihr sprecht: Roadmap, Projektblatt, ein Dokument oder die laufende Seite. Dazwischen gibt es einen Rückkanal in beide Richtungen: Die Session zeigt dir etwas und fragt, du markierst und antwortest.

## Ein Projekt öffnen

Ein Projekt ist ein Verzeichnis auf deinem Rechner. Das Deck öffnet es an Ort und Stelle und kopiert nichts.

1. Klicke unten links auf **Verzeichnis hinzufügen** und wähle den Ordner. Versteckte Ordner zeigt der Dialog mit an.
2. Oder trage unter **Einstellungen** → **Ordner** die Ordner ein, in denen deine Projekte liegen. Das Deck sucht dort nach Verzeichnissen mit Code oder Anweisungsdatei.
3. Für ein neues Vorhaben legt **Neues Projekt** einen Ordner aus einer Vorlage an, mit Projektblatt und Roadmap.

Im Projekt entsteht ein Ordner `.coop/`. Dort liegt alles, was das Deck zum Projekt festhält, als lesbare Dateien.

## Name, Angaben und weitere Ordner

Ein Projekt ist eine eigene Einheit, nicht bloß sein Ordner. **Projekt** in der Fußzeile öffnet seine Angaben:

- **Name** ist der Name in der Leiste und im Briefing. Er hängt nicht am Ordner; leer gilt der Ordnername.
- **Kennung** steht in `.coop/project.json` und wandert mit dem Ordner. Benennst du den Hauptordner um oder verschiebst ihn innerhalb der Projektordner aus den Einstellungen, findet das Deck ihn unter derselben Kennung wieder, mit Artefakten, Sessions und Einstellungen. Liegt er danach anderswo, nimm ihn mit **Verzeichnis hinzufügen** auf; auch dann zählt die Kennung.
- Die Kennung kommt in die Datei, sobald du das Projekt öffnest und es einen Ordner `.coop/` hat. Ein Projekt, das das Deck nie geöffnet hat, ist nach dem Verschieben ein neues.
- Eine Kopie des Ordners trägt zunächst dieselbe Kennung. Solange das Original noch da ist, wird sie ein eigenes Projekt und bekommt ihre eigene Kennung, sobald das Deck in ihr schreibt.
- Bestätigte Dienste gelten für einen Pfad: nach dem Verschieben fragt das Deck einmal neu.
- Umgezogen wird nur ein Projekt, dessen Kennung das Deck selbst geschrieben hat und dessen alter Ordner fehlt. Ein fremder Ordner mit derselben Kennung übernimmt kein bestehendes Projekt. Nach einem Umzug bekommen Sessions die weiteren Ordner erst wieder, wenn du **Projekt** einmal gespeichert hast.

Unter **Angaben** stehen **Veröffentlichung** (privat, zur Veröffentlichung, veröffentlicht), **Lizenz** und **Ort der Veröffentlichung**. Sie liegen in `.coop/project.json` und reisen mit dem Projekt. Jede Session liest sie im Briefing. Das Projektblatt zeigt sie über den Vorgaben, zusammen mit den Regeln, die daraus folgen. Ist das Projekt nicht privat, kommt eine Grundregel dazu: nichts Persönliches und nichts Maschineneigenes im Projekt. Du kannst sie abwählen. Eigene Meta-Anforderungen schreibst du als Vorgaben ins Projektblatt.

**Weitere Ordner** sind Ordner neben dem Hauptordner, etwa Unterlagen oder ein Nachbarprojekt, je mit Rolle (lesen oder schreiben) und einem Satz, wozu er da ist. Das Briefing nennt sie. Claude Code bekommt sie beim Start freigegeben, Codex die mit schreiben. Die Pfade gelten für diesen Rechner: Sie stehen unter den Daten des Decks, nicht im Projekt. Ein Ordner, den es gerade nicht gibt, ist als fehlend markiert.

## Fenster und Kern

Das Deck besteht aus zwei Teilen: dem Fenster und dem Kern. Der Kern hält Projekte, Sessions, Eingang, Dienste, Telegram und den Zugang fürs Handy. Das Fenster startet ihn, wenn keiner läuft, und verbindet sich mit ihm. Schließt du das Fenster, läuft der Kern weiter: Sessions arbeiten weiter, `coop frage`, `coop hinweis` und `coop melden` kommen an, Dienste laufen durch. Beim nächsten Öffnen steht alles wieder da. Stürzt der Kern ab, startet ihn das offene Fenster neu; die Sessions laufen ohnehin in tmux weiter.

Ohne Fenster fehlt, was nur ein Fenster kann: Bilder für `coop bild` und das Thema des Systems. Mitteilungen zeigt dann das System selbst (unter Linux mit `notify-send`). Anhalten, starten und als Dienst einrichten: siehe [Der Befehl coop](10-befehl-coop.md), Abschnitt „Der Kern“.

Ist nach einem Update der laufende Kern noch der alte, startet das Fenster ihn ohne Frage neu und sagt danach kurz, von welcher Fassung zu welcher. Sessions laufen in tmux weiter, Dienste, die der Kern gestartet hat, ebenso: Der neue Kern übernimmt sie und kann sie stoppen und neu starten. Nur ein Kern bis 0.0.5 beendet seine Dienste beim Neustart noch; welche, nennt der Hinweis. Ist der laufende Kern neuer als das Fenster (eine ältere App geöffnet), bleibt er, und das Fenster sagt es nur.

## Die selbst gebaute App und die Freigaben von macOS

`npm run app` signiert die App ad hoc. Für macOS ist dann jeder Neubau ein neues Programm, und es vergisst, was du der App erlaubt hast: Lokales Netzwerk, Mikrofon, Mitteilungen. Der Kern läuft als dasselbe Programm (die App, gestartet als Node), deshalb gelten ihre Freigaben auch für ihn. Fehlt nach einem Neubau „Lokales Netzwerk“, erreicht er andere Rechner per SSH nicht mehr („Operation timed out“), bis du es in den Systemeinstellungen unter Datenschutz & Sicherheit wieder erlaubst.

Abhilfe ist eine feste Identität für die Code-Signatur auf diesem Rechner. Einmal anlegen:

1. Schlüsselbundverwaltung öffnen (über Spotlight), im Menü **Schlüsselbundverwaltung → Zertifikatsassistent → Zertifikat erstellen …**
2. Einen Namen wählen, etwa „Coop Deck Signatur“. Identitätstyp: selbst signiertes Root-Zertifikat. Zertifikattyp: **Code-Signatur**. Erstellen; es landet im Schlüsselbund „Anmeldung“.
3. Prüfen: `security find-identity -v -p codesigning` muss den Namen zeigen. Fehlt er dort, das Zertifikat in der Schlüsselbundverwaltung öffnen und unter **Vertrauen** bei **Codesignierung** „Immer vertrauen“ wählen, dann noch einmal prüfen.

Eingestellt wird sie wie der Ausgabeordner: `COOP_DECK_SIGNATUR="Coop Deck Signatur" npm run app` nimmt sie für einen Lauf; dauerhaft steht der Name (oder der Fingerabdruck aus der Liste oben) in der ersten Zeile der Datei `signatur.lokal` im Projekt, die nicht ins Repository gehört. Die Umgebungsvariable geht der Datei vor. Beim ersten Signieren fragt der Schlüsselbund, ob `codesign` den Schlüssel benutzen darf; „Immer erlauben“ erspart die Frage bei jedem Bau. Nach dem Bau prüft das Skript mit `codesign`, ob die App wirklich mit dieser Identität signiert ist. Ist sie es nicht, etwa weil ein Bau über SSH den Schlüssel nicht benutzen durfte, bricht es ab und legt die Ausgabe als `mac-arm64.unsigniert` beiseite (bricht schon `codesign` ab, als `mac-arm64.abgebrochen`), damit sie niemand an Stelle der laufenden App einsetzt. Dann einmal am Rechner selbst bauen und die Frage mit „Immer erlauben“ beantworten.

Vor dem Bau sieht das Skript nach, ob der Schlüsselbund mit der Identität offen ist. Ein gesperrter Schlüsselbund bricht den Bau sofort ab und nennt den Befehl zum Entsperren, statt Minuten später beim Signieren zu scheitern. Liegt die Identität in einem eigenen Schlüsselbund nur für diese Signatur und hat er ein leeres Passwort, entsperrt das Skript ihn selbst; so baut ein Rechner, der sich selbst aktualisiert, auch nach einem Neustart weiter. Am Anmelde-Schlüsselbund probiert es kein Passwort.

Mit Identität signiert der Bau die App samt ihren Helfern und Frameworks damit. macOS erkennt sie dann an Bundle-ID und Zertifikat wieder statt an einer Prüfsumme ihres Inhalts, und die Freigaben bleiben über Neubauten erhalten. Die erste so gebaute App fragt noch einmal. Findet der Bau die eingestellte Identität nicht, bricht er mit einer Meldung ab, statt ad hoc weiterzubauen: Sonst gingen die Freigaben unbemerkt wieder verloren. Ohne Einstellung baut er wie bisher ad hoc. Notarisiert wird nicht, und die gehärtete Laufzeit bleibt aus; ein selbst ausgestelltes Zertifikat gilt nur auf diesem Rechner, nicht für andere Macs.

Wie die laufende App signiert ist, sagt das Deck selbst. Ist sie nur ad hoc signiert, steht unter **Einstellungen** → **Rechner** oben ein Hinweis, dass die Freigaben mit jedem Neubau verloren gehen. Fest signiert, unter Linux oder beim Start aus dem Quelltext (`npm start`) erscheint er nicht. `coop kern status` nennt die Signatur in der Zeile `Signatur`: fest, ad hoc oder unbekannt. `coop rechner test <name>` nennt die des Decks auf einem anderen Mac; ein älteres Deck dort sagt nichts dazu, dann steht dort „unbekannt“. Von Hand: `codesign -d -r- "/Applications/Coop Deck.app"` zeigt ad hoc nur eine Prüfsumme (`designated => cdhash H"…"`), fest signiert Bundle-ID und Zertifikat (`designated => identifier "dev.coopdeck.app" and certificate leaf = H"…"`).

## Die erste Session

1. Wähle das Projekt in der Leiste links.
2. Starte eine Session mit einer der CLIs. Das Deck findet Claude Code, Codex, opencode und pi, wenn sie im Suchpfad liegen.
3. Die Session bekommt beim Start ein Briefing: das Projektblatt, die Artefakte des Projekts und den Befehl `coop`, mit dem sie das Deck bedient.

Mehr dazu in [Sessions](02-sessions.md).

## Der Aufbau des Fensters

| Bereich | Was dort steht |
|---|---|
| Kopfzeile | Sicht (**Session**, **Beide**, **Artefakt**), **Eingang**, Thema, **Diktat**, **Suchen**, **Anleitung**, **Einstellungen** |
| Leiste links | Projekte: oben die mit laufenden Sessions, dann **Favoriten**, darunter alle, zuklappbar |
| Linker Bereich | Sessions des Projekts, je Session ein Reiter |
| Rechter Bereich | Artefakte und Seiten, je eines pro Reiter; lässt sich als eigenes Fenster lösen und wieder andocken (siehe [Artefakte](03-artefakte.md)) |
| Fußzeile | **Projekt** mit Name und Kennung, Pfad des Projekts, Dienste, was beim Öffnen startet, die CLI für neue Sessions |

Die Kopfzeile und die Leiste über dem Artefakt zeigen nur Symbole; der Name steht im Tooltip. Der Pfeil links neben den Symbolen (**Beschriftungen zeigen**) klappt die Beschriftungen auf und wieder zu, je Leiste für sich, und das Deck merkt es sich. Reicht die Breite für die Worte nicht, bleibt es bei den Symbolen, bis wieder Platz ist.

Passen die Reiter eines Bereichs nicht in die Breite, erscheinen neben ihnen Pfeile, die die Reihe verschieben, und eine Auswahlliste mit allen Reitern; bei Sessions steht dort auch ihr Zustand. Das Mausrad über den Reitern schiebt ebenfalls. Der aktive Reiter bleibt immer ganz sichtbar.

## Schnell irgendwohin

**Suchen** (⌘K) öffnet die Befehlspalette. Sie findet Projekte, Sessions, Artefakte, Roadmap-Punkte, Übergaben und Rückmeldungen über alle Projekte hinweg und führt Befehle aus. Eine Übergabe findet sie nach Stand, Offenem und nächstem Schritt und öffnet sie am Eintrag. Was eine Session im Terminal ausgegeben hat, durchsucht sie nicht: das Deck hält es nicht fest, weil darin alles steht, was ein Agent gelesen hat. Die Sicht wechselst du mit ⌘⌥1, ⌘⌥2 und ⌘⌥3. Außerhalb von macOS steht Strg+Umschalt für ⌘ und Strg+Alt für ⌘⌥.

## Einstellungen

**Einstellungen** (oben rechts in der Kopfzeile) ist in Bereiche gegliedert. Die Leiste links führt sie in zwei Gruppen:

| Gruppe | Bereich | Darin |
|---|---|---|
| Deck | **Allgemein** | Sprache der Oberfläche, dein Name, Name dieses Rechners, Sessions ohne Rückfragen |
| | **Darstellung** | Gestaltung und Thema, Farben und Schriftgröße im Terminal, Worte neben den Symbolen |
| | **Ordner** | Ordner, in denen das Deck Projekte und Designsysteme sucht |
| | **Stimme** | Diktat, Vorlesen, Fernbedienung, siehe [Diktat und Vorlesen](08-diktat-und-vorlesen.md) |
| | **Hilfsmodell** | ein Modell für die Inhaltsverzeichnisse, siehe [Sessions](02-sessions.md) |
| Verbindungen | **Handy** | Zugang fürs Handy, siehe [Handy und Tablet](06-handy-und-tablet.md) |
| | **Telegram** | Meldungen über Telegram, siehe [Meldungen über Telegram](07-telegram.md) |
| | **Rechner** | andere Rechner, siehe [Mehrere Rechner](12-mehrere-rechner.md) |

Hinter **Stimme**, **Hilfsmodell**, **Handy**, **Telegram** und **Rechner** zeigt eine Lampe den Zustand: grün heißt bereit, ein leerer Ring aus, ein gelbes Dreieck unvollständig. So siehst du beim Öffnen, wo etwas fehlt. Der Dialog öffnet sich mit dem Bereich, den du zuletzt gewählt hast.

Haken und Auswahlfelder wirken sofort. Was du in ein Textfeld tippst, gilt erst mit **Übernehmen** unten im Dialog; **Verwerfen** stellt den gespeicherten Stand wieder her. Solange etwas nicht übernommen ist, trägt der Bereich in der Leiste ein kleines Quadrat. Wechselst du dann den Bereich oder klickst neben den Dialog, fragt er nach, statt die Eingabe zu verlieren. Die Probe-Knöpfe (Stimme, Hilfsmodell, Telegram) übernehmen vorher, was in den Feldern steht.

## Schriftgröße im Terminal

Die Schrift der Terminals stellst du unter **Einstellungen** → **Darstellung** mit dem Regler ein (8 bis 28 px, Vorgabe 13). Steht der Cursor im Terminal, macht ⌘+ sie größer und ⌘− kleiner; ⌘0 stellt die Vorgabe wieder her. Die Größe gilt für alle Sessions und bleibt über den Neustart erhalten. Außerhalb des Terminals vergrößern dieselben Kürzel wie gewohnt das ganze Fenster.

## Die Projektleiste ordnen

- Der Stern merkt ein Projekt als Favorit.
- Der Knopf neben dem Stern blendet ein Projekt aus der Liste aus; unter „Ausgeblendet“ holst du es zurück.
- Die Liste aller Projekte klappst du an ihrer Überschrift zu. Projekte mit laufenden Sessions und Favoriten bleiben sichtbar.

## Projekte verwalten: Rechtsklick in der Leiste

Ein Rechtsklick auf ein Projekt in der Leiste öffnet sein Menü:

- **Öffnen** wie ein Klick auf die Zeile.
- **Umbenennen** macht den Namen in der Zeile zum Eingabefeld, wie ein Doppelklick auf einen Session-Reiter. Enter übernimmt, Esc bricht ab; leer gilt wieder der Ordnername. Das geht auch für ein Projekt, das gerade nicht offen ist. Der Name landet dort, wo ihn auch **Projekt** speichert: in `.coop/project.json`.
- **Projekteinstellungen** öffnet das Projekt, falls es nicht offen ist, und dann seine Angaben wie **Projekt** in der Fußzeile.
- **Als Favorit merken** oder **Favorit entfernen**, **Ausblenden** oder **Einblenden**: dasselbe wie Stern und Knopf an der Zeile. Ein Favorit und ein Projekt mit laufenden Sessions lassen sich nicht ausblenden.
- **Projekt an … geben …** und **Projekt von … hierher holen …** lassen ein Projekt mit seinem Stand auf einen verbundenen Rechner umziehen; **Heimat** zeigt, wo es beheimatet ist, und führt zum Festlegen. Beides erscheint, sobald ein anderer Rechner eingetragen ist (siehe „Mehrere Rechner“).
- **Im Finder zeigen** zeigt den Ordner im Finder, außerhalb von macOS im Dateimanager.
- **Aus der Liste entfernen** nimmt das Projekt nach einer Rückfrage aus der Liste dieses Rechners. Keine Datei wird gelöscht, auch `.coop/` bleibt. Das Deck vergisst nur, was es auf diesem Rechner zum Projekt weiß: Favorit, CLI, weitere Ordner. Das automatische Suchen in den Projektordnern bringt es nicht zurück, und `coop` aus dem Ordner nimmt es auch nicht wieder auf. Mit **Verzeichnis hinzufügen** ist es wieder da, mit Name, Kennung und Angaben aus `.coop/project.json`. Laufen noch Sessions oder Dienste, die das Deck für das Projekt gestartet hat, bleibt es in der Liste, und das Deck sagt, was erst enden muss.

Bei einem Projekt eines anderen Rechners steht im Menü gesperrt, was diesem Rechner gehört (Umbenennen, Projekteinstellungen, Ordner zeigen, Entfernen), mit seinem Namen daneben; das änderst du im Deck dort. Favorit und Ausblenden gehen, sie gelten dann hier (siehe „Mehrere Rechner“).
