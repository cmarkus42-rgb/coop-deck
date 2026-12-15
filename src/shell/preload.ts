/**
 * Fensterkanal (R-58): nur was das Fenster kann. Kernaufrufe, Ereignisse des Kerns und der Terminalstrom
 * gehen nicht hier durch, sondern über den Kanal des Kerns (`src/ui/kern.ts`); seinen Zugang liefert `kernZugang`.
 */
import { contextBridge, ipcRenderer, webUtils } from 'electron'

contextBridge.exposeInMainWorld('fenster', {
  ruf: (name: string, ...args: unknown[]) => ipcRenderer.invoke('fenster', name, ...args),
  bei: (fn: (name: string, ...args: unknown[]) => void) => {
    ipcRenderer.on('fenster-ereignis', (_e, name: string, ...args: unknown[]) => fn(name, ...args))
  },
  pfadVon: (datei: File) => webUtils.getPathForFile(datei),
})
