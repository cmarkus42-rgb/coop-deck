/* Dokument und Projektblatt — Markdown lesbar, jeder Block mit Datei und Zeile als Bezug. */
(function () {
  const { el, laden, fehlerZeigen, t } = window.coop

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

  const saeubern = window.coop.saeubern

  /**
   * Projektblatt: Angaben zum Projekt und die Regeln, die aus ihnen folgen. Sie kommen aus `.coop/project.json`
   * und werden im Deck unter „Projekt“ geändert, nicht in dieser Datei.
   */
  function metaKasten(stand) {
    const pj = stand.projekt
    if (!stand.artefakt || stand.artefakt.typ !== 'projektblatt' || !pj || !pj.meta) return null
    const m = pj.meta
    const zeile = (k, v) => el('div', { class: 'meta-zeile' }, el('span', { class: 'meta-k', text: k }), el('span', { class: 'meta-v', text: v }))
    const kasten = el('section', { class: 'platte meta', 'data-coop-ref': 'projekt:angaben', 'data-coop-label': t('typ.projektblatt.angaben') },
      el('span', { class: 'etikett', text: t('typ.projektblatt.angaben') }),
      zeile(t('typ.projektblatt.stand'), t(`typ.projektblatt.stand.${m.veroeffentlichung}`)),
      zeile(t('typ.projektblatt.lizenz'), m.lizenz || '—'),
      m.ort ? zeile(t('typ.projektblatt.ort'), m.ort) : null,
      pj.ordner ? zeile(t('typ.projektblatt.ordner'), String(pj.ordner)) : null,
    )
    if (pj.regeln && pj.regeln.length) {
      kasten.append(el('div', { class: 'meta-k', text: t('typ.projektblatt.regeln') }), el('ul', {}, ...pj.regeln.map((r) => el('li', { text: r }))))
    }
    kasten.append(el('p', { class: 'leise', text: t('typ.projektblatt.angabenWo') }))
    return kasten
  }

  async function zeichne() {
    const stand = await laden()
    fehlerZeigen(stand.fehler)
    const datei = (stand.artefakt && stand.artefakt.quelle) || stand.datenPfad || ''
    const text = stand.daten || ''
    const tokens = window.marked.lexer(text)
    const wurzel = el('main', { class: 'blatt dok' })
    const kopf = metaKasten(stand)
    let pos = 0
    for (const tok of tokens) {
      const start = pos
      pos += tok.raw.length
      if (tok.type === 'space') continue
      const zeile = zeilenBis(text, start)
      const block = el('div', { class: `block b-${tok.type}` })
      block.innerHTML = saeubern(window.marked.parser([tok]))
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
        const zeilen = block.querySelectorAll('tbody tr')
        zeilen.forEach((tr, i) => bezug(tr, zeile + 2 + i))
        bezug(block, zeile, t('typ.dokument.tabelle', { kopf: kurz(block.querySelector('thead') ? block.querySelector('thead').innerHTML : '') }))
      } else {
        bezug(block, zeile)
      }
      wurzel.append(block)
    }
    // Die Angaben zum Projekt stehen nach dem Titel, vor den Vorgaben (PS-18).
    if (kopf) { const h1 = wurzel.querySelector('.b-heading'); if (h1) h1.after(kopf); else wurzel.prepend(kopf) }
    if (!tokens.length) wurzel.append(el('p', { class: 'leise', text: t('typ.dokument.leer') }))
    wurzel.append(el('footer', { class: 'leise mono', text: datei }))
    const h1 = wurzel.querySelector('h1')
    document.title = h1 ? h1.textContent : (stand.artefakt && stand.artefakt.titel) || t('typ.dokument.titel')
    const y = scrollY
    document.body.replaceChildren(wurzel)
    scrollTo(0, y)
  }

  let timer = null
  window.coop.beiAenderung(() => { clearTimeout(timer); timer = setTimeout(zeichne, 200) })
  zeichne()
})()
