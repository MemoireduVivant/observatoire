// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les deux jetons d'espacement des cadres (story `backlog-mobile-4-rythme-vertical-fiches`, D1/D2).
 *
 * `--spacing-espace-cadre` : l'écart ENTRE deux cadres empilés, porté par le conteneur.
 * `--spacing-marge-cadre` : la marge INTÉRIEURE d'un cadre (`.modern-card`).
 *
 * Ce test lit `globals.css` et vérifie trois choses que rien d'autre ne verrait :
 *  1. une valeur par gabarit, déclarée une seule fois (`@theme` pour le petit, redéfinition de la
 *     variable aux deux seules bornes légales pour le moyen et le large) ;
 *  2. l'invariant **marge ≥ écart** à chaque gabarit : un cadre dont le texte est plus près de son
 *     bord que du cadre voisin se lit comme collé à ce voisin ;
 *  3. `.modern-card` lit le jeton au lieu d'un littéral : sa marge (16 / 24 / 24) ne bouge pas d'un
 *     pixel, elle change seulement d'endroit.
 *
 * ⚠️ jsdom n'applique pas les `@media` : la valeur CALCULÉE en navigateur est l'affaire de l'E2E
 * `e2e/mobile/rythme-vertical-fiches-mobile-4.spec.ts`. Ici on lit la source.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { PETIT_MAX, LARGE_MIN } from '@/lib/responsive/breakpoints'

const CHEMIN_GLOBALS = path.join(process.cwd(), 'src', 'styles', 'globals.css')

type Gabarit = 'petit' | 'moyen' | 'large'

/** Déclarations d'une variable, rangées par le bloc `@media` qui les enveloppe (ou aucun). */
function declarationsParContexte(css: string, variable: string): Array<{ media: string | null; valeur: string }> {
  const sansCommentaires = css.replace(/\/\*[\s\S]*?\*\//g, (bloc) => bloc.replace(/[^\n]/g, ' '))
  const pile: string[] = []
  const trouvees: Array<{ media: string | null; valeur: string }> = []
  let tampon = ''
  for (const c of sansCommentaires) {
    if (c === '{') {
      pile.push(tampon.trim())
      tampon = ''
    } else if (c === '}') {
      pile.pop()
      tampon = ''
    } else if (c === ';') {
      const m = tampon.match(new RegExp(`^\\s*${variable}\\s*:\\s*(.+)$`, 's'))
      if (m) {
        const media = [...pile].reverse().find((h) => h.startsWith('@media')) ?? null
        trouvees.push({ media: media?.replace(/\s+/g, ' ') ?? null, valeur: m[1].trim() })
      }
      tampon = ''
    } else {
      tampon += c
    }
  }
  return trouvees
}

function enPx(valeur: string): number {
  const rem = valeur.match(/^([\d.]+)rem$/)
  if (rem) return Number(rem[1]) * 16
  const px = valeur.match(/^([\d.]+)px$/)
  if (px) return Number(px[1])
  throw new Error(`valeur illisible pour un jeton d'espacement : ${valeur}`)
}

/** Valeur effective d'un jeton à chaque gabarit : la cascade petit → moyen → large. */
function valeursParGabarit(css: string, variable: string): Record<Gabarit, number> {
  const decl = declarationsParContexte(css, variable)
  const base = decl.filter((d) => d.media === null)
  const moyen = decl.filter((d) => d.media === `@media (min-width: ${PETIT_MAX + 1}px)`)
  const large = decl.filter((d) => d.media === `@media (min-width: ${LARGE_MIN}px)`)
  const autres = decl.filter((d) => !base.includes(d) && !moyen.includes(d) && !large.includes(d))
  if (autres.length > 0) {
    throw new Error(`${variable} redéfini hors des deux bornes légales : ${JSON.stringify(autres)}`)
  }
  if (base.length !== 1) throw new Error(`${variable} : une seule déclaration de base attendue, ${base.length} trouvée(s)`)
  if (moyen.length > 1 || large.length > 1) throw new Error(`${variable} : redéfinition en double à un gabarit`)
  const p = enPx(base[0].valeur)
  const m = moyen[0] ? enPx(moyen[0].valeur) : p
  const l = large[0] ? enPx(large[0].valeur) : m
  return { petit: p, moyen: m, large: l }
}

describe('Jetons d’espacement des cadres (mobile-4, D1/D2)', () => {
  const css = fs.readFileSync(CHEMIN_GLOBALS, 'utf8')

  it('écart entre cadres : 12 / 16 / 24', () => {
    expect(valeursParGabarit(css, '--spacing-espace-cadre')).toEqual({ petit: 12, moyen: 16, large: 24 })
  })

  it('marge intérieure : 16 / 24 / 24 (la valeur actuelle de `.modern-card`, pas un pixel de plus)', () => {
    expect(valeursParGabarit(css, '--spacing-marge-cadre')).toEqual({ petit: 16, moyen: 24, large: 24 })
  })

  it('invariant : marge ≥ écart, à chaque gabarit', () => {
    const ecart = valeursParGabarit(css, '--spacing-espace-cadre')
    const marge = valeursParGabarit(css, '--spacing-marge-cadre')
    for (const g of ['petit', 'moyen', 'large'] as const) {
      expect(marge[g], `gabarit ${g} : marge ${marge[g]} < écart ${ecart[g]}`).toBeGreaterThanOrEqual(ecart[g])
    }
  })

  it('les deux jetons de base sont déclarés dans `@theme` (Tailwind en tire `gap-espace-cadre`, `p-marge-cadre`)', () => {
    for (const v of ['--spacing-espace-cadre', '--spacing-marge-cadre']) {
      const base = declarationsParContexte(css, v).filter((d) => d.media === null)
      expect(base, v).toHaveLength(1)
    }
    const theme = css.match(/@theme[^{]*\{([\s\S]*?)\n\}/)
    expect(theme?.[1]).toMatch(/--spacing-espace-cadre\s*:/)
    expect(theme?.[1]).toMatch(/--spacing-marge-cadre\s*:/)
  })

  it('`.modern-card` lit `var(--spacing-marge-cadre)` et ne porte plus aucun padding littéral', () => {
    // Le scanner ne garde pas la pile des sélecteurs : on relit les blocs `.modern-card { … }`.
    const blocs = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(^|\n)\s*\.modern-card\s*\{([^}]*)\}/g)].map((m) => m[2])
    expect(blocs.length).toBeGreaterThan(0)
    const paddings = blocs.flatMap((b) => [...b.matchAll(/(?:^|;|\n)\s*padding\s*:\s*([^;]+);/g)].map((m) => m[1].trim()))
    expect(paddings).toEqual(['var(--spacing-marge-cadre)'])
  })

  it('témoin : le scanner rougit sur une redéfinition hors borne', () => {
    const faux = '@theme { --spacing-espace-cadre: 0.75rem; }\n@layer base { @media (min-width: 768px) { :root { --spacing-espace-cadre: 1rem; } } }'
    expect(() => valeursParGabarit(faux, '--spacing-espace-cadre')).toThrow(/hors des deux bornes/)
  })
})
