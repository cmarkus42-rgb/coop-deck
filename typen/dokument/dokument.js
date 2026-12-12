/* Dokument und Projektblatt — Markdown lesbar, jeder Block mit Datei und Zeile als Bezug. */
(function () {
  const { el, laden, fehlerZeigen, t } = window.coop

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
    const wurzel = el('main', { class: 'blatt dok' })
    const kopf = metaKasten(stand)
    // Bilder mit Pfad im Projekt kommen über den Dateibrowser: abgeschottet, nur Bild, Ton, Film und PDF.
    const teile = window.coopBloecke.bloecke(text, datei, { bild: (pfad) => `/api/p/${window.coop.pid}/dateien/roh?pfad=${encodeURIComponent(pfad)}` })
    wurzel.append(...teile)
    // Die Angaben zum Projekt stehen nach dem Titel, vor den Vorgaben (PS-18).
    if (kopf) { const h1 = wurzel.querySelector('.b-heading'); if (h1) h1.after(kopf); else wurzel.prepend(kopf) }
    if (!teile.length) wurzel.append(el('p', { class: 'leise', text: t('typ.dokument.leer') }))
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
