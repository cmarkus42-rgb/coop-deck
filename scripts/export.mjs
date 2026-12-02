#!/usr/bin/env node
/**
 * Frischer Export für die Veröffentlichung (R-23): der Quelltext ohne Verlauf und ohne
 * Arbeitsunterlagen. Legt nur einen Ordner an; ein Repository daraus zu machen und es
 * irgendwohin zu schieben, bleibt ein eigener Schritt von Hand.
 *
 *   node scripts/export.mjs <zielordner> [--design <ordner eines designsystems>]
 *
 * Designsysteme liegen nicht im Repository, sondern in eigenen Ordnern (R-36). Mit `--design`
 * nimmt der Export eines als Beispiel nach `beispiele/designsysteme/<Ordnername>/` mit; veröffentlicht
 * wird nur das eine Beispielsystem (Entscheidung vom 24.11.2026). Steht ein gesperrtes Wort dort als
 * Markenname, nennt die Sperrliste es in einer Zeile mit `!` davor: In den Dateien des Beispiels gilt
 * es dann nicht, überall sonst weiter; dasselbe gilt für die Kopie seiner Tokens unter `typen/_lib/neoncipher/`
 * (R-37: das Deck folgt dem System). Eine Zeile mit `+` erlaubt ein zusammengesetztes Wort überall, etwa den
 * Namen des Systems. Alle anderen Wendungen gelten auch dort.
 *
 * Danach durchsucht das Skript den Export nach Persönlichem: Benutzername und
 * Heimatverzeichnis dieser Maschine, dazu jede Zeile aus `.export-sperrliste`
 * (liegt nur lokal, eine Wendung je Zeile; zwei Zeichen zählen nur als ganzes Wort). Findet es etwas, endet es mit Fehler.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const wurzel = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const designAt = args.indexOf('--design')
const design = designAt >= 0 ? path.resolve(args.splice(designAt, 2)[1] ?? '') : ''
const ziel = args[0] ? path.resolve(args[0]) : ''
if (!ziel) { console.error('Wohin? node scripts/export.mjs <zielordner> [--design <ordner>]'); process.exit(2) }
if (design && !fs.existsSync(path.join(design, 'tokens.json'))) { console.error(`${design} ist kein Designsystem (keine tokens.json).`); process.exit(2) }
if (fs.existsSync(ziel) && fs.readdirSync(ziel).length) { console.error(`${ziel} ist nicht leer. Der Export schreibt nur in einen neuen oder leeren Ordner.`); process.exit(2) }

/** Arbeitsunterlagen bleiben im lokalen Repository. */
const INTERN = [/^\.coop\//, /^Anforderungskatalog\.md$/, /^PROJEKT\.md$/, /^\.export-sperrliste$/,
  // Lokale Erweiterung (siehe src/shell/lokal-leer.ts): ausprobiert, aber noch nicht veröffentlicht.
  /^src\/lokal\//, /^test\/lokal/,
  // Inhalt dieses Projekts, nichts allgemein Nutzbares (V12): die Quellen der eigenen Website.
  /^website\//]

const dateien = execFileSync('git', ['ls-files', '-z'], { cwd: wurzel, encoding: 'utf-8' }).split('\0').filter(Boolean)
  .filter((f) => !INTERN.some((r) => r.test(f)))
for (const f of dateien) {
  const nach = path.join(ziel, f)
  fs.mkdirSync(path.dirname(nach), { recursive: true })
  fs.copyFileSync(path.join(wurzel, f), nach)
}
// Die Skripte zur Website gehen mit ihr nicht mit.
{
  const pj = path.join(ziel, 'package.json')
  const p = JSON.parse(fs.readFileSync(pj, 'utf-8'))
  for (const k of Object.keys(p.scripts ?? {})) if (k === 'website' || k.startsWith('website:')) delete p.scripts[k]
  fs.writeFileSync(pj, JSON.stringify(p, null, 2) + '\n')
}

/** Beispiel-Designsystem: jede Datei außer versteckten (.DS_Store, .coop/ mit Eingaben). */
const BEISPIEL = design ? `beispiele/designsysteme/${path.basename(design)}/` : null
if (design) {
  const alle = (dir, rel = '') => fs.readdirSync(dir, { withFileTypes: true }).filter((e) => !e.name.startsWith('.'))
    .flatMap((e) => (e.isDirectory() ? alle(path.join(dir, e.name), `${rel}${e.name}/`) : e.isFile() ? [`${rel}${e.name}`] : []))
  for (const f of alle(design)) {
    const nach = path.join(ziel, BEISPIEL, f)
    fs.mkdirSync(path.dirname(nach), { recursive: true })
    fs.copyFileSync(path.join(design, f), nach)
    dateien.push(BEISPIEL + f)
  }
}

const sperrliste = path.join(wurzel, '.export-sperrliste')
const zeilen = (fs.existsSync(sperrliste) ? fs.readFileSync(sperrliste, 'utf-8').split('\n') : []).map((w) => w.trim())
const wendungen = [os.userInfo().username, os.homedir(), os.hostname().split('.')[0], ...zeilen]
  .map((w) => w.trim()).filter((w) => w.length >= 2 && !w.startsWith('#') && !w.startsWith('!') && !w.startsWith('+'))
const marken = zeilen.filter((w) => w.startsWith('!')).map((w) => w.slice(1).trim().toLowerCase()).filter(Boolean)
const namen = zeilen.filter((w) => w.startsWith('+')).map((w) => w.slice(1).trim().toLowerCase()).filter(Boolean)
// Sehr kurze Wendungen (zwei Zeichen, etwa ein Gerätename) zählen nur als ganzes Wort, sonst träfen sie überall.
const trifft = (zeile, w) => (w.length < 3 ? new RegExp(`(^|[^a-z0-9])${w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(zeile) : zeile.includes(w.toLowerCase()))

const funde = []
for (const f of dateien) {
  const roh = fs.readFileSync(path.join(ziel, f))
  if (roh.includes(0)) continue // Bild, Schrift, Symbol
  // Urheberangaben sind gewollt: Lizenz, Herkunftsvermerk, Autor im Paket, Name des Projekts, aus dem der Parser stammt.
  if (f === 'LICENSE' || f === 'NOTICE') continue
  roh.toString('utf-8').split('\n').forEach((zeile, i) => {
    if (f === 'package.json' && /^\s*"author":/.test(zeile)) return
    let klein = zeile.toLowerCase().replace(/cipher-mux[\w-]*/g, '')
    for (const n of namen) klein = klein.split(n).join('')
    if ((BEISPIEL && f.startsWith(BEISPIEL)) || f.startsWith('typen/_lib/neoncipher/')) for (const m of marken) klein = klein.split(m).join('')
    for (const w of wendungen) if (trifft(klein, w)) funde.push(`${f}:${i + 1}: „${w}“ in: ${zeile.trim().slice(0, 120)}`)
  })
}

if (!design) console.log('Ohne Beispiel-Designsystem (--design <ordner>).')
console.log(`${dateien.length} Dateien nach ${ziel} kopiert, geprüft auf ${wendungen.length} Wendungen.`)
if (funde.length) {
  console.error(`\n${funde.length} Fundstellen mit Persönlichem. Erst bereinigen, dann veröffentlichen:\n`)
  for (const f of funde) console.error(`  ${f}`)
  process.exit(1)
}
console.log('Nichts Persönliches gefunden. Was die Sperrliste nicht kennt, findet das Skript nicht.')
