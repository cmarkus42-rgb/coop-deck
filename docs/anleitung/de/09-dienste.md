<!-- Erzeugt aus anleitung/de/ mit `npm run anleitung`. Dort ändern, nicht hier. -->

# Dienste

Ein Dienst ist eine lokale Anwendung eines Projekts, etwa ein Dev-Server. Das Deck startet ihn beim Öffnen des Projekts und zeigt in der Fußzeile, ob er läuft.

## Hinterlegen

1. Wähle in der Fußzeile **Dienste** und dort **Dienst hinterlegen**.
2. Nenne Namen, Adresse und den Startbefehl. Der Befehl läuft im Projektverzeichnis. Lass ihn leer, wenn der Dienst anderswo gestartet wird; das Deck prüft dann nur, ob er erreichbar ist.
3. Wenn du magst, schreibe in einem Satz, wozu der Dienst taugt, und nenne eine Adresse, unter der eine Session nachliest, wie man ihn benutzt (etwa `http://127.0.0.1:8740/hilfe`). Beides steht dann im Briefing jeder neuen Session dieses Projekts.
4. Beim ersten Start zeigt das Deck den Befehl und, wenn es eine gibt, die Zeile fürs Briefing, und fragt nach deiner Bestätigung. Danach startet es den Dienst von selbst, solange er unverändert bleibt. Ändert jemand Befehl, Name, Adresse, Zweck oder Hilfe-Adresse, fragt das Deck neu; bis dahin nennt ihn kein Briefing.

## Verwalten

**Dienste** in der Fußzeile öffnet die Liste aller Dienste des Projekts, jeden mit Zustand und Adresse:

- **läuft**: unter seiner Adresse erreichbar.
- **startet**: das Deck hat ihn gestartet, er antwortet noch nicht.
- **steht**: bestätigt, läuft aber nicht.
- **Fehler**: der Befehl endete, ohne dass ihn jemand anhielt; daneben steht, wie (etwa mit welchem Code).
- **nicht bestätigt**: der Startbefehl wartet auf deine Bestätigung.
- **startet außerhalb des Decks**: der Dienst hat keinen Startbefehl, nur eine Adresse, etwa eine eigene App, die du selbst öffnest. Das Deck startet ihn nicht und bietet kein Starten an; läuft er, öffnet ein Klick seine Adresse.
- **deaktiviert**: siehe unten.

Wählst du einen Dienst, zeigt die Liste darunter seine letzte Ausgabe, so wie sein Befehl sie geschrieben hat (ohne Farben, nur das Ende).

Ein Rechtsklick auf einen Dienst, in der Liste oder direkt in der Fußzeile, öffnet sein Menü; in der Liste tut es auch der Knopf am Ende der Zeile:

- **Starten**, **Stoppen**, **Neu starten**. Anhalten kann das Deck nur, was es selbst gestartet hat, und dann auch alles, was der Befehl seinerseits startete. Einen Dienst, den du anderswo gestartet hast, hältst du dort an.
- **Bearbeiten**: Name, Befehl, Adresse, Zweck und Hilfe-Adresse ändern. Ein geänderter Befehl braucht wie beim ersten Start deine Bestätigung; das Deck fragt beim nächsten Start oder Neustart.
- **Deaktivieren** (gilt an diesem Rechner): der Dienst bleibt hinterlegt, startet an diesem Rechner aber nicht mehr beim Öffnen des Projekts, lässt sich hier nicht starten und wird hier keinem Projekt mehr angeboten, auch nicht als gemeinsamer Dienst. Läuft er, weil das Deck ihn gestartet hat, hält es ihn an. **Aktivieren** macht das rückgängig, ohne neue Bestätigung, und startet nichts; gestartet wird er wieder beim nächsten Öffnen des Projekts oder von Hand.
- **Entfernen** (für alle Rechner): der Dienst verschwindet aus dem Projekt, mit seiner Bestätigung und seiner Ausgabe. Das Deck fragt vorher nach. Hinterlegst du ihn später wieder, fragt es neu.

Ein- und Ausschalten gilt je Rechner: Das Deck merkt es sich in seinem Zustandsordner, nicht im Projekt. So läuft etwa eine Druckschlange nur am Rechner, an dem der Drucker hängt, und bleibt am anderen aus, auch wenn beide denselben Projektordner haben. Steht in `.coop/project.json` bei einem Dienst noch `"aus": true` (von einem älteren Deck oder von Hand eingetragen), gilt das als Vorgabe an jedem Rechner, der den Dienst nicht selbst geschaltet hat; das Deck schreibt dieses Feld nicht mehr. Entfernen dagegen ändert das Projekt und gilt damit an allen Rechnern.

Bei einem Projekt auf einem [anderen Rechner](12-mehrere-rechner.md) zeigt die Liste dessen Dienste. Ansehen, Stoppen, Deaktivieren, Aktivieren und Entfernen gehen auch von hier (Deaktivieren und Aktivieren gelten dann am Rechner dort); Starten, Neustarten und Bearbeiten nur am Rechner dort, denn ein Befehl läuft dort nur mit Bestätigung dort. Ist das Deck dort älter, sagt eine Meldung, dass es das noch nicht kennt.

## Dienste und das Fenster

Gestartet hat einen Dienst der Kern des Decks, nicht das Fenster. Er läuft weiter, wenn du das Fenster schließt oder das Deck aktualisierst, etwa während ein Druck läuft. Auch ein Ende des Kerns überlebt er (`coop kern stop`, Neustart nach einem Update): Der Kern merkt sich Prozess und Startzeit jedes Dienstes in `dienst-prozesse.json` im Zustandsordner, und der nächste Kern übernimmt ihn. Stoppen und Neustarten treffen dann wie zuvor alles, was sein Befehl gestartet hat. Gehört die gemerkte Prozessnummer inzwischen einem anderen Programm, fasst das Deck es nicht an. Endet ein übernommener Dienst von selbst, zeigt die Liste ihn als Fehler, ohne Exit-Code, den kennt dann niemand mehr. Anhalten kannst du einen Dienst jederzeit in dieser Liste.

## Gemeinsame Dienste

Ein Projekt kann einen Dienst allen Projekten anbieten, zum Beispiel ein Werkzeug, das Maße aus einem Foto liest. Dazu setzt du beim Hinterlegen den Haken; der Satz zum Zweck steht dann im Briefing aller Projekte statt nur des eigenen.

- Ein gemeinsamer Dienst braucht deine Bestätigung. Solange sie fehlt, steht er im [Eingang](05-eingang.md).
- Danach nennt das Briefing jeder neuen Session den Dienst, in jedem Projekt, mit Zweck und Adresse.
- Die Bestätigung gilt für genau die gezeigte Fassung. Ändern sich Name, Adresse, Zweck oder Befehl, fragt das Deck neu.

Eine Session sieht die Dienste mit `coop dienst liste` und startet einen mit `coop dienst starte <name>`. Einen deaktivierten startet sie nicht; die Liste nennt ihn als deaktiviert.
