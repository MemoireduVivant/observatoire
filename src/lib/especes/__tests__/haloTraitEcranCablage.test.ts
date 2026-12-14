// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Gardes statiques du halo et des traits sous le viewport pan/zoom (story
 * `backlog-halo-labels-zoom-trois-moteurs`, AC5 à AC7).
 *
 * ── Pourquoi des gardes STATIQUES ────────────────────────────────────────────
 * Le défaut que la story corrige ne se voit dans AUCUN test jsdom : jsdom ne peint pas, et un
 * attribut `vector-effect="non-scaling-stroke"` y a l'air parfaitement correct. C'est exactement
 * ainsi que la tentative précédente (`spec-flash-halo-premier-rendu`) a été close verte. La preuve
 * de comportement vit dans le harnais Playwright à trois moteurs (`e2e/halo/`) ; ces gardes-ci
 * empêchent de RÉINTRODUIRE la cause, là où le harnais ne tourne pas (il est hors CI).
 *
 * ── Les trois rideaux ────────────────────────────────────────────────────────
 *   AC5 · aucun `non-scaling-stroke` dans le code de `src/**` (attribut JSX, style inline, CSS).
 *         Spike P1 : sous le `scale()` CSS d'un ancêtre HTML (`PanZoomViewport`), Firefox l'ignore,
 *         WebKit le fige au premier changement d'échelle, Chromium le fige après une transition.
 *         Valve `non-scaling-stroke-exempt: <raison>` (même ligne ou ligne au-dessus), pour un trait
 *         qui vivrait HORS de tout viewport scalé.
 *   AC6 · tout élément à halo (`stroke={LABEL_HALO}`) porte `strokeLinejoin="round"` et
 *         `strokeLinecap="round"` : le `miter` par défaut fait des éperons sur les angles des glyphes.
 *   AC7 · la largeur d'un halo n'est calculée que par `haloStrokeWidth(` ; `LABEL_HALO_WIDTH` ne sort
 *         plus de `segmentPaint.ts`.
 *
 * ⛔ Le scan lit le CODE, jamais les commentaires (`stripComments`, module partagé) : les blocs de
 * doc de ces fichiers parlent de `non-scaling-stroke` à chaque paragraphe, et un rideau vert grâce au
 * commentaire qui explique la panne qu'il doit attraper est la forme la plus confortable de garde
 * décorative. Le dernier `describe` prouve que chaque rideau mord, sur des sources fautives en mémoire.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { stripComments } from '@/test/stripComments'

const RACINE = join(__dirname, '../../../..')
const SRC = join(RACINE, 'src')

function fichiers(dir: string): string[] {
  const out: string[] = []
  for (const nom of readdirSync(dir)) {
    const p = join(dir, nom)
    if (statSync(p).isDirectory()) {
      if (nom === '__tests__' || nom === 'node_modules') continue
      out.push(...fichiers(p))
    } else if (/\.(tsx?|css)$/.test(nom) && !/\.test\.tsx?$/.test(nom)) {
      out.push(p)
    }
  }
  return out
}

const SOURCES = fichiers(SRC).map((p) => ({ chemin: relative(RACINE, p), brut: readFileSync(p, 'utf8') }))

// ─── AC5 ─────────────────────────────────────────────────────────────────────

const VALVE_NSS = /non-scaling-stroke-exempt:\s*\S/

export function violationsNonScalingStroke(chemin: string, brut: string): string[] {
  const code = stripComments(brut).split('\n')
  const lignes = brut.split('\n')
  const out: string[] = []
  code.forEach((l, i) => {
    if (!/non-scaling-stroke/.test(l)) return
    if (VALVE_NSS.test(lignes[i]) || (i > 0 && VALVE_NSS.test(lignes[i - 1]))) return
    out.push(`${chemin}:${i + 1}  ${lignes[i].trim()}`)
  })
  return out
}

// ─── AC6 / AC7 ───────────────────────────────────────────────────────────────

/**
 * Rend le texte de la BALISE OUVRANTE JSX qui contient la position `pos` : du `<Nom` qui la précède
 * au `>` qui la ferme, en sautant les `>` vus dans une expression `{…}` (flèches, comparaisons).
 */
function baliseEnglobante(code: string, pos: number): string {
  let debut = pos
  while (debut > 0 && !(code[debut] === '<' && /[A-Za-z]/.test(code[debut + 1] ?? ''))) debut--
  let prof = 0
  for (let i = debut; i < code.length; i++) {
    const c = code[i]
    if (c === '{') prof++
    else if (c === '}') prof--
    else if (c === '>' && prof === 0) return code.slice(debut, i + 1)
  }
  return code.slice(debut)
}

export interface ElementHalo {
  chemin: string
  ligne: number
  balise: string
}

export function elementsHalo(chemin: string, brut: string): ElementHalo[] {
  const code = stripComments(brut)
  const out: ElementHalo[] = []
  const re = /stroke=\{LABEL_HALO\}/g
  let m: RegExpExecArray | null
  while ((m = re.exec(code))) {
    out.push({ chemin, ligne: code.slice(0, m.index).split('\n').length, balise: baliseEnglobante(code, m.index) })
  }
  return out
}

export function defautsElementHalo(e: ElementHalo): string[] {
  const out: string[] = []
  if (!/strokeLinejoin="round"/.test(e.balise)) out.push('strokeLinejoin="round" absent (éperons de `miter`)')
  if (!/strokeLinecap="round"/.test(e.balise)) out.push('strokeLinecap="round" absent')
  if (!/strokeWidth=\{\s*haloStrokeWidth\(/.test(e.balise)) out.push('largeur non calculée par `haloStrokeWidth(`')
  if (/vectorEffect/.test(e.balise)) out.push('`vectorEffect` présent')
  return out
}

describe('AC5, aucun `non-scaling-stroke` dans le code de src/**', () => {
  it('le scan porte sur un périmètre réel', () => {
    expect(SOURCES.length).toBeGreaterThan(500)
    expect(SOURCES.some((s) => s.chemin.endsWith('TreeTaxonomique.tsx'))).toBe(true)
    expect(SOURCES.some((s) => s.chemin.endsWith('globals.css'))).toBe(true)
  })

  it('zéro occurrence hors valve', () => {
    const v = SOURCES.flatMap((s) => violationsNonScalingStroke(s.chemin, s.brut))
    expect(
      v,
      '⛔ `vector-effect: non-scaling-stroke` sous le `scale()` CSS de `PanZoomViewport` est faux dans les ' +
        'trois moteurs (Firefox l’ignore, WebKit le fige, Chromium le fige après transition : spike P1). ' +
        'Exprimer la largeur en unités utilisateur : `largeurTraitEcran(px, scale)` / `haloStrokeWidth(…)` ' +
        '(`src/lib/especes/segmentPaint.ts`). Hors de tout viewport scalé, poser la valve ' +
        '`non-scaling-stroke-exempt: <raison>`.\n' +
        v.join('\n')
    ).toEqual([])
  })
})

describe('AC6 / AC7, un halo est arrondi et sa largeur vient de `haloStrokeWidth`', () => {
  const halos = SOURCES.flatMap((s) => elementsHalo(s.chemin, s.brut))

  it('les deux surfaces à halo sont bien trouvées (Arbre, Couronne)', () => {
    const fichiersAHalo = new Set(halos.map((h) => h.chemin.split('/').pop()))
    expect([...fichiersAHalo].sort()).toEqual(['RadialTreeChart.tsx', 'TreeTaxonomique.tsx'])
  })

  it('chaque élément à halo est conforme', () => {
    const defauts = halos.flatMap((h) => defautsElementHalo(h).map((d) => `${h.chemin}:${h.ligne}  ${d}`))
    expect(defauts, defauts.join('\n')).toEqual([])
  })

  it('`LABEL_HALO_WIDTH` ne sort pas de `segmentPaint.ts`', () => {
    const fuites = SOURCES.filter((s) => !s.chemin.endsWith('segmentPaint.ts')).flatMap((s) =>
      stripComments(s.brut)
        .split('\n')
        .flatMap((l, i) => (/\bLABEL_HALO_WIDTH\b/.test(l) ? [`${s.chemin}:${i + 1}  ${l.trim()}`] : []))
    )
    expect(
      fuites,
      'La largeur d’un halo se calcule par `haloStrokeWidth(scale, policeEcranPx)` : une constante brute ' +
        'redevient une largeur d’ÉCRAN posée en unités UTILISATEUR, donc ×scale à l’écran.\n' +
        fuites.join('\n')
    ).toEqual([])
  })
})

// ─── Revue de code (2026-09-29) : pas de transition CSS sur une largeur qui suit le zoom ─────────

/**
 * Une largeur exprimée par `largeurTraitEcran` / `haloStrokeWidth` change à CHAQUE palier de zoom.
 * Une transition CSS `stroke-width` y repartirait donc sur chaque segment (~913 sur un pavage), en
 * retard sur le transform du viewport (120 ms, et aucune sous pincement) : le trait « pulse ».
 */
export function transitionsLargeurTrait(chemin: string, brut: string): string[] {
  const code = stripComments(brut)
  if (!/\b(largeurTraitEcran|haloStrokeWidth|cibleLabelStrokeWidth)\(/.test(code)) return []
  return code
    .split('\n')
    .flatMap((l, i) => (/stroke-width\s+\d/.test(l) ? [`${chemin}:${i + 1}  ${l.trim()}`] : []))
}

describe('aucune transition `stroke-width` là où la largeur suit le zoom', () => {
  it('zéro occurrence', () => {
    const v = SOURCES.flatMap((s) => transitionsLargeurTrait(s.chemin, s.brut))
    expect(v, v.join('\n')).toEqual([])
  })
})

describe('les rideaux mordent (sources fautives en mémoire)', () => {
  it('AC5 attrape l’attribut JSX, le style inline et la CSS, et lit la valve', () => {
    expect(violationsNonScalingStroke('a.tsx', '<text vectorEffect="non-scaling-stroke" />')).toHaveLength(1)
    expect(violationsNonScalingStroke('b.tsx', "const s = { vectorEffect: 'non-scaling-stroke' }")).toHaveLength(1)
    expect(violationsNonScalingStroke('c.css', '.x { vector-effect: non-scaling-stroke; }')).toHaveLength(1)
    expect(violationsNonScalingStroke('d.tsx', '// le halo était en non-scaling-stroke')).toHaveLength(0)
    expect(
      violationsNonScalingStroke('e.tsx', '// non-scaling-stroke-exempt: hors viewport, légende fixe\n<path vectorEffect="non-scaling-stroke" />')
    ).toHaveLength(0)
  })

  it('la garde de transition mord', () => {
    const fautif = "strokeWidth={largeurTraitEcran(1, scale)}\nstyle={{ transition: 'stroke-width 150ms ease' }}"
    expect(transitionsLargeurTrait('h.tsx', fautif)).toHaveLength(1)
    expect(transitionsLargeurTrait('i.tsx', "style={{ transition: 'stroke-width 150ms ease' }}")).toHaveLength(0)
  })

  it('AC6/AC7 attrapent un halo en `miter`, à largeur brute, ou en `vectorEffect`', () => {
    const fautif = `
      <text
        stroke={LABEL_HALO}
        strokeWidth={LABEL_HALO_WIDTH}
        fill={(x) => (x > 1 ? 'a' : 'b')}
        vectorEffect="non-scaling-stroke"
      >`
    const [e] = elementsHalo('f.tsx', fautif)
    expect(defautsElementHalo(e)).toHaveLength(4)
    const sain = `
      <text
        stroke={LABEL_HALO}
        strokeWidth={haloStrokeWidth(scale, police)}
        strokeLinejoin="round"
        strokeLinecap="round"
        fill={(x) => (x > 1 ? 'a' : 'b')}
      >`
    const [s] = elementsHalo('g.tsx', sain)
    expect(defautsElementHalo(s)).toEqual([])
  })
})
