<!-- Erzeugt aus anleitung/de/ mit `npm run anleitung`. Dort ändern, nicht hier. -->

# Der Befehl coop

Mit `coop` bedient eine Session das Deck. Der Befehl liegt in jeder Session des Decks im Suchpfad; das Briefing erklärt ihn. Du brauchst ihn selten selbst, aber es hilft zu wissen, was eine Session damit kann. `coop hilfe` zeigt dieselbe Liste im Terminal.

```
coop — Verbindung einer Session zum Coop Deck

  coop artefakt liste
  coop artefakt neu <typ> "<titel>" [--quelle <datei>] [--url <adresse>] [--system <kennung>]
  coop artefakt loesen <id>                    Designsystem vom Projekt lösen
  coop artefakt entfernen <id>                 Artefakt mit seinen Dateien entfernen (Git ist das Archiv)
  coop aufraeumen [erledigen]                  was an Artefakten fällig ist (V17); erledigen räumt Mechanisches weg
  coop design liste                            Designsysteme in den Sammelordnern
  coop artefakt import <datei.html> "<titel>" [--herkunft <adresse>]
  coop zeigen <artefakt|datei|adresse> [--ref <bezug>]
  coop hinweis "<text>" [--artefakt <id>] [--ref <bezug>]
  coop frage "<titel>" [--text "…"] --option "A::Titel::Erläuterung" … [--warten]
  coop antwort <frage-id>
  coop frage zurueck <frage-id>                Frage zurückziehen, wenn sie sich erledigt hat
  coop melden "<text>"                         Ergebnis melden: Telegram, sonst Mitteilung am Rechner
  coop sagen "<text>"                          das Wesentliche vorlesen lassen, wenn Vorlesen an ist
  coop dienst liste | starte <name>            Dienste des Projekts und gemeinsame Dienste des Rechners
  coop inhalt [neu]                            Inhaltsverzeichnisse der Projektordner: Pfade, oder frisch erzeugen
  coop anfordern "<titel>" [--text "…"] [--art foto|ton|beides] [--warten]     Fotos oder Ton vom Handy
  coop anfrage liste | zeige <kennung> | erledigt <kennung>
  coop bild <artefakt|datei|adresse> [--breite 1280] [--hoehe 900] [--thema night|dusk|ember|scuba|bc-night] [--dichte normal|kompakt]
  coop bild --fenster [--zeige eingang|palette|einstellungen|…] [--thema night|dusk|ember|scuba|scuba-day|day|bc-night|bc-day] [--dichte normal|kompakt]   das Deck selbst
  coop roadmap liste | zeige <R-n> | status <R-n> <offen|in-arbeit|pruefen|erledigt|verworfen> [--notiz "…"]
  coop roadmap neu "<titel>" [--meilenstein <id>] [--beschreibung "…"] [--abnahme "…"]…
  coop roadmap notiz <R-n> "<text>"            (alle roadmap-Befehle: [--artefakt <id>])
  coop rueckmeldung liste | erledigt <kennung> [--notiz "…"]
  coop sitzung ergebnis "<text>"
  coop sitzung thema "<worte>"                 (benennt den Reiter)
  coop uebergabe "<Stand>" [--offen "…"]… [--naechster "…"] [--an <projekt>]   --an: an ein anderes Projekt (Name, Kennung, Pfad); entsteht dort
  coop kern start | stop | status              der Kern des Decks, der auch ohne Fenster läuft
  coop kern dienst ein | aus                   Kern beim Anmelden starten (LaunchAgent, systemd)
  coop aktualisierung stand | sehen | holen | tauschen   neue Fassung von der Quelle holen, bauen, tauschen (Einstellungen → Aktualisierung)
  coop einstellung liste [--json] | zeige <schlüssel>      Einstellungen des Decks
  coop einstellung setze <schlüssel> <wert> [<schlüssel> <wert> …] [--warten]   heikle erst nach Bestätigung im Deck
  coop einstellung probe helfer                Antwortet das Hilfsmodell?
  coop projekt heimat [hier|<rechner>] [--mit <rechner>]   Heimat des Projekts: ansehen, festlegen erst nach Bestätigung im Deck
  coop projekt heimat wechseln <hier|rechner> [<projekt> …] [--von <rechner>] [--ziel <ordner>] [--warten]   Heimat wechseln, mit Kopie; erst nach Bestätigung an beiden Rechnern
  coop projekt heimat stand   laufende Wechsel der Heimat mit Fortschritt

Bezüge (--ref) sind die Kennungen, die ein Artefakt vergibt, z. B. roadmap:R-3 oder datei:PROJEKT.md:14.
Alles liegt als Datei im Projekt unter .coop/ und lässt sich auch direkt lesen und schreiben.
```

## In welchem Projekt ein Befehl wirkt

In einer Session des Decks wirkt `coop` immer in ihrem Projekt, gleich in welchem Ordner sie gerade steht. Nennt ein Aufruf eine Session, die das Deck nicht kennt, lehnt es ihn ab. Außerhalb einer Session, etwa in deinem eigenen Terminal, gilt das Projekt aus `COOP_PROJEKT`, sonst der nächste Ordner mit `.coop/` über dem Arbeitsordner, sonst der Arbeitsordner selbst. Das Deck muss ihn schon als Projekt kennen; ein Ordner darin zählt mit. `coop` nimmt keinen Ordner von selbst auf: einen neuen nimmst du im Fenster über **Verzeichnis hinzufügen** auf, danach geht `coop` auch von dort. So kann eine Session, die ihre Kennung weglässt, keinen fremden Ordner zum Projekt machen und daraus Bilder bekommen.

## Die wichtigsten im Alltag

| Befehl | Was geschieht bei dir |
|---|---|
| `coop zeigen` | Rechts öffnet sich ein Reiter und springt an die genannte Stelle. Mit einer Datei des Projekts öffnet sich der Dateibrowser, `--ref 12` springt an die Zeile. Hast du gerade ein anderes Projekt offen, wechselt das Deck nicht von selbst: unten erscheint ein Hinweis mit **Ansehen**, und erst der Klick öffnet das Projekt, mit der Session vorn, die gezeigt hat. |
| `coop hinweis` | Ein Band erscheint über der Ansicht, der Hinweis steht im Eingang. |
| `coop frage` | Eine Frage mit Optionen steht im Eingang. Mit `--warten` wartet die Session auf deine Antwort. |
| `coop bild` | Die Session sieht eine Ansicht als Bild, bevor sie sie dir zeigt. Artefakte und Dateien des Projekts rendert das Deck wie bei dir. Eine Adresse, die die Session selbst nennt (etwa ein Dienst auf `127.0.0.1`), lädt ohne Cookies und ohne Anmeldung, auch ohne die aus deinen Reitern; eine Adresse, die auf das Deck selbst zeigt, lehnt das Deck ab und nennt Artefakt oder Datei als Weg. Adressen anderer Rechner und aus dem Netz lädt `coop bild` nicht und sagt das. |
| `coop melden` | Eine Meldung über Telegram oder als Mitteilung am Rechner. |
| `coop anfordern` | Eine Anfrage nach Fotos oder Ton auf dem Handy. |
| `coop roadmap` | Die Roadmap wird gelesen und fortgeschrieben. |
| `coop sitzung thema` | Der Reiter der Session bekommt einen Namen. |
| `coop uebergabe` | Stand und Offenes werden für die nächste Session festgehalten. Mit `--an <projekt>` geht die Übergabe an ein anderes Projekt: sie entsteht dort im Artefakt **Übergabe** und steht dort im **Eingang**; im eigenen Projekt entsteht nichts. |
| `coop aufraeumen` | Die Session sieht, was an Artefakten fällig ist, und räumt vor einem Push auf, siehe [Artefakte](03-artefakte.md). |
| `coop einstellung` | Die Session liest oder setzt eine Einstellung. Du siehst danach einen Hinweis, bei heiklen eine Frage. |

## Übergaben an andere Projekte

Merkt eine Session, dass ein Teil der Arbeit in ein anderes Projekt gehört, legt sie die Übergabe dort an, nicht als lose Datei und nicht im eigenen Projekt: wechselst du das Projekt, wäre sie sonst nicht mehr zu finden.

```
coop uebergabe "<Stand>" --offen "…" --naechster "…" --an "<projekt>"
```

Das Ziel nennt sie mit dem Namen wie in der Projektleiste, mit seiner Kennung oder mit dem Pfad, auch für eine Arbeit eines Werkzeugprojekts (`--an ~/Werkzeug/projekte/kabelhalter`). Passt ein Name auf mehrere Projekte, scheitert der Befehl und nennt sie alle; dann hilft Kennung oder Pfad. Im Zielprojekt steht der Eintrag im Artefakt **Übergabe** (angelegt, wenn es fehlt) mit der Herkunft: Quellprojekt und Session. Der **Eingang** meldet ihn dort.

Ein Projekt, dessen Heimat ein anderer Rechner ist, bekommt seine Übergaben nur dort: nur die Heimat schreibt sein `.coop/` (siehe [Mehrere Rechner](12-mehrere-rechner.md)). Der Befehl sagt das und schreibt nichts. Die Verbindung zwischen den Rechnern reicht Übergaben absichtlich nicht weiter: sie kennt keinen Weg, auf dem ein anderer Rechner Text in ein Projekt hier schreibt, den eine Session dann liest.

Im Artefakt **Übergabe** hat jeder offene Eintrag zwei Knöpfe: **Session starten** beginnt eine neue Session mit der Übergabe, **An offene Session geben** gibt sie einer Session, die in diesem Projekt schon läuft. Läuft genau eine, bekommt sie die Übergabe gleich, bei mehreren wählst du; läuft keine, ist der Knopf gesperrt. Die Session bekommt eine Zeile mit Kennung und Datei der Übergabe, nicht deren Text, über dieselbe Warteschlange wie Rückmeldungen: wartet sie gerade auf eine Freigabe, kommt der Auftrag danach.

## Einstellungen aus der Session

Du kannst einer Session sagen „trag das lokale Modell als Hilfsmodell ein“, statt die Werte selbst in **Einstellungen** zu tippen. Sie benutzt dafür `coop einstellung` (oder das MCP-Tool `coop_einstellung`):

```
coop einstellung liste
coop einstellung zeige helfer.lokal.url
coop einstellung setze helfer.lokal.url http://127.0.0.1:8000/v1 helfer.lokal.modell mein-modell helfer.an ja
coop einstellung probe helfer
```

Jede Einstellung hat einen Schlüssel in Punktschreibweise; `liste` nennt alle mit Wert und Beschreibung, `--json` dasselbe maschinenlesbar. Es sind dieselben, die du unter **Einstellungen** findest, dazu die Angaben aus **Projekt**, die in `.coop/project.json` stehen (`projekt.name`, `projekt.lizenz` …); diese gelten für das Projekt der Session. Der Name dieses Rechners heißt `rechner.name`; die anderen Rechner selbst trägt man mit `coop rechner` ein, nicht hier. Gesetzt wird über dieselben Funktionen wie im Dialog: ein neues Thema wechselt sofort, der Zugang fürs Handy zieht auf den neuen Port um. Ein offener Einstellungsdialog lädt sich neu, damit er beim nächsten Speichern nichts zurücksetzt.

- **Geprüft:** Ja/nein, Zahlen mit Bereich, Adressen, Pfade und Auswahlen werden geprüft. Ist ein Paar falsch, ändert der ganze Aufruf nichts. Bei einem unbekannten Schlüssel nennt das Deck die nächstliegenden.
- **Sichtbar:** Jede Änderung durch eine Session steht danach als Hinweis im **Eingang**, mit Session, Schlüssel, altem und neuem Wert.
- **Geheim:** Token und Schlüssel gibt das Deck nie aus, auch einer Session nicht, nur „gesetzt“ oder „leer“. Setzen darf sie sie.
- **Heikel:** Was einer Session mehr Rechte gibt, Daten nach außen lenkt oder ein Programm außerhalb der Sandbox einer CLI starten ließe, wirkt erst nach deinem Klick. Das sind `ohneRueckfragen` beim Einschalten, alles zu Telegram und zum Zugang fürs Handy (Abschalten nicht), Adresse, Modell und Schlüssel des Gateways, eine Adresse für das lokale Modell, die ein Name ist oder außerhalb deines Netzes liegt (als eigenes Netz gelten nur Adressen in Zahlen und `localhost`), jede Änderung am lokalen Modell, solange ein Schlüssel dazu gespeichert oder ein Gateway eingetragen ist, das Einschalten des Hilfsmodells, wenn ein Gateway oder ein Modell außerhalb deines Netzes eingetragen ist, der Sammelordner der Designsysteme, die Programme für Piper und die Fernbedienung, `projekt.veroeffentlichung` auf `privat` und `projekt.grundregel` aus. Im Eingang steht dann eine Frage mit Session, Schlüssel, altem und neuem Wert; erst **Übernehmen** setzt sie. Bestätigen geht nur im Fenster des Decks, nicht vom Handy, nicht aus einer Session und nicht von einem anderen Rechner, der dieses Deck bedient. Enthält ein Aufruf eine heikle Einstellung, wartet er als Ganzes. Startet das Deck neu, bevor du antwortest, verfällt die Änderung.

Eine Session kann mit ihrer Shell Dateien schreiben wie du auch, also auch die Einstellungsdatei unter Application Support. Die Bestätigung hält deshalb keinen böswilligen Prozess auf; sie sorgt dafür, dass über `coop` und MCP nichts Heikles ohne dich geschieht und nichts still.

## Der Kern

Der Kern läuft auch ohne Fenster (siehe [Erste Schritte](01-start.md)). `coop kern status` sagt, ob er läuft, mit Name und Kennung des Rechners, Port, Fassung, dem Commit, aus dem die App gebaut ist, Signatur der App und ob ein Fenster verbunden ist. `coop kern start` startet ihn, `coop kern stop` hält ihn an; Sessions laufen dabei in tmux weiter, Dienste ebenso, und der nächste Kern übernimmt sie.

`coop kern dienst ein` richtet den Kern als Dienst beim Anmelden ein: unter macOS als LaunchAgent (`~/Library/LaunchAgents/dev.coopdeck.kern.plist`), unter Linux als systemd-Unit des Benutzers (`~/.config/systemd/user/coop-deck-kern.service`). Er startet dann beim Anmelden und nach einem Absturz wieder, nicht nach `coop kern stop`. Den Suchpfad trägt der Befehl beim Einrichten ein, damit der Kern die CLIs findet; richte ihn aus einem Terminal ein, in dem sie gefunden werden. Liegen die CLIs später woanders, richte ihn neu ein. `coop kern dienst aus` entfernt ihn, `--trocken` zeigt nur, was geschähe. Als Dienst wartet ein Kern, solange schon ein anderer läuft, und übernimmt, wenn dieser endet.

`coop aktualisierung stand | sehen | holen | tauschen` bringt diesen Rechner auf den Stand seiner Quelle (siehe [Mehrere Rechner](12-mehrere-rechner.md), Abschnitt „Aktualisieren“).

`coop rechner liste | neu <ssh-ziel> | aendern <name> | test <name> | verbinden <name> [--kern-neu] | trennen <name> | entfernen <name> | projekt <name> <pfad>` bindet andere Rechner über SSH an (siehe [Mehrere Rechner](12-mehrere-rechner.md)). Der Befehl spricht den Kern mit dem Schlüssel des Fensters an, nicht mit dem Token der Sessions. In einer Session von Claude Code mit eingeschalteter Sandbox geht er deshalb nicht (siehe [Daten und Sicherheit](11-daten-und-sicherheit.md)); du rufst ihn in deinem eigenen Terminal auf.

Unter Linux ohne Fenster läuft der Kern mit einem gewöhnlichen Node (ab 20), ohne Electron, aus dem Quelltext: `npm ci && npm run build`, dann `node dist/kern/coop-deck-kern.js`, oder `node dist/cli/coop.js kern dienst ein`. tmux braucht er in jedem Fall.

## Für den Connector einer Web-Session

Drei Befehle sind für Programme gedacht, nicht für dich, und antworten mit JSON (siehe [Sessions](02-sessions.md), Abschnitt „Web-Sessions“). `coop _web liste` nennt die offenen Web-Sessions mit Projekt und Pfad, nur in Projekten, deren Heimat dieser Rechner ist. Mit `COOP_SITZUNG` einer Web-Session gibt `coop _web briefing` ihr Briefing; `coop _web abholen` meldet, dass sie arbeitet, und gibt einmal heraus, was das Deck ihr zustellen wollte. Alle anderen Befehle wirken mit `COOP_SITZUNG` auf ihr Projekt, wie bei einer CLI.

## Dieselben Wörter in beiden Sprachen

Befehle, Feldnamen und Statuswerte sind in der deutschen und der englischen Oberfläche gleich (`coop zeigen`, `in-arbeit`). So lässt sich ein Projekt in beiden Sprachen öffnen.

## MCP

Dieselben Funktionen gibt es als MCP-Server (`coop mcp`). Das Deck gibt ihn Claude Code, Codex und opencode beim Start mit, ohne deren Konfiguration anzufassen.
