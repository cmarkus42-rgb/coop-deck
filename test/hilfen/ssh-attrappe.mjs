#!/usr/bin/env node
// Nachgestelltes ssh für die Tests der Fernverbindung (R-61): kein Netz, kein echtes SSH.
//
// Die Gegenseite ist ein Ordner auf diesem Rechner. Welche Ziele es gibt, steht in der JSON-Datei aus
// `ATTRAPPE` (bei jedem Aufruf neu gelesen): { "ziele": { "<ziel>": { "home": "…", "env": { … }, "fehler": "…" } } }.
// Der Befehl nach dem Ziel läuft wie bei ssh mit `sh -c` und eigener Umgebung; `-L` leitet einen lokalen Port weiter.
// Jeder Aufruf schreibt seine Argumente als JSON-Zeile in `ATTRAPPE_LOG`.
import fs from 'fs'
import net from 'net'
import { spawn } from 'child_process'

const argv = process.argv.slice(2)
const konfig = JSON.parse(fs.readFileSync(process.env.ATTRAPPE, 'utf-8'))
if (process.env.ATTRAPPE_LOG) fs.appendFileSync(process.env.ATTRAPPE_LOG, JSON.stringify({ pid: process.pid, argv }) + '\n')

const mitWert = new Set(['-o', '-L', '-p', '-i', '-F', '-l', '-J', '-R', '-D', '-E'])
const weiter = []
let i = 0
for (; i < argv.length; i++) {
  const a = argv[i]
  if (a === '--') { i++; break }
  if (!a.startsWith('-')) break
  if (mitWert.has(a)) { if (a === '-L') weiter.push(argv[i + 1]); i++ }
}
const ziel = argv[i]
const befehl = argv.slice(i + 1).join(' ')
const z = konfig.ziele?.[ziel]
const fehler = (text) => { process.stderr.write(text + '\n'); process.exit(255) }
if (!z) fehler(`ssh: Could not resolve hostname ${ziel}: nodename nor servname provided, or not known`)
if (z.fehler === 'nichtErreichbar') fehler(`ssh: connect to host ${ziel} port 22: Operation timed out`)
if (z.fehler === 'anmeldung') fehler(`${ziel}: Permission denied (publickey,password).`)
if (z.fehler === 'hostschluessel') fehler('Host key verification failed.')

const server = []
for (const w of weiter) {
  // `-L host:port:host:port` oder `-L /pfad.sock:host:port`
  const teile = w.split(':')
  const [rh, rp] = teile.slice(-2)
  const unix = w.startsWith('/')
  const lh = unix ? '' : teile[0]
  const lp = unix ? teile.slice(0, -2).join(':') : teile[1]
  const s = net.createServer((ein) => {
    const aus = net.connect(Number(rp), rh)
    ein.pipe(aus); aus.pipe(ein)
    ein.on('error', () => aus.destroy()); aus.on('error', () => ein.destroy())
  })
  await new Promise((ja) => {
    s.once('error', () => fehler(`bind [${lh}]:${lp}: Address already in use\nchannel_setup_fwd_listener_tcpip: cannot listen to port: ${lp}\nCould not request local forwarding.`))
    if (unix) { try { fs.unlinkSync(lp) } catch { /* frei */ } s.listen(lp, ja) } else s.listen(Number(lp), lh, ja)
  })
  server.push(s)
}

const env = { HOME: z.home, PATH: z.env?.PATH ?? process.env.PATH, SHELL: z.env?.SHELL ?? '/bin/sh', USER: process.env.USER ?? 'probe', LANG: 'C', ...z.env }
const kind = spawn('/bin/sh', ['-c', befehl || 'exec /bin/sh'], { env, cwd: z.home, stdio: ['pipe', 'inherit', 'inherit'] })
process.stdin.pipe(kind.stdin)
kind.stdin.on('error', () => undefined)
const ende = (code) => { for (const s of server) s.close(); process.exit(code) }
kind.on('exit', (code) => ende(code ?? 255))
process.on('SIGTERM', () => { kind.kill('SIGTERM'); ende(255) })
