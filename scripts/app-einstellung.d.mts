// Typen zu app-einstellung.mjs, damit die Tests es geprüft einbinden können.
export interface Einstellung { wert: string; quelle: string }
export interface Identitaet { hash: string; name: string }
export function ersteZeile(datei: string): string | undefined
export function einstellung(wurzel: string, variable: string, datei: string, env?: Record<string, string | undefined>): Einstellung | undefined
export function ausgabeOrdner(wurzel: string, env?: Record<string, string | undefined>): string
export function signatur(wurzel: string, env?: Record<string, string | undefined>): Einstellung | undefined
export function identitaetFinden(name: string, liste: string): Identitaet | undefined
export function bautMac(argumente: string[], plattform?: string): boolean
export function builderArgumente(argumente: string[], ausgabe: string, identitaet?: string): string[]
export function meldungFehlt(name: string, quelle: string): string
export function signaturPruefen(ausgabe: string, hash: string, verifiziert: boolean): string | undefined
export function meldungUnsigniert(app: string, grund: string, ablage: string): string
