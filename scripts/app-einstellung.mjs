// Einstellungen des Rechners für den Bau der App (V9: nichts Maschineneigenes im Quelltext). Jede Einstellung
// kommt aus einer Umgebungsvariable oder, ohne sie, aus der ersten Zeile einer Datei `<name>.lokal` im Projekt
// (nicht im Repository; leere Zeilen und Zeilen mit `#` zählen nicht). Hier steht nur, was sich ohne Bau und
// ohne Schlüsselbund prüfen lässt; `scripts/app.mjs` ruft es auf.
import fs from 'node:fs'
import path from 'node:path'

/** Erste bedeutsame Zeile einer Datei, oder `undefined`, wenn es die Datei oder eine solche Zeile nicht gibt. */
export function ersteZeile(datei) {
  try {
    return fs.readFileSync(datei, 'utf8').split('\n').map((z) => z.trim()).find((z) => z && !z.startsWith('#'))
  } catch {
    return undefined
  }
}

/** Wert einer Einstellung: Umgebungsvariable vor Datei. */
export function einstellung(wurzel, variable, datei, env = process.env) {
  const ausUmgebung = env[variable]?.trim()
  if (ausUmgebung) return { wert: ausUmgebung, quelle: variable }
  const zeile = ersteZeile(path.join(wurzel, datei))
  if (zeile) return { wert: zeile, quelle: datei }
  return undefined
}

/** Ausgabeordner des Builds: COOP_DECK_RELEASE, sonst `release.lokal`, sonst `release/`. Absolut. */
export function ausgabeOrdner(wurzel, env = process.env) {
  return path.resolve(wurzel, einstellung(wurzel, 'COOP_DECK_RELEASE', 'release.lokal', env)?.wert ?? 'release')
}

/**
 * Feste Code-Signatur-Identität dieses Rechners (R-77): COOP_DECK_SIGNATUR, sonst `signatur.lokal`.
 * Ohne beides `undefined`: Dann signiert der Builder ad hoc wie bisher (`mac.identity: "-"` in package.json).
 */
export function signatur(wurzel, env = process.env) {
  return einstellung(wurzel, 'COOP_DECK_SIGNATUR', 'signatur.lokal', env)
}

/**
 * Sucht die Identität in der Ausgabe von `security find-identity -v -p codesigning`. Gilt der genaue Name
 * in Anführungszeichen oder der SHA-1-Fingerabdruck davor. Nur gültige Identitäten stehen in dieser Liste;
 * dieselbe Liste nimmt auch electron-builder.
 */
export function identitaetFinden(name, liste) {
  const gesucht = name.trim()
  for (const zeile of liste.split('\n')) {
    const m = /^\s*\d+\)\s+([0-9A-Fa-f]{40})\s+"(.*)"\s*$/.exec(zeile)
    if (!m) continue
    if (m[2] === gesucht || m[1].toLowerCase() === gesucht.toLowerCase()) return { hash: m[1].toUpperCase(), name: m[2] }
  }
  return undefined
}

/** Baut der Aufruf für macOS? Ohne Angabe einer Plattform baut electron-builder für die eigene. */
export function bautMac(argumente, plattform = process.platform) {
  if (argumente.some((a) => a === '--mac' || a === '-m' || a === '--macos')) return true
  if (argumente.some((a) => a === '--linux' || a === '-l' || a === '--win' || a === '-w' || a === '--windows')) return false
  return plattform === 'darwin'
}

/**
 * Argumente für electron-builder. Ohne Identität genau wie vor R-77: nur der Ausgabeordner kommt dazu.
 * Mit Identität:
 * - `mac.identity`: Name oder Fingerabdruck; electron-builder sucht ihn in den gültigen Identitäten (auch selbst
 *   ausgestellte) und signiert damit alles im Bündel: App, Helfer, Frameworks.
 * - `forceCodeSigning`: findet electron-builder sie doch nicht, bricht er ab, statt nur zu warnen und
 *   unsigniert weiterzubauen.
 * - `mac.timestamp=none`: Ein Zeitstempel braucht Apples Server im Netz und nützt nur der Notarisierung, die es
 *   mit einem selbst ausgestellten Zertifikat nicht gibt.
 * Die gehärtete Laufzeit bleibt aus (`hardenedRuntime: false` in package.json): Mit ihr prüft macOS beim Laden,
 * ob Bibliotheken dasselbe Team tragen; ein selbst ausgestelltes Zertifikat hat keins.
 */
export function builderArgumente(argumente, ausgabe, identitaet) {
  const r = [...argumente, `--config.directories.output=${ausgabe}`]
  if (identitaet) r.push(`--config.mac.identity=${identitaet}`, '--config.forceCodeSigning=true', '--config.mac.timestamp=none')
  return r
}

/** Pfade aus `security list-keychains`: je Zeile ein Pfad in Anführungszeichen. */
export function schluesselbunde(ausgabe) {
  return String(ausgabe ?? '').split('\n').map((z) => /^\s*"(.+)"\s*$/.exec(z)?.[1]).filter(Boolean)
}

/**
 * Sorgt dafür, dass der Schlüsselbund mit der Identität benutzbar ist, bevor gebaut wird. Ein gesperrter Schlüsselbund
 * ließ den Bau sonst erst beim Signieren scheitern, nach Minuten und mit einer Meldung, die den Grund nicht nennt;
 * ein Rechner, der sich selbst aktualisiert, blieb nach einem Neustart stehen.
 *
 * `lauf(argumente)` ruft `security` und liefert `{ status, stdout }`. Ergebnis:
 * - `offen`: war schon entsperrt.
 * - `entsperrt`: war gesperrt und hat ein leeres Passwort (ein eigener Schlüsselbund nur für diese Signatur).
 * - `gesperrt`: gesperrt, und das leere Passwort passt nicht. Der Anmelde-Schlüsselbund wird gar nicht erst versucht.
 * - `unbekannt`: Die Identität liegt in keinem Schlüsselbund der Suchliste; der Bau läuft weiter wie bisher.
 */
export function schluesselbundBereit(hash, lauf) {
  const liste = lauf(['list-keychains', '-d', 'user'])
  const pfade = liste.status === 0 ? schluesselbunde(liste.stdout) : []
  const pfad = pfade.find((p) => {
    const r = lauf(['find-identity', '-p', 'codesigning', p])
    return r.status === 0 && String(r.stdout).toUpperCase().includes(String(hash).toUpperCase())
  })
  if (!pfad) return { art: 'unbekannt' }
  if (lauf(['show-keychain-info', pfad]).status === 0) return { art: 'offen', pfad }
  if (/(^|\/)login\.keychain(-db)?$/.test(pfad)) return { art: 'gesperrt', pfad }
  if (lauf(['unlock-keychain', '-p', '', pfad]).status === 0 && lauf(['show-keychain-info', pfad]).status === 0) return { art: 'entsperrt', pfad }
  return { art: 'gesperrt', pfad }
}

/** Meldung, wenn der Schlüsselbund der Identität gesperrt ist und sich nicht von selbst öffnen lässt. */
export function meldungGesperrt(name, pfad) {
  return [
    `Der Schlüsselbund mit der Code-Signatur-Identität „${name}“ ist gesperrt: ${pfad}`,
    'Der Bau bricht ab, bevor er beginnt; ohne den Schlüssel ließe sich die App nicht signieren.',
    `Entsperren (fragt nach dem Passwort des Schlüsselbunds): security unlock-keychain "${pfad}"`,
    'Ein eigener Schlüsselbund nur für diese Signatur mit leerem Passwort wird vor dem Bau von selbst entsperrt.',
  ].join('\n')
}

/** Meldung, wenn die eingestellte Identität fehlt. Der Bau bricht ab: ein stiller Rückfall auf ad hoc verlöre die Freigaben. */
export function meldungFehlt(name, quelle) {
  return [
    `Die Code-Signatur-Identität „${name}“ (aus ${quelle}) ist im Schlüsselbund nicht als gültige Identität zu finden.`,
    'Der Bau bricht ab. Ein Rückfall auf ad hoc würde die App für macOS wieder zu einem neuen Programm machen, und',
    'die Freigaben (Lokales Netzwerk, Mikrofon, Mitteilungen) gingen unbemerkt verloren.',
    'Prüfen: security find-identity -v -p codesigning',
    'Fehlt sie dort, obwohl das Zertifikat im Schlüsselbund liegt: In der Schlüsselbundverwaltung das Zertifikat',
    'öffnen, „Vertrauen“ → „Codesignierung“ auf „Immer vertrauen“ stellen.',
    'Ohne feste Signatur bauen: COOP_DECK_SIGNATUR nicht setzen und signatur.lokal entfernen.',
  ].join('\n')
}

/**
 * Prüft nach dem Bau, ob die App wirklich mit der eingestellten Identität signiert ist (Ausgabe von
 * `codesign -d -v -r- <App>`, die auf stderr kommt). Gibt den Grund zurück, wenn nicht, sonst undefined.
 * Anlass: Über SSH fand der Bau die Identität im Schlüsselbund, durfte den privaten Schlüssel aber nicht benutzen;
 * electron-builder meldete „signing“ und hinterließ eine App mit Signatur „adhoc, linker-signed“, die
 * `codesign --verify` ablehnt (MacBook, 15.12.2026).
 */
export function signaturPruefen(ausgabe, hash, verifiziert) {
  if (/^Signature=adhoc$/m.test(ausgabe) || /flags=0x[0-9a-f]*\([^)]*adhoc/.test(ausgabe)) return 'die App ist nur ad hoc signiert'
  const leaf = /certificate leaf = H"([0-9a-f]{40})"/i.exec(ausgabe)?.[1]
  if (!leaf) return 'die App trägt keine Signatur mit Zertifikat'
  if (leaf.toUpperCase() !== hash.toUpperCase()) return `die App ist mit einem anderen Zertifikat signiert (${leaf.toUpperCase()})`
  if (!verifiziert) return '`codesign --verify --deep --strict` lehnt die App ab'
  return undefined
}

/** Meldung, wenn die gebaute App die Prüfung nicht besteht. */
export function meldungUnsigniert(app, grund, ablage) {
  return [
    `Die gebaute App ist nicht richtig signiert: ${grund}.`,
    `  ${app}`,
    `Sie liegt jetzt unter ${ablage}, damit sie niemand an Stelle der laufenden App tauscht.`,
    'Häufige Ursache: Bau über SSH. Dort ist der Schlüssel im Schlüsselbund zwar zu finden, aber ohne Rückfrage nicht',
    'zu benutzen. Am Rechner selbst im Terminal bauen und die Frage nach dem Schlüssel mit „Immer erlauben“ beantworten;',
    'danach geht es auch über SSH, solange der Schlüsselbund entsperrt ist.',
  ].join('\n')
}
