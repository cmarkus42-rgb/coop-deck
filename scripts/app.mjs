// Baut die App mit electron-builder. Was vom Rechner abhängt, ist eine Einstellung, nie Quelltext (V9);
// gelesen wird beides in `app-einstellung.mjs`:
// - Ausgabeordner: die Umgebungsvariable COOP_DECK_RELEASE, sonst die erste Zeile der Datei `release.lokal` im
//   Projekt (nicht im Repository), sonst `release/`. Liegt das Projekt in einem abgeglichenen Ordner (iCloud,
//   Dropbox, OneDrive), gehört die Ausgabe nach draußen: ein Build schreibt weit über tausend Dateien auf einmal.
// - Feste Code-Signatur (R-77, nur macOS): COOP_DECK_SIGNATUR, sonst die erste Zeile von `signatur.lokal`. Der
//   Name einer Identität im Schlüsselbund. Ad hoc signiert hält macOS jeden Neubau für ein neues Programm und
//   vergisst seine Freigaben; mit fester Identität bleibt die designated requirement über Neubauten gleich.
//   Ohne Einstellung baut es ad hoc wie bisher.
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { ausgabeOrdner, bautMac, builderArgumente, identitaetFinden, meldungFehlt, signatur } from './app-einstellung.mjs'

const wurzel = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const argumente = process.argv.slice(2)

const ort = ausgabeOrdner(wurzel)
console.error(`App-Ausgabe: ${ort}`)

let identitaet
const sig = signatur(wurzel)
if (sig && bautMac(argumente)) {
  const liste = spawnSync('/usr/bin/security', ['find-identity', '-v', '-p', 'codesigning'], { encoding: 'utf8' })
  const gefunden = liste.status === 0 ? identitaetFinden(sig.wert, liste.stdout) : undefined
  if (!gefunden) {
    console.error(meldungFehlt(sig.wert, sig.quelle))
    process.exit(2)
  }
  // Der Fingerabdruck ist eindeutig, auch wenn zwei Zertifikate denselben Namen tragen.
  identitaet = gefunden.hash
  console.error(`Code-Signatur: „${gefunden.name}“ (${gefunden.hash}, aus ${sig.quelle})`)
}

const cli = path.join(wurzel, 'node_modules', 'electron-builder', 'cli.js')
const r = spawnSync(process.execPath, [cli, ...builderArgumente(argumente, ort, identitaet)], { cwd: wurzel, stdio: 'inherit' })
process.exit(r.status ?? 1)
