# Befund: Bildschirmtext beendet den Antwortblock von tmux

Gilt für jedes Programm, das tmux im Control-Mode (`tmux -C`) steuert und Antworten mit
demselben Parser liest. Der Text ist so geschrieben, dass er an Projekte mit demselben Parser
weitergegeben werden kann.

## Der Befund in fünf Sätzen

1. Im Control-Mode steht die Antwort auf einen Befehl zwischen `%begin <zeit> <nummer> <flags>`
   und `%end <zeit> <nummer> <flags>` (oder `%error …`), und tmux schreibt die Ausgabe des Befehls
   dazwischen unverändert, ohne sie zu kennzeichnen.
2. Der Parser erkennt das Ende des Blocks an der ersten Zeile, die wie `%end` oder `%error` mit
   Zeit und Nummer des offenen Blocks aussieht.
3. Holt das Programm Inhalt, den eine Session bestimmt, durch diesen Kanal (hier: den Bildschirm
   mit `capture-pane -p`), und steht dort eine solche Zeile, endet der Block an ihr.
4. Der Rest des Bildschirms wird danach als Meldungen von tmux gelesen: `%output` wird zu
   erfundener Ausgabe, `%exit` meldet die Session als beendet, `%begin` nimmt dem nächsten Befehl
   die Antwort weg, ein passendes `%error` lässt den Befehl scheitern.
5. Zeit und Nummer sind zu erraten (Sekunden seit 1970, fortlaufende Nummer je Server), und in
   die Session schreibt ein KI-Modell oder ein beliebiges Programm; es genügt, die Zeile für einen
   Bereich von Werten auszugeben.

## Was betroffen war

Im Client dieses Projekts genau ein Befehl: `capture-pane -p -e -J` im Schnappschuss, den die
Oberfläche bei jedem Verbinden mit einer Session holt. Die anderen Befehle des Clients liefern
nichts, was eine Session bestimmt: `display-message -p` mit einem Format aus Zahlen
(Cursor, Modi), `refresh-client -C` und `send-keys` mit leerem Block. Aufrufe von tmux als
eigener Prozess (`list-sessions`, `new-session` …) laufen nicht durch den Steuerkanal.

Außerhalb der Blöcke besteht das Problem nicht: In `%output` kodiert tmux Steuerzeichen und den
Rückstrich oktal, eine Session kann dort keinen Zeilenumbruch und damit keine eigene Zeile
erzeugen.

## Nachstellen

Mit einem tmux auf eigenem Socket (`-L <name>`, `-f /dev/null`):

1. Eine Session anlegen, in der eine Shell wartet.
2. Einen Control-Mode-Client anbinden, einen beliebigen Befehl schicken und aus dessen
   `%begin <zeit> <nummer> 1` den Stand des Servers lesen. (Ein Angreifer rät: gemessen beginnt
   ein frischer Server nach dem Anlegen einer Session bei einer Nummer um 290, jeder Befehl zählt
   eins weiter.)
3. Die Shell für die nächsten 25 Sekunden und 50 Nummern je eine Zeile `%end <zeit> <nummer> 1`
   ausgeben lassen, danach `%exit`, `%output %0 ERFUNDEN` und eine Marke.
4. `capture-pane -p -t <session> -S -5000` durch den Steuerkanal schicken und den Strom durch den
   Parser geben.

Gemessen: Von 1250 Zeilen kommen 4 als Inhalt an; danach liefert der Parser ein Ereignis `exit`
und ein Ereignis `output` mit dem Text `ERFUNDEN`. Der Client meldete die Session als beendet.

Der Test `test/tmux-blockende.test.ts` macht genau das, einmal mit einem nachgebauten Datenstrom
(läuft ohne tmux) und einmal mit echtem tmux; die Gegenprobe im Test liest denselben Bildschirm
roh durch den Steuerkanal und verlangt, dass der Angriff dort trifft.

## Die Behebung

Text aus einer Session kommt nicht mehr in einen Antwortblock. Der Schnappschuss schickt
nacheinander, in einem Zug, durch den Steuerkanal:

```
capture-pane -b <puffer> -e -J -t <session> -S -<zeilen>
save-buffer -b <puffer> '<datei>'
delete-buffer -b <puffer>
```

und liest danach die Datei. Alle drei Antwortblöcke sind leer.

- Der Puffername ist je Schnappschuss neu (Programmname, Prozessnummer, Zähler).
- Die Datei liegt in einem eigenen Ordner je Schnappschuss, angelegt mit `mkdtemp` (nur für den
  Nutzer lesbar), und wird in jedem Fall wieder entfernt; der Bildschirm kann Vertrauliches zeigen.
- Der Pfad steht in einfachen Anführungszeichen, ein Anführungszeichen im Pfad als `'\''`.
- tmux schreibt die Datei, bevor es den Block von `save-buffer` schließt; sie ist beim `%end`
  vollständig und wird ohne Umweg gelesen.
- Jede Zeile endet in der Datei mit einem Zeilenumbruch, auch die letzte; ohne den letzten
  Umbruch ist der Inhalt Byte für Byte derselbe wie bei `capture-pane -p`.
- Scheitert die Ablage, scheitert der Schnappschuss. Einen Rückweg über `-p` gibt es nicht.

Die Befehle bleiben im Steuerkanal, weil dort die Reihenfolge zwischen Schnappschuss und
laufender Ausgabe eindeutig ist: Was vor dem Block von `capture-pane` kam, steckt im Bild, was
danach kommt, gehört obendrauf.

Der Weg braucht nur das Dateisystem und läuft unter Linux und macOS gleich; keine neue
Abhängigkeit, kein natives Modul.

## Warum die anderen Wege nicht genügen

**Im Parser Flags oder Reihenfolge prüfen.** Die Flags stehen in der Zeile selbst; wer Zeit und
Nummer schreibt, schreibt auch die `1`. Die Reihenfolge hilft nicht: Das vorgetäuschte Ende
kommt im Strom vor dem echten, und der Parser kann beim Lesen einer Zeile nicht wissen, ob noch
eine passende folgt. Auch „keine Meldungen im Block“ ist kein Merkmal, denn tmux schickt
innerhalb eines Blocks ohnehin keine. Der Parser kann die Lücke nicht schließen; er trägt jetzt
einen Kommentar, der die Grenze benennt.

**Eine Kodierung von tmux.** Gemessen mit `%end 1 2 1` auf dem Bildschirm:

| Aufruf | Zeile im Block |
| --- | --- |
| `capture-pane -p` | `%end 1 2 1` |
| `capture-pane -p -e` | `%end 1 2 1` (Farbfolgen nur dort, wo Text Attribute hat) |
| `capture-pane -p -C` | `%end 1 2 1` (kodiert nur nicht druckbare Zeichen, `%` ist druckbar) |
| `capture-pane -p -P` | anderer Inhalt: nur eine noch unvollständige Steuerfolge der Pane, nicht der Bildschirm (gemessen: leer) |
| `save-buffer -b <puffer> -` | Fehler `Bad file descriptor`, im Control-Mode nicht benutzbar |
| `show-buffer -b <puffer>` | wie `-p`, roh |

tmux bietet keine Form, in der eine Zeile des Bildschirms nicht mit `%` beginnen kann.

**Den Bildschirm mit einem eigenen Prozess holen** (`tmux capture-pane -p`, Ausgabe über eine
Pipe). Das ist gegen den Befund sicher, denn dort gibt es keine Blöcke. Es verliert aber die
eindeutige Reihenfolge zur laufenden Ausgabe: Zwischen dem Lesen und der nächsten `%output`-Zeile
kann Ausgabe doppelt ankommen oder fehlen. Wer diese Reihenfolge nicht braucht, kann diesen Weg
nehmen; er ist der einfachste.

**Das Blockende mit einem geheimen Folgebefehl besiegeln** (nach dem Befehl ein
`display-message -p <zufallswert>`; das echte Ende ist das letzte passende `%end` vor diesem
Block). Das wäre im Kanal lösbar, verlangt aber einen Parser, der Zeilen zurückhält und
nachträglich zuordnet, und einen Client, der Parser und Befehlsfolge im Gleichschritt hält.
Verworfen, weil der Weg über die Datei dasselbe leistet und sich in einem Satz begründen lässt.

## Regel für alle Befehle im Steuerkanal

Durch den Steuerkanal geht nur, wessen Ausgabe keine Session bestimmt. Für Projekte mit
demselben Parser heißt das, jeden Befehl mit `-p`, jedes `show-*` und jedes Format (`-F`,
`display-message -p`) zu prüfen:

- **Bildschirm und Puffer** (`capture-pane -p`, `show-buffer`): nie roh; über Puffer und Datei
  oder mit eigenem Prozess.
- **Titel und Namen in Formaten** (`#{pane_title}`, `#{window_name}`, `#{buffer_sample}`): Ein
  Programm in der Session setzt den Titel mit einer Steuerfolge. Gemessen: tmux entfernt
  Zeilenumbrüche aus dem Titel, lehnt Fensternamen mit Zeilenumbruch ab und schreibt
  Zeilenumbrüche in `#{buffer_sample}` als `\n`; diese Felder erzeugen also keine zweite Zeile,
  aber sie können mit `%end …` **beginnen**. Ein Format darf deshalb nie mit einem solchen Feld
  anfangen. Sicher ist ein fester Anfang, der nicht `%` ist, am besten eine Kennung von tmux
  (`#{pane_id} #{pane_title}`); dann beginnt keine Zeile der Antwort mit `%`.
- **Andere Felder, die eine Session bestimmt** (`#{pane_current_path}`,
  `#{pane_current_command}`, Werte von Optionen und Umgebungsvariablen): hier nicht gemessen. Ein
  Verzeichnisname darf einen Zeilenumbruch enthalten; solange nicht gemessen ist, dass tmux ihn
  entfernt, gehören diese Felder nicht in den Steuerkanal.
- **Fehlertexte** in `%error`-Blöcken wiederholen Teile des eigenen Befehls. Wer Text aus einer
  Session in einen Befehl einsetzt (Namen, Pfade), bekommt ihn dort zurück; solche Werte gehören
  nicht ungeprüft in die Befehlszeile.
- **Zahlen und Kennungen von tmux** (`#{cursor_x}`, `#{pane_id}`, Schalter wie
  `#{alternate_on}`) sind unbedenklich.

## Gemessen mit

tmux 3.7c unter macOS (arm64). Alle Aussagen über das Verhalten von tmux in diesem Text sind an
dieser Fassung gemessen, auf einem eigenen Socket ohne Konfigurationsdatei.

## Offen

- Unter Linux nicht gemessen. `capture-pane -b`, `save-buffer` in eine Datei und `delete-buffer`
  gibt es dort seit langem; die Tests mit echtem tmux laufen auf jedem Rechner mit tmux und
  zeigen es beim nächsten Lauf dort. Zu prüfen ist vor allem, dass die Datei beim `%end` von
  `save-buffer` vollständig ist.
- Server und Programm müssen dasselbe Dateisystem sehen. Läuft der tmux-Server in einem anderen
  Namensraum für temporäre Dateien als das Programm, findet das Programm die Datei nicht; der
  Schnappschuss scheitert dann sichtbar, er wird nicht unsicher.
- Jeder Schnappschuss erzeugt bei allen Control-Mode-Clients des Servers die Meldungen
  `%paste-buffer-changed` und `%paste-buffer-deleted`. Der Parser liest sie als unbekannte
  Meldung; wer auf Puffer-Meldungen reagiert, muss die eigenen Puffernamen ausnehmen.
- Ein Prozess in der Session, der den Socket des Servers erreicht, kann tmux ohnehin direkt
  steuern (auch den Puffer zwischen Anlegen und Ablegen überschreiben). Das ist eine andere
  Grenze als dieser Befund, der schon mit bloßem Text auf dem Bildschirm auslösbar war.
