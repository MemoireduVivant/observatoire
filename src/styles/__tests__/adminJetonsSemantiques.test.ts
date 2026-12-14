// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-11 (AC1, AC5) : jetons sémantiques de l'admin.
 *
 * La marque du tenant habille, elle ne porte jamais le sens (frontière posée le
 * 2026-10-02). Le texte et les messages lisent donc une palette PRODUIT fixe, écrite une fois dans
 * `globals.css`, jamais dérivée du thème.
 *
 * Décision du 2026-10-20 (spec `spec-admin-controles-couleur-accent`), qui renverse la
 * story 11 pour l'état des CONTRÔLES : les pistes lisent l'encre d'accent (« Activée ») et l'encre
 * du primaire (« Par défaut ») du tenant. Les jetons `--admin-control-*` sont retirés, et aucun alias
 * des encres n'est déclaré sur `:root` : il y serait calculé à la racine et ignorerait les encres du
 * brouillon que la vignette d'`ApercuCouleurs` pose en style en ligne.
 *
 * ⚠️ **L'échec est MUET.** jsdom ne calcule pas la cascade d'une feuille importée : un jeton
 * absent rend `color: var(--admin-note)` invalide, le texte hérite de son parent, et aucun test
 * de rendu ne le voit. Un jeton posé sous `.admin-content` seulement laisse la sidebar,
 * `/admin/login`, `/admin/change-password` et les modales en portail sans couleur. D'où une
 * garde qui lit la feuille.
 *
 * Fond de référence : `#f7f7f6`, celui des gardes `adminContrasteGris` et `adminContrasteTeintes`
 * (card admin sur le `body`, pire cas : les taches décoratives ne font qu'assombrir).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { contrastRatio } from '@/utils/colors'
import { DEFAULT_THEME, resolveTheme, resolveThemeVars } from '@/lib/themeResolve'

const RACINE = join(__dirname, '..', '..', '..')
const CSS = readFileSync(join(RACINE, 'src/styles/globals.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')

const FOND = '#f7f7f6'

/** Texte : WCAG 1.4.3 (AA, taille normale). */
const JETONS_TEXTE = [
  '--admin-text',
  '--admin-text-muted',
  '--admin-note',
  '--admin-warning',
  '--admin-danger',
  '--admin-success',
] as const

/**
 * Pistes d'interrupteur : depuis le 2026-10-20 (spec
 * `spec-admin-controles-couleur-accent`), elles lisent les ENCRES du tenant, plus de jeton produit.
 * Les défauts de ces encres vivent sur `:root` (thème par défaut, avant toute injection du layout).
 */
const ENCRES_PISTE = { activee: '--color-accent-ink', defaut: '--color-primary-ink' } as const

/** Les anciens jetons de piste, retirés : leur retour dans la feuille serait un jeton orphelin. */
const JETONS_PISTE_RETIRES = ['--admin-control-on', '--admin-control-default'] as const

// ─── Lecture de la feuille ───────────────────────────────────────────────────

interface Declaration {
  selecteur: string
  valeur: string
}

/** Toutes les déclarations du jeton, avec le sélecteur de la règle qui les porte. */
function declarations(jeton: string): Declaration[] {
  const out: Declaration[] = []
  const motif = new RegExp(`(?<![-\\w])${jeton.replace(/-/g, '\\-')}\\s*:\\s*([^;}]+)`)
  for (const regle of CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const m = motif.exec(regle[2])
    if (m) out.push({ selecteur: regle[1].trim(), valeur: m[1].trim() })
  }
  return out
}

function valeurDe(jeton: string): string {
  const d = declarations(jeton)
  expect(d, `${jeton} : déclaré ${d.length} fois dans globals.css`).toHaveLength(1)
  return d[0].valeur.toLowerCase()
}

const fmt = (r: number) => r.toFixed(2).replace('.', ',')

/**
 * Les en-têtes des blocs qui ENFERMENT la position `index` de `css` (commentaires déjà retirés),
 * du plus externe au plus interne, par appariement des accolades : `['@layer base']` pour une règle
 * posée directement dans `@layer base { … }`. Le dernier `@layer … {` ouvert avant la règle ne
 * suffit pas : la couche a pu se fermer entre les deux.
 */
function blocsAutour(css: string, index: number): string[] {
  if (index < 0) throw new Error('position introuvable')
  const pile: string[] = []
  let debutPrelude = 0
  for (let i = 0; i < index; i++) {
    if (css[i] === '{') {
      pile.push(css.slice(debutPrelude, i).trim().replace(/\s+/g, ' '))
      debutPrelude = i + 1
    } else if (css[i] === '}') {
      pile.pop()
      debutPrelude = i + 1
    } else if (css[i] === ';') {
      debutPrelude = i + 1
    }
  }
  return pile
}

// ─── AC1 ─────────────────────────────────────────────────────────────────────

describe('jetons sémantiques de l’admin (AC1)', () => {
  it.each(JETONS_TEXTE)('%s est déclaré une seule fois, sur :root', (jeton) => {
    const d = declarations(jeton)
    expect(d, `${jeton} absent ou déclaré plusieurs fois`).toHaveLength(1)
    // `:root` couvre TOUT le rendu admin : `.admin-content`, la sidebar (hors <main>), les pages
    // nues `/admin/login` et `/admin/change-password`, et les modales rendues en portail.
    expect(d[0].selecteur).toBe(':root')
  })

  it.each(JETONS_TEXTE)('%s est une valeur fixe du produit (hex à 6 chiffres)', (jeton) => {
    // Jamais `var(--color-…)` ni `color-mix(…)` : le thème du tenant n'y entre pas.
    expect(valeurDe(jeton)).toMatch(/^#[0-9a-f]{6}$/)
  })

  it.each(JETONS_TEXTE)('%s tient 4,5:1 sur le fond des cards', (jeton) => {
    const r = contrastRatio(valeurDe(jeton), FOND)
    expect(r, `${jeton} : ${fmt(r)}:1`).toBeGreaterThanOrEqual(4.5)
  })
})

// ─── Pistes : les encres du tenant (décision du 2026-10-20) ──────────────────

/**
 * Les fautes d'une paire de pistes au thème par défaut : chacune ≥ 3:1 sur le fond (WCAG 1.4.11),
 * et deux couleurs distinctes (les colonnes « Activée » et « Par défaut » ne se confondent pas).
 */
function fautesPistes(activee: string, defaut: string): string[] {
  const fautes: string[] = []
  for (const [nom, hex] of [['activée', activee], ['par défaut', defaut]] as const) {
    const r = contrastRatio(hex, FOND)
    if (r < 3) fautes.push(`piste ${nom} ${hex} : ${fmt(r)}:1 < 3:1`)
  }
  if (activee.toLowerCase() === defaut.toLowerCase()) fautes.push(`pistes identiques : ${activee}`)
  return fautes
}

/**
 * Les propriétés personnalisées de la feuille, QUEL QUE SOIT LE SÉLECTEUR, dont la valeur relaie
 * une encre de l'admin (un alias) : `sélecteur { --x: var(--color-accent-ink) }`. Une variable est
 * calculée sur l'élément qui la DÉCLARE : déclarée sur `:root` ou sur l'enveloppe `.admin-encres`,
 * ancêtres de la vignette d'`ApercuCouleurs`, elle y prendrait l'encre enregistrée et ignorerait
 * celle du brouillon, posée plus bas en style en ligne. Les encres du SITE (`--color-*-ink-site`)
 * ne sont pas visées.
 */
function aliasDesEncres(css: string): { selecteur: string; propriete: string; valeur: string }[] {
  const out: { selecteur: string; propriete: string; valeur: string }[] = []
  for (const regle of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    for (const m of regle[2].matchAll(/(?<![\w-])(--[\w-]+)\s*:\s*([^;}]+)/g)) {
      if (/var\(\s*--color-(?:accent|primary)-ink\s*[,)]/.test(m[2])) {
        out.push({ selecteur: regle[1].trim(), propriete: m[1], valeur: m[2].trim() })
      }
    }
  }
  return out
}

/**
 * Les seuls relais admis : déclarés sur l'élément même qui les LIT. `.text-gradient` pose
 * `--degrade-*` sur lui-même (story backlog-admin-08) et les lit dans son propre `background` : la
 * variable est calculée là où l'encre du brouillon est déjà héritée. Une exception qui ne sert plus
 * fait échouer le test.
 */
const RELAIS_ADMIS = [
  { selecteur: '.admin-encres .text-gradient:not([data-apercu-site] *)', propriete: '--degrade-debut' },
  { selecteur: '.admin-encres .text-gradient:not([data-apercu-site] *)', propriete: '--degrade-fin' },
] as const

const estAdmis = (a: { selecteur: string; propriete: string }) =>
  RELAIS_ADMIS.some((r) => r.selecteur === a.selecteur && r.propriete === a.propriete)

describe('pistes d’interrupteur : les encres du tenant (AC5, rupture du 2026-10-20)', () => {
  it.each(Object.values(ENCRES_PISTE))('%s a son défaut sur :root, hex à 6 chiffres', (encre) => {
    const d = declarations(encre).filter((x) => x.selecteur === ':root')
    expect(d, `${encre} : défaut introuvable sur :root`).toHaveLength(1)
    expect(d[0].valeur.toLowerCase()).toMatch(/^#[0-9a-f]{6}$/)
  })

  it('ces défauts sont ceux que le noyau calcule pour le thème par défaut', () => {
    // Sinon la mesure ci-dessous porterait sur des valeurs que le layout remplace au premier rendu.
    const noyau = resolveThemeVars(resolveTheme(DEFAULT_THEME))
    for (const encre of Object.values(ENCRES_PISTE)) {
      const d = declarations(encre).find((x) => x.selecteur === ':root')!
      expect(d.valeur.toLowerCase(), encre).toBe(noyau[encre].toLowerCase())
    }
  })

  it('au thème par défaut, les deux encres sont distinctes et tiennent 3:1 sur le fond des cards', () => {
    const defaut = (encre: string) => declarations(encre).find((x) => x.selecteur === ':root')!.valeur.toLowerCase()
    expect(fautesPistes(defaut(ENCRES_PISTE.activee), defaut(ENCRES_PISTE.defaut))).toEqual([])
  })

  it('la règle mord : deux pistes identiques ou une encre pâle sont refusées (anti-tautologie)', () => {
    expect(fautesPistes('#a46225', '#a46225')).toEqual(['pistes identiques : #a46225'])
    expect(fautesPistes('#cd853f', '#2d5016')).toHaveLength(1) // l'accent BRUT pâle de biodivhdf
    expect(fautesPistes('#a46225', '#2d5016')).toEqual([])
  })

  it.each(JETONS_PISTE_RETIRES)('%s n’est plus déclaré : aucun jeton de piste produit', (jeton) => {
    expect(declarations(jeton)).toEqual([])
  })

  it('aucun alias des encres, quel que soit le sélecteur : il ignorerait les encres du brouillon', () => {
    const fautes = aliasDesEncres(CSS)
      .filter((a) => !estAdmis(a))
      .map((a) => `${a.selecteur} { ${a.propriete}: ${a.valeur} }`)
    expect(fautes).toEqual([])
  })

  it('chaque relais admis sert encore, sur le sélecteur qui le lit', () => {
    const vus = aliasDesEncres(CSS).filter(estAdmis)
    expect(vus.map((a) => a.propriete).sort()).toEqual(RELAIS_ADMIS.map((r) => r.propriete).sort())
  })

  it('la garde des alias mord sous tout sélecteur, espaces et repli compris (anti-tautologie)', () => {
    const fictif = [
      ':root { --admin-control-on: var(--color-accent-ink); --x: #fff; }',
      ':root { --y: var( --color-primary-ink , #2d5016); }',
      '.admin-encres { --z: var(--color-accent-ink); }',
      '.admin-encres .t { --degrade-debut: var(--color-accent-ink); }',
      ':root { --w: var(--color-accent-ink-site); --v: var(--color-accent); }',
    ].join('\n')
    expect(aliasDesEncres(fictif).filter((a) => !estAdmis(a)).map((a) => `${a.selecteur} ${a.propriete}`)).toEqual([
      ':root --admin-control-on',
      ':root --y',
      '.admin-encres --z',
      '.admin-encres .t --degrade-debut',
    ])
  })
})

// ─── Contrôles natifs (case, radio, curseur) ─────────────────────────────────

describe('contrôles natifs de l’admin sans classe `accent-*`', () => {
  const REGLE = /\.admin-encres\s+:is\(([^)]*)\)((?::not\([^{]*\))?)\s*\{([^}]*)\}/

  it('une règle scopée `.admin-encres` leur donne l’encre d’accent, hors de l’aperçu du site', () => {
    const m = REGLE.exec(CSS)
    expect(m, 'règle `.admin-encres :is(input[type=…])` introuvable dans globals.css').not.toBeNull()
    for (const type of ['checkbox', 'radio', 'range']) expect(m![1]).toContain(`input[type=${type}]`)
    // Même exclusion que le relais du dégradé : l'aperçu du site peint le site tel qu'il sera.
    expect(m![2]).toBe(':not([data-apercu-site] *)')
    expect(m![3]).toMatch(/accent-color\s*:\s*var\(--color-accent-ink\)/)
  })

  it('la règle est DIRECTEMENT dans `@layer base` (appariement des accolades)', () => {
    // Sous les utilitaires : un style de composant ou d'utilitaire posé sur un contrôle l'emporte.
    expect(blocsAutour(CSS, CSS.search(/\.admin-encres\s+:is\(input/))).toEqual(['@layer base'])
  })

  it('l’appariement mord : règle sortie de la couche, dans une autre couche, ou imbriquée (anti-tautologie)', () => {
    const regle = '.admin-encres :is(input[type=checkbox]) { accent-color: red; }'
    const ou = (css: string) => blocsAutour(css, css.indexOf('.admin-encres :is('))
    expect(ou(`@layer base { a { color: red; } }\n${regle}`)).toEqual([])
    expect(ou(`@layer base { a { b: c; } }\n@layer components { ${regle} }`)).toEqual(['@layer components'])
    expect(ou(`@layer base { @media (hover: hover) { ${regle} } }`)).toEqual(['@layer base', '@media (hover: hover)'])
    expect(ou(`@layer base { x { y: z; } ${regle} }`)).toEqual(['@layer base'])
  })
})

// ─── Voile d'accent (`.voile-accent`, `.voile-accent-survol`) ─────────────────

/** Les règles les plus internes dont le sélecteur est exact, avec les blocs qui les enferment. */
function reglesExactes(css: string, selecteur: string): { blocs: string[]; corps: string }[] {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((m) => m[1].trim() === selecteur)
    .map((m) => ({ blocs: blocsAutour(css, m.index! + m[1].length), corps: m[2].trim().replace(/\s+/g, ' ') }))
}

const MELANGE = /^background-color: color-mix\(in srgb, var\(--color-accent\) (\d+)%, transparent\);$/
const SOUS_SUPPORTS = (b: string) => /^@supports \(color: color-mix\(/.test(b)

/**
 * Les fautes d'un voile : exactement deux règles, l'une HORS de tout `@supports` qui ne pose que
 * `transparent` (le repli d'un navigateur sans `color-mix`), l'autre SOUS un `@supports` écrit à la
 * main qui pose le mélange. Un mélange écrit à nu reçoit de lightningcss un repli à l'accent OPAQUE
 * (mesuré : `globals.css`, commentaire du voile). Rend la dose du mélange.
 */
function fautesVoile(css: string, selecteur: string, blocsAttendus: string[]): { fautes: string[]; dose?: string } {
  const regles = reglesExactes(css, selecteur)
  const fautes: string[] = []
  const repli = regles.filter((r) => !r.blocs.some(SOUS_SUPPORTS))
  const melange = regles.filter((r) => r.blocs.some(SOUS_SUPPORTS))
  if (regles.length !== 2) fautes.push(`${regles.length} règle(s) au lieu de 2`)
  if (repli.length !== 1 || repli[0].corps !== 'background-color: transparent;') {
    fautes.push(`repli : ${repli.map((r) => r.corps).join(' | ') || 'absent'}`)
  }
  const dose = melange.length === 1 ? MELANGE.exec(melange[0].corps)?.[1] : undefined
  if (!dose) fautes.push(`mélange sous @supports : ${melange.map((r) => r.corps).join(' | ') || 'absent'}`)
  for (const r of regles) {
    const horsSupports = r.blocs.filter((b) => !SOUS_SUPPORTS(b))
    if (horsSupports.join(' > ') !== blocsAttendus.join(' > ')) fautes.push(`blocs : ${r.blocs.join(' > ')}`)
  }
  return { fautes, dose }
}

describe('voile d’accent : une seule règle, un repli transparent', () => {
  it('`.voile-accent` : repli transparent hors @supports, mélange d’accent dedans, en @layer components', () => {
    expect(fautesVoile(CSS, '.voile-accent', ['@layer components']).fautes).toEqual([])
  })

  it('aucun voile de survol : un bouton à texte d’encre se survole par une ombre', () => {
    // Retiré le 2026-10-20 (revue) : sur un voile, le texte à l'encre tombe sous 4,5:1.
    expect(CSS).not.toMatch(/\.voile-accent-survol\b/)
    expect(CSS.match(/\.voile-accent\b/g)).toHaveLength(2)
  })

  it('la garde mord : mélange à nu, repli opaque, voile absent (anti-tautologie)', () => {
    const nu = '@layer components { .v { background-color: transparent; background-color: color-mix(in srgb, var(--color-accent) 8%, transparent); } }'
    expect(fautesVoile(nu, '.v', ['@layer components']).fautes.length).toBeGreaterThan(0)
    const opaque =
      '@layer components { .v { background-color: var(--color-accent); } ' +
      '@supports (color: color-mix(in srgb, red 50%, transparent)) { .v { background-color: color-mix(in srgb, var(--color-accent) 8%, transparent); } } }'
    expect(fautesVoile(opaque, '.v', ['@layer components']).fautes).toEqual(['repli : background-color: var(--color-accent);'])
    const bon = opaque.replace('background-color: var(--color-accent);', 'background-color: transparent;')
    expect(fautesVoile(bon, '.v', ['@layer components'])).toEqual({ fautes: [], dose: '8' })
    expect(fautesVoile(bon, '.v', ['@layer utilities']).fautes).toHaveLength(2)
    expect(fautesVoile('', '.v', []).fautes).toHaveLength(3)
  })
})
