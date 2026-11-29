/**
 * Inhaltsverzeichnisse der Projektordner (PS-20). Eine Session liest das Verzeichnis, bevor sie sucht, damit
 * der Kontext nicht ausufert. Die Grundlage ist mechanisch: Baum, Überschriften der Markdown-Dateien, Größe,
 * Datum. Das kostet nichts und stimmt. Was ein Modell ergänzt, kommt später dazu und wird gekennzeichnet.
 *
 * Die Verzeichnisse liegen unter den Daten des Decks, je Ordner eins: ein Ordner kann zu mehreren Projekten
 * gehören, und in fremde Ordner schreibt das Deck nichts (V2, V4).
 */
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'
import { execFile } from 'child_process'
import { HOME, ensureDir, readJson, writeFileAtomic, writeJson, enhancedPath } from './basis'
import { t, gebiet } from '../texte'

export const INHALT = path.join(HOME, 'inhalt')

/** Obergrenze eines Verzeichnisses in Zeichen; rund 4000 Tokens. */
export const BUDGET = 16000
const MAX_DATEIEN = 50000
const MAX_EINTRAEGE_AUFKLAPPEN = 150
const MD = /\.(md|markdown|mdx)$/i
/** Ohne git: was nie in ein Verzeichnis gehört. */
const AUSLASSEN = /^(node_modules|\.git|dist|out|build|release|target|__pycache__|\.venv|venv|\.next|\.cache|\.DS_Store|Thumbs\.db)$/
/** Auch mit git: Dateien, deren Name schon zu viel sagen kann, und die Bildablage des Decks. */
const NIE = /(^|\/)(\.env(\..*)?|id_[a-z0-9]+|.*\.(pem|key|p12))$|^\.coop\/(ansichten|laeufe)\//i

export interface Lauf {
  ordner: string
  datei: string
  dateien: number
  zeichen: number
  ms: number
  quelle: 'git' | 'baum'
  gekuerzt: boolean
  /** Einträge mit Satz des Modells. */
  saetze: number
}

interface Datei { rel: string; groesse: number; zeit: number }
interface Knoten { name: string; rel: string; ordner: Map<string, Knoten>; dateien: Datei[]; anzahl: number; groesse: number; zeit: number; endungen: Map<string, number> }
/** Satz des Hilfsmodells zu einem Eintrag; `sig` ist Größe und Zeit einer Datei oder Anzahl und Zeit eines Ordners. */
interface Satz { sig: string; satz: string; modell: string; stand: string }
interface Zwischen {
  format: 1
  ueberschriften: Record<string, { groesse: number; zeit: number; h: string[] }>
  /** Schlüssel: Pfad der Datei, Ordner mit `/` am Ende. */
  saetze?: Record<string, Satz>
  /** Was im letzten Verzeichnis einzeln stand: die Kandidaten für Sätze. */
  sichtbar?: { rel: string; sig: string }[]
}

export function verzeichnisPfad(ordner: string): string {
  const h = crypto.createHash('sha1').update(path.resolve(ordner)).digest('hex').slice(0, 12)
  return path.join(INHALT, `${h}-${path.basename(ordner).replace(/[^\w.-]+/g, '_').slice(0, 40)}.md`)
}

const zwischenPfad = (ordner: string) => verzeichnisPfad(ordner).replace(/\.md$/, '.zwischen.json')

/** Stand eines vorhandenen Verzeichnisses: Zeitpunkt der Datei, oder 0. */
export function verzeichnisStand(ordner: string): number {
  try { return fs.statSync(verzeichnisPfad(ordner)).mtimeMs } catch { return 0 }
}

function gitDateien(ordner: string): Promise<string[] | null> {
  if (!fs.existsSync(path.join(ordner, '.git'))) return Promise.resolve(null)
  return new Promise((ok) => {
    // Die Konfiguration eines fremden Repositorys darf hier nichts ausführen: `core.fsmonitor` startet sonst einen Befehl.
    execFile('git', ['-c', 'core.fsmonitor=false', '-c', 'core.untrackedCache=false', '-C', ordner, 'ls-files', '-z', '-co', '--exclude-standard'], { env: { ...process.env, PATH: enhancedPath() }, timeout: 15000, maxBuffer: 64 * 1024 * 1024 }, (fehler, aus) => {
      if (fehler) return ok(null)
      ok(aus.split('\0').filter(Boolean))
    })
  })
}

function baumDateien(ordner: string): string[] {
  const aus: string[] = []
  const gehe = (rel: string) => {
    if (aus.length >= MAX_DATEIEN) return
    let eintraege: fs.Dirent[] = []
    try { eintraege = fs.readdirSync(path.join(ordner, rel), { withFileTypes: true }) } catch { return }
    for (const e of eintraege) {
      if (AUSLASSEN.test(e.name)) continue
      // Versteckte Ordner bleiben draußen, bis auf den des Decks.
      if (e.name.startsWith('.') && e.isDirectory() && !(rel === '' && e.name === '.coop')) continue
      const r = rel ? `${rel}/${e.name}` : e.name
      if (e.isDirectory()) gehe(r)
      else if (e.isFile()) aus.push(r)
      if (aus.length >= MAX_DATEIEN) return
    }
  }
  gehe('')
  return aus
}

/** Überschriften der Stufen 1 und 2 außerhalb von Codeblöcken, gekürzt. */
function ueberschriften(datei: string): string[] {
  let text = ''
  try {
    const fd = fs.openSync(datei, 'r')
    const puffer = Buffer.alloc(256 * 1024)
    const n = fs.readSync(fd, puffer, 0, puffer.length, 0)
    fs.closeSync(fd)
    text = puffer.subarray(0, n).toString('utf-8')
  } catch { return [] }
  const h: string[] = []
  let imCode = false
  for (const zeile of text.split('\n')) {
    if (/^\s*(```|~~~)/.test(zeile)) { imCode = !imCode; continue }
    if (imCode) continue
    const m = /^(#{1,2})\s+(.+?)\s*#*\s*$/.exec(zeile)
    if (!m) continue
    const s = m[2].replace(/[`*_]/g, '').replace(/\s+/g, ' ').trim()
    if (s) h.push(`${m[1].length === 1 ? '' : '› '}${s.length > 60 ? `${s.slice(0, 59)}…` : s}`)
    if (h.length >= 10) break
  }
  return h
}

const komma = (x: number) => x.toFixed(1).replace('.', gebiet().startsWith('de') ? ',' : '.')
const kb = (b: number) => (b < 1024 ? `${b} B` : b < 1024 ** 2 ? `${Math.round(b / 1024)} kB` : b < 1024 ** 3 ? `${komma(b / 1024 ** 2)} MB` : `${komma(b / 1024 ** 3)} GB`)
const tag = (ms: number) => new Date(ms).toISOString().slice(0, 10)

function neuerKnoten(name: string, rel: string): Knoten {
  return { name, rel, ordner: new Map(), dateien: [], anzahl: 0, groesse: 0, zeit: 0, endungen: new Map() }
}

/**
 * Erzeugt das Verzeichnis eines Ordners und legt es unter den Daten des Decks ab. Überschriften werden je
 * Datei nach Größe und Zeit zwischengespeichert: nach einer Änderung wird nur gelesen, was sich geändert hat.
 */
export async function erzeugen(ordner: string, gesamt = BUDGET): Promise<Lauf> {
  // Kopf und Hinweise brauchen rund 900 Zeichen.
  const budget = gesamt - 900
  const start = Date.now()
  ensureDir(INHALT)
  const abs = path.resolve(ordner)
  const vonGit = await gitDateien(abs)
  const liste = (vonGit ?? baumDateien(abs)).filter((r) => !NIE.test(r)).slice(0, MAX_DATEIEN)
  const alt = readJson<Zwischen>(zwischenPfad(abs), { format: 1, ueberschriften: {} })
  const neu: Zwischen = { format: 1, ueberschriften: {}, saetze: {}, sichtbar: [] }
  const sigDatei = (d: Datei) => `${d.groesse}:${Math.round(d.zeit)}`
  const sigOrdner = (k: Knoten) => `${k.anzahl}:${Math.round(k.zeit)}`
  /** Der Satz zum Eintrag, wenn er zu dessen Stand passt; er bleibt für das nächste Verzeichnis erhalten. */
  const satzZu = (schluessel: string, sig: string): Satz | undefined => {
    const x = alt.saetze?.[schluessel]
    if (!x || x.sig !== sig) return undefined
    neu.saetze![schluessel] = x
    return x
  }
  const satzText = (x: Satz | undefined) => (x ? ` · »${x.satz}«` : '')

  const wurzel = neuerKnoten(path.basename(abs), '')
  for (const rel of liste) {
    let st: fs.Stats
    try { st = fs.statSync(path.join(abs, rel)) } catch { continue }
    if (!st.isFile()) continue
    const d: Datei = { rel, groesse: st.size, zeit: st.mtimeMs }
    const teile = rel.split('/')
    let k = wurzel
    const kette = [wurzel]
    for (let i = 0; i < teile.length - 1; i++) {
      let n = k.ordner.get(teile[i])
      if (!n) { n = neuerKnoten(teile[i], teile.slice(0, i + 1).join('/')); k.ordner.set(teile[i], n) }
      k = n
      kette.push(k)
    }
    k.dateien.push(d)
    const endung = path.extname(rel).toLowerCase() || t('inhalt.ohneEndung')
    for (const x of kette) {
      x.anzahl++
      x.groesse += d.groesse
      x.zeit = Math.max(x.zeit, d.zeit)
      x.endungen.set(endung, (x.endungen.get(endung) ?? 0) + 1)
    }
    if (MD.test(rel)) {
      const vorher = alt.ueberschriften[rel]
      neu.ueberschriften[rel] = vorher && vorher.groesse === d.groesse && vorher.zeit === d.zeit ? vorher : { groesse: d.groesse, zeit: d.zeit, h: ueberschriften(path.join(abs, rel)) }
    }
  }

  // Zeilen: ein Ordner zugeklappt ist eine Zeile mit Zahlen; aufgeklappt kommen seine Einträge darunter.
  const zugeklappt = (k: Knoten, tiefe: number) => {
    const endungen = [...k.endungen].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([e, n]) => `${n} ${e}`).join(', ')
    return `${'  '.repeat(tiefe)}- \`${k.name}/\` — ${t('inhalt.ordnerZeile', { n: k.anzahl, groesse: kb(k.groesse), zeit: tag(k.zeit), endungen })}${satzText(satzZu(`${k.rel}/`, sigOrdner(k)))}`
  }
  const dateiZeile = (d: Datei, tiefe: number) => {
    const h = neu.ueberschriften[d.rel]?.h ?? []
    return `${'  '.repeat(tiefe)}- \`${path.basename(d.rel)}\` ${kb(d.groesse)} · ${tag(d.zeit)}${h.length ? ` — ${h.join(' ')}` : ''}${satzText(satzZu(d.rel, sigDatei(d)))}`
  }
  const sortiert = (k: Knoten) => ({
    ordner: [...k.ordner.values()].sort((a, b) => a.name.localeCompare(b.name, gebiet())),
    dateien: [...k.dateien].sort((a, b) => a.rel.localeCompare(b.rel, gebiet())),
  })
  const kinderZeilen = (k: Knoten, tiefe: number) => {
    const s = sortiert(k)
    return [...s.ordner.map((o) => zugeklappt(o, tiefe)), ...s.dateien.map((d) => dateiZeile(d, tiefe))]
  }
  /** Halb aufgeklappt: die Unterordner einzeln, die Dateien des Ordners selbst in einer Zeile. */
  const dateienZusammen = (k: Knoten, tiefe: number) => {
    const n = new Map<string, number>()
    let groesse = 0
    for (const d of k.dateien) { const e = path.extname(d.rel).toLowerCase() || t('inhalt.ohneEndung'); n.set(e, (n.get(e) ?? 0) + 1); groesse += d.groesse }
    const endungen = [...n].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([e, x]) => `${x} ${e}`).join(', ')
    return `${'  '.repeat(tiefe)}- ${t('inhalt.dateienZusammen', { n: k.dateien.length, groesse: kb(groesse), endungen })}`
  }
  const halbZeilen = (k: Knoten, tiefe: number) => [...sortiert(k).ordner.map((o) => zugeklappt(o, tiefe)), ...(k.dateien.length ? [dateienZusammen(k, tiefe)] : [])]

  // Aufklappen der Breite nach, solange das Budget reicht: oben steht die Struktur, die Tiefe kommt zuletzt.
  // Ein Ordner ist zu, halb offen (Unterordner einzeln, Dateien in einer Zeile) oder ganz offen.
  const offen = new Map<Knoten, 'halb' | 'ganz'>()
  let gekuerzt = false
  const passt = (zeilen: string[]) => zeilen.join('\n').length + 1
  let verbraucht = 0
  {
    const ganz = passt(kinderZeilen(wurzel, 0))
    if (wurzel.ordner.size + wurzel.dateien.length <= MAX_EINTRAEGE_AUFKLAPPEN * 4 && ganz <= budget) { offen.set(wurzel, 'ganz'); verbraucht = ganz }
    else { offen.set(wurzel, 'halb'); verbraucht = passt(halbZeilen(wurzel, 0)); gekuerzt = true }
  }
  // Erst die Struktur: der Breite nach jeden Ordner mit Unterordnern halb öffnen, einen ohne ganz, solange es passt.
  // Dann in derselben Reihenfolge halb offene ganz öffnen, wo die Dateien noch hineinpassen.
  const reihe: { k: Knoten; tiefe: number }[] = sortiert(wurzel).ordner.map((k) => ({ k, tiefe: 1 }))
  const besucht: { k: Knoten; tiefe: number }[] = []
  while (reihe.length) {
    const { k, tiefe } = reihe.shift()!
    const zu = zugeklappt(k, tiefe - 1).length + 1
    const kopfzeile = `${'  '.repeat(tiefe - 1)}- \`${k.name}/\``.length + 1
    const art = k.ordner.size ? 'halb' : 'ganz'
    const n = art === 'halb' ? k.ordner.size : k.dateien.length
    const kosten = passt(art === 'halb' ? halbZeilen(k, tiefe) : kinderZeilen(k, tiefe))
    if (n > MAX_EINTRAEGE_AUFKLAPPEN || verbraucht - zu + kopfzeile + kosten > budget) { gekuerzt = true; continue }
    offen.set(k, art)
    verbraucht += kopfzeile + kosten - zu
    besucht.push({ k, tiefe })
    for (const o of sortiert(k).ordner) reihe.push({ k: o, tiefe: tiefe + 1 })
  }
  for (const { k, tiefe } of besucht) {
    if (offen.get(k) !== 'halb' || !k.dateien.length) continue
    const mehr = passt(sortiert(k).dateien.map((d) => dateiZeile(d, tiefe))) - (dateienZusammen(k, tiefe).length + 1)
    if (k.dateien.length > MAX_EINTRAEGE_AUFKLAPPEN || verbraucht + mehr > budget) { gekuerzt = true; continue }
    offen.set(k, 'ganz')
    verbraucht += mehr
  }
  const zeilen: string[] = []
  const schreibe = (k: Knoten, tiefe: number) => {
    const s = sortiert(k)
    for (const o of s.ordner) {
      if (offen.has(o)) { zeilen.push(`${'  '.repeat(tiefe)}- \`${o.name}/\``); schreibe(o, tiefe + 1) }
      else { zeilen.push(zugeklappt(o, tiefe)); neu.sichtbar!.push({ rel: `${o.rel}/`, sig: sigOrdner(o) }) }
    }
    if (offen.get(k) === 'ganz') for (const d of s.dateien) { zeilen.push(dateiZeile(d, tiefe)); neu.sichtbar!.push({ rel: d.rel, sig: sigDatei(d) }) }
    else if (s.dateien.length) zeilen.push(dateienZusammen(k, tiefe))
  }
  schreibe(wurzel, 0)

  const kopf = [
    `# ${t('inhalt.titel', { name: path.basename(abs) })}`,
    '',
    t('inhalt.kopf', { pfad: abs, stand: new Date().toLocaleString(gebiet(), { dateStyle: 'short', timeStyle: 'short' }), n: wurzel.anzahl, groesse: kb(wurzel.groesse) }),
    t(vonGit ? 'inhalt.quelleGit' : 'inhalt.quelleBaum'),
    t('inhalt.lesart'),
    ...(gekuerzt ? [t('inhalt.gekuerzt')] : []),
    ...(liste.length >= MAX_DATEIEN ? [t('inhalt.zuViele', { n: MAX_DATEIEN })] : []),
    ...(Object.keys(neu.saetze!).length ? [t('inhalt.saetze', { modelle: [...new Set(Object.values(neu.saetze!).map((x) => x.modell))].join(', ') })] : []),
    '',
  ]
  const text = `${[...kopf, ...zeilen].join('\n')}\n`
  const datei = verzeichnisPfad(abs)
  writeFileAtomic(datei, text)
  writeJson(zwischenPfad(abs), neu)
  return { ordner: abs, datei, dateien: wurzel.anzahl, zeichen: text.length, ms: Date.now() - start, quelle: vonGit ? 'git' : 'baum', gekuerzt, saetze: Object.keys(neu.saetze!).length }
}

const TEXT = /\.(md|markdown|mdx|txt|rst|adoc|json|ya?ml|toml|ini|cfg|conf|csv|tsv|html?|css|scss|js|mjs|cjs|jsx|ts|tsx|py|rb|go|rs|java|kt|kts|swift|c|h|cc|cpp|hpp|cs|php|sh|zsh|bash|sql|xml|svg|scad|gcode|lua|r|ex|exs|vue|svelte|dockerfile|makefile)$/i

/** Dateien, die das Modell nie liest, auch wenn ihr Name im Verzeichnis stehen darf: Zugangsdaten jeder Art. */
const HELFER_NIE = /(^|\/)([^/]*(secret|credential|passw|token|private|apikey|api[-_]key|service[-_]?account)[^/]*|\.npmrc|\.pypirc|\.netrc|\.git-credentials|\.htpasswd|\.pgpass|[^/]*\.(tfvars|tfstate|kdbx|keystore|jks|asc|gpg|crt|cer|der|pfx|ovpn)|id_[^/]*|[^/]*\.env[^/]*|config\.json|auth\.json|settings\.local\.json)$/i

/**
 * Schwärzt, was nach Zugangsdaten aussieht: Schlüsselblöcke, bekannte Token-Formen, Zuweisungen an Namen wie
 * `password` oder `token`, lange Zeichenfolgen ohne Leerraum. Lieber zu viel als zu wenig.
 */
export function schwaerzen(text: string): string {
  return text
    .replace(/-----BEGIN [^-]+-----[\s\S]*?(-----END [^-]+-----|$)/g, '[…]')
    .replace(/\b(sk|pk|rk)-[A-Za-z0-9_-]{12,}/g, '[…]')
    .replace(/\b(ghp|gho|ghs|ghu|github_pat|glpat|xox[abpr]|AKIA|ASIA|AIza)[A-Za-z0-9_-]{8,}/g, '[…]')
    .replace(/\b\d{6,}:[A-Za-z0-9_-]{20,}/g, '[…]')
    .replace(/((pass(word|wort)?|pwd|secret|token|api[_-]?key|auth|credential|bearer)[^\n:=]{0,20}[:=]\s*)("[^"\n]*"|'[^'\n]*'|\S+)/gi, '$1[…]')
    .replace(/[A-Za-z0-9+/=_-]{32,}/g, '[…]')
}

/** Was das Modell zu einem Eintrag liest: der Anfang einer Textdatei, bei einem Ordner seine Einträge. */
function auszug(abs: string, rel: string): string | null {
  const ziel = path.join(abs, rel)
  if (rel.endsWith('/')) {
    let namen: fs.Dirent[] = []
    try { namen = fs.readdirSync(ziel, { withFileTypes: true }) } catch { return null }
    const liste = namen.filter((e) => !AUSLASSEN.test(e.name) && !NIE.test(`${rel}${e.name}`) && !HELFER_NIE.test(`${rel}${e.name}`)).slice(0, 60).map((e) => (e.isDirectory() ? `${e.name}/` : e.name))
    return liste.length ? liste.join('\n') : null
  }
  if (HELFER_NIE.test(rel)) return null
  if (!TEXT.test(rel) && !/^(Dockerfile|Makefile|README|LICENSE)$/i.test(path.basename(rel))) return null
  try {
    const fd = fs.openSync(ziel, 'r')
    const b = Buffer.alloc(3000)
    const n = fs.readSync(fd, b, 0, b.length, 0)
    fs.closeSync(fd)
    if (b.subarray(0, n).includes(0)) return null
    return schwaerzen(b.subarray(0, n).toString('utf-8'))
  } catch { return null }
}

/**
 * Holt Sätze für sichtbare Einträge ohne passenden Satz, höchstens `max` je Lauf und der Reihe nach (ein
 * langsames lokales Modell wird nicht mit vielen Anfragen zugleich belegt). Danach wird das Verzeichnis neu
 * geschrieben. Gibt die Zahl der neuen Sätze zurück.
 */
export async function ergaenzen(ordner: string, satz: (e: { rel: string; art: 'datei' | 'ordner'; inhalt: string }) => Promise<string | null>, modell: string, max: number): Promise<number> {
  const abs = path.resolve(ordner)
  const z = readJson<Zwischen>(zwischenPfad(abs), { format: 1, ueberschriften: {} })
  const offen = (z.sichtbar ?? []).filter((x) => z.saetze?.[x.rel]?.sig !== x.sig)
  let neu = 0
  for (const x of offen) {
    if (neu >= max) break
    const inhalt = auszug(abs, x.rel)
    if (!inhalt) continue
    const s = await satz({ rel: x.rel, art: x.rel.endsWith('/') ? 'ordner' : 'datei', inhalt })
    if (!s) continue
    // Zwischendurch frisch lesen: ein paralleler mechanischer Lauf darf nichts verlieren.
    const jetzt = readJson<Zwischen>(zwischenPfad(abs), { format: 1, ueberschriften: {} })
    jetzt.saetze = { ...(jetzt.saetze ?? {}), [x.rel]: { sig: x.sig, satz: s, modell, stand: new Date().toISOString() } }
    writeJson(zwischenPfad(abs), jetzt)
    neu++
  }
  return neu
}
