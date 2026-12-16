/**
 * `coop rechner …` (R-61): andere Rechner über SSH. Der Befehl spricht den Kern über dessen Kanal `/kern` mit dem
 * Schlüssel aus `oberflaeche-zugang.json`, wie das Fenster, und nicht über `/api/cli`: das Token dort kennt jede
 * Session, und eine Verbindung zu einem anderen Rechner kann dort in Sessions tippen.
 */
import fs from 'fs'
import { ZUGANG, kernLage } from '../core/kernlauf'
import { KernVerbindung } from '../ui/kern'
import type { Lage, Testbericht } from '../core/fern'
import { t, type Schluessel } from '../texte'

function flaggen(argv: string[]): { pos: string[]; flag: Record<string, string | true> } {
  const pos: string[] = []
  const flag: Record<string, string | true> = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    const m = /^--([a-z]+(?:-[a-z]+)*)(?:=(.*))?$/.exec(a)
    if (!m) { pos.push(a); continue }
    if (m[2] !== undefined) flag[m[1]] = m[2]
    else if (['name', 'deck', 'zustand', 'socket'].includes(m[1]) && i + 1 < argv.length) flag[m[1]] = argv[++i]
    else flag[m[1]] = true
  }
  return { pos, flag }
}

const zeichen = (ok: boolean | null) => (ok === true ? '✓' : ok === false ? '✗' : '–')

export function testText(b: Testbericht): string {
  return b.schritte.map((s) => `${zeichen(s.ok)} ${s.text}`).join('\n') + '\n' + (b.ok ? t('cli.rechner.testOk', { name: b.name }) : t('cli.rechner.testFehlt'))
}

export function lageZeile(l: Lage): string {
  const zustand = t(`fern.zustand.${l.zustand}` as Schluessel)
  const bei = l.anzeige && l.anzeige !== l.name ? ` (${l.anzeige})` : ''
  // Die Fassung dort, sobald bekannt (R-75); weicht sie ab, steht die von hier dabei.
  const fassung = l.zustand === 'verbunden' && l.fassung ? t(l.fassung.dort === l.fassung.hier ? 'cli.rechner.fassung' : 'cli.rechner.fassungAnders', l.fassung) : ''
  const mehr = l.zustand === 'verbunden' ? [`PID ${l.kernPid ?? '?'}`, fassung].filter(Boolean).join(' · ') : l.grund && l.grund !== 'aus' ? (l.meldung ?? '') : ''
  return `${l.name}${bei}\t${l.ziel}\t${zustand}${mehr ? `\t${mehr}` : ''}`
}

function gesperrt(datei: string): boolean {
  try { fs.accessSync(datei, fs.constants.R_OK); fs.closeSync(fs.openSync(datei, 'r')); return false } catch (e) {
    const code = (e as NodeJS.ErrnoException).code
    return code === 'EPERM' || code === 'EACCES'
  }
}

export async function rechnerBefehl(argv: string[]): Promise<number> {
  const { pos, flag } = flaggen(argv)
  const [was, name] = pos
  if (!was || was === 'hilfe' || was === 'help') { console.log(t('cli.rechner.hilfe')); return 0 }
  const l = kernLage()
  if (!l.bereit || !l.zugang) {
    // Läuft der Kern, ist aber sein Zugang nicht lesbar, steht eine Sperre davor: die Sandbox einer Session (R-53).
    console.error(t(l.laeuft && gesperrt(ZUGANG) ? 'cli.rechner.zugangGesperrt' : 'cli.rechner.ohneKern'))
    return 2
  }
  const z = l.zugang
  const v = new KernVerbindung(async () => ({ adresse: `ws://127.0.0.1:${z.port}/kern`, schluessel: z.schluessel }), { warteMs: 10000 })
  v.start()
  try {
    try { await v.ruf('nurAufrufe') } catch (e) {
      if (String((e as Error).message).includes('nurAufrufe')) throw new Error(t('cli.rechner.kernAlt'))
      throw e
    }
    const ruf = async <T>(m: string, ...args: unknown[]): Promise<T> => {
      try { return await v.ruf<T>(m, ...args) } catch (e) {
        if (/rechner[A-Z]/.test(m) && String((e as Error).message).includes(m)) throw new Error(t('cli.rechner.kernAlt'))
        throw e
      }
    }
    switch (was) {
      case 'liste': {
        const liste = await ruf<Lage[]>('rechnerListe')
        console.log(liste.length ? liste.map(lageZeile).join('\n') : t('cli.rechner.keine'))
        return 0
      }
      case 'neu': {
        const r = await ruf<{ name: string; ziel: string }>('rechnerNeu', name, { name: flag.name, deck: flag.deck, zustand: flag.zustand, socket: flag.socket })
        console.log(t('cli.rechner.hinzu', { name: r.name, ziel: r.ziel }))
        const b = await ruf<Testbericht>('rechnerTesten', r.name)
        console.log(testText(b))
        return b.ok ? 0 : 1
      }
      case 'aendern': {
        // Nur was genannt ist, ändert sich; ein leerer Wert (`--deck=`) setzt die Vorgabe.
        const patch: Record<string, string> = {}
        for (const k of ['deck', 'zustand', 'socket'] as const) if (flag[k] !== undefined) patch[k] = flag[k] === true ? '' : String(flag[k])
        if (!Object.keys(patch).length) { console.error(t('cli.rechner.nichtsZuAendern')); return 2 }
        const r = await ruf<{ name: string; deck?: string; zustand?: string; socket?: string }>('rechnerAendern', name, patch)
        const v = (x?: string) => x || t('cli.rechner.vorgabe')
        console.log(t('cli.rechner.geaendert', { name: r.name, deck: v(r.deck), zustand: v(r.zustand), socket: v(r.socket) }))
        return 0
      }
      case 'test': {
        const b = await ruf<Testbericht>('rechnerTesten', name)
        console.log(testText(b))
        return b.ok ? 0 : 1
      }
      case 'verbinden': {
        // Wartet auf das Ergebnis dieses Versuchs, nicht auf das des vorigen (R-73).
        const x = await ruf<Lage & { alterKern?: number }>('rechnerVerbinden', name, { kernNeu: flag['kern-neu'] === true, auchFremd: flag['auch-fremd'] === true })
        if (x.alterKern) console.log(t('cli.rechner.alterKern', { name: x.name, pid: x.alterKern }))
        if (x.zustand === 'verbunden') { console.log(t('cli.rechner.verbunden', { name: x.name, pid: x.kernPid ?? '?' })); return 0 }
        console.error(t('cli.rechner.nichtVerbunden', { name: x.name, zustand: t(`fern.zustand.${x.zustand}` as Schluessel), meldung: x.meldung ?? '' }))
        return 1
      }
      case 'trennen':
      case 'entfernen': {
        const x = await ruf<{ kern: string }>(was === 'trennen' ? 'rechnerTrennen' : 'rechnerEntfernen', name, { stoppen: flag.stoppen === true })
        console.log(`${t(was === 'trennen' ? 'cli.rechner.getrennt' : 'cli.rechner.entfernt', { name })}\n${t(`cli.rechner.kern.${x.kern}` as Schluessel)}`)
        return 0
      }
      case 'projekte': {
        // Über die Fernverbindung, mit derselben Freigabe wie für die Oberfläche (R-62): `zustand` dort ist nicht darunter.
        const liste = await ruf<{ id?: string; name?: string; pfad?: string }[]>('rechnerRuf', name, 'projekte', [])
        const p = (Array.isArray(liste) ? liste : []).map((x) => `${x.name ?? '?'}\t${x.pfad ?? ''}`)
        console.log(p.length ? p.join('\n') : t('cli.rechner.keineProjekte', { name }))
        return 0
      }
      case 'projekt': {
        // Ein Ordner dort als Projekt (R-73). Der Pfad gilt dort; der Kern dort prüft ihn und legt nichts an.
        const pfad = pos[2]
        if (!pfad) { console.error(t('cli.rechner.projektOhnePfad')); return 2 }
        const p = await ruf<{ name?: string; pfad?: string }>('rechnerProjekt', name, pfad)
        console.log(t('cli.rechner.projekt', { name, projekt: p?.name ?? '?', pfad: p?.pfad ?? pfad }))
        return 0
      }
      default:
        console.error(t('cli.rechner.hilfe'))
        return 2
    }
  } catch (e) {
    console.error((e as Error)?.message ?? String(e))
    return 1
  } finally {
    v.stop()
  }
}
