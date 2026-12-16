/* Seite fürs Handy: Anfragen der Sessions beliefern (CP-12). Keine Abhängigkeiten. */
(() => {
  const T = (window.COOP_TEXTE && window.COOP_TEXTE.texte) || {}
  const gebiet = window.COOP_TEXTE && window.COOP_TEXTE.sprache === 'de' ? 'de-DE' : 'en-GB'
  document.documentElement.lang = (window.COOP_TEXTE && window.COOP_TEXTE.sprache) || 'de'
  // Thema nach NeonCipher (V6): night oder day, wie das Handy es meldet.
  const hell = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)')
  const dunkel = window.COOP_TEXTE && ['dusk', 'ember', 'scuba', 'bc-night'].includes(window.COOP_TEXTE.dunkel) ? window.COOP_TEXTE.dunkel : 'night'
  // Im Tauchgang wählt das Handy nach seinem System zwischen dem gelben scuba-day und dem dunklen scuba.
  const tag = window.COOP_TEXTE && ['scuba-day', 'bc-day'].includes(window.COOP_TEXTE.hell) ? window.COOP_TEXTE.hell : 'day'
  const themaSetzen = () => { document.documentElement.dataset.theme = hell && hell.matches ? tag : dunkel }
  themaSetzen()
  if (hell && hell.addEventListener) hell.addEventListener('change', themaSetzen)
  const t = (k, werte) => (T['handy.' + k] || k).replace(/\{(\w+)\}/g, (ganz, n) => (werte && n in werte ? String(werte[n]) : ganz))
  const $ = (id) => document.getElementById(id)
  const liste = $('liste'), lage = $('lage')
  const merk = {}            // Kennung → { notiz, stand, standArt }: bleibt über das Neuzeichnen erhalten
  let aufnahme = null        // laufende Tonaufnahme
  let projekte = []
  const kannAufnehmen = !!(navigator.mediaDevices && window.MediaRecorder)

  $('titel').textContent = t('titel')
  $('leer').textContent = t('leer')
  $('wartetTitel').textContent = t('wartet')
  $('lieferTitel').textContent = t('fotosUndTon')
  $('frei').textContent = t('frei')
  $('freiTitelText').textContent = t('freiTitel')
  $('freiProjektText').textContent = t('freiProjekt')
  $('freiSitzungText').textContent = t('freiSitzung')
  $('freiAbbrechen').textContent = t('abbrechen')
  $('freiAnlegen').textContent = t('freiAnlegen')

  async function api(pfad, koerper, kopf) {
    const r = await fetch(pfad, koerper === undefined ? { credentials: 'same-origin' } : { method: 'POST', credentials: 'same-origin', body: koerper, headers: Object.assign({ 'x-coop-handy': '1' }, kopf || {}) })
    if (!r.ok) throw new Error(String(r.status))
    return r.json()
  }
  const ziel = (a) => 'p=' + encodeURIComponent(a.projektId) + '&id=' + encodeURIComponent(a.id)
  const schluessel = (a) => a.projektId + '/' + a.id

  function el(tag, attr, ...kinder) {
    const e = document.createElement(tag)
    for (const [k, v] of Object.entries(attr || {})) {
      if (k === 'class') e.className = v
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v)
      else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v)
    }
    for (const k of kinder) if (k != null) e.append(k)
    return e
  }
  function melde(a, text, art) {
    const k = schluessel(a)
    merk[k] = Object.assign(merk[k] || {}, { stand: text, standArt: art || '' })
    const s = document.querySelector('[data-stand="' + CSS.escape(k) + '"]')
    if (s) { s.textContent = text; s.className = 'stand ' + (art || '') }
  }

  async function hochladen(a, dateien) {
    let n = 0
    for (const d of dateien) {
      n++
      melde(a, t('laedt', { n, alle: dateien.length }))
      try { await api('api/hochladen?' + ziel(a) + '&name=' + encodeURIComponent(d.name || 'datei'), d, { 'content-type': d.type || 'application/octet-stream' }) }
      catch (e) { melde(a, t('ladenFehler'), 'warn'); return }
    }
    melde(a, t(dateien.length === 1 ? 'angekommen.eins' : 'angekommen.viele', { n: dateien.length }))
    laden(true)
  }
  function wahl(a, text, accept, capture, mehrere) {
    const i = el('input', { type: 'file', accept, capture, multiple: mehrere, onchange: (e) => { const f = [...e.target.files]; e.target.value = ''; if (f.length) hochladen(a, f) } })
    return el('label', { class: 'knopf' }, text, i)
  }
  async function ton(a, knopf) {
    if (aufnahme) { aufnahme.rekorder.stop(); return }
    try {
      const strom = await navigator.mediaDevices.getUserMedia({ audio: true })
      const rekorder = new MediaRecorder(strom), teile = []
      rekorder.ondataavailable = (e) => teile.push(e.data)
      rekorder.onstop = () => {
        strom.getTracks().forEach((s) => s.stop())
        aufnahme = null
        hochladen(a, [new File(teile, 'aufnahme', { type: (rekorder.mimeType || 'audio/mp4').split(';')[0] })])
      }
      rekorder.start()
      aufnahme = { rekorder }
      knopf.textContent = t('tonBeenden')
      knopf.classList.add('laeuft')
      melde(a, t('nimmtAuf'), 'warn')
    } catch (e) { melde(a, t('keinMikrofon'), 'warn') }
  }

  // --- Diktat (R-89): aufnehmen, auf dem Rechner in Text umsetzen, ans Textfeld anhängen. Abgeschickt wird erst mit dem Knopf.
  async function diktat(feld, knopf, melde, merken) {
    if (aufnahme) { if (aufnahme.knopf === knopf) aufnahme.rekorder.stop(); return }
    let strom
    try { strom = await navigator.mediaDevices.getUserMedia({ audio: true }) } catch (e) { melde(t('keinMikrofon'), 'warn'); return }
    const rekorder = new MediaRecorder(strom), teile = []
    rekorder.ondataavailable = (e) => teile.push(e.data)
    rekorder.onstop = async () => {
      strom.getTracks().forEach((s) => s.stop())
      knopf.textContent = t('diktat')
      knopf.classList.remove('laeuft')
      knopf.disabled = true
      melde(t('diktatWirdText'))
      try {
        const typ = (rekorder.mimeType || 'audio/mp4').split(';')[0]
        const r = await fetch('api/diktat', { method: 'POST', credentials: 'same-origin', body: new Blob(teile, { type: typ }), headers: { 'x-coop-handy': '1', 'content-type': typ } })
        const j = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(j.fehler || String(r.status))
        const text = String(j.text || '').trim()
        if (text) { feld.value = feld.value.trim() ? feld.value.trimEnd() + ' ' + text : text; merken(feld.value) }
        melde(text ? t('diktatFertig') : t('diktatLeer'), text ? '' : 'warn')
      } catch (e) { melde(t('diktatFehler', { grund: e.message }), 'warn') }
      finally { aufnahme = null; knopf.disabled = false }
    }
    rekorder.start()
    aufnahme = { rekorder, knopf }
    knopf.textContent = t('diktatBeenden')
    knopf.classList.add('laeuft')
    melde(t('nimmtAuf'), 'warn')
  }
  const diktatKnopf = (feld, melde, merken) => {
    if (!kannAufnehmen) return null
    const b = el('button', { class: 'knopf', type: 'button' }, t('diktat'))
    b.addEventListener('click', () => diktat(feld, b, melde, merken))
    return b
  }

  function karte(a) {
    const k = schluessel(a)
    const z = merk[k] || (merk[k] = {})
    const geliefert = a.status === 'geliefert'
    const wo = [a.projekt, a.frei ? t('eigene') : a.sitzung ? t('vonSitzung', { sitzung: a.sitzung }) : null].filter(Boolean).join(' · ')
    const wann = new Date(a.zeit).toLocaleTimeString(gebiet, { hour: '2-digit', minute: '2-digit' }) + (geliefert ? ' · ' + t('abgeschickt') : '')
    const c = el('section', { class: 'karte ' + (geliefert ? 'geliefert' : 'offen') })
    c.append(el('div', { class: 'kopf' }, el('span', { class: 'wo' }, wo), el('span', { class: 'wann' }, wann)))
    c.append(el('h2', {}, a.titel))
    if (a.text) c.append(el('p', { class: 'text' }, a.text))
    const kn = el('div', { class: 'knoepfe' })
    if (a.art !== 'ton') kn.append(wahl(a, t('fotoAufnehmen'), 'image/*', 'environment', false), wahl(a, t('mediathek'), 'image/*,video/*', null, true))
    if (a.art !== 'foto') {
      if (kannAufnehmen) { const b = el('button', { class: 'knopf', type: 'button' }, t('tonAufnehmen')); b.addEventListener('click', () => ton(a, b)); kn.append(b) }
      kn.append(wahl(a, t('tonDatei'), 'audio/*,.m4a,.mp3,.wav', null, true))
    }
    c.append(kn)
    if (a.dateien.length) {
      const d = el('div', { class: 'dateien' })
      for (const f of a.dateien) {
        const inhalt = f.art === 'bild' && !/\.hei[cf]$/.test(f.name)
          ? el('img', { src: 'api/datei?' + ziel(a) + '&name=' + encodeURIComponent(f.name), alt: '', loading: 'lazy' })
          : f.art === 'ton' || f.art === 'video' ? (f.wartet ? t('tonWirdText') : t(f.art)) : f.art === 'bild' ? f.name.slice(-4).toUpperCase().replace('.', '') : t('datei')
        d.append(el('div', { class: 'datei' }, inhalt,
          el('button', { class: 'knopf weg', type: 'button', 'aria-label': t('entfernen'), onclick: async () => { try { await api('api/loeschen?' + ziel(a), JSON.stringify({ name: f.name })) } catch (e) { /* zeigt das Neuladen */ } laden(true) } }, '×')))
      }
      c.append(d)
      for (const f of a.dateien) {
        if (f.text) c.append(el('p', { class: 'gesprochen' }, '„' + f.text + '“'))
        if (f.fehler) c.append(el('p', { class: 'gesprochen warnung' }, t('ohneText', { grund: f.fehler })))
      }
    }
    const notiz = el('textarea', { placeholder: t('notiz'), rows: 1, 'aria-label': t('notiz') })
    notiz.value = z.notiz !== undefined ? z.notiz : a.notiz
    notiz.addEventListener('input', () => { z.notiz = notiz.value })
    c.append(notiz)
    const dk = diktatKnopf(notiz, (text, art) => melde(a, text, art), (w) => { z.notiz = w })
    const s = el('button', { class: 'knopf' + (dk ? '' : ' haupt'), type: 'button' }, geliefert ? t('nochmal') : t('senden'))
    s.addEventListener('click', async () => {
      s.disabled = true
      try { await api('api/senden?' + ziel(a), JSON.stringify({ notiz: notiz.value })); melde(a, t(a.frei && !a.sitzung ? 'gesendetOhne' : 'gesendet'), 'gut'); laden(true) }
      catch (e) { melde(a, t('sendenFehler'), 'warn'); s.disabled = false }
    })
    c.append(el('div', { class: 'knoepfe' }, dk, s))
    c.append(el('div', { class: 'stand ' + (z.standArt || ''), 'data-stand': k, role: 'status' }, z.stand || ''))
    return c
  }

  // --- Eingang des Decks: lesen, eine Option wählen, abhaken
  function posten(e) {
    const k = 'e/' + e.projektId + '/' + e.kennung
    const z = merk[k] || (merk[k] = {})
    const wo = [e.projekt, e.sitzung ? t('vonSitzung', { sitzung: e.sitzung }) : null].filter(Boolean).join(' · ')
    const wann = new Date(e.zeit).toLocaleTimeString(gebiet, { hour: '2-digit', minute: '2-digit' })
    const c = el('section', { class: 'karte posten ' + e.art })
    c.append(el('div', { class: 'kopf' }, el('span', { class: 'wo' }, t('art.' + e.art) + ' · ' + wo), el('span', { class: 'wann' }, wann)))
    c.append(el('h2', {}, e.titel))
    if (e.text && e.text !== e.titel) c.append(el('p', { class: 'text' }, e.text))
    if (e.ergebnis) c.append(el('p', { class: 'gesprochen' }, e.ergebnis))
    const stand = el('div', { class: 'stand ' + (z.standArt || ''), role: 'status' }, z.stand || '')
    const melde = (text, art) => { z.stand = text; z.standArt = art || ''; stand.textContent = text; stand.className = 'stand ' + (art || '') }
    const ziel = 'p=' + encodeURIComponent(e.projektId) + '&id=' + encodeURIComponent(e.kennung)
    if (e.art === 'frage' && e.amDeck) {
      c.append(el('p', { class: 'text leise' }, t('nurAmDeck')))
    } else if (e.art === 'frage') {
      // Eine Option antippen; ein eigener Text geht mit, als Zusatz oder allein (R-89). Er wird eine Datei, nicht getippt.
      const feld = el('textarea', { placeholder: t(e.optionen.length ? 'zusatz' : 'eigeneAntwort'), rows: 2, 'aria-label': t(e.optionen.length ? 'zusatz' : 'eigeneAntwort') })
      feld.value = z.text || ''
      feld.addEventListener('input', () => { z.text = feld.value })
      const alle = []
      const schicke = async (option, was) => {
        for (const x of alle) x.disabled = true
        const koerper = { text: feld.value }
        if (option) koerper.option = option.id
        try { await api('api/antwort?' + ziel, JSON.stringify(koerper)); z.text = ''; melde(t('beantwortet', { option: was }), 'gut'); laden(true) }
        catch (err) { melde(t('antwortFehler'), 'warn'); for (const x of alle) x.disabled = false }
      }
      const kn = el('div', { class: 'optionen' })
      for (const o of e.optionen) {
        const b = el('button', { class: 'knopf option', type: 'button' }, el('b', {}, o.id), el('span', {}, o.titel, o.beschreibung ? el('small', {}, o.beschreibung) : null))
        b.addEventListener('click', () => schicke(o, o.id + ' — ' + o.titel))
        alle.push(b)
        kn.append(b)
      }
      if (e.optionen.length) c.append(kn)
      c.append(feld)
      const nurText = el('button', { class: 'knopf', type: 'button' }, t(e.optionen.length ? 'nurText' : 'textSenden'))
      nurText.addEventListener('click', () => { if (feld.value.trim()) schicke(null, t('eigenerText')); else { melde(t('textFehlt'), 'warn'); feld.focus() } })
      alle.push(nurText)
      const dk = diktatKnopf(feld, melde, (w) => { z.text = w })
      c.append(el('div', { class: 'knoepfe' }, dk, nurText))
      if (!dk) nurText.classList.add('haupt')
      c.append(el('p', { class: 'text leise klein' }, t('alsDatei')))
    } else {
      const b = el('button', { class: 'knopf', type: 'button' }, t('gesehen'))
      b.addEventListener('click', async () => {
        b.disabled = true
        try { await api('api/gesehen?' + ziel, JSON.stringify({ art: e.art })); laden(true) } catch (err) { b.disabled = false }
      })
      c.append(el('div', { class: 'knoepfe' }, b))
    }
    c.append(stand)
    return c
  }

  let zuletzt = ''
  async function laden(sofort) {
    if (aufnahme || nebenAnsicht()) return
    let l
    try { l = await api('api/lage') } catch (e) { lage.textContent = t('keineVerbindung'); return }
    lage.textContent = ''
    projekte = l.projekte
    const bild = JSON.stringify([l.eingang, l.anfragen])
    if (bild === zuletzt) return
    // Nicht unter dem Tippen neu zeichnen: die Notiz verlöre den Fokus.
    if (!sofort && document.activeElement && document.activeElement.tagName === 'TEXTAREA') return
    zuletzt = bild
    $('eingang').replaceChildren(...(l.eingang || []).map(posten))
    liste.replaceChildren(...l.anfragen.map(karte))
    const wartet = (l.eingang || []).length > 0
    $('wartetTitel').hidden = !wartet
    $('lieferTitel').hidden = !(wartet && l.anfragen.length > 0)
    $('leer').hidden = wartet || l.anfragen.length > 0
  }

  // --- Etwas ohne Anfrage schicken
  function sitzungenFuellen() {
    const p = projekte.find((x) => x.id === $('freiProjekt').value)
    $('freiSitzung').replaceChildren(...(p ? p.sitzungen : []).map((s) => el('option', { value: s.id }, s.titel)), el('option', { value: '' }, t('freiOhneSitzung')))
  }
  $('frei').addEventListener('click', () => {
    $('freiProjekt').replaceChildren(...projekte.map((p) => el('option', { value: p.id }, p.name)))
    sitzungenFuellen()
    $('freiForm').hidden = false
    $('frei').hidden = true
    $('freiTitel').focus()
  })
  $('freiProjekt').addEventListener('change', sitzungenFuellen)
  const freiZu = () => { $('freiForm').hidden = true; $('frei').hidden = false; $('freiTitel').value = '' }
  $('freiAbbrechen').addEventListener('click', freiZu)
  $('freiForm').addEventListener('submit', async (e) => {
    e.preventDefault()
    const titel = $('freiTitel').value.trim()
    if (!titel || !$('freiProjekt').value) return
    try { await api('api/neu', JSON.stringify({ titel, projekt: $('freiProjekt').value, sitzung: $('freiSitzung').value })); freiZu(); laden(true) }
    catch (err) { lage.textContent = t('keineVerbindung') }
  })

  // --- Artefakte lesen (R-90, Tablet Stufe B): nur ansehen. Der Inhalt kommt als Daten und wird hier als Text gesetzt, nie als HTML.
  const lesen = $('lesen')
  $('zumEingang').textContent = t('ansicht.eingang')
  $('zuArtefakten').textContent = t('ansicht.artefakte')
  $('zuSitzungen').textContent = t('ansicht.sitzungen')
  const nebenAnsicht = () => /^#(artefakte|sitzungen)/.test(location.hash)

  // --- Session mitlesen (R-91): der sichtbare Bildschirm als Text, erneuert alle paar Sekunden. Kein Weg zurück in die Session.
  let mitlesen = null
  async function sitzungen(pid, sid) {
    if (mitlesen) { clearTimeout(mitlesen); mitlesen = null }
    if (!pid || !sid) {
      let l
      try { l = await api('api/lage') } catch (e) { lesen.replaceChildren(el('p', { class: 'leise' }, t('keineVerbindung'))); return }
      const teile = [el('p', { class: 'text leise klein' }, t('mitlesenHinweis'))]
      for (const p of l.projekte.filter((x) => x.sitzungen.length)) {
        teile.push(el('h2', { class: 'abschnitt' }, p.name))
        teile.push(el('div', { class: 'optionen' }, ...p.sitzungen.map((s) => el('a', { class: 'knopf option', href: '#sitzungen/' + encodeURIComponent(p.id) + '/' + encodeURIComponent(s.id) }, el('span', {}, s.titel)))))
      }
      if (teile.length === 1) teile.push(el('p', { class: 'leise' }, t('keineSitzung')))
      lesen.replaceChildren(...teile)
      return
    }
    const bild = el('pre', { class: 'bildschirm' })
    const stand = el('span', { class: 'leise klein' })
    const kopf = el('div', { class: 'lesekopf' }, el('a', { class: 'knopf', href: '#sitzungen' }, t('zurueck')), el('div', {}, el('h2', {}, '…'), stand))
    lesen.replaceChildren(kopf, bild)
    let unten = true
    const runde = async () => {
      if (location.hash !== '#sitzungen/' + encodeURIComponent(pid) + '/' + encodeURIComponent(sid)) return
      try {
        const d = await api('api/bildschirm?p=' + encodeURIComponent(pid) + '&s=' + encodeURIComponent(sid))
        unten = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 40
        kopf.querySelector('h2').textContent = d.titel
        stand.textContent = d.projekt + ' · ' + t('nurLesen') + ' · ' + new Date(d.zeit).toLocaleTimeString(gebiet)
        if (bild.textContent !== d.text) { bild.textContent = d.text; if (unten) window.scrollTo(0, document.documentElement.scrollHeight) }
      } catch (e) { stand.textContent = t('sitzungWeg') }
      if (document.visibilityState === 'visible') mitlesen = setTimeout(runde, 3000)
      else mitlesen = null
    }
    runde()
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !mitlesen && location.hash.startsWith('#sitzungen/')) runde() }, { once: true })
  }

  // Inline-Markdown: Code, fett, kursiv, Links (nur ihr Text). Alles wird Textknoten.
  function inline(text) {
    const teile = []
    const muster = /(`[^`]+`)|(\*\*[^*]+\*\*|__[^_]+__)|(\*[^*\s][^*]*\*|_[^_\s][^_]*_)|(\[[^\]]+\]\([^)]*\))/g
    let bis = 0, m
    while ((m = muster.exec(text))) {
      if (m.index > bis) teile.push(text.slice(bis, m.index))
      const s = m[0]
      if (m[1]) teile.push(el('code', {}, s.slice(1, -1)))
      else if (m[2]) teile.push(el('strong', {}, ...inline(s.slice(2, -2))))
      else if (m[3]) teile.push(el('em', {}, ...inline(s.slice(1, -1))))
      else teile.push(el('span', { class: 'link' }, ...inline(s.slice(1, s.indexOf(']')))))
      bis = m.index + s.length
    }
    if (bis < text.length) teile.push(text.slice(bis))
    return teile
  }
  const zellen = (z) => z.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((x) => x.trim())
  function markdown(md) {
    const z = md.replace(/\r\n?/g, '\n').split('\n')
    const aus = el('div', { class: 'md' })
    let i = 0
    while (i < z.length) {
      const l = z[i]
      if (!l.trim()) { i++; continue }
      if (/^```/.test(l)) {
        const code = []
        i++
        while (i < z.length && !/^```/.test(z[i])) code.push(z[i++])
        i++
        aus.append(el('pre', {}, el('code', {}, code.join('\n'))))
        continue
      }
      const h = /^(#{1,6})\s+(.*)$/.exec(l)
      if (h) { aus.append(el('h' + Math.min(6, h[1].length + 1), {}, ...inline(h[2].replace(/\s+#+\s*$/, '')))); i++; continue }
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { aus.append(el('hr')); i++; continue }
      if (/^\s*\|/.test(l) && i + 1 < z.length && /^\s*\|?\s*:?-+/.test(z[i + 1])) {
        const kopf = zellen(l)
        i += 2
        const tb = el('tbody')
        while (i < z.length && /^\s*\|/.test(z[i])) { tb.append(el('tr', {}, ...zellen(z[i]).map((c) => el('td', {}, ...inline(c))))); i++ }
        aus.append(el('div', { class: 'tabelle' }, el('table', {}, el('thead', {}, el('tr', {}, ...kopf.map((c) => el('th', {}, ...inline(c))))), tb)))
        continue
      }
      if (/^\s*>/.test(l)) {
        const zit = []
        while (i < z.length && /^\s*>/.test(z[i])) zit.push(z[i++].replace(/^\s*>\s?/, ''))
        aus.append(el('blockquote', {}, ...inline(zit.join(' '))))
        continue
      }
      const li = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/
      if (li.test(l)) {
        const nummer = /\d/.test(li.exec(l)[2])
        const liste = el(nummer ? 'ol' : 'ul')
        let punkt = null
        while (i < z.length && z[i].trim()) {
          const m = li.exec(z[i])
          if (m) { punkt = el('li', {}, ...inline(m[3])); if (m[1].length >= 2) punkt.className = 'tief'; liste.append(punkt) }
          else if (punkt) punkt.append(' ', ...inline(z[i].trim()))
          i++
        }
        aus.append(liste)
        continue
      }
      const absatz = []
      while (i < z.length && z[i].trim() && !/^(#{1,6}\s|```|\s*>|\s*\|)/.test(z[i]) && !li.test(z[i])) absatz.push(z[i++].trim())
      aus.append(el('p', {}, ...inline(absatz.join(' '))))
    }
    return aus
  }

  const statusName = (s) => t('status.' + s)
  function roadmap(d) {
    const box = el('div')
    const zeigeAlle = merk.roadmapAlle === true
    const umschalten = el('button', { class: 'knopf breit', type: 'button' }, t(zeigeAlle ? 'erledigteVerbergen' : 'erledigteZeigen'))
    umschalten.addEventListener('click', () => { merk.roadmapAlle = !zeigeAlle; zeigen() })
    box.append(umschalten)
    const ms = d.meilensteine.concat([{ id: '', titel: t('ohneMeilenstein'), ziel: '' }])
    for (const m of ms) {
      const punkte = d.punkte.filter((x) => (x.meilenstein || '') === m.id || (!m.id && x.meilenstein && !d.meilensteine.some((y) => y.id === x.meilenstein)))
      const sichtbar = punkte.filter((x) => zeigeAlle || (x.status !== 'erledigt' && x.status !== 'verworfen'))
      if (!sichtbar.length) continue
      box.append(el('h2', { class: 'abschnitt' }, (m.id ? m.id + ' · ' : '') + m.titel + ' · ' + sichtbar.length))
      if (m.ziel) box.append(el('p', { class: 'text leise klein' }, m.ziel))
      for (const x of sichtbar) {
        const kopf = el('summary', {}, el('b', {}, x.id), ' ', x.titel, ' ', el('span', { class: 'marke ' + x.status }, statusName(x.status) + (x.vorschlag ? ' → ' + statusName(x.vorschlag) : '')))
        const det = el('details', { class: 'karte punkt ' + x.status }, kopf)
        if (x.beschreibung) det.append(el('p', { class: 'text' }, ...inline(x.beschreibung)))
        if (x.abnahme.length) det.append(el('h3', {}, t('abnahme')), el('ul', {}, ...x.abnahme.map((a) => el('li', {}, ...inline(a)))))
        if (x.notiz) det.append(el('h3', {}, t('letzteNotiz')), el('p', { class: 'text' }, ...inline(x.notiz)))
        box.append(det)
      }
    }
    return box
  }
  function uebergabe(d) {
    const box = el('div')
    if (!d.eintraege.length) box.append(el('p', { class: 'leise' }, t('nichts')))
    for (const e of d.eintraege) {
      const c = el('section', { class: 'karte ' + (e.erledigt ? 'geliefert' : 'offen') })
      const wann = e.zeit ? new Date(e.zeit).toLocaleString(gebiet, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''
      c.append(el('div', { class: 'kopf' }, el('span', { class: 'wo' }, [e.id, e.von].filter(Boolean).join(' · ')), el('span', { class: 'wann' }, wann + (e.erledigt ? ' · ' + t('ueErledigt') : ''))))
      c.append(el('p', { class: 'text' }, ...inline(e.stand)))
      if (e.offen.length) c.append(el('h3', {}, t('offen')), el('ul', {}, ...e.offen.map((o) => el('li', {}, ...inline(o)))))
      if (e.naechster) c.append(el('h3', {}, t('naechster')), el('p', { class: 'text' }, ...inline(e.naechster)))
      box.append(c)
    }
    return box
  }
  function review(d) {
    const box = el('div')
    if (d.gegenstand) box.append(el('p', { class: 'text leise' }, ...inline(d.gegenstand)))
    for (const b of d.befunde) {
      const det = el('details', { class: 'karte punkt' }, el('summary', {}, el('b', {}, b.id), ' ', b.titel, ' ', el('span', { class: 'marke' }, [b.schwere, b.status].filter(Boolean).join(' · '))))
      if (b.fundstelle) det.append(el('p', { class: 'text leise klein' }, b.fundstelle))
      if (b.beschreibung) det.append(el('p', { class: 'text' }, ...inline(b.beschreibung)))
      if (b.vorschlag) det.append(el('h3', {}, t('vorschlag')), el('p', { class: 'text' }, ...inline(b.vorschlag)))
      box.append(det)
    }
    return box
  }

  let letzteDaten = null
  async function zeigen() {
    const h = decodeURIComponent(location.hash.replace(/^#/, ''))
    const imLesen = h.startsWith('artefakte') || h.startsWith('sitzungen')
    const inSitzungen = h.startsWith('sitzungen')
    document.body.classList.toggle('liest', imLesen)
    $('eingangSeite').hidden = imLesen
    lesen.hidden = !imLesen
    $('zumEingang').classList.toggle('an', !imLesen)
    $('zuArtefakten').classList.toggle('an', imLesen && !inSitzungen)
    $('zuSitzungen').classList.toggle('an', inSitzungen)
    $('titel').textContent = t(inSitzungen ? 'ansicht.sitzungen' : imLesen ? 'ansicht.artefakte' : 'titel')
    if (!inSitzungen && mitlesen) { clearTimeout(mitlesen); mitlesen = null }
    if (!imLesen) { laden(true); return }
    const [, pid, aid] = h.split('/')
    if (inSitzungen) return sitzungen(pid, aid)
    if (!pid || !aid) {
      let l
      try { l = await api('api/artefakte') } catch (e) { lesen.replaceChildren(el('p', { class: 'leise' }, t('keineVerbindung'))); return }
      const teile = []
      for (const p of l.projekte) {
        teile.push(el('h2', { class: 'abschnitt' }, p.name))
        const liste = el('div', { class: 'optionen' })
        for (const a of p.artefakte) liste.append(el('a', { class: 'knopf option', href: '#artefakte/' + encodeURIComponent(p.id) + '/' + encodeURIComponent(a.id) }, el('span', {}, a.titel, a.titel === t('typ.' + a.typ) ? null : el('small', {}, t('typ.' + a.typ)))))
        teile.push(liste)
      }
      if (!teile.length) teile.push(el('p', { class: 'leise' }, t('artefakteLeer')))
      lesen.replaceChildren(...teile)
      return
    }
    let d = letzteDaten && letzteDaten.schluessel === pid + '/' + aid ? letzteDaten.d : null
    if (!d) {
      lesen.replaceChildren(el('p', { class: 'leise' }, '…'))
      try { d = await api('api/artefakt?p=' + encodeURIComponent(pid) + '&id=' + encodeURIComponent(aid)) } catch (e) { lesen.replaceChildren(el('a', { class: 'knopf', href: '#artefakte' }, t('zurueck')), el('p', { class: 'leise' }, t('nichtLesbar'))); return }
      letzteDaten = { schluessel: pid + '/' + aid, d }
    }
    const kopf = el('div', { class: 'lesekopf' }, el('a', { class: 'knopf', href: '#artefakte' }, t('zurueck')), el('div', {}, el('h2', {}, d.titel), el('span', { class: 'leise klein' }, d.projekt + ' · ' + t('typ.' + d.typ))))
    const inhalt = d.markdown !== undefined ? markdown(d.markdown) : d.typ === 'roadmap' ? roadmap(d) : d.typ === 'uebergabe' ? uebergabe(d) : review(d)
    lesen.replaceChildren(kopf, inhalt, d.gekuerzt ? el('p', { class: 'leise klein' }, t('gekuerzt')) : '')
  }
  window.addEventListener('hashchange', () => { letzteDaten = null; zeigen(); window.scrollTo(0, 0) })

  zeigen()
  setInterval(() => { if (!nebenAnsicht()) laden() }, 4000)
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && laden())
})()
