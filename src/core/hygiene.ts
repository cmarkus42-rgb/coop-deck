/**
 * Hygiene der Artefakte (R-88, V17): Artefakte sind lebendig und stapeln sich nicht. Hier wird erkannt, was fällig
 * ist; `coop aufraeumen` listet es, `coop aufraeumen erledigen` räumt das Mechanische weg, die Artefaktliste markiert es.
 *
 * Fällig ist:
 * - ein Fragebogen, dessen Fragen alle beantwortet sind: Antworten ins Projektblatt, dann entfernen;
 * - ein teilweise beantworteter: das Beantwortete übertragen, den Rest klären;
 * - ein unbeantworteter, älter als die Frist: klären, ob er noch gilt;
 * - ein Bericht unter `.coop/berichte/`, dessen Roadmap-Punkte alle erledigt oder verworfen sind, oder der ohne
 *   Roadmap-Bezug älter als die Frist ist; eine Datei dort ohne Artefakt;
 * - mechanisch: erledigte Rückmeldungen und erledigte Übergaben, älter als die Frist;
 * - Konfliktkopien eines Sync-Dienstes unter `.coop/`.
 *
 * Was eine Session selbst darf (V17, 15.12.2026): Fragebögen, deren Antworten übertragen sind, entfernt
 * sie selbst; Berichte erst, wenn der Mensch eine Liste mit `coop frage` bestätigt hat. Git bleibt das Archiv.
 */
import fs from 'node:fs'
import path from 'node:path'
import { nutzer, readJson, writeJson } from './basis'
import type { Artefakt } from './projekte'
import { t as tt, type Schluessel } from '../texte'

/** Texte der Hygiene nennen den Menschen beim Namen. */
const t = (k: Schluessel, v: Record<string, string | number> = {}) => tt(k, { name: nutzer(), ...v })

export const FRIST_TAGE = 14
const TAG = 24 * 60 * 60 * 1000

export type Art = 'fragebogen-fertig' | 'fragebogen-teil' | 'fragebogen-alt' | 'bericht-erledigt' | 'bericht-alt' | 'bericht-lose' | 'rueckmeldungen' | 'uebergaben' | 'konflikt'

export interface Posten {
  art: Art
  /** Artefakt, um das es geht. */
  artefakt?: string
  /** Datei relativ zum Projekt. */
  datei?: string
  /** Was der Posten ist, ein Satz. */
  text: string
  /** Was zu tun ist. */
  handlung: string
  /** Räumt `coop aufraeumen erledigen` selbst weg. */
  mechanisch?: boolean
}

export interface Eingabe {
  pfad: string
  artefakte: Artefakt[]
  /** Datendatei eines typisierten Artefakts. */
  datenPfad: (a: Artefakt) => string | null
  jetzt?: number
}

const alt = (zeit: string | undefined, jetzt: number) => !!zeit && jetzt - Date.parse(zeit) > FRIST_TAGE * TAG
const ruhig = (s?: string) => s === 'erledigt' || s === 'verworfen'
const KONFLIKT = /conflicted copy|konflikt/i

/** Status aller Roadmap-Punkte des Projekts, aus jeder Roadmap. */
function roadmapStatus(e: Eingabe): Map<string, string> {
  const m = new Map<string, string>()
  for (const a of e.artefakte.filter((x) => x.typ === 'roadmap')) {
    const d = readJson<{ punkte?: { id?: string; status?: string }[] }>(e.datenPfad(a) ?? '', {})
    for (const p of d.punkte ?? []) if (p.id && p.status) m.set(p.id, p.status)
  }
  return m
}

/** Was in einem Projekt aufzuräumen ist. */
export function faellig(e: Eingabe): Posten[] {
  const jetzt = e.jetzt ?? Date.now()
  const out: Posten[] = []
  const status = roadmapStatus(e)

  for (const a of e.artefakte) {
    if (a.typ === 'fragebogen') {
      const fragen = readJson<{ fragen?: { antwort?: string }[] }>(e.datenPfad(a) ?? '', {}).fragen ?? []
      const beantwortet = fragen.filter((f) => (f.antwort ?? '').trim()).length
      const n = { titel: a.titel, b: beantwortet, n: fragen.length, tage: FRIST_TAGE }
      if (fragen.length && beantwortet === fragen.length) out.push({ art: 'fragebogen-fertig', artefakt: a.id, text: t('hygiene.fragebogenFertig', n), handlung: t('hygiene.tun.fragebogen', { id: a.id }) })
      else if (beantwortet) out.push({ art: 'fragebogen-teil', artefakt: a.id, text: t('hygiene.fragebogenTeil', n), handlung: t('hygiene.tun.fragebogenTeil') })
      else if (alt(a.erstellt, jetzt)) out.push({ art: 'fragebogen-alt', artefakt: a.id, text: t('hygiene.fragebogenAlt', n), handlung: t('hygiene.tun.klaeren', { id: a.id }) })
    }
    if (a.typ === 'dokument' && a.quelle?.startsWith('.coop/berichte/')) {
      let inhalt = ''
      try { inhalt = fs.readFileSync(path.join(e.pfad, a.quelle), 'utf8') } catch { continue }
      const bezuege = [...new Set([...inhalt.matchAll(/\bR-\d+\b/g)].map((m) => m[0]))].filter((r) => status.has(r))
      if (bezuege.length && bezuege.every((r) => ruhig(status.get(r)))) out.push({ art: 'bericht-erledigt', artefakt: a.id, datei: a.quelle, text: t('hygiene.berichtErledigt', { titel: a.titel, punkte: bezuege.join(', ') }), handlung: t('hygiene.tun.bericht', { id: a.id }) })
      else if (!bezuege.length && alt(a.erstellt, jetzt)) out.push({ art: 'bericht-alt', artefakt: a.id, datei: a.quelle, text: t('hygiene.berichtAlt', { titel: a.titel, tage: FRIST_TAGE }), handlung: t('hygiene.tun.bericht', { id: a.id }) })
    }
  }

  // Dateien unter .coop/berichte/ ohne Artefakt: niemand sieht sie im Deck.
  const gezeigt = new Set(e.artefakte.map((a) => a.quelle).filter(Boolean))
  const berichte = path.join(e.pfad, '.coop', 'berichte')
  for (const n of dateien(berichte)) {
    const rel = `.coop/berichte/${n}`
    if (n.endsWith('.md') && !gezeigt.has(rel)) out.push({ art: 'bericht-lose', datei: rel, text: t('hygiene.berichtLose', { datei: rel }), handlung: t('hygiene.tun.lose', { datei: rel }) })
  }

  const rm = erledigteRueckmeldungen(e.pfad, jetzt)
  if (rm.length) out.push({ art: 'rueckmeldungen', text: t('hygiene.rueckmeldungen', { n: rm.length, tage: FRIST_TAGE }), handlung: t('hygiene.tun.mechanisch'), mechanisch: true })
  for (const a of e.artefakte.filter((x) => x.typ === 'uebergabe')) {
    const n = erledigteUebergaben(e, a, jetzt).length
    if (n) out.push({ art: 'uebergaben', artefakt: a.id, text: t('hygiene.uebergaben', { n, tage: FRIST_TAGE }), handlung: t('hygiene.tun.mechanisch'), mechanisch: true })
  }

  for (const rel of konfliktkopien(path.join(e.pfad, '.coop'), '.coop')) out.push({ art: 'konflikt', datei: rel, text: t('hygiene.konflikt', { datei: rel }), handlung: t('hygiene.tun.konflikt') })
  return out
}

/** Kurzer Vermerk je Artefakt für die Artefaktliste im Deck. */
export function vermerke(posten: Posten[]): Record<string, string> {
  const m: Record<string, string> = {}
  const mitVermerk: Art[] = ['fragebogen-fertig', 'fragebogen-teil', 'fragebogen-alt', 'bericht-erledigt', 'bericht-alt']
  for (const p of posten) if (p.artefakt && mitVermerk.includes(p.art)) m[p.artefakt] = t(`hygiene.vermerk.${p.art}` as Schluessel)
  return m
}

/** Liste als Text für `coop aufraeumen`. */
export function alsText(posten: Posten[]): string {
  if (!posten.length) return t('hygiene.nichts')
  return [t('hygiene.kopf', { n: posten.length }), '', ...posten.map((p) => `- ${p.text}\n  → ${p.handlung}`), '', t('hygiene.regel')].join('\n')
}

/** Räumt das Mechanische weg: erledigte Rückmeldungen und Übergaben über der Frist. Gibt zurück, was ging. */
export function erledigen(e: Eingabe): { rueckmeldungen: number; uebergaben: number } {
  const jetzt = e.jetzt ?? Date.now()
  const dir = path.join(e.pfad, '.coop', 'rueckmeldungen')
  const ids = erledigteRueckmeldungen(e.pfad, jetzt)
  for (const id of ids) for (const n of dateien(dir)) if (n === id || n.startsWith(`${id}.`) || n.startsWith(`${id}_`)) fs.rmSync(path.join(dir, n), { force: true })
  let uebergaben = 0
  for (const a of e.artefakte.filter((x) => x.typ === 'uebergabe')) {
    const weg = new Set(erledigteUebergaben(e, a, jetzt))
    if (!weg.size) continue
    const datei = e.datenPfad(a)!
    const d = readJson<{ eintraege?: { id?: string }[] }>(datei, {})
    writeJson(datei, { ...d, eintraege: (d.eintraege ?? []).filter((x) => !weg.has(x.id ?? '')) })
    uebergaben += weg.size
  }
  return { rueckmeldungen: ids.length, uebergaben }
}

function dateien(dir: string): string[] {
  try { return fs.readdirSync(dir) } catch { return [] }
}

function erledigteRueckmeldungen(pfad: string, jetzt: number): string[] {
  const dir = path.join(pfad, '.coop', 'rueckmeldungen')
  return dateien(dir).filter((n) => n.endsWith('.json'))
    .map((n) => readJson<{ id?: string; status?: string; zeit?: string; erledigt?: { zeit?: string } }>(path.join(dir, n), {}))
    .filter((r) => r.id && r.status === 'erledigt' && alt(r.erledigt?.zeit ?? r.zeit, jetzt))
    .map((r) => r.id!)
}

/** Erledigte Übergaben über der Frist; die neueste bleibt immer stehen, damit der Verlauf nicht leer wird. */
function erledigteUebergaben(e: Eingabe, a: Artefakt, jetzt: number): string[] {
  const eintraege = readJson<{ eintraege?: { id?: string; zeit?: string; erledigt?: string }[] }>(e.datenPfad(a) ?? '', {}).eintraege ?? []
  const neueste = [...eintraege].sort((x, y) => Date.parse(y.zeit ?? '') - Date.parse(x.zeit ?? ''))[0]
  return eintraege.filter((x) => x.id && x !== neueste && x.erledigt && alt(x.erledigt, jetzt)).map((x) => x.id!)
}

function konfliktkopien(dir: string, rel: string, tiefe = 0): string[] {
  if (tiefe > 4) return []
  const out: string[] = []
  for (const n of dateien(dir)) {
    const voll = path.join(dir, n)
    if (KONFLIKT.test(n)) out.push(`${rel}/${n}`)
    else { try { if (fs.statSync(voll).isDirectory()) out.push(...konfliktkopien(voll, `${rel}/${n}`, tiefe + 1)) } catch { /* weg */ } }
  }
  return out
}
