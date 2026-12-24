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
import fs from 'node:fs'
import { ausgabeOrdner, bautMac, builderArgumente, identitaetFinden, meldungFehlt, meldungGesperrt, meldungUnsigniert, schluesselbundBereit, signatur, signaturPruefen } from './app-einstellung.mjs'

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
  // Der Schlüsselbund muss offen sein, sonst scheitert das Signieren erst am Ende des Baus und ohne klaren Grund.
  const bund = schluesselbundBereit(gefunden.hash, (a) => spawnSync('/usr/bin/security', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))
  if (bund.art === 'gesperrt') {
    console.error(meldungGesperrt(gefunden.name, bund.pfad))
    process.exit(2)
  }
  if (bund.art === 'entsperrt') console.error(`Schlüsselbund entsperrt: ${bund.pfad}`)
}

const cli = path.join(wurzel, 'node_modules', 'electron-builder', 'cli.js')
const r = spawnSync(process.execPath, [cli, ...builderArgumente(argumente, ort, identitaet)], { cwd: wurzel, stdio: 'inherit' })
// Ein abgebrochener Bau hinterlässt einen Ordner `mac-arm64`, der fertig aussieht (über SSH etwa nach gescheitertem
// codesign mitten im Bündel). Er wird beiseitegelegt, damit ihn kein Tausch für die neue App hält.
if (r.status !== 0) {
  for (const ordner of fs.existsSync(ort) ? fs.readdirSync(ort) : []) {
    if (!/^(mac|linux|win)/.test(ordner) || /\.(unsigniert|abgebrochen)$/.test(ordner)) continue
    const voll = path.join(ort, ordner)
    if (!fs.statSync(voll).isDirectory()) continue
    fs.rmSync(`${voll}.abgebrochen`, { recursive: true, force: true })
    fs.renameSync(voll, `${voll}.abgebrochen`)
    console.error(`Bau abgebrochen: ${voll} liegt jetzt unter ${voll}.abgebrochen und ist keine brauchbare App.`)
  }
  if (identitaet) console.error('Scheiterte das Signieren über SSH: Dort ist der Schlüssel zwar zu finden, aber ohne Rückfrage nicht zu benutzen. Einmal am Rechner selbst bauen und „Immer erlauben“ wählen.')
  process.exit(r.status ?? 1)
}
if (!identitaet) process.exit(0)

// Nach dem Bau prüfen, was wirklich herauskam: electron-builder meldet „signing“ auch dann, wenn codesign den Schlüssel
// nicht benutzen durfte. Eine falsch signierte App wird beiseitegelegt, damit sie kein Tausch erwischt.
let fehler = 0
for (const ordner of fs.readdirSync(ort).filter((n) => /^mac/.test(n) && !n.endsWith('.unsigniert'))) {
  const voll = path.join(ort, ordner)
  if (!fs.statSync(voll).isDirectory()) continue
  for (const app of fs.readdirSync(voll).filter((n) => n.endsWith('.app'))) {
    const pfad = path.join(voll, app)
    const d = spawnSync('/usr/bin/codesign', ['-d', '-v', '-r-', pfad], { encoding: 'utf8' })
    const v = spawnSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', pfad], { encoding: 'utf8' })
    const grund = signaturPruefen(`${d.stdout}\n${d.stderr}`, identitaet, v.status === 0)
    if (!grund) { console.error(`Signatur geprüft: ${app} (${ordner})`); continue }
    const ablage = `${voll}.unsigniert`
    fs.rmSync(ablage, { recursive: true, force: true })
    fs.renameSync(voll, ablage)
    console.error(meldungUnsigniert(pfad, grund, ablage))
    fehler++
    break
  }
}
process.exit(fehler ? 3 : 0)
