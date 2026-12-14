// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde statique : toute couleur de texte de l'admin doit rester LISIBLE, quelle que soit sa teinte.
 *
 * Sœur de `adminContrasteGris.test.ts`, qui tient l'échelle `text-gray-*`. Celle-ci tient tout
 * le reste : les teintes chromatiques de Tailwind (de `slate` à `rose`, plus celles que la
 * version installée ajoute) et le blanc ou le noir translucides (`text-white/60`).
 *
 * ⚠️ **L'échec est MUET, comme pour le gris.** L'admin a été écrit pour un fond sombre ; son
 * conteneur `.admin-content` est clair. Une note en `text-amber-300/90` rendait 1,31:1 sur
 * crème (/admin/statistiques, onglet Territoires) : la page se rendait « normalement », aucun
 * test ne regardait, et jsdom ne calcule pas la cascade d'une feuille importée. La garde du
 * gris avait fermé la porte par une teinte ; l'ambre, le rouge et le vert passaient à côté.
 *
 * Le verrou est une LISTE BLANCHE (`CLASSES_TEXTE_AUTORISEES`), pas un remap au cas par cas :
 *   1. toute classe de texte colorée employée par un écran admin figure dans la liste ;
 *   2. toute classe de la liste tient WCAG AA (≥ 4,5:1) sur le fond des cards admin ;
 *   3. chaque occurrence tient 4,5:1 sur son fond RÉEL (l'alpha est composé, et un `bg-*`
 *      porté par la même chaîne `className` est composé d'abord sur le fond des cards) ;
 *   4. un survol assombrit, jamais l'inverse ;
 *   5. aucune classe n'est remappée deux fois dans `globals.css` (la seconde gagne en silence).
 *
 * Story backlog-admin-11 (AC4) ajoute un CLIQUET : toute classe de texte de palette brute
 * (`text-{teinte}-N`, gris compris, avec ou sans alpha ni variante, `text-white*`, `text-black*`)
 * est comptée dans l'admin, et le compte ne peut que baisser. Une ligne neuve prend un jeton
 * sémantique (`text-(--admin-note)`, `globals.css`) ; les stories 13a à 13c font baisser le gel.
 *
 * Le 3:1 de WCAG 1.4.11 vaudrait pour les icônes : la garde ne fait pas d'exception, une icône
 * colorée tient le même 4,5:1 que le texte (moins cher qu'un mécanisme d'exemption).
 *
 * ⚠️ **Hors périmètre : `text-white` NU.** Son fond est le plus souvent une couleur du tenant
 * (`var(--color-accent)`, `var(--color-primary)` posés en `style`), que cette garde ne peut pas
 * lire. Ce cas relève de `backlog-admin-08-theme-encres-derivees.md`. Seule exception, ciblée :
 * les boutons actifs de `ChoroplethStyleEditor`, dont le fond est une classe de palette.
 *
 * Couleurs : la palette est lue dans `node_modules/tailwindcss/theme.css` (le projet ne la
 * redéfinit pas) et convertie d'OKLCH en sRGB, chaque canal borné au gamut.
 */

import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { occurrences as occurrencesValvees, type Fichier } from '@/test/valveAdminUi'

const RACINE = join(__dirname, '..', '..', '..')

/** Commentaires retirés : un exemple de règle écrit dans un commentaire ne doit pas compter. */
const CSS = readFileSync(join(RACINE, 'src/styles/globals.css'), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
)
const THEME = readFileSync(join(RACINE, 'node_modules/tailwindcss/theme.css'), 'utf8')

/** Fond de référence : celui de `adminContrasteGris.test.ts` (card admin sur le `body`). */
const FOND = '#f7f7f6'

/** Seuil WCAG 2.1 AA pour du texte de taille normale. */
const SEUIL_AA = 4.5

/**
 * Classes de texte colorées autorisées dans l'admin. Ajouter une classe ici n'est pas un
 * contournement : le test 2 la mesure aussitôt, et elle doit tenir 4,5:1.
 *
 * Correspondance retenue pour les reliques du thème sombre (une variante foncée de la MÊME
 * teinte, pour un changement visuel minimal) : ambre → `amber-800` (`amber-700` tombe sous
 * 4,5 sur un fond `bg-amber-500/10`), rouge → `red-700`, vert → `green-700`, émeraude →
 * `emerald-700`. Les jetons sémantiques viendront remplacer cette liste
 * (`backlog-admin-11-jetons-semantiques.md`).
 */
const CLASSES_TEXTE_AUTORISEES = [
  'text-amber-700',
  'text-amber-800',
  'text-amber-900',
  'hover:text-amber-800',
  // Remappée dans `globals.css` (`#b45309`) : la liste porte la couleur EFFECTIVE.
  'text-amber-400/70',
  'text-red-700',
  'text-red-800',
  'hover:text-red-800',
  'text-green-700',
  'text-green-800',
  'text-emerald-700',
  // Remappées dans `globals.css` (`#5b6472`, l'échelon le plus clair de l'échelle de gris).
  'text-white/50',
  'text-white/60',
]

// ─── Couleurs ────────────────────────────────────────────────────────────────

type RGB = [number, number, number]
interface Couleur {
  rgb: RGB
  alpha: number
}

const borner = (v: number) => Math.min(255, Math.max(0, v))

function hexVersRgb(hex: string): RGB | null {
  let h = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim())?.[1]
  if (!h) return null
  if (h.length === 3) h = [...h].map((c) => c + c).join('')
  const n = parseInt(h, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/**
 * OKLCH → sRGB 8 bits (matrices de Björn Ottosson, celles de CSS Color 4).
 * ⚠️ Plusieurs teintes v4 sortent du gamut sRGB : chaque canal est borné à [0, 255], comme le
 * fait le navigateur à l'affichage. Sans borne, une luminance négative fausse le ratio.
 */
function oklchVersRgb(l: number, c: number, hDeg: number): RGB {
  const h = (hDeg * Math.PI) / 180
  const a = c * Math.cos(h)
  const b = c * Math.sin(h)
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3
  const lineaire = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ]
  return lineaire.map((v) => {
    const x = Math.min(1, Math.max(0, v))
    const srgb = x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055
    return borner(srgb * 255)
  }) as RGB
}

/** Lit une valeur CSS de couleur. `null` pour ce qui ne se calcule pas ici (`var(--…)`). */
function lireCouleur(brut: string): Couleur | null {
  const v = brut.replace(/!important/i, '').trim()
  const hex = hexVersRgb(v)
  if (hex) return { rgb: hex, alpha: 1 }
  const rgba = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+))?\s*\)$/i.exec(v)
  if (rgba) {
    return {
      rgb: [Number(rgba[1]), Number(rgba[2]), Number(rgba[3])],
      alpha: rgba[4] === undefined ? 1 : Number(rgba[4]),
    }
  }
  const oklch = /^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)\s*\)$/i.exec(v)
  if (oklch) {
    const l = Number(oklch[1]) / (oklch[2] ? 100 : 1)
    return { rgb: oklchVersRgb(l, Number(oklch[3]), Number(oklch[4])), alpha: 1 }
  }
  return null
}

/** Pose une couleur translucide sur un fond opaque (composition sRGB, celle du navigateur). */
function composer(dessus: Couleur, dessous: RGB): RGB {
  return dessus.rgb.map((c, i) => dessus.alpha * c + (1 - dessus.alpha) * dessous[i]) as RGB
}

function canalLineaire(v: number): number {
  const c = v / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

function luminance([r, g, b]: RGB): number {
  return 0.2126 * canalLineaire(r) + 0.7152 * canalLineaire(g) + 0.0722 * canalLineaire(b)
}

function ratio(a: RGB, b: RGB): number {
  const [la, lb] = [luminance(a), luminance(b)]
  const [clair, fonce] = la > lb ? [la, lb] : [lb, la]
  return (clair + 0.05) / (fonce + 0.05)
}

const FOND_RGB = hexVersRgb(FOND) as RGB
const fmt = (r: number) => r.toFixed(2).replace('.', ',')

// ─── Palette Tailwind ────────────────────────────────────────────────────────

/** `--color-amber-300: oklch(…)` → `amber-300`. Lue dans la version installée, pas recopiée. */
const PALETTE = new Map<string, Couleur>()
for (const m of THEME.matchAll(/--color-([a-z]+(?:-\d+)?):\s*([^;]+);/g)) {
  const couleur = lireCouleur(m[2])
  if (couleur) PALETTE.set(m[1], couleur)
}

/** Teintes jugées : toutes celles à échelons, sauf `gray` (garde `adminContrasteGris`). */
const TEINTES = new Set(
  [...PALETTE.keys()]
    .map((k) => /^([a-z]+)-\d+$/.exec(k)?.[1])
    .filter((t): t is string => !!t && t !== 'gray'),
)

// ─── Classes ─────────────────────────────────────────────────────────────────

interface ClasseCouleur {
  /** Le jeton tel qu'écrit : `hover:text-amber-300/90`. */
  brute: string
  /** Préfixe de variante, `''` pour la classe de base : `hover:`, `group-hover:`… */
  variante: string
  propriete: 'text' | 'bg'
  /** `amber-300`, `white`, `black`. */
  nom: string
  alpha: number | null
}

function lireClasse(jeton: string): ClasseCouleur | null {
  const m = /^((?:[a-z-]+:)*)(text|bg)-([a-z]+(?:-\d+)?)(?:\/(\d+))?$/.exec(jeton)
  if (!m || !PALETTE.has(m[3])) return null
  return {
    brute: jeton,
    variante: m[1],
    propriete: m[2] as 'text' | 'bg',
    nom: m[3],
    alpha: m[4] === undefined ? null : Number(m[4]) / 100,
  }
}

/** Une classe de texte est jugée si elle porte une teinte à échelon, ou si c'est du blanc ou
 *  du noir TRANSLUCIDE. `text-white` nu est hors périmètre (voir l'en-tête). */
function estJugee(c: ClasseCouleur): boolean {
  if (c.propriete !== 'text') return false
  if (c.nom === 'white' || c.nom === 'black') return c.alpha !== null
  return TEINTES.has(c.nom.replace(/-\d+$/, ''))
}

// ─── Remaps de `globals.css` ─────────────────────────────────────────────────

interface Remap {
  /** Classe Tailwind non échappée : `text-white/60`. */
  classe: string
  propriete: 'text' | 'bg'
  valeur: string
}

const echapper = (classe: string) => classe.replace(/[:/.]/g, (c) => `\\${c}`)
const desechapper = (sel: string) => sel.replace(/\\(.)/g, '$1')

/** Tous les remaps `.admin-content .<classe>[:pseudo] { color | background… }` du CSS. */
function lireRemaps(css: string): Remap[] {
  const out: Remap[] = []
  for (const regle of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const corps = regle[2]
    const texte = /(?<![-\w])color:\s*([^;}]+)/i.exec(corps)?.[1]
    const fond = /(?<![-\w])background(?:-color)?:\s*([^;}]+)/i.exec(corps)?.[1]
    for (const selecteur of regle[1].split(',')) {
      const m = /^\.admin-content\s+\.((?:\\.|[\w-])+)(?::[a-z-]+)*$/.exec(selecteur.trim())
      if (!m) continue
      const classe = desechapper(m[1])
      if (texte && /(^|:)text-/.test(classe)) out.push({ classe, propriete: 'text', valeur: texte })
      if (fond && /(^|:)bg-/.test(classe)) out.push({ classe, propriete: 'bg', valeur: fond })
    }
  }
  return out
}

const REMAPS = lireRemaps(CSS)

/** Couleur réellement peinte : le remap si le fichier vit sous `.admin-content`, sinon Tailwind
 *  brut avec son alpha. ⚠️ Le remap remplace la couleur ET son alpha (`bg-white/10` devient
 *  `rgba(45, 80, 22, 0.06)`). Le DERNIER remap gagne, comme dans la cascade. */
function couleurEffective(c: ClasseCouleur, sousAdminContent: boolean): Couleur | null {
  if (sousAdminContent) {
    const remap = REMAPS.filter((r) => r.classe === c.brute && r.propriete === c.propriete).at(-1)
    if (remap) return lireCouleur(remap.valeur)
  }
  const base = PALETTE.get(c.nom)
  if (!base) return null
  return { rgb: base.rgb, alpha: base.alpha * (c.alpha ?? 1) }
}

// ─── Occurrences dans les sources ────────────────────────────────────────────

interface Occurrence {
  chemin: string
  ligne: number
  classe: ClasseCouleur
  /** Les jetons de la même chaîne `className` (entre deux guillemets). */
  voisins: ClasseCouleur[]
  sousAdminContent: boolean
}

/**
 * Relève les classes de texte jugées. La « chaîne `className` » est la portion de ligne entre
 * deux guillemets (`"`, `'` ou accent grave) : dans un ternaire de template, chaque branche est
 * ainsi lue avec son propre fond (`active ? 'bg-x text-y' : 'text-z'`).
 */
function occurrencesDans(src: string, chemin: string, sousAdminContent: boolean): Occurrence[] {
  const out: Occurrence[] = []
  src.split('\n').forEach((ligne, i) => {
    for (const chaine of ligne.split(/["'`]/)) {
      const classes = chaine
        .split(/[\s{}]+/)
        .map(lireClasse)
        .filter((c): c is ClasseCouleur => c !== null)
      for (const classe of classes.filter(estJugee)) {
        out.push({ chemin, ligne: i + 1, classe, voisins: classes, sousAdminContent })
      }
    }
  })
  return out
}

/** Fond réel d'une occurrence : le `bg-*` de la même variante dans la même chaîne, sinon celui
 *  de base, composé sur le fond des cards ; à défaut, le fond des cards. */
function fondDe(occ: Occurrence): RGB {
  const fonds = occ.voisins.filter((c) => c.propriete === 'bg')
  const fond =
    fonds.filter((c) => c.variante === occ.classe.variante).at(-1) ??
    fonds.filter((c) => c.variante === '').at(-1)
  const couleur = fond ? couleurEffective(fond, occ.sousAdminContent) : null
  return couleur ? composer(couleur, FOND_RGB) : FOND_RGB
}

/** Ratio d'une occurrence, ou `null` si sa couleur ne se calcule pas (remap en `var(--…)`). */
function ratioDe(occ: Occurrence): number | null {
  const couleur = couleurEffective(occ.classe, occ.sousAdminContent)
  if (!couleur) return null
  const fond = fondDe(occ)
  return ratio(composer(couleur, fond), fond)
}

const decrire = (occ: Occurrence) => {
  const r = ratioDe(occ)
  return `${occ.chemin}:${occ.ligne} — ${occ.classe.brute} (${r === null ? 'inconnu' : `${fmt(r)}:1`})`
}

/** Même partage que `adminContrasteGris.test.ts` : ces écrans sont rendus SANS `.admin-content`
 *  (`src/app/admin/layout.tsx` rend `<>{children}</>` nu), les remaps ne les atteignent pas. */
/**
 * Les survols `text-* hover:text-*` de palette brute, jugés : la base co-portée par la même
 * chaîne dit ce que le survol doit assombrir. Un survol plus clair que sa base est fautif.
 */
function survolsJuges(occurrences: Occurrence[]): { paires: number; fautives: string[] } {
  const fautives: string[] = []
  let paires = 0
  for (const o of occurrences.filter((x) => x.classe.variante === 'hover:')) {
    const base = o.voisins.find((c) => c.propriete === 'text' && c.variante === '')
    const couleurBase = base ? couleurEffective(base, o.sousAdminContent) : null
    const couleurHover = couleurEffective(o.classe, o.sousAdminContent)
    if (!base || !couleurBase || !couleurHover) continue
    paires++
    const [lb, lh] = [luminance(composer(couleurBase, FOND_RGB)), luminance(composer(couleurHover, FOND_RGB))]
    if (lh > lb) fautives.push(`${o.chemin}:${o.ligne} — ${base.brute} → ${o.classe.brute}`)
  }
  return { paires, fautives }
}

const HORS_ADMIN_CONTENT = ['src/app/admin/login/', 'src/app/admin/change-password/']

/** Parcours `fs` : une garde ne dépend d'aucun binaire du système. */
function fichiersAdmin(): string[] {
  const out: string[] = []
  const parcourir = (dir: string) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name)
      if (e.isDirectory()) {
        if (e.name !== '__tests__') parcourir(p)
      } else if (/\.tsx?$/.test(e.name)) out.push(p)
    }
  }
  parcourir(join(RACINE, 'src/app/admin'))
  parcourir(join(RACINE, 'src/components/admin'))
  return out
}

const OCCURRENCES = fichiersAdmin().flatMap((f) => {
  const chemin = f.replace(RACINE, '').replace(/^[/\\]/, '').replace(/\\/g, '/')
  const sous = !HORS_ADMIN_CONTENT.some((prefixe) => chemin.includes(prefixe))
  return occurrencesDans(readFileSync(f, 'utf8'), chemin, sous)
})

// ─── La garde mord ───────────────────────────────────────────────────────────

describe('garde des teintes admin — détection', () => {
  it('trouve `text-amber-300/90` dans une source fictive et la mesure à ≈ 1,31:1', () => {
    const occ = occurrencesDans(
      '<p className="mt-1 text-xs text-amber-300/90">Consigne</p>',
      'fictif.tsx',
      true,
    )
    expect(occ.map((o) => o.classe.brute)).toEqual(['text-amber-300/90'])
    expect(ratioDe(occ[0]) as number).toBeCloseTo(1.31, 1)
    expect(Math.abs((ratioDe(occ[0]) as number) - 1.31)).toBeLessThanOrEqual(0.05)
  })

  it('compose le fond porté par la même chaîne et ignore `text-white` nu et le gris', () => {
    const occ = occurrencesDans(
      `<div className="bg-amber-500/10 text-amber-800 text-white text-gray-300">x</div>`,
      'fictif.tsx',
      true,
    )
    expect(occ.map((o) => o.classe.brute)).toEqual(['text-amber-800'])
    // Plus foncé que le fond des cards : le ratio baisse, sans passer sous le seuil.
    const surFond = ratio((PALETTE.get('amber-800') as Couleur).rgb, FOND_RGB)
    expect(ratioDe(occ[0]) as number).toBeLessThan(surFond)
    expect(ratioDe(occ[0]) as number).toBeGreaterThanOrEqual(SEUIL_AA)
  })

  it('lit la palette de la version installée, y compris les teintes hors gamut sRGB', () => {
    expect(TEINTES.has('amber')).toBe(true)
    expect(TEINTES.has('rose')).toBe(true)
    expect(TEINTES.has('gray')).toBe(false)
    for (const { rgb } of PALETTE.values()) {
      for (const canal of rgb) expect(canal).toBeGreaterThanOrEqual(0)
      for (const canal of rgb) expect(canal).toBeLessThanOrEqual(255)
    }
  })
})

// ─── Les promesses ───────────────────────────────────────────────────────────

describe('teintes de texte admin — lisibilité', () => {
  it('trouve des occurrences à juger (la garde lit bien les sources)', () => {
    expect(OCCURRENCES.length).toBeGreaterThan(0)
  })

  it('n’emploie que des classes de la liste blanche', () => {
    const autorisees = new Set(CLASSES_TEXTE_AUTORISEES)
    const fautives = OCCURRENCES.filter((o) => !autorisees.has(o.classe.brute)).map(decrire)
    expect(
      fautives,
      `Classe(s) de texte hors liste blanche (CLASSES_TEXTE_AUTORISEES). Une teinte écrite pour ` +
        `le thème sombre devient illisible sur le fond clair de l'admin, sans que rien ne ` +
        `casse. Employer une variante foncée de la même teinte, déjà listée, ou l'ajouter à la ` +
        `liste si elle tient 4,5:1 :\n${fautives.join('\n')}`,
    ).toEqual([])
  })

  it('n’autorise que des classes qui tiennent 4,5:1 sur le fond des cards', () => {
    const faibles = CLASSES_TEXTE_AUTORISEES.flatMap((brute) => {
      const classe = lireClasse(brute)
      const couleur = classe ? couleurEffective(classe, true) : null
      if (!couleur) return [`${brute} (couleur inconnue)`]
      const r = ratio(composer(couleur, FOND_RGB), FOND_RGB)
      return r < SEUIL_AA ? [`${brute} (${fmt(r)}:1)`] : []
    })
    expect(faibles, `Classe(s) de la liste blanche sous 4,5:1 sur ${FOND}`).toEqual([])
  })

  it('tient 4,5:1 sur le fond réel de chaque occurrence', () => {
    const faibles = OCCURRENCES.filter((o) => {
      const r = ratioDe(o)
      return r === null || r < SEUIL_AA
    }).map(decrire)
    expect(
      faibles,
      `Occurrence(s) sous 4,5:1 une fois l'alpha composé et le fond de la chaîne pris en ` +
        `compte (les écrans hors .admin-content sont jugés sur la palette Tailwind brute) :\n` +
        faibles.join('\n'),
    ).toEqual([])
  })

  it('assombrit au survol, jamais l’inverse', () => {
    const { fautives } = survolsJuges(OCCURRENCES)
    expect(
      fautives,
      `Survol(s) qui ÉCLAIRCISSENT sur fond clair : l'élément s'efface au moment où on le pointe`,
    ).toEqual([])
  })

  it('assombrit au survol : le juge mord sur un source fictif (anti-tautologie)', () => {
    // Story backlog-admin-13c : les paires `text-* hover:text-*` de palette brute disparaissent
    // avec la migration des pages (jetons `--admin-*`) ; un contrôle anti-vide sur le code réel
    // rougirait sur du code correct. On prouve donc le juge sur un source fictif.
    const fictif = occurrencesDans(
      [
        '<button className="text-red-700 hover:text-red-300">éclaircit</button>',
        '<button className="text-red-700 hover:text-red-800">assombrit</button>',
      ].join('\n'),
      'fictif.tsx',
      true,
    )
    const { paires, fautives } = survolsJuges(fictif)
    expect(paires).toBe(2)
    expect(fautives).toEqual(['fictif.tsx:1 — text-red-700 → hover:text-red-300'])
  })
})

describe('remaps admin de globals.css', () => {
  it('ne déclare aucune classe deux fois', () => {
    // ⚠️ Deux remaps de la même classe ne font aucun bruit : le second gagne à la cascade, et
    // le premier ment à quiconque le lit. `.text-white\/60` valait ainsi `#5b6472` (5,58:1)
    // à la lecture et `rgba(45, 80, 22, 0.55)` (≈ 2,7:1) à l'écran.
    const vus = new Map<string, number>()
    for (const r of REMAPS) {
      const cle = `${r.classe} (${r.propriete === 'text' ? 'color' : 'background'})`
      vus.set(cle, (vus.get(cle) ?? 0) + 1)
    }
    const doublons = [...vus].filter(([, n]) => n > 1).map(([cle, n]) => `${cle} ×${n}`)
    expect(doublons, `Remap(s) déclaré(s) plusieurs fois dans globals.css`).toEqual([])
  })
})

describe('bascule Clair / Sombre de l’aperçu de carte', () => {
  it('le bouton actif est un aplat d’accent à texte « on », jamais du blanc sur une couleur fixe', () => {
    // Historique : `bg-white/15 text-white` (blanc sur blanc translucide, ≈ 1,06:1), puis
    // `bg-gray-600 text-white`, un gris neutre « jamais une couleur du tenant ». Décision
    // du 2026-10-20 (spec `spec-admin-controles-couleur-accent`) : tous les contrôles actifs de
    // l'admin lisent l'accent du tenant, comme les modes du `RampPicker` de la même page. Le texte
    // posé sur l'aplat est `--color-on-accent` (story 29) : son contraste suit l'accent réglé, la
    // page Couleurs l'avertit sous 4,5:1 ; il n'est donc plus mesuré ici sur une couleur fixe.
    const chemin = 'src/components/admin/ChoroplethStyleEditor.tsx'
    const src = readFileSync(join(RACINE, chemin), 'utf8')
    const actif = /const SEGMENT_ACTIF = '([^']*)'/.exec(src)
    expect(actif, 'constante `SEGMENT_ACTIF` introuvable').not.toBeNull()
    const jetons = actif![1].split(/\s+/)
    expect(jetons).toContain('bg-(--color-accent)')
    expect(jetons).toContain('text-(--color-on-accent)')
    expect(jetons).not.toContain('text-white')
    // Les deux segments (Clair, Sombre) la lisent quand ils sont choisis.
    expect(src.match(/\? SEGMENT_ACTIF : SEGMENT_INACTIF/g)).toHaveLength(2)
    // Plus aucun fond de palette sous du blanc dans ce composant (l'ancien gris neutre).
    expect(src).not.toMatch(/\bbg-gray-\d+ text-white\b/)
  })
})

// ─── Cliquet des classes de texte de palette brutes (story backlog-admin-11, AC4) ──

/**
 * Compte mesuré le 2026-10-03, à la fin de la story backlog-admin-11 (après la story 00, qui
 * avait déjà fait baisser les teintes). Gris 359, blanc 60, rouge 28, ambre 23, vert 7, noir 2,
 * émeraude 1. Il ne peut que BAISSER : une page migrée vers les jetons (stories 13a, 13b, 13c)
 * rabaisse ce gel dans le même diff. Story backlog-admin-08 : 478 → 448, les 30 `text-white` des
 * aplats d'accent ou de primaire lisent `--color-on-accent` / `--color-on-primary` (blanc 60 → 30).
 * Story backlog-admin-13a : 448 → 418, Identité visuelle passe aux jetons `--admin-text` et
 * `--admin-text-muted`, et ses erreurs de fichier à `AdminNotice` ; puis 418 → 398, Couleurs.
 * Story backlog-admin-21 : 398 → 394, le mode actif de `RampPicker` lit `--color-on-primary`, et
 * les classes du mode inactif sont écrites une fois (constantes) au lieu de deux.
 * Story backlog-admin-13b : 394 → 391, les Graphiques des deux mondes passent au kit (en-tête
 * `AdminCard`, squelette et carte d'erreur du kit) ; puis 391 → 386, Périmètre et accueil et la
 * carte « État des lieux » de l'Accueil (en-têtes `AdminCard`, mentions locales retirées).
 * Story backlog-admin-15 : 386 → 379, la carte « Type d'application » et l'Accueil en tableau de
 * bord lisent `--admin-text` et `--admin-text-muted`.
 * Story backlog-admin-13c : 379 → 352, Page Espèces (en-têtes `AdminCard`, avertissements en
 * `AdminNotice`, textes du panneau sur les jetons) ; 352 → 325, Fiche espèce et taxon ; 325 → 267,
 * Cartes ; 267 → 253, Carte d'accueil (éditeur de curation compris) ; 253 → 249, Présentation des
 * fiches ; 249 → 248, Types de territoire ; 248 → 228, Textes et messages ;
 * 228 → 218, Sécurité ; 218 → 192, Partage, Boutons et filtres, Fréquentation.
 * Spec `spec-admin-controles-couleur-accent` (2026-10-20) : 192 → 186, les `text-white` de
 * l'« Enregistrer » de la barre, du segment choisi de la liste triable et des deux boutons
 * Clair / Sombre de l'aperçu de carte deviennent `text-(--color-on-accent)`, et les classes du
 * segment non choisi de cette bascule sont écrites une fois (constante) au lieu de deux.
 */
const PLAFOND_TEXTE_PALETTE = 186

/** Toutes les familles à échelons de la palette installée, gris COMPRIS (≠ `TEINTES`). */
const FAMILLES = [...new Set([...PALETTE.keys()].map((k) => /^([a-z]+)-\d+$/.exec(k)?.[1]).filter(Boolean))]

/**
 * Une classe de texte de palette brute, variante comprise (`hover:text-gray-300`). Ne mord ni sur
 * une taille (`text-xs`, `text-2xl`), ni sur un alignement, ni sur un jeton (`text-(--admin-note)`),
 * ni sur un autre utilitaire de la même teinte (`placeholder-gray-400`, `bg-red-700`).
 */
const MOTIF_TEXTE_PALETTE = new RegExp(
  `(?<![\\w-])(?:[a-z-]+:)*text-(?:white|black|(?:${FAMILLES.join('|')})-\\d{2,3})(?:\\/\\d+)?(?![\\w/-])`,
)

const FICHIERS_ADMIN: Fichier[] = fichiersAdmin().map((f) => ({
  chemin: f.replace(RACINE, '').replace(/^[/\\]/, '').replace(/\\/g, '/'),
  contenu: readFileSync(f, 'utf8'),
}))

describe('cliquet des classes de texte de palette brutes (AC4)', () => {
  const temoin = (contenu: string): Fichier[] => [{ chemin: 'temoin.tsx', contenu }]
  const compte = (contenu: string) => occurrencesValvees(temoin(contenu), MOTIF_TEXTE_PALETTE).length

  it('scanne tout le rendu admin : écrans, composants, kit, pages nues', () => {
    const chemins = FICHIERS_ADMIN.map((f) => f.chemin)
    expect(chemins).toContain('src/app/admin/login/page.tsx')
    expect(chemins).toContain('src/components/admin/AdminSidebar.tsx')
    expect(chemins).toContain('src/components/admin/kit/teintes.ts')
    expect(FAMILLES).toContain('gray')
    expect(FAMILLES).toContain('amber')
  })

  it('mord sur toutes les formes brutes', () => {
    expect(
      compte(
        '<p className="text-amber-300/90 hover:text-gray-300 text-white text-white/60 text-black text-red-700">',
      ),
    ).toBe(6)
  })

  it('ne mord ni sur une taille, ni sur un jeton, ni sur un autre utilitaire', () => {
    expect(
      compte(
        '<p className="text-xs text-2xl text-left text-(--admin-note) placeholder-gray-400 bg-red-700 text-primary-800">',
      ),
    ).toBe(0)
  })

  it('la valve avec motif épargne, sans motif non, et une mention en commentaire ne compte pas', () => {
    expect(compte('<p className="text-red-700"> {/* admin-ui-exempt: fond sombre fixe */}')).toBe(0)
    expect(compte('// admin-ui-exempt: bandeau sur fond de palette\n<p className="text-white">')).toBe(0)
    expect(compte('<p className="text-red-700"> {/* admin-ui-exempt: */}')).toBe(1)
    expect(compte('// avant : text-amber-300/90')).toBe(0)
  })

  it(`compte gelé à ${PLAFOND_TEXTE_PALETTE}, à la baisse seulement`, () => {
    const trouves = occurrencesValvees(FICHIERS_ADMIN, MOTIF_TEXTE_PALETTE)
    expect(
      trouves.length,
      trouves.length > PLAFOND_TEXTE_PALETTE
        ? `Classe(s) de texte de palette brute ajoutée(s) dans l'admin (${trouves.length} > ` +
            `${PLAFOND_TEXTE_PALETTE}). Une ligne neuve prend un jeton sémantique : ` +
            `text-(--admin-text), text-(--admin-text-muted), text-(--admin-note), ` +
            `text-(--admin-warning), text-(--admin-danger), text-(--admin-success) (globals.css), ` +
            `ou un AdminNotice pour un message. Exception justifiée : \`admin-ui-exempt: <raison>\`.`
        : `Le compte est descendu à ${trouves.length} (gel ${PLAFOND_TEXTE_PALETTE}) : rabaisser ` +
            `PLAFOND_TEXTE_PALETTE à ${trouves.length} dans ce diff (un cliquet se gèle au plus bas atteint).`,
    ).toBe(PLAFOND_TEXTE_PALETTE)
  })
})
