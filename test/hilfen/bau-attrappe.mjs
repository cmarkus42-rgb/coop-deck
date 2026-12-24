#!/usr/bin/env node
/**
 * Attrappe für Bau und Signatur der Aktualisierung (R-99, `COOP_DECK_BAU`). Kein electron-builder, kein Schlüsselbund.
 *
 *   bauen             im Ordner des Quelltexts: legt in `$COOP_DECK_RELEASE/mac-arm64/Coop Deck.app` eine App an, deren
 *                     Herkunft der ausgecheckte Commit ist. Mit `BAU_ATTRAPPE_CODE=<n>` scheitert der Bau mit diesem Code.
 *   signatur <app>    gibt `fest` aus, mit `BAU_ATTRAPPE_SIGNATUR=adhoc` eben das.
 */
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const [was, app] = process.argv.slice(2)
if (was === 'signatur') {
  process.stdout.write(`${fs.existsSync(app) ? process.env.BAU_ATTRAPPE_SIGNATUR || 'fest' : 'fehlt'}\n`)
} else if (was === 'bauen') {
  const code = Number(process.env.BAU_ATTRAPPE_CODE || 0)
  console.log(`Attrappe baut ${process.env.COOP_AKT_COMMIT}`)
  if (code) { console.error('Attrappe: Bau scheitert wie verlangt'); process.exit(code) }
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  const wurzel = path.join(process.env.COOP_DECK_RELEASE, 'mac-arm64', 'Coop Deck.app', 'Contents', 'Resources', 'app')
  fs.mkdirSync(path.join(wurzel, 'dist'), { recursive: true })
  fs.writeFileSync(path.join(wurzel, 'dist', 'herkunft.json'), JSON.stringify({ format: 1, commit, sauber: true }))
  fs.writeFileSync(path.join(wurzel, 'package.json'), JSON.stringify({ version: '0.0.8' }))
} else {
  console.error('Aufruf: bau-attrappe.mjs bauen | signatur <app>')
  process.exit(2)
}
