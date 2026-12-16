# Einrichtung

Dieses Kapitel bringt das Deck auf einen Rechner, mit allem, was dazugehört: die App, den Kern, der beim Anmelden startet, deine Projektordner und auf Wunsch Diktat, Vorlesen, Telegram, den Zugang fürs Handy und weitere Rechner. Es gibt zwei Wege. Du kannst die Arbeit einer Coding-CLI überlassen, oder du gehst die Schritte selbst durch. Beide landen am selben Ort.

## Was du brauchst

- **macOS oder Linux.** Windows nur über WSL; dort ist das Deck ein Linux-Programm. Entwickelt wird unter macOS. Unter Linux laufen die Kerntests in der CI, das Fenster selbst ist dort noch wenig erprobt.
- **git, Node 22 und tmux.** tmux trägt die Sessions; ohne tmux läuft keine.
- **Mindestens eine CLI im Suchpfad:** Claude Code (`claude`), Codex (`codex`), opencode (`opencode`) oder pi (`pi`).
- **Einen Ort für den Quelltext außerhalb abgeglichener Ordner** (iCloud, Dropbox, OneDrive). Ein Build schreibt weit über tausend Dateien auf einmal. Liegt der Quelltext doch in so einem Ordner, gehört wenigstens die gebaute App nach draußen (siehe unten).

Einen Download gibt es noch nicht. Das Deck wird aus dem Quelltext gebaut und ist nicht mit einer Entwickler-Kennung signiert.

## Weg 1: Eine Coding-CLI richtet es ein

Im Quelltext liegt eine Datei `SETUP.md`. Sie ist für Agenten geschrieben und führt eine CLI-Session Schritt für Schritt durch die ganze Einrichtung, mit einer Prüfung nach jedem Schritt. Öffne Claude Code, Codex, opencode oder pi in einem Terminal und gib ihr diesen Auftrag:

```text
Richte mir Coop Deck auf diesem Rechner ein, mit allem, was es kann.
Quelltext: https://github.com/cmarkus42-rgb/coop-deck
Frag mich zuerst nur, wohin der Quelltext soll, und klone ihn dorthin.
Lies dann SETUP.md im Wurzelordner und folge ihr Schritt für Schritt.
Sprich Deutsch mit mir.
```

So läuft die Session dann ab:

1. Sie sieht sich um, ohne etwas zu ändern: System, Node, tmux, welche CLIs da sind, ob schon ein Deck läuft.
2. Sie stellt dir **alle Fragen in einer Runde**: wo deine Projekte liegen, wie du und der Rechner heißen sollen, welche der optionalen Teile du willst, ob weitere Rechner dazukommen und was sie installieren darf. Zu jeder Frage macht sie einen Vorschlag.
3. Danach arbeitet sie durch und hält nur an, wo es dich braucht: ein Passwort, eine Freigabe des Systems, ein Geheimnis wie das Token deines Telegram-Bots, ein Klick im Fenster des Decks.
4. Am Ende sagt sie dir, was läuft, was offen ist, wie du das Deck startest und wo diese Anleitung steht.

Die Session installiert nichts ohne deine Zustimmung und benutzt `sudo` nur, wenn du es erlaubst. Geheimnisse gibst du selbst ein; die Session sieht sie nicht.

## Weg 2: Von Hand

### Quelltext holen und prüfen

```bash
git clone https://github.com/cmarkus42-rgb/coop-deck.git
cd coop-deck
npm ci                 # einmal; holt auch Electron
npm test               # Kerntests, brauchen tmux
npm run typecheck
```

### App bauen und ins Dock legen (macOS)

```bash
npm run app
```

Die App entsteht als `Coop Deck.app` unter `release/mac-arm64/`. Den Ausgabeordner wählst du mit `COOP_DECK_RELEASE=<ordner> npm run app` für einen Lauf oder dauerhaft in der ersten Zeile einer Datei `release.lokal` im Quelltext; sie bleibt außerhalb des Repositorys. `npm run app` baut für Apple-Chips. Auf einem Mac mit Intel-Prozessor startest du das Deck aus dem Quelltext mit `npm start`.

Leg die App in den Ordner Programme (`/Applications`, oder `~/Applications`) und zieh sie von dort ins Dock. Behalte nur eine Kopie: Ein älteres Deck, das neben einem neueren startet, wird abgewiesen, und das Deck bittet dich, die alte App samt Eintrag im Dock zu entfernen. Die App bringt ihr eigenes Node mit, der Befehl `coop` läuft darüber.

### AppImage und Starter (Linux)

```bash
npm run app:linux      # baut ein AppImage im Ausgabeordner
```

Einen Eintrag im Startmenü legt das Deck nicht selbst an. Eine kleine Datei `coop-deck.desktop` unter `~/.local/share/applications/`, die auf das AppImage zeigt, genügt dafür.

### Den Kern beim Anmelden starten

Das Deck besteht aus Fenster und Kern (siehe [Erste Schritte](01-start.md)). Der Kern hält Sessions, Eingang, Telegram und den Zugang fürs Handy; als Dienst läuft er ab dem Anmelden, auch ohne Fenster.

- **macOS:** Öffne die App einmal. Danach liegt der Befehl `coop` im Zustandsordner, und du richtest den Dienst ein:
  ```bash
  ~/Library/Application\ Support/coop-deck/bin/coop kern dienst ein
  ```
- **Linux:** Richte den Dienst aus dem Quelltext ein, nicht aus dem AppImage. Ein AppImage läuft bei jedem Start aus einem anderen, vorübergehenden Ordner, und der Dienst fände sein Programm nicht mehr.
  ```bash
  npm run build
  node dist/cli/coop.js kern dienst ein
  ```
  Der Dienst startet dann den Kern aus diesem Ordner; verschiebe oder lösche ihn nicht. Das Fenster aus dem AppImage verbindet sich mit dem laufenden Kern.

Richte den Dienst aus einem Terminal ein, in dem `tmux` und deine CLIs gefunden werden: Er übernimmt dessen Suchpfad. `coop kern status` zeigt danach `Dienst: eingerichtet`. Mehr dazu in [Der Befehl coop](10-befehl-coop.md), Abschnitt „Der Kern“.

### Projektordner und Namen

Unter **{{ui.einstellungen}}** → **{{ui.einst.b.ordner}}** trägst du die Ordner ein, in denen deine Projekte liegen; das Deck sucht dort nach Verzeichnissen mit Code oder Anweisungsdatei und kopiert nichts. Ein einzelnes Projekt nimmt **{{ui.verzeichnisHinzufuegen}}** unten links auf. Im selben Dialog stehen dein Name, wie die Agenten dich nennen, und der Name dieses Rechners, wie andere Rechner ihn zeigen.

Achte auf **{{ui.einst.frei}}**: In der Vorgabe ist das eingeschaltet, Sessions fragen dann nicht vor jedem Schritt. Wenn du die Rückfragen der CLI behalten willst, schalte es aus; je Start lässt es sich auch im Dialog **{{ui.neueSitzung}}** abwählen.

## Optionale Teile

Jeder Teil steht für sich; du kannst ihn auch später dazunehmen.

| Teil | Was es braucht | Wo es steht |
|---|---|---|
| **{{ui.diktat}}** | `whisper-cli` und `ffmpeg` im Suchpfad, ein Whisper-Modell (`ggml-….bin`), den Pfad unter **{{ui.einst.b.stimme}}**. Beim ersten Diktat fragt das System nach dem Mikrofon. | [Diktat und Vorlesen](08-diktat-und-vorlesen.md) |
| Vorlesen | `say` (macOS, ist dabei) oder `espeak-ng` (Linux); wahlweise eine Piper-Stimme. **{{ui.einst.sprechProbe}}** spielt einen Satz. | [Diktat und Vorlesen](08-diktat-und-vorlesen.md) |
| **{{ui.einst.b.telegram}}** | Einen eigenen Bot bei `@BotFather`, dessen Token und deine Chat-Kennung. **{{ui.einst.telegramProbe}}** prüft. | [Meldungen über Telegram](07-telegram.md) |
| **{{ui.einst.b.handy}}** | Einen Weiterleiter mit HTTPS in deinem Netz, etwa `tailscale serve`. Die Adresse fürs Handy holst du mit **{{ui.einst.mobilKopieren}}**. | [Handy und Tablet](06-handy-und-tablet.md) |
| Designsysteme | Einen Sammelordner, in dem je System ein Ordner mit `tokens.json` liegt. | [Artefakte](03-artefakte.md) |
| **{{ui.einst.b.helfer}}** | Ein Modell mit OpenAI-kompatibler Adresse, am besten lokal. | [Sessions](02-sessions.md) |

## Ein zweiter Rechner

Auf dem anderen Rechner kommt das Deck genauso hin: dieselben Schritte dort, von Hand oder mit einer CLI dort. Damit das Deck hier ihn erreicht, braucht es:

1. **SSH ohne Passwortfrage.** Ein Schlüssel, eingerichtet etwa mit `ssh-copy-id`; dabei tippst du das Passwort des anderen Rechners ein letztes Mal. Den Hostschlüssel bestätigst du einmal mit `ssh <ziel>`. Auf einem Mac schaltest du dafür unter Systemeinstellungen → Allgemein → Teilen „Entfernte Anmeldung“ ein.
2. **Den Rechner im Deck eintragen:** unter **{{ui.einstellungen}}** → **{{ui.einst.b.rechner}}** das SSH-Ziel und **{{einst.rechner.hinzufuegen}}**, oder `coop rechner neu <ziel>`. Das Deck testet sofort und sagt, was fehlt.
3. **Wenn du auch dort sitzt:** den Rechner hier im Deck dort genauso eintragen. Verbunden wird immer von dem Deck aus, an dem du sitzt.
4. **Heimat je Projekt.** Liegt ein Projekt auf beiden Rechnern, legst du fest, welcher es führt: Rechtsklick in der Leiste → **{{ui.pm.heimat}}**. Wirksam wird das erst, wenn an beiden Rechnern jemand im Fenster zugestimmt hat (**{{ui.heimat.ja}}** im Eingang dort). Das kann keine Session für dich erledigen.

Alles Weitere steht in [Mehrere Rechner](12-mehrere-rechner.md).

## Was du im Fenster bestätigst

Manches gilt erst nach deinem Klick im Fenster des Decks, auch wenn eine Session es eingetragen hat. Das ist Absicht: Was einer Session mehr Rechte gibt, Daten nach außen lenkt oder ein Programm außerhalb ihrer Sandbox starten ließe, soll nicht ohne dich geschehen. Bei der Einrichtung betrifft das vor allem:

- Telegram einschalten, Token und Chat-Kennung,
- den Zugang fürs Handy einschalten und seine Adresse,
- den Sammelordner der Designsysteme,
- das Programm für Piper-Stimmen,
- ein Gateway für das Hilfsmodell oder ein Modell außerhalb deines Netzes,
- die Heimat eines Projekts (an beiden Rechnern).

Solche Änderungen stehen als Frage im **{{ui.eingang}}**; erst **{{einst.frage.ja}}** setzt sie. Startet das Deck neu, bevor du antwortest, verfällt die Änderung. Die ganze Liste steht in [Der Befehl coop](10-befehl-coop.md).

Ohne Klick geht es nicht bei Freigaben des Systems: dem Mikrofon beim ersten Diktat und unter macOS der Eingabeüberwachung für eine Fernbedienung.

## Später aktualisieren

Im Quelltext `git pull`, dann `npm ci` und `npm run app` (Linux: `npm run app:linux` und `npm run build`). Ersetze die App am selben Ort. Läuft danach noch der alte Kern, startet das Fenster ihn neu und sagt es kurz; Sessions und Dienste überleben das.

## Wenn etwas nicht geht

- `coop kern status` sagt, ob der Kern läuft, mit Fassung, Port und ob ein Fenster verbunden ist. Außerhalb einer Session liegt `coop` im Zustandsordner unter `bin/coop`.
- `kern.log` im Zustandsordner enthält, was der Kern selbst sagt, `fenster.log` die Fehler des Fensters. Der Zustandsordner ist unter macOS `~/Library/Application Support/coop-deck/`, unter Linux `~/.local/share/coop-deck/`.
- `coop hilfe` zeigt alle Befehle, `coop einstellung liste` alle Einstellungen mit ihrem Wert.
- Findet der Kern als Dienst eine CLI nicht, lag sie beim Einrichten nicht im Suchpfad. Richte den Dienst aus einem Terminal, in dem sie gefunden wird, noch einmal ein.
- Ein anderer Rechner verbindet nicht: `coop rechner test <name>` geht die Voraussetzungen der Reihe nach durch und zeigt mit ✗, was fehlt.

Die Anleitung steht im Deck unter **{{ui.hilfe}}** oben rechts.
