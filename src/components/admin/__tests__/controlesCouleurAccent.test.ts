// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Spec `spec-admin-controles-couleur-accent` (décision du 2026-10-20), garde (e) : tous
 * les contrôles actifs de l'admin lisent l'accent du tenant, par son ENCRE (`--color-accent-ink`)
 * ou, pour un aplat, l'accent brut avec son texte « on ». Elle renverse la story backlog-admin-11
 * pour l'état des contrôles, qui les peignait du vert produit.
 *
 * Ce qui reviendrait EN SILENCE sans cette garde (aucun test de rendu ne voit une couleur) :
 *   · un bouton, une piste, un filet ou une carte cochée recopiés avec le vert produit, en hex
 *     (`#2d5016`, `#2d5016cc`), en `rgb(a)(45, 80, 22…)` ou en classe `*-primary-800`, qui jure sur
 *     un tenant violet ;
 *   · une utilité `accent-*` (`accent-(…)`, `accent-[…]`, `accent-current`, `accent-green-600`) ou
 *     un `accentColor` en style sur une case : une DEUXIÈME source de couleur des cases, à côté de
 *     la règle native `.admin-encres :is(input[type=…])` de `globals.css` ;
 *   · un utilitaire `-[color-mix(…)]` ou une encre à opacité (`bg-(--color-accent-ink)/10`) :
 *     Tailwind 4 les compile en couleur OPAQUE avant leur `color-mix` sous `@supports`, un
 *     navigateur sans `color-mix` peindrait un aplat sous un texte. Le voile passe par `.voile-accent` ;
 *   · un état de contrôle peint d'une famille fixe ou d'une valeur arbitraire
 *     (`peer-checked:bg-green-600`, `aria-pressed:bg-[#123456]`) ;
 *   · un TEXTE à l'encre d'accent posé sur `.voile-accent` : l'encre est calée sur 4,5:1 tout juste
 *     contre `#f7f7f6`, elle tombe à 4,1-4,4:1 sur le voile au thème par défaut ;
 *   · une couleur BRUTE du tenant (`var(--color-accent)`, `bg-(--color-primary)`…) hors d'un aplat :
 *     un accent pâle rend une bordure, un point de radio ou un texte invisible.
 *
 * Un APLAT est reconnu à sa paire : la couleur brute en FOND (`bg-(…)`, `bg-[var(…)]`,
 * `background: 'var(…)'`) et, dans la même balise ouvrante (ou la même ligne hors balise, pour une
 * constante de classes), la variable « on » de la MÊME couleur (`--color-on-accent`,
 * `--color-on-primary`).
 *
 * Portée : `src/components/admin/**` et `src/app/admin/**`, tests exclus (ils citent les couleurs
 * comme DONNÉES), commentaires exclus (ils citent les motifs interdits pour les expliquer).
 * Exceptions : par fichier ET par occurrence, chacune avec son nombre EXACT d'occurrences. Une
 * occurrence de plus dans un fichier excusé échoue, une exception qui ne sert plus (ou plus autant)
 * échoue aussi : elle ne survit pas à son code.
 */
import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'

const RACINE = join(__dirname, '..', '..', '..', '..')

interface Fichier {
  chemin: string
  contenu: string
}

interface Exception {
  /** Fragment de la LIGNE qui porte l'occurrence. */
  fragment: string
  /** Nombre exact d'occurrences excusées par ce fragment dans ce fichier. */
  n: number
  raison: string
}

/**
 * Le vert produit en dur, sous toutes ses écritures : hex à 6 ou 8 chiffres (`#2d5016`, `#2d5016cc`),
 * `rgb()` / `rgba()` à virgules ou à espaces (`rgb(45 80 22 / 0.5)`), et l'échelon `primary-800` de
 * l'échelle `@theme` (le même vert, figé). Casse et espaces libres.
 */
const VERT = /#2d5016(?:[0-9a-f]{2})?(?![0-9a-f])|rgba?\(\s*45(?:\s*,\s*|\s+)80(?:\s*,\s*|\s+)22\b|-primary-800\b/gi
/**
 * Toute utilité `accent-*`, préfixée ou non (`hover:accent-(…)`, `accent-current`, `accent-green-600`),
 * et tout `accentColor` en style. Un nom de variable (`--color-accent-ink`) ou de classe composée
 * (`voile-accent`) n'est pas une utilité : le mot y suit un tiret.
 */
const CLASSE_ACCENT = /(?<![\w-])accent-[\w([#]|\baccentColor\s*:/g
/** Un utilitaire arbitraire `color-mix`, quel que soit son préfixe. */
const COLOR_MIX_ARBITRAIRE = /-\[color-mix\(/g
/**
 * Une ENCRE à opacité (`bg-(--color-accent-ink)/10`) : Tailwind 4 la compile en encre PLEINE avant
 * son `color-mix` sous `@supports`. Le filet de la barre, seul usage admis, est une exception.
 */
const ENCRE_OPACITE = /[a-z]-\(\s*--color-[\w-]*-ink\s*\)\/\d+/g
/**
 * Un ÉTAT de contrôle peint d'une famille de la palette Tailwind ou d'une valeur arbitraire, derrière
 * un préfixe d'état : `peer-checked:bg-green-600` (l'interrupteur de la page Sécurité avant le
 * 2026-10-20), `aria-pressed:hover:bg-[#123456]`. L'état lit l'accent (`peer-checked:bg-(--color-accent-ink)`).
 */
const ETAT_PALETTE =
  /(?<![\w-])(?:peer-checked|checked|aria-checked|aria-pressed|aria-selected|aria-current|data-\[[^\]\s]*\]):(?:[\w-]+:)*(?:bg|border|text|ring|outline|accent|fill|stroke|from|to|via|shadow|decoration)-(?:[a-z]+-\d{2,3}\b|\[)/g
/** Le texte à l'encre d'accent : la classe `text-(…)` / `text-[var(…)]`, ou `color:` en style. */
const TEXTE_ENCRE =
  /(?<![\w-])(?:[\w-]+:)*text-(?:\(\s*--color-accent-ink\s*[,)]|\[var\(\s*--color-accent-ink)|(?<![\w-])color\s*:\s*['"`]?var\(\s*--color-accent-ink/g
/** Une couleur BRUTE du tenant, en `var()` (repli et espaces compris) ou en classe `xx-(--…)`. */
const BRUTE = /var\(\s*--color-(primary|accent)\s*[,)]|-\(\s*--color-(primary|accent)\s*[,)]/g

/**
 * Les exceptions, par fichier : des VALEURS de thème (le primaire par défaut que l'admin règle),
 * jamais une couleur de contrôle, et les surfaces hors périmètre (spec, « Never »).
 */
const EXCEPTIONS: Record<string, readonly Exception[]> = {
  'src/components/admin/RampPicker.tsx': [
    { fragment: "useState(value[0] || '#2d5016')", n: 1, raison: 'valeur de départ du sélecteur de rampe vide' },
  ],
  'src/app/admin/couleurs/CouleursPageClient.tsx': [
    { fragment: "ramp[0] ?? '#2d5016'", n: 1, raison: 'défaut affiché du dégradé de la rampe' },
    { fragment: "theme.polygon_color_light ?? '#2d5016'", n: 3, raison: 'défaut affiché du contour de polygone' },
  ],
  'src/components/admin/AdminSidebar.tsx': [
    { fragment: 'rgba(45,80,22,', n: 11, raison: 'navigation, hors périmètre' },
    { fragment: 'rgba(45, 80, 22,', n: 3, raison: 'navigation, hors périmètre' },
  ],
  'src/components/admin/AdminMondeTabs.tsx': [
    { fragment: 'rgba(45,80,22,', n: 4, raison: 'onglets, hors périmètre' },
  ],
  'src/app/admin/analytics/AnalyticsPageClient.tsx': [
    { fragment: "stroke: 'rgba(45, 80, 22, 0.45)'", n: 1, raison: 'axe des courbes, hors périmètre' },
    { fragment: "stroke: 'rgba(45, 80, 22, 0.28)'", n: 1, raison: 'grille des courbes, hors périmètre' },
  ],
  // Le rond du logo, au-dessus du formulaire : son icône est tracée en `--color-on-primary` dans
  // un `<svg>` ENFANT, hors de la balise. Hors périmètre (spec, « Never »).
  'src/app/admin/login/page.tsx': [
    { fragment: "style={{ background: 'var(--color-primary)' }}>", n: 1, raison: 'logo, hors périmètre' },
  ],
  'src/app/admin/change-password/page.tsx': [
    { fragment: "style={{ background: 'var(--color-primary)' }}>", n: 1, raison: 'logo, hors périmètre' },
  ],
  // Le filet de la barre : son repli sans `color-mix` est l'encre PLEINE, un trait d'un pixel,
  // jamais un fond sous un texte (spec : « via le voile ou une encre »).
  'src/components/admin/SaveBar.tsx': [
    { fragment: 'border-t border-(--color-accent-ink)/25', n: 1, raison: 'filet de la barre, trait' },
  ],
}

// ─── Lecture ─────────────────────────────────────────────────────────────────

function sourcesAdmin(): Fichier[] {
  const out: Fichier[] = []
  const parcourir = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name)
      if (e.isDirectory()) {
        if (e.name !== '__tests__') parcourir(p)
      } else if (/\.(?:tsx?|css)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) {
        out.push({ chemin: relative(RACINE, p).replace(/\\/g, '/'), contenu: readFileSync(p, 'utf8') })
      }
    }
  }
  parcourir(join(RACINE, 'src/app/admin'))
  parcourir(join(RACINE, 'src/components/admin'))
  return out
}

/**
 * Les commentaires remplacés par des blancs, retours à la ligne GARDÉS (les numéros de ligne
 * restent justes) : blocs `/* … *\/` (JSX `{/* … *\/}` compris) et `// …` jusqu'à la fin de ligne.
 * Lecture caractère par caractère : l'intérieur d'une chaîne (`'image/*'`, `"https://…"`, gabarit
 * `\`…\``) n'est JAMAIS pris pour un commentaire, sinon `accept="image/*"` blanchirait tout le code
 * jusqu'au prochain `*\/`. Un `//` précédé de `:` (URL nue dans du texte JSX) n'est pas un commentaire.
 */
function sansCommentaires(src: string): string {
  let out = ''
  let i = 0
  let chaine: string | null = null
  while (i < src.length) {
    const c = src[i]
    if (chaine) {
      out += c
      if (c === '\\') {
        out += src[i + 1] ?? ''
        i += 2
        continue
      }
      if (c === chaine || (c === '\n' && chaine !== '`')) chaine = null
      i++
      continue
    }
    if (c === '/' && src[i + 1] === '*') {
      const fin = src.indexOf('*/', i + 2)
      const bout = fin < 0 ? src.length : fin + 2
      out += src.slice(i, bout).replace(/[^\n]/g, ' ')
      i = bout
      continue
    }
    if (c === '/' && src[i + 1] === '/' && src[i - 1] !== ':') {
      const fin = src.indexOf('\n', i)
      const bout = fin < 0 ? src.length : fin
      out += ' '.repeat(bout - i)
      i = bout
      continue
    }
    if (c === "'" || c === '"' || c === '`') chaine = c
    out += c
    i++
  }
  return out
}

/** Les balises ouvrantes JSX, `=>` compris dans leurs attributs (patron d'`interrupteursSens`). */
function balises(src: string): { debut: number; fin: number }[] {
  return [...src.matchAll(/<[A-Za-z][\w.]*\b(?:=>|[^>])*>/g)].map((m) => ({ debut: m.index!, fin: m.index! + m[0].length }))
}

// ─── Analyse ─────────────────────────────────────────────────────────────────

interface Occurrence {
  chemin: string
  ligne: number
  texte: string
  motif: string
}

/** Une couleur brute en position de fond, appariée à sa variable « on » dans la même unité. */
function estAplat(src: string, index: number, couleur: string, unite: string): boolean {
  const avant = src.slice(Math.max(0, index - 40), index)
  const enFond = /\bbg$|\bbg-\[$|background(?:-color|Color)?\s*:\s*['"`]?$/.test(avant)
  return enFond && unite.includes(`--color-on-${couleur}`)
}

/** Les occurrences interdites d'un fichier, et les aplats reconnus (écartés). */
function lire(f: Fichier): { interdites: Occurrence[]; aplats: Occurrence[] } {
  const src = sansCommentaires(f.contenu)
  const lignes = src.split('\n')
  const tags = balises(src)
  const debutsLignes = [0]
  for (let i = 0; i < src.length; i++) if (src[i] === '\n') debutsLignes.push(i + 1)
  const ligneDe = (index: number) => {
    let n = 0
    while (n + 1 < debutsLignes.length && debutsLignes[n + 1] <= index) n++
    return n
  }
  const out: Occurrence[] = []
  const aplats: Occurrence[] = []
  const noter = (index: number, motif: string, dans = out) => {
    const n = ligneDe(index)
    dans.push({ chemin: f.chemin, ligne: n + 1, texte: lignes[n], motif })
  }
  for (const re of [VERT, CLASSE_ACCENT, COLOR_MIX_ARBITRAIRE, ENCRE_OPACITE, ETAT_PALETTE]) {
    for (const m of src.matchAll(re)) noter(m.index!, m[0])
  }
  for (const m of src.matchAll(BRUTE)) {
    const couleur = (m[1] ?? m[2]) as string
    // Pour une classe `bg-(…)`, l'index pointe sur le tiret : le fond se lit juste avant (`bg`).
    const index = m.index!
    const tag = tags.find((t) => t.debut <= index && index < t.fin)
    const unite = tag ? src.slice(tag.debut, tag.fin) : lignes[ligneDe(index)]
    noter(index, m[0], estAplat(src, index, couleur, unite) ? aplats : out)
  }
  // Un TEXTE à l'encre d'accent sur le voile : la balise qui porte `voile-accent` ne lit pas
  // l'encre en couleur de texte. Bordure, contour et point la lisent ; le texte lit un jeton de
  // texte de l'admin (`--admin-text`…).
  for (const t of tags) {
    const balise = src.slice(t.debut, t.fin)
    if (!/(?<![\w-])voile-accent(?![\w-])/.test(balise)) continue
    for (const m of balise.matchAll(TEXTE_ENCRE)) noter(t.debut + m.index!, `texte à l'encre sur le voile : ${m[0]}`)
  }
  return { interdites: out.sort((a, b) => a.ligne - b.ligne), aplats }
}

const occurrences = (f: Fichier) => lire(f).interdites

/** Les fautes (occurrences non excusées) et les écarts d'exceptions (comptes inexacts). */
function analyser(
  fichiers: Fichier[],
  exceptions: Record<string, readonly Exception[]>,
): { fautes: string[]; ecarts: string[] } {
  const fautes: string[] = []
  const servies = new Map<string, number>()
  for (const f of fichiers) {
    for (const o of occurrences(f)) {
      const ex = (exceptions[f.chemin] ?? []).find((x) => o.texte.includes(x.fragment))
      if (ex) servies.set(`${f.chemin} :: ${ex.fragment}`, (servies.get(`${f.chemin} :: ${ex.fragment}`) ?? 0) + 1)
      else fautes.push(`${o.chemin}:${o.ligne}  ${o.motif}  ${o.texte.trim().slice(0, 120)}`)
    }
  }
  const ecarts: string[] = []
  for (const [chemin, liste] of Object.entries(exceptions)) {
    for (const x of liste) {
      const vu = servies.get(`${chemin} :: ${x.fragment}`) ?? 0
      if (vu !== x.n) ecarts.push(`${chemin} :: ${x.fragment} : ${vu} occurrence(s), ${x.n} attendue(s)`)
    }
  }
  return { fautes, ecarts }
}

const FICHIERS = sourcesAdmin()

// ─── Tests ───────────────────────────────────────────────────────────────────

describe('contrôles de l’admin : l’accent du tenant, plus de vert produit ni de couleur brute', () => {
  it('anti-vide : scanne les écrans de l’admin, sans les tests', () => {
    const chemins = FICHIERS.map((f) => f.chemin)
    expect(chemins.length).toBeGreaterThan(20)
    for (const c of [
      'src/components/admin/SaveBar.tsx',
      'src/components/admin/AdminDraftProvider.tsx',
      'src/app/admin/carte/CartesPageClient.tsx',
      'src/app/admin/especes/ArbreVivantComposer.tsx',
      'src/app/admin/login/page.tsx',
    ]) {
      expect(chemins).toContain(c)
    }
    expect(chemins.some((c) => c.includes('__tests__'))).toBe(false)
  })

  it('anti-vide : les aplats de l’admin sont reconnus, pas seulement ceux du témoin', () => {
    const aplats = FICHIERS.flatMap((f) => lire(f).aplats.map((o) => o.chemin))
    // « Enregistrer » de la barre et du kit, modes du sélecteur de rampe, segments de la liste.
    for (const c of [
      'src/components/admin/SaveBar.tsx',
      'src/components/admin/kit/BoutonEnregistrer.tsx',
      'src/components/admin/RampPicker.tsx',
      'src/components/admin/SortableToggleList.tsx',
      'src/app/admin/login/page.tsx',
    ]) {
      expect(aplats, c).toContain(c)
    }
    expect(aplats.length).toBeGreaterThanOrEqual(12)
  })

  it('anti-tautologie : mord sur chaque motif, épargne les encres, les aplats, les voiles et les commentaires', () => {
    const temoin: Fichier = {
      chemin: 'temoin.tsx',
      contenu: [
        /* 1 */ `<button className="rounded-lg bg-[#2D5016] text-white">Enregistrer</button>`,
        /* 2 */ `<label style={{ background: coche ? 'rgba( 45 ,80, 22, 0.08)' : 'transparent' }} />`,
        /* 3 */ `<input type="checkbox" className="accent-(--color-accent-ink)" />`,
        /* 4 */ `<input type="range" className="w-full hover:accent-[#a46225]" />`,
        /* 5 */ `<button className="hover:bg-[color-mix(in_srgb,var(--color-accent-ink)_5%,transparent)]" />`,
        /* 6 */ `<span className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--color-accent)' }} />`,
        /* 7 */ `<span style={{ borderColor: 'var( --color-primary , #2d5016)' }} />`,
        /* 8 */ `<button className="bg-(--color-primary) text-(--color-on-accent)" />`,
        /* 9 */ `<span className="bg-(--color-accent)/20 border-2" />`,
        /* 10 */ `<div className="w-11 h-6 rounded-full peer-checked:bg-green-600 aria-pressed:hover:border-blue-500" />`,
        /* 11 */ `<input type="range" className="flex-1 accent-current" style={{ accentColor: '#16a34a' }} />`,
        /* 12 */ `<input type="checkbox" className="accent-green-600" />`,
        /* 13 */ `<div style={{ background: 'rgb(45 80 22 / 0.5)', borderColor: 'RGB(45,80,22)' }} />`,
        /* 14 */ `<div className="border-[#2d5016cc] bg-primary-800 hover:text-primary-800" />`,
        /* 15 */ `<span className="bg-(--color-accent-ink)/10 aria-selected:bg-[#123456]" />`,
        /* 16 */ `<button className="voile-accent text-(--color-accent-ink)" />`,
        /* 17 */ `<span className={x ? 'voile-accent' : ''} style={{ color: 'var(--color-accent-ink)' }} />`,
        /* 18 */ `<input type="file" accept="image/*" /> <span className="bg-[#2d5016]" /> {/* fin */}`,
        // Épargnés : un aplat apparié (même balise, même sur plusieurs lignes), une constante de
        // classes, les encres, le voile sans texte d'encre, un commentaire. Le filet à l'encre
        // (ligne 23) est refusé ici : il n'est admis que par l'exception de `SaveBar.tsx`.
        /* 19 */ `<button className="text-(--color-on-accent) px-4"`,
        /* 20 */ `  onClick={() => go()} style={{ background: 'var(--color-accent)' }}>OK</button>`,
        /* 21 */ `const MODE_ACTIF = 'bg-(--color-accent) text-(--color-on-accent)'`,
        /* 22 */ `<span style={{ background: 'var(--color-accent-ink)' }} className="voile-accent peer-checked:bg-(--color-accent-ink)" />`,
        /* 23 */ `<div className="border-t border-(--color-accent-ink)/25" />`,
        /* 24 */ `// avant : bg-[#2d5016] et accent-(--color-primary-ink)`,
        /* 25 */ `{/* jamais hover:bg-[color-mix(…)] ni var(--color-accent) */}`,
        /* 26 */ `<label className="voile-accent border-2" style={{ borderColor: 'var(--color-accent-ink)' }}><span className="text-(--admin-text)" /></label>`,
        /* 27 */ `<span className="voile-accent-x bg-(--color-on-accent)/60 --color-accent-ink text-(--color-accent-ink)" />`,
        /* 28 */ `const URL = 'https://exemple.org/a/*b' // commentaire avec #2d5016`,
        /* 29 */ `<span className="text-(--color-accent-ink) peer-checked:bg-(--color-accent-ink)" />`,
      ].join('\n'),
    }
    const fautes = occurrences(temoin).map((o) => `${o.ligne}`)
    expect(fautes).toEqual([
      '1', '2', '3', '4', '5', '6', '7', '7', '8', '9', '10', '10',
      '11', '11', '12', '13', '13', '14', '14', '14', '15', '15', '16', '17', '18', '23',
    ])
  })

  it('le blanchiment des commentaires épargne l’intérieur des chaînes', () => {
    const src = `a('image/*'); b("//x"); c(\`/*\`) /* vrai */ d() // fin\ne()`
    const blanchi = sansCommentaires(src)
    expect(blanchi).toContain(`a('image/*'); b("//x"); c(\`/*\`)`)
    expect(blanchi).not.toContain('vrai')
    expect(blanchi).not.toContain('fin')
    expect(blanchi).toContain('\ne()')
    expect(blanchi).toHaveLength(src.length)
  })

  it('anti-tautologie : une exception doit compter juste, ni plus ni moins', () => {
    const fichiers: Fichier[] = [
      { chemin: 'theme.tsx', contenu: `const a = theme.x ?? '#2d5016'\nconst b = theme.x ?? '#2d5016'` },
      { chemin: 'autre.tsx', contenu: `const c = '#2d5016'` },
    ]
    const ok = analyser(fichiers, { 'theme.tsx': [{ fragment: "theme.x ?? '#2d5016'", n: 2, raison: 't' }] })
    expect(ok.ecarts).toEqual([])
    expect(ok.fautes.map((f) => f.split('  ')[0])).toEqual(['autre.tsx:1'])
    // Une occurrence de plus que déclaré, ou une exception morte : échec.
    const trop = analyser(fichiers, { 'theme.tsx': [{ fragment: "theme.x ?? '#2d5016'", n: 1, raison: 't' }] })
    expect(trop.ecarts).toHaveLength(1)
    const morte = analyser(fichiers, { 'disparu.tsx': [{ fragment: 'x', n: 1, raison: 't' }] })
    expect(morte.ecarts).toEqual(['disparu.tsx :: x : 0 occurrence(s), 1 attendue(s)'])
  })

  it('aucun vert produit, aucune classe `accent-*`, aucun `-[color-mix(…)]`, aucune couleur brute hors aplat', () => {
    const { fautes } = analyser(FICHIERS, EXCEPTIONS)
    expect(
      fautes,
      'Un contrôle de l’admin lit le vert produit, une classe `accent-*`, un `color-mix` arbitraire ou ' +
        'une couleur brute du tenant. Une piste, une bordure, un point de radio, un contour ou le texte ' +
        'd’un bouton secondaire lit `var(--color-accent-ink)` ; une case, un radio ou un curseur natif ' +
        'ne porte AUCUNE classe ni `accentColor` (règle `.admin-encres` de globals.css) ; un fond ' +
        'teinté prend `.voile-accent`, sans texte à l’encre dessus ; un aplat lit `--color-accent` avec ' +
        '`text-(--color-on-accent)` dans la même balise. Une VALEUR de thème légitime s’ajoute à ' +
        'EXCEPTIONS avec son nombre d’occurrences :\n' +
        fautes.join('\n'),
    ).toEqual([])
  })

  it('chaque exception sert encore, avec son nombre exact d’occurrences', () => {
    expect(analyser(FICHIERS, EXCEPTIONS).ecarts).toEqual([])
  })
})

// ─── Boutons secondaires : texte à l'encre sur fond blanc, survol par une ombre ──

describe('boutons secondaires : fond blanc, survol par une ombre, jamais de voile sous le texte', () => {
  it('la barre, le dialogue de sortie et la page Espèces', () => {
    const lireSrc = (c: string) => FICHIERS.find((f) => f.chemin === c)!.contenu
    const BOUTON = /border border-\(--color-accent-ink\) bg-white [^"']*text-\(--color-accent-ink\) transition-shadow enabled:hover:shadow-md/
    for (const c of [
      'src/components/admin/SaveBar.tsx',
      'src/components/admin/AdminDraftProvider.tsx',
      'src/app/admin/especes/PageEspecesPanel.tsx',
    ]) {
      expect(lireSrc(c), c).toMatch(BOUTON)
      expect(lireSrc(c), c).not.toMatch(/voile-accent/)
    }
  })
})
