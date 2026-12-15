/**
 * Den Kern als Dienst beim Anmelden einrichten (R-59): macOS als LaunchAgent, Linux als systemd-Unit des
 * Benutzers. Windows ist nicht vorgesehen (unter WSL ist das Deck ein Linux-Programm).
 *
 * - Neustart nur nach Absturz: launchd mit `KeepAlive.SuccessfulExit = false`, systemd mit
 *   `Restart=on-failure`. Ein gewolltes Ende (`coop kern stop`, Exit 0) bleibt ein Ende.
 * - Keine Neustartschleife bei einem zweiten Kern: der Dienst startet ihn mit `--warten`, er wartet dann,
 *   bis der andere endet, statt zu enden. systemd bekommt dazu `RestartPreventExitStatus=3`.
 * - PATH: launchd und systemd geben einem Dienst nur einen kargen Pfad; die CLIs (claude, codex, tmux …)
 *   lägen dann außer Reichweite. Eingetragen wird der Pfad beim Einrichten, ergänzt um die üblichen Orte
 *   der CLIs (`suchpfade`).
 * - Sessions und Dienste überleben das Ende des Kerns, wie beim Fenster: systemd beendet nur den Kern
 *   (`KillMode=process`), launchd lässt seine Prozessgruppe stehen (`AbandonProcessGroup`).
 *
 * Erzeugen und Einrichten sind getrennt, damit Tests die Dateien prüfen, ohne etwas einzurichten.
 */
import crypto from 'crypto'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { execFile } from 'child_process'
import { HOME, ensureDir, writeFileAtomic } from './basis'
import { KERN_BESETZT } from './sperre'
import { KERN_LOG, kernProgramm, type KernProgramm } from './kernlauf'
import { suchpfade, zustandsOrdner, type System } from './plattform'

export interface DienstAngaben {
  system: System
  heim: string
  uid: number
  /** Zustandsordner des Kerns; weicht er vom üblichen ab, bekommt der Dienst einen eigenen Namen. */
  home: string
  programm: KernProgramm
  /** PATH des Menschen beim Einrichten. */
  pfad: string
  /** Weitere Umgebung, die der Kern braucht (Shell, Sprache, eigener tmux-Server). */
  env: Record<string, string | undefined>
  /** `XDG_CONFIG_HOME`, falls gesetzt: dort liegen die Units des Benutzers. */
  konfig?: string
}

export interface DienstPlan {
  art: 'launchd' | 'systemd'
  name: string
  datei: string
  inhalt: string
  einrichten: string[][]
  entfernen: string[][]
}

export function standardAngaben(): DienstAngaben {
  return {
    system: process.platform, heim: os.homedir(), uid: process.getuid?.() ?? 0, home: HOME, programm: kernProgramm(),
    pfad: process.env.PATH ?? '',
    env: { SHELL: process.env.SHELL, LANG: process.env.LANG, COOP_DECK_SOCKET: process.env.COOP_DECK_SOCKET, COOP_DECK_SPRACHE: process.env.COOP_DECK_SPRACHE },
    konfig: process.env.XDG_CONFIG_HOME,
  }
}

/** Ein eigener Name je Zustandsordner, damit ein abgetrenntes Deck seinen eigenen Dienst haben kann. */
function zusatz(a: DienstAngaben): string {
  return a.home === zustandsOrdner(a.system, process.env, a.heim) ? '' : `-${crypto.createHash('sha256').update(a.home).digest('hex').slice(0, 8)}`
}

function umgebung(a: DienstAngaben): Record<string, string> {
  // Der Ordner `bin` eines Decks (mit dem Befehl `coop`) gehört nicht hinein: aus einer Session eingerichtet stünde
  // sonst der eines anderen Zustandsordners darin. Der Kern stellt seinen eigenen selbst voran.
  const fremdesBin = (d: string) => path.basename(d) === 'bin' && path.basename(path.dirname(d)).startsWith('coop-deck')
  const pfad = [...new Set([...suchpfade(a.system, a.heim), ...a.pfad.split(path.delimiter).filter((d) => !fremdesBin(d)), '/usr/bin', '/bin', '/usr/sbin', '/sbin'].filter(Boolean))].join(path.delimiter)
  const env: Record<string, string> = { PATH: pfad, ...a.programm.env }
  if (a.home !== zustandsOrdner(a.system, process.env, a.heim)) env.COOP_DECK_HOME = a.home
  for (const [k, v] of Object.entries(a.env)) if (v) env[k] = v
  return env
}

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
/** Ein Argument für systemd: in Anführungszeichen, `\`, `"`, `%` und `$` maskiert. */
const sd = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/%/g, '%%').replace(/\$/g, '$$$$')}"`
/** Wert für `Environment=`: dort ersetzt systemd keine Variablen, nur `%`-Kürzel. */
const sdEnv = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/%/g, '%%')}"`

export function dienstPlan(a: DienstAngaben): DienstPlan {
  const argv = [a.programm.programm, ...a.programm.argumente, '--warten']
  const env = umgebung(a)
  const log = a.home === HOME ? KERN_LOG : path.join(a.home, 'kern.log')
  if (a.system === 'darwin') {
    const name = `dev.coopdeck.kern${zusatz(a)}`
    const datei = path.join(a.heim, 'Library', 'LaunchAgents', `${name}.plist`)
    const s = (v: string) => `<string>${xml(v)}</string>`
    const inhalt = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>${s(name)}
  <key>ProgramArguments</key>
  <array>
${argv.map((x) => `    ${s(x)}`).join('\n')}
  </array>
  <key>EnvironmentVariables</key>
  <dict>
${Object.entries(env).map(([k, v]) => `    <key>${xml(k)}</key>${s(v)}`).join('\n')}
  </dict>
  <key>WorkingDirectory</key>${s(a.heim)}
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key>
  <dict>
    <key>SuccessfulExit</key><false/>
  </dict>
  <key>AbandonProcessGroup</key><true/>
  <key>ProcessType</key>${s('Interactive')}
  <key>StandardOutPath</key>${s(log)}
  <key>StandardErrorPath</key>${s(log)}
</dict>
</plist>
`
    const ziel = `gui/${a.uid}`
    return {
      art: 'launchd', name, datei, inhalt,
      einrichten: [['launchctl', 'bootout', `${ziel}/${name}`], ['launchctl', 'bootstrap', ziel, datei]],
      entfernen: [['launchctl', 'bootout', `${ziel}/${name}`]],
    }
  }
  const name = `coop-deck-kern${zusatz(a)}.service`
  const datei = path.join(a.konfig && path.isAbsolute(a.konfig) ? a.konfig : path.join(a.heim, '.config'), 'systemd', 'user', name)
  const inhalt = `[Unit]
Description=Coop Deck – Kern

[Service]
Type=simple
ExecStart=${argv.map(sd).join(' ')}
${Object.entries(env).map(([k, v]) => `Environment=${sdEnv(`${k}=${v}`)}`).join('\n')}
WorkingDirectory=${sd(a.heim)}
Restart=on-failure
RestartSec=3
RestartPreventExitStatus=${KERN_BESETZT}
KillMode=process
StandardOutput=append:${log}
StandardError=append:${log}

[Install]
WantedBy=default.target
`
  return {
    art: 'systemd', name, datei, inhalt,
    einrichten: [['systemctl', '--user', 'daemon-reload'], ['systemctl', '--user', 'enable', '--now', name]],
    entfernen: [['systemctl', '--user', 'disable', '--now', name]],
  }
}

export type Ausfuehren = (befehl: string[]) => Promise<{ ok: boolean; aus: string }>

export const ausfuehren: Ausfuehren = (b) => new Promise((ja) => {
  execFile(b[0], b.slice(1), { timeout: 20000 }, (err, stdout, stderr) => ja({ ok: !err, aus: `${stdout}${stderr}`.trim() }))
})

/** Vorbehalte gegen das Einrichten: ein Programm an einem Ort, der nicht bleibt. */
export function einwand(a: DienstAngaben): 'verschoben' | null {
  // macOS startet eine heruntergeladene App aus einer Kopie an einem wechselnden Ort (App Translocation).
  return a.programm.programm.includes('/AppTranslocation/') ? 'verschoben' : null
}

export function dienstEingerichtet(a: DienstAngaben = standardAngaben()): DienstPlan | null {
  const p = dienstPlan(a)
  return fs.existsSync(p.datei) ? p : null
}

/** Schreibt die Datei und richtet den Dienst ein. Der erste Befehl unter macOS (`bootout`) darf scheitern: es gab noch keinen. */
export async function dienstEinrichten(a: DienstAngaben, run: Ausfuehren = ausfuehren): Promise<{ plan: DienstPlan; fehler?: string }> {
  const plan = dienstPlan(a)
  ensureDir(path.dirname(plan.datei))
  writeFileAtomic(plan.datei, plan.inhalt, 0o644)
  for (const [i, b] of plan.einrichten.entries()) {
    const r = await run(b)
    if (!r.ok && !(plan.art === 'launchd' && i === 0)) return { plan, fehler: `${b.join(' ')}: ${r.aus}` }
  }
  return { plan }
}

export async function dienstEntfernen(a: DienstAngaben, run: Ausfuehren = ausfuehren): Promise<{ plan: DienstPlan; war: boolean }> {
  const plan = dienstPlan(a)
  const war = fs.existsSync(plan.datei)
  for (const b of plan.entfernen) await run(b)
  try { fs.unlinkSync(plan.datei) } catch { /* schon weg */ }
  if (plan.art === 'systemd') await run(['systemctl', '--user', 'daemon-reload'])
  return { plan, war }
}
