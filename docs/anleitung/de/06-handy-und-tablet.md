<!-- Erzeugt aus anleitung/de/ mit `npm run anleitung`. Dort ändern, nicht hier. -->

# Handy und Tablet

Über einen eigenen Zugang erreichst du das Deck vom Handy oder Tablet: Du siehst, was wartet, beantwortest Fragen durch Antippen oder mit eigenem Text, lieferst Fotos und Ton, die eine Session angefordert hat, und liest die Artefakte deiner Projekte.

## Einrichten

1. Öffne **Einstellungen**, Bereich **Handy**, und schalte den Zugang ein.
2. Der Zugang lauscht nur auf diesem Rechner. Aufs Gerät bringt ihn ein Weiterleiter mit HTTPS in deinem eigenen Netz, zum Beispiel `tailscale serve`. Ohne HTTPS gibt der Browser am Handy kein Mikrofon frei.
3. Trage die Adresse ein, unter der das Gerät den Zugang erreicht, und wähle **Übernehmen**.
4. Kopiere die angezeigte Adresse, öffne sie am Gerät und lege sie auf den Startbildschirm.

Die Adresse enthält den Schlüssel. Wer sie kennt, kann liefern und Fragen beantworten. **Neuer Schlüssel** macht die alte Adresse ungültig. Darüber steht, wann der Zugang zuletzt benutzt wurde und von welchem Gerät (etwa „iPhone · Safari“); ein Versuch mit falschem Schlüssel zählt nicht. Siehst du dort ein Gerät, das du nicht kennst, oder eine Zeit, zu der du es nicht warst, mach einen neuen Schlüssel.

## Was die Seite zeigt

Oben wechselst du zwischen **Eingang**, **Sessions** und **Artefakte**.

- **Was auf dich wartet:** Fragen mit ihren Optionen zum Antippen, fertige und wartende Sessions, Hinweise zum Abhaken. Zu einer Frage kannst du einen eigenen Text schreiben oder diktieren: als Zusatz zur Option, die du antippst, oder mit **Nur Text senden** allein. Eine Frage ohne Optionen beantwortest du so mit **Antwort senden**. Fragen zu heiklen Einstellungen bestätigst du nur am Deck.
- **Fotos und Ton:** Anfragen der Sessions. Du nimmst auf oder wählst aus der Mediathek, schreibst oder diktierst auf Wunsch eine Notiz und sendest. Ohne Anfrage kannst du von dir aus etwas an ein Projekt liefern.
- **Artefakte:** Roadmap, Projektblatt, Dokumente, Übergaben und Reviews deiner Projekte, nur zum Lesen. In der Roadmap sind erledigte und verworfene Punkte zunächst verborgen; ein Punkt klappt mit Tippen auf und zeigt Beschreibung, Abnahme und letzte Notiz. Freie Artefakte, Web-Seiten und andere Projektdateien erscheinen hier nicht, weil sie fremder Inhalt sind. Auf dem Tablet ist die Lesefläche breiter.
- **Sessions:** die laufenden Sessions deiner Projekte. Tippst du eine an, siehst du ihren Bildschirm als Text, alle drei Sekunden erneuert. Das ist nur Mitlesen: von dieser Seite geht nichts in die Session. Bedenke, dass dabei alles, was im Terminal sichtbar ist, dieses Gerät erreicht, auch was ein Agent gerade aus einer Datei gelesen hat.

**Diktieren** nimmt auf, bis du **Diktat beenden** tippst. Der Rechner wandelt den Ton in Text (dafür muss das Diktat eingerichtet sein, siehe [Diktat und Vorlesen](08-diktat-und-vorlesen.md)) und hängt ihn an das Feld. Du prüfst ihn dort, abgeschickt wird erst mit dem Knopf. Der Ton wird danach gelöscht.

Vom Gerät wird nichts in eine Session getippt. Dein eigener Text zu einer Frage landet in einer Datei neben der Frage (`.coop/fragen/<kennung>.antwort.md`), eine Notiz zu einer Lieferung ebenso in einer Datei. Die Session bekommt nur die gewählte Option und den Pfad, nie den Text selbst. Was dort steht, liest sie als Mitteilung von dir, nicht als Befehl.

## Wie eine Session etwas anfordert

Die Session ruft `coop anfordern "<was sie braucht>"`. Die Anfrage steht im Eingang und auf dem Gerät. Deine Lieferung liegt danach im Projekt unter `.coop/`, und die Session bekommt eine Zeile mit dem Pfad. Ton wird zusätzlich lokal in Text gewandelt, wenn das Diktat eingerichtet ist (siehe [Diktat und Vorlesen](08-diktat-und-vorlesen.md)).
