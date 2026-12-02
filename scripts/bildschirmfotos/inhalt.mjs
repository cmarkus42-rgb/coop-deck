/**
 * Das Vorführprojekt für die Bildschirmfotos: eine Wetterstation auf dem Balkon, in beiden Sprachen.
 * Erfunden und ohne Bezug zu einem echten Projekt; feste Daten, damit die Bilder sich nicht bei jedem Lauf ändern.
 */

const de = {
  projekt: 'wetterstation',
  nachbarn: ['etikettendrucker', 'fahrradcomputer', 'gewaechshaus-log', 'notizen-seite'],
  favorit: 'etikettendrucker',
  nutzer: 'Alex',
  vorlage: 'software',
  titel: { roadmap: 'Roadmap', blatt: 'Projektblatt', dokument: 'Anforderungen', fragebogen: 'Offene Fragen', review: 'Review Messschleife', uebergabe: 'Übergabe' },
  dokumentDatei: 'Anforderungen.md',
  blatt: `# wetterstation

Ein Raspberry Pi auf dem Balkon liest Temperatur, Luftfeuchte und Luftdruck und zeigt sie auf einer Seite im Heimnetz. Kein Konto, keine Cloud.

## Vorgaben

- V1 Läuft auf dem Raspberry Pi Zero 2 W, ohne Konto bei einem Anbieter.
- V2 Messwerte bleiben auf dem Gerät; nichts verlässt das Heimnetz.
- V3 Die Seite ist auf dem Handy lesbar, ohne zu zoomen.
- V4 Ein Messwert je Minute. Eine fehlgeschlagene Messung wird festgehalten, nicht still übersprungen.

## Fakten und Maße

| Was | Wert | Art | Quelle |
|---|---|---|---|
| Sensor | BME280 über I2C, Adresse 0x76 | gemessen | \`i2cdetect -y 1\` |
| Eine Messung | 12 ms | gemessen | 100 Messungen auf dem Pi gestoppt |
| Messabstand | 60 s | festgelegt | V4 |
| Wachstum der Datenbank | rund 2 MB im Monat | geschätzt | 1440 Zeilen am Tag zu je 45 Byte |
| Leistungsaufnahme | 0,6 W im Leerlauf | aus dem Datenblatt | hier nicht nachgemessen |

## Entscheidungen

- 2026-11-14: SQLite statt CSV-Dateien, weil die Seite nach Zeiträumen fragt. Verworfen: InfluxDB, zu schwer für den Zero.
- 2026-11-16: Kein Login. Die Seite ist nur im Heimnetz erreichbar.
- 2026-11-19: Zeitstempel in UTC, die Seite rechnet um.

## Offen

- Gehäuse für den Sensor: Strahlungsschutz kaufen oder drucken?
- Zweiter Sensor im Gewächshaus: eigener Pi oder Funk?

## Verlauf

- 2026-11-12: angelegt aus der Vorlage „Software“
- 2026-11-15: R-1 abgenommen, der Sensor liefert seit drei Tagen ohne Lücke
`,
  dokument: `# Anforderungen: wetterstation

Stufe 1 = erste brauchbare Fassung, Stufe 2 = Ausbau.

| ID | Anforderung | Stufe |
|---|---|---|
| A-01 | Temperatur, Luftfeuchte und Luftdruck werden jede Minute gelesen. | 1 |
| A-02 | Jeder Messwert wird mit Zeitstempel gespeichert und übersteht einen Neustart. | 1 |
| A-03 | Eine Seite zeigt die drei aktuellen Werte und die Zeit der letzten Messung. | 1 |
| A-04 | Die Seite zeigt den Verlauf der letzten 24 Stunden als Kurve. | 2 |
| A-05 | Fällt die Temperatur zehn Minuten unter 1 °C, kommt eine Meldung. | 2 |

## Die Seite

Die Seite zeigt zuerst die drei Werte, groß genug für einen Blick vom Sofa. Darunter steht, wie alt die letzte Messung ist. Ist sie älter als fünf Minuten, sagt die Seite das deutlich, statt alte Werte wie frische zu zeigen.

Der Verlauf kommt in Stufe 2 dazu: Temperatur und Luftfeuchte als zwei Linien, der Luftdruck auf einer eigenen Achse.

## Nicht-Ziele

- Keine Wettervorhersage.
- Kein Zugriff von außerhalb des Heimnetzes.
- Keine App: die Seite genügt.
`,
  roadmap: {
    format: 1, titel: 'Roadmap',
    meilensteine: [
      { id: 'M1', titel: 'Stufe 1', ziel: 'Messwerte vom Balkon stehen auf einer Seite im Heimnetz' },
      { id: 'M2', titel: 'Stufe 2', ziel: 'Verlauf, Meldungen und ein zweiter Sensor' },
    ],
    punkte: [
      { id: 'R-1', titel: 'Sensor jede Minute lesen', beschreibung: 'Temperatur, Luftfeuchte und Luftdruck vom BME280 über I2C. Eine fehlgeschlagene Messung wird mit Grund festgehalten.', meilenstein: 'M1', status: 'erledigt', abnahme: ['Drei Tage ohne Lücke in den Messwerten', 'Ein abgezogener Sensor erzeugt einen Eintrag, keinen Absturz'], abhaengig: [], dateien: ['src/sensor.py'] },
      { id: 'R-2', titel: 'Messwerte in SQLite speichern', beschreibung: 'Eine Zeile je Messung mit Zeitstempel in UTC. Die Datei liegt neben dem Dienst.', meilenstein: 'M1', status: 'pruefen', abnahme: ['Messwerte überstehen einen Neustart', 'Eine Abfrage über 24 Stunden dauert unter 50 ms'], abhaengig: ['R-1'], dateien: ['src/speicher.py'] },
      { id: 'R-3', titel: 'Aktuelle Werte als Seite', beschreibung: 'Eine Seite mit den drei aktuellen Werten und der Zeit der letzten Messung. Kein Login, nur im Heimnetz.', meilenstein: 'M1', status: 'in-arbeit', abnahme: ['Die Seite zeigt einen Messwert, der höchstens zwei Minuten alt ist', 'Sie ist auf dem Handy lesbar'], abhaengig: ['R-2'], dateien: ['src/web.py', 'static/index.html'] },
      { id: 'R-4', titel: 'Kurve der letzten 24 Stunden', beschreibung: 'Temperatur und Luftfeuchte als zwei Linien, der Luftdruck auf einer eigenen Achse.', meilenstein: 'M2', status: 'offen', abnahme: ['Die Kurve lädt auf dem Pi in unter einer Sekunde'], abhaengig: ['R-3'], dateien: [] },
      { id: 'R-5', titel: 'Frostmeldung', beschreibung: 'Eine Meldung, wenn die Temperatur zehn Minuten unter 1 °C liegt.', meilenstein: 'M2', status: 'offen', abnahme: ['Genau eine Meldung je Frostnacht'], abhaengig: ['R-2'], dateien: [] },
      { id: 'R-6', titel: 'Zweiter Sensor im Gewächshaus', beschreibung: 'Ein zweiter Messort mit eigenem Namen auf derselben Seite.', meilenstein: 'M2', status: 'offen', abnahme: [], abhaengig: ['R-3'], dateien: [] },
    ],
  },
  fragebogen: {
    format: 1, titel: 'Offene Fragen',
    einleitung: 'Drei Punkte, bevor ich die Seite für R-3 baue. Je Frage steht mein Vorschlag dabei.',
    fragen: [
      { id: 'F1', frage: 'In welcher Einheit zeigt die Seite den Luftdruck?', kontext: 'Der Sensor liefert Pascal. Für die Anzeige braucht es eine lesbare Einheit.', vorschlag: 'hPa, auf Meereshöhe umgerechnet: so stehen die Werte auch im Wetterbericht.', optionen: ['hPa auf Meereshöhe', 'hPa am Standort', 'mbar'], antwort: 'hPa auf Meereshöhe' },
      { id: 'F2', frage: 'Wie lange bleiben Messwerte gespeichert?', kontext: 'Bei einem Wert je Minute wächst die Datei um rund 2 MB im Monat.', vorschlag: 'Ein Jahr in voller Auflösung, danach Stundenmittel.', optionen: ['Alles behalten', 'Ein Jahr, danach Stundenmittel', '90 Tage'], antwort: '' },
      { id: 'F3', frage: 'Soll die Seite sich selbst neu laden?', kontext: 'Ohne Neuladen steht ein alter Wert da, bis jemand tippt.', vorschlag: 'Ja, jede Minute, und die Zeit der letzten Messung steht dabei.', optionen: ['Jede Minute', 'Nur auf Knopfdruck'], antwort: '' },
    ],
  },
  review: {
    format: 1, titel: 'Review Messschleife',
    gegenstand: 'src/sensor.py und src/speicher.py, Stand vom 20.11.2026. Nicht geprüft: das Verhalten bei voller Speicherkarte.',
    befunde: [
      { id: 'B-1', titel: 'Messschleife driftet', schwere: 'hoch', status: 'offen', fundstelle: 'src/sensor.py:41', beschreibung: 'Die Schleife schläft 60 s nach jeder Messung. Mit der Messzeit dazu verschiebt sich der Takt, nach einem Tag fehlt eine Messung.', vorschlag: 'Auf die nächste volle Minute warten statt feste 60 s.' },
      { id: 'B-2', titel: 'Zeitstempel in Ortszeit', schwere: 'mittel', status: 'behoben', fundstelle: 'src/speicher.py:17', beschreibung: 'Bei der Zeitumstellung entstehen doppelte oder fehlende Stunden in der Kurve.', vorschlag: 'UTC speichern, die Seite rechnet um.' },
      { id: 'B-3', titel: 'I2C-Fehler beendet den Dienst', schwere: 'hoch', status: 'in-arbeit', fundstelle: 'src/sensor.py:28', beschreibung: 'Ein einzelner Lesefehler wirft eine Ausnahme bis ganz nach oben. Der Dienst steht, bis jemand es merkt.', vorschlag: 'Fehler festhalten, dreimal neu versuchen, dann erst melden.' },
      { id: 'B-4', titel: 'Kein Index auf dem Zeitstempel', schwere: 'niedrig', status: 'offen', fundstelle: 'src/speicher.py:9', beschreibung: 'Die Abfrage über 24 Stunden liest die ganze Tabelle. Heute unauffällig, nach einem Jahr spürbar.', vorschlag: 'Index beim Anlegen der Tabelle.' },
    ],
  },
  uebergabe: {
    stand: 'R-2 gebaut und geprüft: Messwerte überstehen einen Neustart, die Abfrage über 24 Stunden braucht 8 ms. Für R-3 steht die Seite mit den drei Werten; am Handy noch nicht angesehen.',
    offen: ['R-3 auf dem Handy ansehen', 'Befund B-1 (Drift der Messschleife) ist noch offen'],
    naechster: 'Die Seite aus R-3 am Handy prüfen, danach B-1 beheben.',
  },
  terminal: [
    'coop roadmap liste',
    'coop zeigen roadmap --ref roadmap:R-3',
    'coop hinweis "R-2 ist bereit zur Prüfung: Messwerte überstehen einen Neustart." --ref roadmap:R-2',
    'coop frage "Bibliothek für die Kurve in R-4?" --option "A::uPlot::45 kB, schnell, schlicht." --option "B::Chart.js::Größer, mehr Diagrammarten." --warten',
  ],
  eingang: {
    frage: ['frage', 'Zeitstempel in UTC oder Ortszeit speichern?', '--text', 'Betrifft R-2. Ortszeit liest sich leichter, macht aber bei der Zeitumstellung Lücken.', '--option', 'A::UTC::Die Seite rechnet um.', '--option', 'B::Ortszeit::Einfacher zu lesen in der Datenbank.'],
    hinweis: ['hinweis', 'Drei Tage Messwerte ohne Lücke: R-1 ist aus meiner Sicht fertig.', '--artefakt', 'roadmap', '--ref', 'roadmap:R-1'],
    anfrage: ['anfordern', 'Foto vom Sensor am Balkongeländer', '--text', 'Ich möchte sehen, wie nah er an der Hauswand sitzt.', '--art', 'foto'],
  },
  marken: [['A-03', 'Hier fehlt, ab wann ein Wert als veraltet gilt.'], ['A-05', 'Zehn Minuten sind zu lang, fünf genügen.']],
}

const en = {
  projekt: 'weather-station',
  nachbarn: ['bike-computer', 'greenhouse-log', 'label-printer', 'notes-site'],
  favorit: 'label-printer',
  nutzer: 'Alex',
  vorlage: 'software',
  titel: { roadmap: 'Roadmap', blatt: 'Project sheet', dokument: 'Requirements', fragebogen: 'Open questions', review: 'Review reading loop', uebergabe: 'Handover' },
  dokumentDatei: 'Requirements.md',
  blatt: `# weather-station

A Raspberry Pi on the balcony reads temperature, humidity and pressure and shows them on a page in the home network. No account, no cloud.

## Requirements

- V1 Runs on the Raspberry Pi Zero 2 W, without an account at any vendor.
- V2 Readings stay on the device; nothing leaves the home network.
- V3 The page is readable on a phone without zooming.
- V4 One reading a minute. A failed reading is recorded, not skipped silently.

## Facts and measurements

| What | Value | Kind | Source |
|---|---|---|---|
| Sensor | BME280 over I2C, address 0x76 | measured | \`i2cdetect -y 1\` |
| One reading | 12 ms | measured | 100 readings timed on the Pi |
| Interval | 60 s | decided | V4 |
| Database growth | about 2 MB a month | estimated | 1,440 rows a day at 45 bytes each |
| Power draw | 0.6 W idle | from the data sheet | not measured here |

## Decisions

- 2026-11-14: SQLite instead of CSV files, because the page asks for time ranges. Rejected: InfluxDB, too heavy for the Zero.
- 2026-11-16: No login. The page is reachable in the home network only.
- 2026-11-19: Timestamps in UTC, the page converts.

## Open

- Housing for the sensor: buy a radiation shield or print one?
- Second sensor in the greenhouse: a Pi of its own or radio?

## History

- 2026-11-12: created from the template “Software”
- 2026-11-15: R-1 accepted, the sensor has delivered for three days without a gap
`,
  dokument: `# Requirements: weather-station

Stage 1 = first usable version, stage 2 = extension.

| ID | Requirement | Stage |
|---|---|---|
| A-01 | Temperature, humidity and pressure are read every minute. | 1 |
| A-02 | Every reading is stored with a timestamp and survives a restart. | 1 |
| A-03 | A page shows the three current values and the time of the last reading. | 1 |
| A-04 | The page shows the last 24 hours as a chart. | 2 |
| A-05 | When the temperature stays below 1 °C for ten minutes, a message is sent. | 2 |

## The page

The page shows the three values first, large enough for a glance from the sofa. Below them it says how old the last reading is. If it is older than five minutes, the page says so clearly instead of showing old values as fresh ones.

The chart follows in stage 2: temperature and humidity as two lines, pressure on its own axis.

## Out of scope

- No weather forecast.
- No access from outside the home network.
- No app: the page is enough.
`,
  roadmap: {
    format: 1, titel: 'Roadmap',
    meilensteine: [
      { id: 'M1', titel: 'Stage 1', ziel: 'Readings from the balcony sensor show up on a page in the home network' },
      { id: 'M2', titel: 'Stage 2', ziel: 'History, alerts and a second sensor' },
    ],
    punkte: [
      { id: 'R-1', titel: 'Read the sensor every minute', beschreibung: 'Temperature, humidity and pressure from the BME280 over I2C. A failed reading is recorded with its reason.', meilenstein: 'M1', status: 'erledigt', abnahme: ['Three days without a gap in the readings', 'An unplugged sensor produces an entry, not a crash'], abhaengig: [], dateien: ['src/sensor.py'] },
      { id: 'R-2', titel: 'Store readings in SQLite', beschreibung: 'One row per reading with a UTC timestamp. The file lives next to the service.', meilenstein: 'M1', status: 'pruefen', abnahme: ['Readings survive a restart', 'A query over 24 hours takes less than 50 ms'], abhaengig: ['R-1'], dateien: ['src/store.py'] },
      { id: 'R-3', titel: 'Current values as a page', beschreibung: 'A single page with the three current values and the time of the last reading. No login, home network only.', meilenstein: 'M1', status: 'in-arbeit', abnahme: ['The page shows a reading that is at most two minutes old', 'It is readable on a phone'], abhaengig: ['R-2'], dateien: ['src/web.py', 'static/index.html'] },
      { id: 'R-4', titel: 'Chart of the last 24 hours', beschreibung: 'Temperature and humidity as two lines, pressure on its own axis.', meilenstein: 'M2', status: 'offen', abnahme: ['The chart loads on the Pi in under a second'], abhaengig: ['R-3'], dateien: [] },
      { id: 'R-5', titel: 'Frost alert', beschreibung: 'A message when the temperature stays below 1 °C for ten minutes.', meilenstein: 'M2', status: 'offen', abnahme: ['Exactly one message per frosty night'], abhaengig: ['R-2'], dateien: [] },
      { id: 'R-6', titel: 'Second sensor in the greenhouse', beschreibung: 'A second place of measurement with its own name on the same page.', meilenstein: 'M2', status: 'offen', abnahme: [], abhaengig: ['R-3'], dateien: [] },
    ],
  },
  fragebogen: {
    format: 1, titel: 'Open questions',
    einleitung: 'Three points before I build the page for R-3. Each question comes with my suggestion.',
    fragen: [
      { id: 'F1', frage: 'In which unit does the page show the pressure?', kontext: 'The sensor delivers pascals. The display needs a readable unit.', vorschlag: 'hPa, reduced to sea level: that is how the weather report gives it.', optionen: ['hPa at sea level', 'hPa at the site', 'mbar'], antwort: 'hPa at sea level' },
      { id: 'F2', frage: 'How long are readings kept?', kontext: 'At one value a minute the file grows by about 2 MB a month.', vorschlag: 'One year at full resolution, hourly means after that.', optionen: ['Keep everything', 'One year, then hourly means', '90 days'], antwort: '' },
      { id: 'F3', frage: 'Should the page reload by itself?', kontext: 'Without a reload an old value stays until someone taps.', vorschlag: 'Yes, every minute, with the time of the last reading next to it.', optionen: ['Every minute', 'Only on a button'], antwort: '' },
    ],
  },
  review: {
    format: 1, titel: 'Review reading loop',
    gegenstand: 'src/sensor.py and src/store.py as of 2026-11-20. Not checked: behaviour with a full SD card.',
    befunde: [
      { id: 'B-1', titel: 'The reading loop drifts', schwere: 'hoch', status: 'offen', fundstelle: 'src/sensor.py:41', beschreibung: 'The loop sleeps 60 s after each reading. With the reading time added the beat shifts; after a day one reading is missing.', vorschlag: 'Wait for the next full minute instead of a fixed 60 s.' },
      { id: 'B-2', titel: 'Timestamps in local time', schwere: 'mittel', status: 'behoben', fundstelle: 'src/store.py:17', beschreibung: 'When the clocks change, the chart gets doubled or missing hours.', vorschlag: 'Store UTC, the page converts.' },
      { id: 'B-3', titel: 'An I2C error stops the service', schwere: 'hoch', status: 'in-arbeit', fundstelle: 'src/sensor.py:28', beschreibung: 'A single read error raises all the way to the top. The service is down until someone notices.', vorschlag: 'Record the error, retry three times, report only then.' },
      { id: 'B-4', titel: 'No index on the timestamp', schwere: 'niedrig', status: 'offen', fundstelle: 'src/store.py:9', beschreibung: 'The query over 24 hours reads the whole table. Unnoticeable today, slow after a year.', vorschlag: 'Create the index together with the table.' },
    ],
  },
  uebergabe: {
    stand: 'R-2 built and checked: readings survive a restart, the query over 24 hours takes 8 ms. For R-3 the page with the three values is there; not looked at on a phone yet.',
    offen: ['Look at R-3 on a phone', 'Finding B-1 (drift of the reading loop) is still open'],
    naechster: 'Check the page from R-3 on a phone, then fix B-1.',
  },
  terminal: [
    'coop roadmap liste',
    'coop zeigen roadmap --ref roadmap:R-3',
    'coop hinweis "R-2 is ready for review: readings survive a restart." --ref roadmap:R-2',
    'coop frage "Chart library for R-4?" --option "A::uPlot::45 kB, fast, plain." --option "B::Chart.js::Bigger, more chart types." --warten',
  ],
  eingang: {
    frage: ['frage', 'Store timestamps in UTC or local time?', '--text', 'Concerns R-2. Local time reads more easily but leaves gaps when the clocks change.', '--option', 'A::UTC::The page converts.', '--option', 'B::Local time::Easier to read in the database.'],
    hinweis: ['hinweis', 'Three days of readings without a gap: R-1 is done as far as I can tell.', '--artefakt', 'roadmap', '--ref', 'roadmap:R-1'],
    anfrage: ['anfordern', 'Photo of the sensor on the balcony railing', '--text', 'I would like to see how close it sits to the wall.', '--art', 'foto'],
  },
  marken: [['A-03', 'This does not say from when a value counts as stale.'], ['A-05', 'Ten minutes is too long, five will do.']],
}

export const INHALT = { de, en }
