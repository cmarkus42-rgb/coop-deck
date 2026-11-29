/**
 * Designsysteme (R-36, AT-08). Ein System ist ein eigener Ordner mit `tokens.json`, dazu
 * `README.md` und Bausteinen unter `components/<Name>/` (je `README.md` und `preview.html`).
 * Die Systeme liegen in Sammelordnern, die der Mensch in den Einstellungen nennt; ein Projekt
 * bekommt eines über ein Artefakt vom Typ `designsystem`, das es beim Namen nennt.
 *
 * Was ein Projekt schreibt, ist fremd (V10): Es nennt nur eine Kennung, nie einen Pfad. Die
 * Kennung wird gegen die Sammelordner aufgelöst; alles andere kommt aus dem Ordner des Systems.
 */
import fs from 'fs'
import os from 'os'
import path from 'path'
import { readJson, innerhalb } from './basis'
import { t } from '../texte'

export interface Baustein {
  name: string
  readme: boolean
  vorschau: boolean
  /** Aus dem Kopf der Vorschau oder des README (`<!-- @dsCard group="…" height=200 -->`), sonst leer. */
  gruppe: string
  hoehe: number
}

export interface Designsystem {
  id: string
  name: string
  version: string
  pfad: string
  bausteine: Baustein[]
  /** Was es neben den Tokens gibt, relativ zum Ordner: nur, was wirklich vorhanden ist. */
  dateien: { readme: boolean; css: boolean; bundle: boolean; fonts: boolean; icons: boolean; logos: boolean }
}

/** Kennung aus dem Ordnernamen: klein, ohne Sonderzeichen. Sie ist das Einzige, was ein Projekt nennt. */
export function kennung(name: string): string {
  return name.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

export const kennungOk = (s: unknown): s is string => typeof s === 'string' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(s)

const einzeilig = (s: unknown, n: number) => String(s ?? '').replace(/[\s`]+/g, ' ').trim().slice(0, n)

export function ordnerAufloesen(o: string): string {
  return path.resolve(o.trim().replace(/^~(?=\/|$)/, os.homedir()))
}

function istSystem(dir: string): boolean {
  try { return fs.statSync(path.join(dir, 'tokens.json')).isFile() } catch { return false }
}

function bausteine(dir: string): Baustein[] {
  const comp = path.join(dir, 'components')
  let namen: fs.Dirent[] = []
  try { namen = fs.readdirSync(comp, { withFileTypes: true }) } catch { return [] }
  return namen
    .filter((e) => e.isDirectory() && /^[A-Za-z0-9][\w-]{0,63}$/.test(e.name))
    .map((e) => {
      const d = path.join(comp, e.name)
      const vorschau = fs.existsSync(path.join(d, 'preview.html'))
      let gruppe = ''
      let hoehe = 0
      // Die Gruppe steht im Kopf der Vorschau, bei einem Baustein ohne Vorschau im Kopf des README.
      const kopfDatei = vorschau ? 'preview.html' : fs.existsSync(path.join(d, 'README.md')) ? 'README.md' : ''
      if (kopfDatei) {
        const kopf = fs.readFileSync(path.join(d, kopfDatei), 'utf-8').slice(0, 400)
        const m = /<!--\s*@dsCard([^>]*)-->/.exec(kopf)
        if (m) {
          gruppe = einzeilig(/group="([^"]*)"/.exec(m[1])?.[1], 40)
          hoehe = Math.min(1600, Math.max(0, Number(/height=(\d+)/.exec(m[1])?.[1] ?? 0)))
        }
      }
      return { name: e.name, readme: fs.existsSync(path.join(d, 'README.md')), vorschau, gruppe, hoehe }
    })
    .filter((b) => b.readme || b.vorschau)
    .sort((a, b) => a.name.localeCompare(b.name))
}

function lesenAus(dir: string): Designsystem {
  const tokens = readJson<{ name?: unknown; version?: unknown }>(path.join(dir, 'tokens.json'), {})
  const da = (rel: string) => fs.existsSync(path.join(dir, rel))
  return {
    id: kennung(path.basename(dir)),
    name: einzeilig(tokens.name, 60) || path.basename(dir),
    version: einzeilig(tokens.version, 20),
    pfad: dir,
    bausteine: bausteine(dir),
    dateien: { readme: da('README.md'), css: da('tokens.css'), bundle: da('components/bundle.css'), fonts: da('fonts'), icons: da('assets/Icons'), logos: da('assets/Logos') },
  }
}

/**
 * Alle Systeme der Sammelordner. Ein Sammelordner kann selbst ein System sein oder Systeme als
 * Unterordner enthalten. Tragen zwei denselben Namen, gilt das zuerst gefundene.
 */
export function finden(ordner: string[]): Designsystem[] {
  const aus = new Map<string, Designsystem>()
  for (const o of ordner) {
    const wurzel = ordnerAufloesen(o)
    const kandidaten = istSystem(wurzel) ? [wurzel] : (() => {
      try { return fs.readdirSync(wurzel, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => path.join(wurzel, e.name)) } catch { return [] }
    })()
    for (const k of kandidaten.sort()) {
      if (!istSystem(k)) continue
      const s = lesenAus(k)
      if (s.id && !aus.has(s.id)) aus.set(s.id, s)
    }
  }
  return [...aus.values()].sort((a, b) => a.name.localeCompare(b.name))
}

export function holen(ordner: string[], id: unknown): Designsystem | null {
  if (!kennungOk(id)) return null
  return finden(ordner).find((s) => s.id === id) ?? null
}

/** Datei im Ordner des Systems; nichts außerhalb. */
export function datei(s: Designsystem, rel: string): string | null {
  return innerhalb(s.pfad, rel)
}

/**
 * Was eine Session über ein zugeordnetes System erfährt: wo es liegt und wo Tokens und Bausteine
 * stehen. Nur Pfade und Namen, die das Deck selbst aus dem Ordner liest, kein Text aus Dateien.
 */
export function alsText(s: Designsystem): string {
  const z: string[] = []
  const p = (rel: string) => path.join(s.pfad, rel)
  z.push(t('design.briefingKopf', { name: s.name, version: s.version ? ` ${s.version}` : '', pfad: s.pfad }))
  if (s.dateien.readme) z.push(t('design.briefingReadme', { pfad: p('README.md') }))
  z.push(t(s.dateien.css ? 'design.briefingTokensCss' : 'design.briefingTokens', { json: p('tokens.json'), css: p('tokens.css') }))
  if (s.bausteine.length) z.push(t('design.briefingBausteine', { pfad: p('components'), namen: s.bausteine.map((b) => b.name).join(', ') }))
  if (s.dateien.bundle) z.push(t('design.briefingBundle', { pfad: p('components/bundle.css') }))
  const weitere = [s.dateien.fonts ? p('fonts') : '', s.dateien.icons ? p('assets/Icons') : '', s.dateien.logos ? p('assets/Logos') : ''].filter(Boolean)
  if (weitere.length) z.push(t('design.briefingWeitere', { liste: weitere.join(', ') }))
  return z.join('\n')
}
