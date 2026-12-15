/**
 * Kennung und Name dieses Rechners (R-60). Jeder Kern führt eine feste, zufällige Kennung und einen Namen,
 * damit ein Deck später die Sessions mehrerer Rechner auseinanderhält. Beides liegt in `rechner.json` im
 * Zustandsordner, nie in einem Projekt (V9): die Kennung gehört dem Rechner, nicht dem Ordner, der wandert.
 *
 * Der Name ist ohne Eintrag der Rechnername des Systems ohne Domänenteil und lässt sich ändern.
 */
import fs from 'fs'
import os from 'os'
import path from 'path'
import crypto from 'crypto'
import { HOME, id, readJsonStreng, writeFileAtomic } from './basis'
import { t } from '../texte'

export const RECHNER_DATEI = path.join(HOME, 'rechner.json')

/** So viele Zeichen behält ein Name höchstens. */
const NAME_MAX = 60

/** Inhalt von `rechner.json`. Ein neues Feld gehört auch in `FELDER.rechner` in `einstellungen.ts`. */
export interface RechnerDatei { format: 1; kennung: string; name?: string }
type Datei = RechnerDatei

/** Der Rechnername des Systems ohne Domänenteil (`mini.fritz.box` wird `mini`). */
function standardName(): string {
  return os.hostname().split('.')[0].replace(/[\p{Cc}]/gu, '').trim() || 'rechner'
}

/** Gekürzt, ohne Steuerzeichen, Leerraum zusammengezogen; leer, wenn nichts bleibt. */
function bereinigt(name: string): string {
  return Array.from(String(name ?? '').replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, ' ').replace(/\s+/g, ' ').trim()).slice(0, NAME_MAX).join('').trim()
}

function lesen(): Datei | null {
  const d = readJsonStreng<Partial<Datei> | null>(RECHNER_DATEI, null)
  if (d === null) return null
  if (typeof d?.kennung !== 'string' || !/^[0-9a-f]{32}$/.test(d.kennung)) throw new Error(t('daten.unlesbar', { pfad: RECHNER_DATEI, grund: 'kennung' }))
  return { format: 1, kennung: d.kennung, name: typeof d.name === 'string' ? d.name : undefined }
}

/** Legt die Datei an, ohne eine vorhandene zu überschreiben: Kern und Befehl können zugleich zum ersten Mal fragen. */
function anlegen(): Datei {
  const d: Datei = { format: 1, kennung: crypto.randomBytes(16).toString('hex') }
  const tmp = `${RECHNER_DATEI}.${process.pid}.${id(4)}.tmp`
  writeFileAtomic(tmp, JSON.stringify(d, null, 2) + '\n', 0o600)
  try {
    fs.linkSync(tmp, RECHNER_DATEI)
    return d
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
    return lesen()!
  } finally {
    try { fs.unlinkSync(tmp) } catch { /* schon weg */ }
  }
}

export function rechner(): { kennung: string; name: string } {
  const d = lesen() ?? anlegen()
  return { kennung: d.kennung, name: bereinigt(d.name ?? '') || standardName() }
}

/** Setzt den Namen; leer gilt wieder der Rechnername des Systems. */
export function rechnerBenennen(name: string): void {
  const d = lesen() ?? anlegen()
  const neu = bereinigt(name)
  writeFileAtomic(RECHNER_DATEI, JSON.stringify({ format: 1, kennung: d.kennung, ...(neu ? { name: neu } : {}) }, null, 2) + '\n', 0o600)
}
