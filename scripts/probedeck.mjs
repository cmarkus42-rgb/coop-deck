// Startet ein abgetrenntes Deck neben dem Deck im Alltag: eigener Zustandsordner,
// eigener tmux-Server. Sessions, Dienste und Einstellungen des anderen bleiben unberührt.
// Aufruf: npm run probedeck [-- <name>]   (Vorgabe für <name>: probedeck)
//         npm run probedeck -- <name> kern <start|stop|status>   Kern dieses Decks (R-59)
// Der Kern läuft seit R-59 als eigener Prozess: das Fenster startet ihn, er läuft nach dem Fenster weiter.
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'

const name = (process.argv[2] || 'probedeck').replace(/[^a-z0-9-]/gi, '')
if (!name) { console.error('Name ohne gültige Zeichen'); process.exit(2) }

const heim = os.homedir()
const xdg = process.env.XDG_DATA_HOME
const basis = process.platform === 'darwin'
  ? path.join(heim, 'Library', 'Application Support')
  : (xdg && path.isAbsolute(xdg) ? xdg : path.join(heim, '.local', 'share'))
const home = path.join(basis, `coop-deck-${name}`)
const socket = `coopdeck-${name}`

const env = { ...process.env, COOP_DECK_HOME: home, COOP_DECK_SOCKET: socket }
if (process.argv[3] === 'kern') {
  const k = spawn(process.execPath, [path.join('dist', 'cli', 'coop.js'), 'kern', ...process.argv.slice(4)], { stdio: 'inherit', env })
  k.on('exit', (code) => process.exit(code ?? 0))
} else {
  const electron = createRequire(import.meta.url)('electron')
  console.log(`Abgetrenntes Deck: Zustand in ${home}, tmux-Server ${socket}`)
  console.log(`Der Kern läuft nach dem Fenster weiter; anhalten: npm run probedeck -- ${name} kern stop`)
  const kind = spawn(electron, ['.'], {
    stdio: 'inherit',
    env,
  })
  kind.on('exit', (code) => process.exit(code ?? 0))
}
