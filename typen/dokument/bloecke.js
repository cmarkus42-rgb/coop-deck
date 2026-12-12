/*
 * Markdown als Folge von Blöcken, jeder mit Datei und Zeile als Bezug. Gemeinsam für das Dokument, das
 * Projektblatt und den Dateibrowser: wer eine Stelle markiert, trifft überall dieselbe Art Bezug
 * (`datei:<pfad>:<zeile>`). Braucht `/lib/coop.js` und `/lib/marked.js`.
 */
(function () {
  const { el, t, saeubern } = window.coop

  function zeilenBis(text, n) {
    let z = 1
    for (let i = 0; i < n && i < text.length; i++) if (text.charCodeAt(i) === 10) z++
    return z
  }

  function kurz(html) {
    const d = el('div', {})
    d.innerHTML = html
    return (d.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 70)
  }

  /** Pfad im Projekt zu einer Angabe relativ zur Datei; `null`, wenn sie hinausführt oder eine Adresse ist. */
  function imProjekt(datei, angabe) {
    if (!angabe || /^[a-z][a-z0-9+.-]*:/i.test(angabe) || angabe.startsWith('//') || angabe.startsWith('#')) return null
    let roh = angabe.split('#')[0].split('?')[0]
    try { roh = decodeURIComponent(roh) } catch (e) { /* so nehmen, wie es dasteht */ }
    const teile = roh.startsWith('/') ? [] : String(datei || '').split('/').slice(0, -1)
    for (const s of roh.split('/')) {
      if (!s || s === '.') continue
      if (s === '..') { if (!teile.length) return null; teile.pop() } else teile.push(s)
    }
    return teile.join('/') || null
  }

  /**
   * Die Blöcke eines Markdown-Textes als Elemente.
   * `o.bild(pfad)` nennt die Adresse eines Bildes im Projekt (ohne sie bleiben Bilder mit Pfad im Projekt leer);
   * `o.verweis(pfad, ereignis)` wird gerufen, wenn jemand einen Verweis auf eine Datei im Projekt anklickt.
   */
  function bloecke(text, datei, o) {
    const wahl = o || {}
    const aus = []
    let pos = 0
    for (const tok of window.marked.lexer(text)) {
      const start = pos
      pos += tok.raw.length
      if (tok.type === 'space') continue
      const zeile = zeilenBis(text, start)
      const block = el('div', { class: `block b-${tok.type}` })
      block.innerHTML = saeubern(window.marked.parser([tok]))
      for (const bild of block.querySelectorAll('img[src]')) {
        const pfad = imProjekt(datei, bild.getAttribute('src'))
        if (!pfad) continue
        const adresse = wahl.bild ? wahl.bild(pfad) : null
        if (adresse) bild.setAttribute('src', adresse); else bild.removeAttribute('src')
      }
      if (wahl.verweis) {
        for (const a of block.querySelectorAll('a[href]')) {
          const pfad = imProjekt(datei, a.getAttribute('href'))
          if (pfad) a.addEventListener('click', (e) => { e.preventDefault(); wahl.verweis(pfad, e) })
        }
      }
      const bezug = (knoten, z, label) => {
        knoten.setAttribute('data-coop-ref', `datei:${datei}:${z}`)
        knoten.setAttribute('data-coop-label', label || kurz(knoten.innerHTML))
        knoten.setAttribute('data-coop-datei', datei)
        knoten.setAttribute('data-coop-zeile', String(z))
      }
      if (tok.type === 'list') {
        // Listenpunkte einzeln ansprechbar: Vorgaben und offene Punkte stehen meist in Listen.
        const lis = block.querySelectorAll(':scope > ul > li, :scope > ol > li')
        let ip = start
        tok.items.forEach((item, i) => {
          if (lis[i]) bezug(lis[i], zeilenBis(text, ip))
          ip += item.raw.length
        })
      } else if (tok.type === 'table') {
        block.querySelectorAll('tbody tr').forEach((tr, i) => bezug(tr, zeile + 2 + i))
        bezug(block, zeile, t('typ.dokument.tabelle', { kopf: kurz(block.querySelector('thead') ? block.querySelector('thead').innerHTML : '') }))
      } else {
        bezug(block, zeile)
      }
      aus.push(block)
    }
    return aus
  }

  window.coopBloecke = { bloecke, imProjekt }
})()
