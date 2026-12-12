<!-- Erzeugt aus anleitung/de/ mit `npm run anleitung`. Dort ändern, nicht hier. -->

# Diktat und Vorlesen

Beides läuft lokal: Kein Ton verlässt den Rechner.

## Diktat

Voraussetzung sind `whisper-cli` und `ffmpeg` im Suchpfad und ein Whisper-Modell (eine Datei `ggml-….bin`). Den Pfad zum Modell trägst du unter **Einstellungen**, Abschnitt **Sprache und Fernbedienung**, ein.

- **Diktat** in der Kopfzeile oder ⌘⇧D startet und beendet die Aufnahme.
- Der Text geht in das Textfeld, in dem der Cursor steht, sonst in die aktive Session. Der Knopf nennt das Ziel.
- Beim ersten Mal fragt das System nach der Freigabe für das Mikrofon.

## Zuhören

**Zuhören** in der Kopfzeile oder ⌘⇧H lässt das Mikrofon offen. Das Deck erkennt Sprechpausen: Nach gut einer Sekunde Stille wird aus dem Gesagten Text und steht in der Eingabe. Abgeschickt wird er erst mit „senden“ oder der Eingabetaste.

- Neben dem Knopf steht, wohin der Text geht. Das Ziel gilt ab dem Beginn eines Satzes: Wechselst du danach den Reiter, landet er trotzdem in der richtigen Session.
- Ausschalten: noch einmal klicken, ⌘⇧H, ⌘⇧D oder „Mikrofon aus“ sagen.
- Wartet die Session auf eine Freigabe, tippt das Zuhören nichts hinein, auch kein „senden“. Der Satz erscheint als Meldung. Bewusst freigeben kannst du mit „Deck, senden“ oder der Tastatur. Das gilt, sobald die CLI ihre Frage gemeldet hat, meist im selben Augenblick. Mit pi und in Terminals ohne CLI gibt es diese Sperre nicht.
- Liest das Deck gerade vor, zählt nur ein Wort, das es beendet, etwa „stopp“ oder „reicht“. Über Lautsprecher hört das Mikrofon die Stimme mit; mit Kopfhörer klappt das Unterbrechen besser.
- Unter **Sprache und Fernbedienung** kannst du einstellen, dass jeder Satz sofort abgeschickt wird.

## Eine Session anheften

Gesprochenes geht an die Session im Fokus. Soll eine Session das Ziel bleiben, während du andere Reiter oder Projekte ansiehst, hefte sie an: Klick auf das Ziel neben dem Mikrofon, „Session anheften“ sagen oder der Eintrag in der Befehlspalette. Derselbe Weg löst sie wieder. Die angeheftete Session trägt ein Zeichen im Reiter; endet sie, gilt wieder der Fokus. Auch das Senden mit der Fernbedienung geht an sie.

Ein Textfeld in einem Dialog geht immer vor. Andere Textfelder bekommen das Gesprochene, wenn der Cursor darin steht und keine Session angeheftet ist.

## Sprachbefehle

Kurzbefehle gelten beim Diktat und beim Zuhören, wenn du sie allein sprichst. Mitten im Satz bleiben sie Text.

| Sagen | Wirkung |
|---|---|
| „senden“, „abschicken“ | Eingabe abschicken |
| „löschen“, „alles weg“ | Eingabe leeren |
| „neue Zeile“ | Zeilenumbruch, ohne abzuschicken |
| „kopieren“, „einfügen“ | Auswahl kopieren, Zwischenablage einfügen |
| „hoch“, „runter“, „ganz hoch“, „ganz runter“ | blättern |
| „nächste Session“, „vorige Session“, „nächster Reiter“, „voriger Reiter“ | wechseln |
| „Session anheften“, „Session lösen“ | Ziel festhalten oder freigeben |
| „Mikrofon aus“ | Zuhören beenden |

Mit „Deck, …“ am Anfang gehen alle diese Befehle ebenfalls, dazu „Deck, Session …“ und „Deck, Projekt …“ mit einem Namen und „Deck, Eingang öffnen“. Wer nur diese Form will, schaltet die Kurzbefehle unter **Sprache und Fernbedienung** aus. Die englischen Wörter („send“, „clear“, „new line“ …) gelten daneben.

## Vorlesen

Unter **Sprache und Fernbedienung** schaltest du das Vorlesen ein und aus; der Haken wirkt sofort, eine laufende Ansage bricht beim Ausschalten ab. Vorgelesen werden Hinweise und Fragen der Session, die du gerade vor dir hast, alles, was eine Session mit `coop melden` meldet, und was sie mit `coop sagen` sagt (siehe unten).

- Ohne weitere Angabe spricht die Stimme des Systems (`say` unter macOS, `espeak-ng` unter Linux).
- Für eine Piper-Stimme trägst du den Pfad einer `.onnx`-Datei ein. Liegt neben dem Modell eine Aussprachetabelle, wird sie benutzt.
- Die Stimme spielt das Deck selbst ab. So zieht das Mikrofon beim Zuhören sie ab, und ein normal gesprochenes „Stopp“ beendet die Ansage.
- Die Lautstärke stellst du mit dem Regler ein. **Probe hören** spielt einen Satz zur Probe.

## Sessions sprechen

Mit Zuhören und Vorlesen arbeitest du auch ohne Blick auf den Bildschirm: Du sprichst ins Deck, und die Session antwortet mit der Stimme. Das Deck liest dafür nicht den Bildschirm vor. Die Session sagt selbst, was wichtig ist, mit `coop sagen "<text>"`, in kurzen Sätzen und ohne Code, Pfade oder Kennungen. Der geschriebene Text im Terminal bleibt vollständig.

- Unter **Sessions sprechen mit coop sagen** wählst du, wie viel gesprochen wird: **knapp: Ergebnisse und direkte Antworten** (Vorgabe), **alles Relevante, mit Sprechregeln** oder **gar nicht**. Mit „alles Relevante“ spricht die Session in Fließtext statt Listen, höchstens vier, fünf Sätze am Stück, sagt vor längeren Schritten an, was sie tut, und fragt bei langen Listen, ob du sie hören oder lieber ansehen willst.
- Gesprochen wird nur, wenn das Vorlesen an ist, und nur von der Session, an die Sprache gerade geht: der angehefteten, sonst der vorn. Die anderen bleiben still und arbeiten weiter.
- Mehrere Ansagen hintereinander warten aufeinander, statt sich zu unterbrechen. „stopp“ beim Zuhören oder das Ausschalten des Vorlesens beendet auch die wartenden.
- Die Regel steht im Briefing einer Session. Wer Vorlesen oder die Stufe ändert, startet die Session neu, damit sie es weiß.

## Fernbedienung

Eine Bluetooth-Fernbedienung kann Diktat, Zuhören, Senden, Anheften und das Blättern durch Sessions und Reiter auslösen. Dafür trägst du unter **Sprache und Fernbedienung** ein Programm ein, das die Tasten meldet, und belegst die Tasten.
