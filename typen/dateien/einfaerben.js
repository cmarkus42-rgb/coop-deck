/*
 * Dateibrowser — kleiner Einfärber für Quelltext. Keine Bibliothek, kein Zerteiler nach Grammatik: er kennt
 * Kommentar (k), Zeichenkette (s), Zahl (z) und Schlüsselwort (w), mehr braucht ein Betrachter nicht.
 * `zeilen(text, sprache)` liefert je Zeile eine Liste aus [klasse, text]; zusammengesetzt ergibt jede Zeile
 * wieder genau ihren Text. Die Farben setzt die Seite über die Klassen f-k, f-s, f-z, f-w.
 */
(function () {
  const W = (s) => new Set(s.split(' '))
  const C_ART = { zeile: ['//'], block: [['/*', '*/']], text: ['"', "'"] }
  const SPRACHEN = {
    js: { ...C_ART, lang: ['`'], woerter: W('as async await break case catch class const continue debugger default delete do else enum export extends false finally for from function get if implements import in instanceof interface let new null of private protected public readonly return set static super switch this throw true try type typeof undefined var void while with yield') },
    c: { ...C_ART, woerter: W('abstract auto bool break case catch char class const constexpr continue default defer delete do double else enum explicit extern false final finally float fn for func function go goto if impl import inline int interface let long match module mut namespace new nil null nullptr operator package private protected pub public return short signed sizeof static struct super switch template this throw true try type typedef union unsigned use using var virtual void volatile while') },
    python: { zeile: ['#'], text: ['"', "'"], dreifach: true, woerter: W('False None True and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield') },
    json: { text: ['"'], woerter: W('true false null') },
    shell: { zeile: ['#'], text: ['"', "'"], woerter: W('if then else elif fi for in do done while until case esac function return local export select time') },
    konfig: { zeile: ['#', ';'], text: ['"', "'"], woerter: W('true false null yes no on off') },
    sql: { zeile: ['--'], block: [['/*', '*/']], text: ["'", '"'], gross: true, woerter: W('ADD ALL ALTER AND AS ASC BEGIN BETWEEN BY CASE COMMIT CREATE DELETE DESC DISTINCT DROP ELSE END EXISTS FALSE FROM GROUP HAVING IF IN INDEX INNER INSERT INTO IS JOIN KEY LEFT LIKE LIMIT NOT NULL ON OR ORDER OUTER PRIMARY REFERENCES RIGHT ROLLBACK SELECT SET TABLE THEN TRUE UNION UNIQUE UPDATE VALUES VIEW WHEN WHERE WITH') },
    ruby: { zeile: ['#'], text: ['"', "'"], woerter: W('alias and begin break case class def do else elsif end ensure false for if in module next nil not or redo rescue retry return self super then true unless until when while yield') },
    lua: { zeile: ['--'], text: ['"', "'"], woerter: W('and break do else elseif end false for function goto if in local nil not or repeat return then true until while') },
    css: { block: [['/*', '*/']], text: ['"', "'"], css: true, woerter: W('') },
  }
  const ENDUNGEN = {
    js: 'js jsx mjs cjs ts tsx mts cts',
    c: 'c h cc cpp cxx hpp java go rs swift kt kts cs php scad dart m mm glsl',
    python: 'py pyw pyi', json: 'json jsonc json5 webmanifest geojson', shell: 'sh bash zsh fish command',
    konfig: 'yml yaml toml ini conf cfg properties env editorconfig', sql: 'sql', ruby: 'rb', lua: 'lua',
    css: 'css scss less', html: 'html htm xml svg vue svelte xhtml plist', markdown: 'md markdown mdx',
  }
  const NACH_ENDUNG = {}
  for (const [sprache, liste] of Object.entries(ENDUNGEN)) for (const e of liste.split(' ')) NACH_ENDUNG[e] = sprache
  const NAMEN = { '.zshrc': 'shell', '.bashrc': 'shell', '.profile': 'shell', '.zprofile': 'shell', '.bash_profile': 'shell', '.gitignore': 'konfig', '.gitattributes': 'konfig', '.npmrc': 'konfig' }

  /** Sprache nach dem Dateinamen; Unbekanntes ist `text` und bleibt ungefärbt. */
  function sprache(name) {
    const n = String(name || '').split('/').pop() || ''
    if (NAMEN[n]) return NAMEN[n]
    const punkt = n.lastIndexOf('.')
    return (punkt > 0 && NACH_ENDUNG[n.slice(punkt + 1).toLowerCase()]) || 'text'
  }

  const ZAHL = /(?:0[xX][0-9a-fA-F_]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?)[a-zA-Z%]*/y
  const WORT = /[A-Za-z_$][\w$]*/y
  const WORT_CSS = /@?[A-Za-z_-][\w-]*/y
  const istWortzeichen = (c) => c !== undefined && /[\w$]/.test(c)

  /** Ende einer Zeichenkette ab `i` (hinter dem öffnenden Zeichen): Index hinter dem schließenden oder -1. */
  function endeVon(zeile, i, schluss) {
    for (let j = i; j < zeile.length; j++) {
      if (zeile[j] === '\\') { j++; continue }
      if (zeile.startsWith(schluss, j)) return j + schluss.length
    }
    return -1
  }

  function allgemein(text, s) {
    const aus = []
    let offen = null // { schluss, klasse }: ein Kommentar oder eine Zeichenkette, die über die Zeile hinausreicht
    for (const zeile of text.split('\n')) {
      const teile = []
      let glatt = ''
      const gib = (klasse, stueck) => {
        if (!stueck) return
        if (!klasse) { glatt += stueck; return }
        if (glatt) { teile.push(['', glatt]); glatt = '' }
        teile.push([klasse, stueck])
      }
      let i = 0
      while (i < zeile.length) {
        if (offen) {
          const ende = offen.klasse === 'k' ? (zeile.indexOf(offen.schluss, i) < 0 ? -1 : zeile.indexOf(offen.schluss, i) + offen.schluss.length) : endeVon(zeile, i, offen.schluss)
          if (ende < 0) { gib(offen.klasse, zeile.slice(i)); i = zeile.length; break }
          gib(offen.klasse, zeile.slice(i, ende))
          i = ende
          offen = null
          continue
        }
        const c = zeile[i]
        const block = (s.block || []).find(([auf]) => zeile.startsWith(auf, i))
        if (block) {
          const zu = zeile.indexOf(block[1], i + block[0].length)
          if (zu < 0) { gib('k', zeile.slice(i)); offen = { schluss: block[1], klasse: 'k' }; i = zeile.length; break }
          gib('k', zeile.slice(i, zu + block[1].length))
          i = zu + block[1].length
          continue
        }
        // Ein Kommentarzeichen mitten im Wort ist keines (`$#`, `a#b`, Farbwerte).
        if ((s.zeile || []).some((k) => zeile.startsWith(k, i)) && (i === 0 || !istWortzeichen(zeile[i - 1]) && zeile[i - 1] !== '$' && zeile[i - 1] !== '&')) { gib('k', zeile.slice(i)); i = zeile.length; break }
        const lang = s.dreifach && (zeile.startsWith('"""', i) || zeile.startsWith("'''", i)) ? zeile.slice(i, i + 3) : (s.lang || []).includes(c) ? c : null
        if (lang) {
          const ende = endeVon(zeile, i + lang.length, lang)
          if (ende < 0) { gib('s', zeile.slice(i)); offen = { schluss: lang, klasse: 's' }; i = zeile.length; break }
          gib('s', zeile.slice(i, ende))
          i = ende
          continue
        }
        if ((s.text || []).includes(c)) {
          // Eine offene Zeichenkette endet an der Zeile: so färbt ein einzelnes Anführungszeichen nicht den Rest der Datei.
          const ende = endeVon(zeile, i + 1, c)
          gib('s', zeile.slice(i, ende < 0 ? zeile.length : ende))
          i = ende < 0 ? zeile.length : ende
          continue
        }
        if (/\d/.test(c) && !istWortzeichen(zeile[i - 1]) && !(s.css && zeile[i - 1] === '-') && zeile[i - 1] !== '#') {
          ZAHL.lastIndex = i
          const m = ZAHL.exec(zeile)
          if (m) { gib('z', m[0]); i += m[0].length; continue }
        }
        const muster = s.css ? WORT_CSS : WORT
        muster.lastIndex = i
        const w = muster.exec(zeile)
        if (w) {
          const wort = w[0]
          gib(s.css ? (wort[0] === '@' ? 'w' : '') : s.woerter.has(s.gross ? wort.toUpperCase() : wort) ? 'w' : '', wort)
          i += wort.length
          continue
        }
        gib('', c)
        i++
      }
      if (glatt || !teile.length) teile.push(['', glatt])
      aus.push(teile)
    }
    return aus
  }

  /** HTML und XML: Marken und ihre Klammern als Wort, Werte von Attributen als Zeichenkette, Kommentare. */
  function html(text) {
    const aus = []
    let lage = 'text' // text | marke | kommentar
    for (const zeile of text.split('\n')) {
      const teile = []
      let glatt = ''
      const gib = (klasse, stueck) => {
        if (!stueck) return
        if (!klasse) { glatt += stueck; return }
        if (glatt) { teile.push(['', glatt]); glatt = '' }
        teile.push([klasse, stueck])
      }
      let i = 0
      while (i < zeile.length) {
        if (lage === 'kommentar') {
          const zu = zeile.indexOf('-->', i)
          if (zu < 0) { gib('k', zeile.slice(i)); break }
          gib('k', zeile.slice(i, zu + 3)); i = zu + 3; lage = 'text'
          continue
        }
        if (lage === 'text') {
          if (zeile.startsWith('<!--', i)) { lage = 'kommentar'; const zu = zeile.indexOf('-->', i + 4); if (zu < 0) { gib('k', zeile.slice(i)); break } gib('k', zeile.slice(i, zu + 3)); i = zu + 3; lage = 'text'; continue }
          const m = /^<\/?[A-Za-z!?][\w:.-]*/.exec(zeile.slice(i))
          if (m) { gib('w', m[0]); i += m[0].length; lage = 'marke'; continue }
          const naechste = zeile.indexOf('<', i + 1)
          gib('', zeile.slice(i, naechste < 0 ? zeile.length : naechste))
          i = naechste < 0 ? zeile.length : naechste
          continue
        }
        const c = zeile[i]
        if (c === '"' || c === "'") {
          const zu = zeile.indexOf(c, i + 1)
          gib('s', zeile.slice(i, zu < 0 ? zeile.length : zu + 1))
          i = zu < 0 ? zeile.length : zu + 1
          continue
        }
        if (c === '>' || zeile.startsWith('/>', i) || zeile.startsWith('?>', i)) { const n = c === '>' ? 1 : 2; gib('w', zeile.slice(i, i + n)); i += n; lage = 'text'; continue }
        gib('', c)
        i++
      }
      if (glatt || !teile.length) teile.push(['', glatt])
      aus.push(teile)
    }
    return aus
  }

  /** Markdown im Quelltext: Überschriften als Wort, eingezäunte Blöcke als Zeichenkette. */
  function markdown(text) {
    let zaun = false
    return text.split('\n').map((zeile) => {
      if (/^\s*(```|~~~)/.test(zeile)) { zaun = !zaun; return [['s', zeile]] }
      if (zaun) return [['s', zeile]]
      if (/^#{1,6}\s/.test(zeile)) return [['w', zeile]]
      if (/^\s*>/.test(zeile)) return [['k', zeile]]
      return [['', zeile]]
    })
  }

  function zeilen(text, name) {
    const t = String(text ?? '')
    // Auch eine Endung gilt als Name (`ts`, `yml`).
    if (!SPRACHEN[name] && name !== 'html' && name !== 'markdown' && NACH_ENDUNG[name]) name = NACH_ENDUNG[name]
    if (name === 'html') return html(t)
    if (name === 'markdown') return markdown(t)
    const s = SPRACHEN[name]
    return s ? allgemein(t, s) : t.split('\n').map((z) => [['', z]])
  }

  window.coopEinfaerben = { zeilen, sprache }
})()
