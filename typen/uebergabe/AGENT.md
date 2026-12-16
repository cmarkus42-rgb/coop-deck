Die Übergabe hält am Ende einer Session fest, wo die Arbeit steht. Die neueste steht im Briefing jeder neuen Session des Projekts. Schreibe sie mit dem Befehl, nicht von Hand:

```
coop uebergabe "<Stand: was getan und geprüft ist>" --offen "<ein offener Punkt>" --offen "…" --naechster "<der nächste Schritt>"
```

- Der Stand nennt, was belegt ist und was nicht. Was nur gebaut, aber nicht geprüft ist, steht unter „offen“.
- Der nächste Schritt ist ein Satz, mit dem eine Session ohne Vorwissen anfangen kann.
- Die Einträge liegen in `daten.json` unter `eintraege`, der neueste zuerst; ältere bleiben stehen. {{name}} klickt eine Übergabe im Artefakt als erledigt weg (Feld `erledigt` mit Zeitpunkt); ins Briefing kommt die neueste, die nicht erledigt ist. Setze `erledigt` nicht selbst.
- Übergabe an ein anderes Projekt (V16): immer mit `--an <projekt>` (Name, Kennung oder Pfad, auch eine Arbeit eines Werkzeugs), nie als lose Datei und nie in diesem Projekt. Der Eintrag entsteht im Übergabe-Artefakt des Zielprojekts mit Herkunft (Feld `aus`: Projekt, Pfad, Session) und steht dort im Eingang. Mehrdeutiger Name: der Befehl nennt die Kandidaten, nimm Kennung oder Pfad. Liegt die Heimat des Ziels auf einem anderen Rechner, lehnt der Befehl ab: dort anlegen.
- Im Artefakt startet {{name}} mit einem offenen Eintrag eine neue Session oder gibt ihn einer laufenden Session dieses Projekts; die bekommt eine Zeile mit Kennung und Datei.
- Bezug für `--ref`: `uebergabe:U-1`.
