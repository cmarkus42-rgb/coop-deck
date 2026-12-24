/**
 * `coop kern start | stop | status | dienst ein | dienst aus` (R-59). Läuft im Befehl selbst, nicht im Kern:
 * er soll auch helfen, wenn gar kein Kern läuft.
 */
import fs from 'fs'
import { VERBINDUNG, readJson } from '../core/basis'
import { rechner } from '../core/rechner'
import { KERN_LOG, KernStartFehler, kernBeenden, kernLage, kernSicherstellen } from '../core/kernlauf'
import { dienstEingerichtet, dienstEinrichten, dienstEntfernen, dienstPlan, einwand, standardAngaben } from '../core/kerndienst'
import { FASSUNG } from '../core/fassung'
import { FERN_PROTOKOLL } from '../core/fern/protokoll'
import { signaturWert } from '../core/signatur'
import { herkunftAus } from '../core/herkunft'
import { t, type Schluessel } from '../texte'

/** Was der laufende Kern über sich sagt (Fenster verbunden?). Ohne Antwort: `null`. */
async function kernInfo(): Promise<Record<string, unknown> | null> {
  const v = readJson<{ port: number; token: string } | null>(VERBINDUNG, null)
  if (!v) return null
  try {
    const res = await fetch(`http://127.0.0.1:${v.port}/api/cli`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-coop-token': v.token },
      body: JSON.stringify({ argv: ['_kern'] }), signal: AbortSignal.timeout(3000),
    })
    const a = (await res.json()) as { code: number; aus: string }
    return a.code === 0 ? (JSON.parse(a.aus) as Record<string, unknown>) : null
  } catch {
    return null
  }
}

export async function kernBefehl(argv: string[]): Promise<number> {
  const [was, unter] = argv
  const aus = (s: string) => console.log(s)
  const fehler = (s: string) => console.error(s)
  switch (was) {
    // Fassung dieses Programms, ohne laufenden Kern: ein anderer Rechner fragt sie über SSH (R-61). Die zweite Zeile ist
    // die Nummer des Fernprotokolls (R-75); ein Deck vor R-75 liest nur die erste.
    case 'fassung':
      aus(`${FASSUNG}\n${FERN_PROTOKOLL}`)
      return 0
    case 'status': {
      const l = kernLage()
      const d = dienstEingerichtet()
      const dienst = d ? t('cli.kern.dienstJa', { art: d.art, name: d.name }) : t('cli.kern.dienstNein')
      if (!l.laeuft) { aus(`${t('cli.kern.laeuftNicht')}\n${dienst}`); return 1 }
      const i = await kernInfo()
      const r = i && typeof i.kennung === 'string' && typeof i.name === 'string' ? { kennung: i.kennung, name: i.name } : rechner()
      const faehig = Array.isArray(i?.faehigkeiten) ? i.faehigkeiten.join(', ') : '—'
      // Art der Signatur (R-95): vom Kern selbst, sonst aus seinem Zugang; ein Kern davor nennt keine.
      const signatur = signaturWert(i?.signatur ?? l.zugang?.signatur)
      // Commit, aus dem die App gebaut ist (R-99): vom Kern selbst, sonst aus seinem Zugang (dort ohne „sauber“).
      const h = i?.herkunft ? herkunftAus(i.herkunft) : null
      const ausZugang = herkunftAus({ commit: l.zugang?.commit }).commit
      const commit = h?.commit ? t('cli.kern.commit', { commit: h.commit, sauber: t(h.sauber ? 'akt.sauber' : 'akt.unsauberKurz') }) : !h && ausZugang ? ausZugang : t('cli.kern.commitUnbekannt')
      aus(t('cli.kern.status', {
        rechner: r.name, kennung: r.kennung, faehigkeiten: faehig, pid: l.pid, seit: l.seit, port: l.zugang?.port ?? '—', fassung: l.zugang?.fassung ?? '—',
        fenster: i ? t(i.fenster ? 'cli.kern.fensterJa' : 'cli.kern.fensterNein') : t('cli.kern.antwortetNicht'),
        signatur: t(`cli.kern.signatur.${signatur}` as Schluessel), commit, dienst, log: KERN_LOG,
      }))
      return 0
    }
    case 'start': {
      if (kernLage().bereit) { aus(t('cli.kern.laeuftSchon', { pid: kernLage().pid })); return 0 }
      try {
        const z = await kernSicherstellen()
        aus(t('cli.kern.gestartet', { pid: z.pid, port: z.port }))
        return 0
      } catch (e) {
        fehler(t('cli.kern.startFehler', { grund: e instanceof KernStartFehler ? e.message : String(e), log: KERN_LOG }))
        return 1
      }
    }
    case 'stop': {
      try {
        const war = await kernBeenden()
        aus(war ? t('cli.kern.gestoppt') : t('cli.kern.warNicht'))
        if (war && dienstEingerichtet()) aus(t('cli.kern.stopDienst'))
        return 0
      } catch {
        fehler(t('cli.kern.stopFehler', { pid: kernLage().pid ?? '—' }))
        return 1
      }
    }
    case 'dienst': {
      const a = standardAngaben()
      const trocken = argv.includes('--trocken')
      if (unter === 'ein') {
        if (a.system !== 'darwin' && a.system !== 'linux') { fehler(t('cli.kern.dienstSystem')); return 1 }
        if (einwand(a) === 'verschoben') { fehler(t('cli.kern.dienstVerschoben')); return 1 }
        if (!fs.existsSync(a.programm.argumente[0])) { fehler(t('cli.kern.dienstOhneBau', { datei: a.programm.argumente[0] })); return 1 }
        if (trocken) {
          const p = dienstPlan(a)
          aus(`# ${p.datei}\n${p.inhalt}\n${p.einrichten.map((b) => b.join(' ')).join('\n')}`)
          return 0
        }
        const r = await dienstEinrichten(a)
        if (r.fehler) { fehler(t('cli.kern.dienstFehler', { grund: r.fehler, datei: r.plan.datei })); return 1 }
        aus(t('cli.kern.dienstEin', { art: r.plan.art, name: r.plan.name, datei: r.plan.datei }))
        return 0
      }
      if (unter === 'aus') {
        if (trocken) {
          const p = dienstPlan(a)
          aus(`${p.entfernen.map((b) => b.join(' ')).join('\n')}\nrm ${p.datei}`)
          return 0
        }
        const r = await dienstEntfernen(a)
        aus(r.war ? t('cli.kern.dienstAus', { name: r.plan.name }) : t('cli.kern.dienstWarNicht'))
        return 0
      }
      fehler(t('cli.kern.hilfe'))
      return 2
    }
    default:
      (was ? fehler : aus)(t('cli.kern.hilfe'))
      return was ? 2 : 0
  }
}
