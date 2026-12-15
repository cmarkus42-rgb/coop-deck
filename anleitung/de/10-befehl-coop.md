# Der Befehl coop

Mit `coop` bedient eine Session das Deck. Der Befehl liegt in jeder Session des Decks im Suchpfad; das Briefing erklärt ihn. Du brauchst ihn selten selbst, aber es hilft zu wissen, was eine Session damit kann. `coop hilfe` zeigt dieselbe Liste im Terminal.

```
{{befehle}}
```

## Die wichtigsten im Alltag

| Befehl | Was geschieht bei dir |
|---|---|
| `coop zeigen` | Rechts öffnet sich ein Reiter und springt an die genannte Stelle. Mit einer Datei des Projekts öffnet sich der Dateibrowser, `--ref 12` springt an die Zeile. |
| `coop hinweis` | Ein Band erscheint über der Ansicht, der Hinweis steht im Eingang. |
| `coop frage` | Eine Frage mit Optionen steht im Eingang. Mit `--warten` wartet die Session auf deine Antwort. |
| `coop bild` | Die Session sieht eine Ansicht als Bild, bevor sie sie dir zeigt. |
| `coop melden` | Eine Meldung über Telegram oder als Mitteilung am Rechner. |
| `coop anfordern` | Eine Anfrage nach Fotos oder Ton auf dem Handy. |
| `coop roadmap` | Die Roadmap wird gelesen und fortgeschrieben. |
| `coop sitzung thema` | Der Reiter der Session bekommt einen Namen. |
| `coop uebergabe` | Stand und Offenes werden für die nächste Session festgehalten. |
| `coop einstellung` | Die Session liest oder setzt eine Einstellung. Du siehst danach einen Hinweis, bei heiklen eine Frage. |

## Einstellungen aus der Session

Du kannst einer Session sagen „trag das lokale Modell als Hilfsmodell ein“, statt die Werte selbst in **{{ui.einstellungen}}** zu tippen. Sie benutzt dafür `coop einstellung` (oder das MCP-Tool `coop_einstellung`):

```
coop einstellung liste
coop einstellung zeige helfer.lokal.url
coop einstellung setze helfer.lokal.url http://127.0.0.1:8000/v1 helfer.lokal.modell mein-modell helfer.an ja
coop einstellung probe helfer
```

Jede Einstellung hat einen Schlüssel in Punktschreibweise; `liste` nennt alle mit Wert und Beschreibung, `--json` dasselbe maschinenlesbar. Es sind dieselben, die du unter **{{ui.einstellungen}}** findest, dazu die Angaben aus **{{ui.pj.titel}}**, die in `.coop/project.json` stehen (`projekt.name`, `projekt.lizenz` …); diese gelten für das Projekt der Session. Der Name dieses Rechners heißt `rechner.name`; die anderen Rechner selbst trägt man mit `coop rechner` ein, nicht hier. Gesetzt wird über dieselben Funktionen wie im Dialog: ein neues Thema wechselt sofort, der Zugang fürs Handy zieht auf den neuen Port um. Ein offener Einstellungsdialog lädt sich neu, damit er beim nächsten Speichern nichts zurücksetzt.

- **Geprüft:** Ja/nein, Zahlen mit Bereich, Adressen, Pfade und Auswahlen werden geprüft. Ist ein Paar falsch, ändert der ganze Aufruf nichts. Bei einem unbekannten Schlüssel nennt das Deck die nächstliegenden.
- **Sichtbar:** Jede Änderung durch eine Session steht danach als Hinweis im **{{ui.eingang}}**, mit Session, Schlüssel, altem und neuem Wert.
- **Geheim:** Token und Schlüssel gibt das Deck nie aus, auch einer Session nicht, nur „gesetzt“ oder „leer“. Setzen darf sie sie.
- **Heikel:** Was einer Session mehr Rechte gibt, Daten nach außen lenkt oder ein Programm außerhalb der Sandbox einer CLI starten ließe, wirkt erst nach deinem Klick. Das sind `ohneRueckfragen` beim Einschalten, alles zu Telegram und zum Zugang fürs Handy (Abschalten nicht), Adresse, Modell und Schlüssel des Gateways, eine Adresse für das lokale Modell, die ein Name ist oder außerhalb deines Netzes liegt (als eigenes Netz gelten nur Adressen in Zahlen und `localhost`), jede Änderung am lokalen Modell, solange ein Schlüssel dazu gespeichert oder ein Gateway eingetragen ist, das Einschalten des Hilfsmodells, wenn ein Gateway oder ein Modell außerhalb deines Netzes eingetragen ist, der Sammelordner der Designsysteme, die Programme für Piper und die Fernbedienung, `projekt.veroeffentlichung` auf `privat` und `projekt.grundregel` aus. Im Eingang steht dann eine Frage mit Session, Schlüssel, altem und neuem Wert; erst **{{einst.frage.ja}}** setzt sie. Bestätigen geht nur im Fenster des Decks, nicht vom Handy, nicht aus einer Session und nicht von einem anderen Rechner, der dieses Deck bedient. Enthält ein Aufruf eine heikle Einstellung, wartet er als Ganzes. Startet das Deck neu, bevor du antwortest, verfällt die Änderung.

Eine Session kann mit ihrer Shell Dateien schreiben wie du auch, also auch die Einstellungsdatei unter Application Support. Die Bestätigung hält deshalb keinen böswilligen Prozess auf; sie sorgt dafür, dass über `coop` und MCP nichts Heikles ohne dich geschieht und nichts still.

## Der Kern

Der Kern läuft auch ohne Fenster (siehe [Erste Schritte](01-start.md)). `coop kern status` sagt, ob er läuft, mit Name und Kennung des Rechners, Port, Fassung und ob ein Fenster verbunden ist. `coop kern start` startet ihn, `coop kern stop` hält ihn an; Sessions laufen dabei in tmux weiter, Dienste ebenso, und der nächste Kern übernimmt sie.

`coop kern dienst ein` richtet den Kern als Dienst beim Anmelden ein: unter macOS als LaunchAgent (`~/Library/LaunchAgents/dev.coopdeck.kern.plist`), unter Linux als systemd-Unit des Benutzers (`~/.config/systemd/user/coop-deck-kern.service`). Er startet dann beim Anmelden und nach einem Absturz wieder, nicht nach `coop kern stop`. Den Suchpfad trägt der Befehl beim Einrichten ein, damit der Kern die CLIs findet; richte ihn aus einem Terminal ein, in dem sie gefunden werden. Liegen die CLIs später woanders, richte ihn neu ein. `coop kern dienst aus` entfernt ihn, `--trocken` zeigt nur, was geschähe. Als Dienst wartet ein Kern, solange schon ein anderer läuft, und übernimmt, wenn dieser endet.

`coop rechner liste | neu <ssh-ziel> | aendern <name> | test <name> | verbinden <name> [--kern-neu] | trennen <name> | entfernen <name> | projekt <name> <pfad>` bindet andere Rechner über SSH an (siehe [Mehrere Rechner](12-mehrere-rechner.md)). Der Befehl spricht den Kern mit dem Schlüssel des Fensters an, nicht mit dem Token der Sessions.

Unter Linux ohne Fenster läuft der Kern mit einem gewöhnlichen Node (ab 20), ohne Electron, aus dem Quelltext: `npm ci && npm run build`, dann `node dist/kern/coop-deck-kern.js`, oder `node dist/cli/coop.js kern dienst ein`. tmux braucht er in jedem Fall.

## Dieselben Wörter in beiden Sprachen

Befehle, Feldnamen und Statuswerte sind in der deutschen und der englischen Oberfläche gleich (`coop zeigen`, `in-arbeit`). So lässt sich ein Projekt in beiden Sprachen öffnen.

## MCP

Dieselben Funktionen gibt es als MCP-Server (`coop mcp`). Das Deck gibt ihn Claude Code, Codex und opencode beim Start mit, ohne deren Konfiguration anzufassen.
