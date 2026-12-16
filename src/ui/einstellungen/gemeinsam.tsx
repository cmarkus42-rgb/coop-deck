/**
 * Gemeinsames der Einstellungen (R-87): Eigenschaften der Bereiche, Lagen aus dem Kern, Entwurf eines Bereichs.
 *
 * Haken und Auswahlen wirken sofort. Textfelder eines Bereichs sammeln sich in einem Entwurf; solange er vom
 * gespeicherten Stand abweicht, meldet der Bereich ihn dem Dialog, der „Übernehmen / Verwerfen“ zeigt und vor dem
 * Wechseln oder Schließen nachfragt.
 */
import type { ComponentChildren } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import type { MobilLage, SprachLage, TelegramLage, Zustand } from '../bruecke'
import type { Gestaltung, Thema } from '../../core/thema'

export interface HelferLage { an: boolean; jeLauf: number; lokal: { url: string; modell: string; schluesselDa: boolean }; gateway: { url: string; modell: string; schluesselDa: boolean }; zuletzt: { zeit: string; art?: 'lokal' | 'gateway'; modell?: string; saetze: number; ms: number } | null }

/** Was ein Bereich vom Dialog bekommt. */
export interface BereichProps {
  z: Zustand
  setZ: (z: Zustand) => void
  thema: Thema
  setThema: (t: Thema) => void
  gestaltung: Gestaltung
  setGestaltung: (g: Gestaltung) => void
  sprachwechsel: () => void
  beschriftet: { kopf: boolean; leiste: boolean; setze: (wo: 'kopf' | 'leiste', an: boolean) => void }
  /** Meldet den Entwurf des Bereichs, `null`: nichts offen. */
  entwurf: (e: Entwurf | null) => void
}

export interface Entwurf { uebernehmen: () => Promise<void>; verwerfen: () => void }

/** Setzt Elemente in eine Textvorlage ein: `{name}` wird durch `teile.name` ersetzt. */
export function mitTeilen(vorlage: string, teile: Record<string, ComponentChildren>): ComponentChildren[] {
  return vorlage.split(/\{(\w+)\}/).map((s, i) => (i % 2 ? teile[s] ?? `{${s}}` : s))
}

export const fehlerText = (e: unknown) => String((e as Error).message ?? e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

/**
 * Entwurf der Textfelder eines Bereichs. `ausgang` ist der gespeicherte Stand; ändert er sich (übernommen, von einer
 * Session gesetzt), beginnt der Entwurf von dort neu. `speichern` übernimmt die Werte und holt den neuen Stand.
 * `geheim`: Felder, die nach dem Übernehmen leer stehen (Token, Schlüssel); ihr Ausgang ist immer leer.
 */
export function useEntwurf<T extends Record<string, string>>(ausgang: T, speichern: (w: T) => Promise<void>, melde: (e: Entwurf | null) => void, geheim: (keyof T)[] = []) {
  const [werte, setWerte] = useState<T>(ausgang)
  const schluessel = JSON.stringify(ausgang)
  // Immer die neuesten Werte und die neueste Funktion: der gemeldete Entwurf lebt über mehrere Darstellungen.
  const stand = useRef({ ausgang, werte, speichern })
  stand.current = { ausgang, werte, speichern }
  useEffect(() => { setWerte(ausgang) }, [schluessel])
  const geaendert = JSON.stringify(werte) !== schluessel
  const uebernehmen = async () => {
    await stand.current.speichern(stand.current.werte)
    // Geheimes steht danach nie im Feld; der Rest gleicht sich mit dem neuen Stand ab, sobald er da ist.
    setWerte((w) => ({ ...w, ...Object.fromEntries(geheim.map((k) => [k, ''])) }))
  }
  useEffect(() => { melde(geaendert ? { uebernehmen, verwerfen: () => setWerte(stand.current.ausgang) } : null) }, [geaendert])
  // Geht der Bereich zu, ist nichts mehr offen.
  useEffect(() => () => melde(null), [])
  const setze = (k: keyof T, v: string) => setWerte((w) => ({ ...w, [k]: v }))
  /** Eingabefeld für einen Wert des Entwurfs. */
  const feld = (k: keyof T, platz = '', o: { geheim?: boolean; mono?: boolean } = {}) => {
    const a = { class: `feld${o.mono === false ? '' : ' mono'}`, autocomplete: 'off', spellcheck: false, value: werte[k], placeholder: platz, onInput: (e: Event) => setze(k, (e.target as HTMLInputElement).value) }
    return o.geheim ? <input type="password" {...a} /> : <input {...a} />
  }
  return { werte, setze, feld, geaendert, uebernehmen }
}

/** Zustand eines Bereichs als Lampe in der Seitenleiste. */
export type Lampe = 'bereit' | 'aus' | 'fehlt'
export const LAMPE_LED: Record<Lampe, string> = { bereit: 'fertig', aus: 'aus', fehlt: 'wartet' }

export interface Lagen { sprache?: SprachLage; mobil?: MobilLage; telegram?: TelegramLage; helfer?: HelferLage; rechner?: { aktiv: boolean; zustand: string }[] }
