/**
 * Der Helfer des Tauschs (R-99) als eigener Prozess: `coop-deck-kern.js --tausch <tagebuch>`, gestartet vom Kern mit
 * einer Kopie des Kernprogramms im Zustandsordner (`aktualisierung.ts`). Er beendet den Kern, der ihn startete, und
 * startet den neuen; der Ablauf steht in `tausch.ts`.
 */
import fs from 'fs'
import { execFile } from 'child_process'
import { KERN_KENNUNG, SPERRE, sperreHalter } from './sperre'
import { kernLage, kernSicherstellen } from './kernlauf'
import { dateiOps, programmIn, tagebuchLesen, tauschFahren, tauschNachlesen, type TauschOps, type TauschPlan } from './tausch'

/** Name der Kopie des Kernprogramms, mit der der Helfer läuft. Enthält nicht `coop-deck-kern`: er zählt nicht als Kern. */
export const HELFER_DATEI = 'tausch-helfer.js'

const warte = (ms: number) => new Promise((r) => setTimeout(r, ms))
const lebt = (pid: number) => { try { process.kill(pid, 0); return true } catch { return false } }

async function bisFrei(ms: number): Promise<boolean> {
  const bis = Date.now() + ms
  while (Date.now() < bis) {
    if (!sperreHalter(SPERRE, KERN_KENNUNG)) return true
    await warte(200)
  }
  return false
}

async function beenden(pid: number): Promise<void> {
  try { process.kill(pid, 'SIGTERM') } catch { return }
  if (await bisFrei(20000)) return
  try { process.kill(pid, 'SIGKILL') } catch { /* schon weg */ }
  await bisFrei(5000)
}

export function echteOps(tagebuch: string, log: (text: string) => void): TauschOps {
  return {
    ...dateiOps(tagebuch, log),
    kernBeenden: (pid) => beenden(pid),
    laufendenBeenden: async () => { const h = sperreHalter(SPERRE, KERN_KENNUNG); if (h) await beenden(h.pid) },
    kernStarten: async (plan: TauschPlan) => {
      const { programm, skript } = programmIn(plan)
      await kernSicherstellen({ programm: { programm, argumente: [skript], env: { ELECTRON_RUN_AS_NODE: '1' } }, ms: 60000 }).catch((e) => log(`Kernstart: ${(e as Error).message}`))
    },
    kernCommit: async (ms) => {
      const bis = Date.now() + ms
      while (Date.now() < bis) {
        const l = kernLage()
        if (l.bereit) return typeof l.zugang?.commit === 'string' ? l.zugang.commit : null
        await warte(250)
      }
      return null
    },
    fensterOeffnen: (buendel) => new Promise((fertig) => {
      if (process.platform !== 'darwin') return fertig()
      execFile('/usr/bin/open', [buendel], { timeout: 20000 }, () => fertig())
    }),
  }
}

/** Startpunkt des Helfers. Endet mit 0, wenn die neue App läuft, sonst mit 1. */
export async function tauschProzess(tagebuch: string): Promise<number> {
  const log = (text: string) => console.error(`${new Date().toISOString()} ${text}`)
  const ops = echteOps(tagebuch, log)
  let plan = tagebuchLesen(tagebuch)
  if (!plan) { log('Tausch: kein lesbares Tagebuch'); return 1 }
  // Ein früherer Helfer, der mitten im Tausch endete: erst aufräumen.
  if (plan.phase !== 'geplant') {
    plan = tauschNachlesen(plan, ops, { helferLebt: (pid) => pid !== process.pid && lebt(pid), eigenerCommit: null })
    return plan?.ergebnis?.ok ? 0 : 1
  }
  plan.helfer = process.pid
  ops.merken(plan)
  // Der Kern, der den Helfer startete, wartet nicht auf ihn; ein Augenblick, damit seine Antwort noch hinausgeht.
  await warte(500)
  const r = await tauschFahren(plan, ops)
  // Die Kopie des Programms, mit der der Helfer lief; nur sie, nie ein anderes Programm.
  const kopie = process.argv[1] ?? ''
  if (kopie.endsWith(`${'/'}${HELFER_DATEI}`)) { try { fs.rmSync(kopie, { force: true }) } catch { /* bleibt liegen */ } }
  return r.ergebnis?.ok ? 0 : 1
}
