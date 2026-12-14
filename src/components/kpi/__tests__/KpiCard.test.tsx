// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-mobile-5-kpi-fiches` : la peinture du variant `'fiche'`, commune aux fiches
 * espèce et taxon (ici) et à la fiche territoire (`dashboards/__tests__/KpiCards.test.tsx`).
 *
 * ⚠️ jsdom n'applique AUCUN CSS : ces tests prouvent les CLASSES, jamais la mise en page. Qu'une
 * valeur tienne sur une ligne à 360 px, que la rangée se réorganise, que les icônes fassent
 * 16 × 16 : c'est la spec E2E `e2e/mobile/kpi-une-ligne-mobile-5.spec.ts` (AC2 à AC5).
 */
import React from 'react'
import fs from 'fs'
import path from 'path'
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import EspeceKpiCards, { TaxonKpiCards } from '@/components/fiche-taxon/sections/EspeceKpiCards'
import { formatNumberFull } from '@/utils/formatters'
import { resolveProvenance } from '@/lib/provenance'

const ESPECE_KPI = { nb_obs: 102160, nb_communes: 3708, an_min: 2000, an_max: 2026 }
const TAXON_KPI = { nb_obs: 1234567, nb_especes: 604, an_min: 1950, an_max: 2026, nb_zones: 87 }

const RENDUS = [
  { nom: 'EspeceKpiCards', rendre: () => render(<EspeceKpiCards values={ESPECE_KPI} />).container },
  {
    nom: 'TaxonKpiCards',
    rendre: () =>
      render(
        <TaxonKpiCards
          values={TAXON_KPI}
          provenance={resolveProvenance({ source: 'GBIF', qualificatif_especes: 'tous règnes' })}
        />,
      ).container,
  },
] as const

/** Les classes d'un élément, en tableau (un `<svg>` a un `className` qui n'est pas une chaîne). */
const classes = (el: Element) => [...el.classList]

describe.each(RENDUS)('$nom — variant `fiche` (backlog-mobile-5)', ({ rendre }) => {
  it('D4 · la rangée est un `flex flex-wrap`, plus une grille à colonnes fixes', () => {
    const rangee = rendre().querySelector('.modern-card')!.lastElementChild!
    expect(classes(rangee)).toEqual(expect.arrayContaining(['flex', 'flex-wrap', 'gap-3']))
    expect(classes(rangee).filter((c) => c.includes('grid'))).toEqual([])
  })

  it('D4 · chaque carte prend la moitié de la rangée, le quart en large, et JAMAIS `min-w-0`', () => {
    const cartes = [...rendre().querySelector('.modern-card')!.lastElementChild!.children]
    expect(cartes).toHaveLength(4)
    for (const carte of cartes) {
      expect(classes(carte)).toEqual(
        expect.arrayContaining(['flex-1', 'basis-[calc(50%-0.375rem)]', 'lg:basis-[calc(25%-0.5625rem)]', 'justify-start']),
      )
      // ⛔ `min-w-0` laisserait la carte descendre sous la largeur de sa valeur : la valeur
      // déborderait au lieu de faire passer la carte seule sur sa ligne (leçon de 28-1.1).
      expect(classes(carte)).not.toContain('min-w-0')
      expect(classes(carte)).not.toContain('justify-center')
    }
  })

  it('D2 · D4 · chaque valeur : 18 px en petit, 24 px ensuite, une ligne, attribut de contrat', () => {
    const valeurs = [...rendre().querySelectorAll('[data-kpi-valeur]')]
    expect(valeurs).toHaveLength(4)
    for (const v of valeurs) {
      expect(classes(v)).toEqual(expect.arrayContaining(['text-lg', 'sm:text-2xl', 'whitespace-nowrap', 'tabular-nums']))
      // Une seule taille de base : `text-2xl` nu écraserait l'échelle en petit.
      expect(classes(v)).not.toContain('text-2xl')
    }
  })

  it('D3 · quatre icônes de 16 px, `shrink-0`, cachées aux technologies d’assistance', () => {
    const icones = [...rendre().querySelectorAll('svg')]
    expect(icones).toHaveLength(4)
    for (const i of icones) {
      expect(i.getAttribute('width')).toBe('16')
      expect(i.getAttribute('height')).toBe('16')
      expect(classes(i)).toContain('shrink-0')
      expect(i.getAttribute('aria-hidden')).toBe('true')
    }
  })

  it('D6 · libellés en casse de phrase, 12 px, autorisés à passer à la ligne', () => {
    const libelles = [...rendre().querySelectorAll('[data-kpi-valeur] + div > span')]
    expect(libelles).toHaveLength(4)
    for (const l of libelles) {
      expect(classes(l)).toEqual(expect.arrayContaining(['text-xs', 'font-semibold', 'leading-tight']))
      expect(classes(l)).not.toContain('uppercase')
      expect(classes(l)).not.toContain('tracking-wide')
      expect(classes(l)).not.toContain('whitespace-nowrap')
    }
  })
})

describe('D1 · sous-libellé : `text-gray-600`, jamais `gray-400`', () => {
  it('TaxonKpiCards rend son qualificatif en `text-gray-600`', () => {
    const container = RENDUS[1].rendre()
    const sous = [...container.querySelectorAll('div')].find((d) => d.textContent === 'tous règnes')!
    expect(classes(sous)).toContain('text-gray-600')
  })
})

describe('AC8 · un seul séparateur de milliers', () => {
  it('`formatNumberFull(102160)` sépare par U+202F (espace fine insécable), jamais une espace ordinaire', () => {
    const s = formatNumberFull(102160)
    expect(s).toContain(' ')
    expect(s).not.toContain(' ')
    expect(s).not.toContain(' ')
  })

  it.each([
    'src/components/dashboards/KpiCards.tsx',
    'src/components/fiche-taxon/sections/EspeceKpiCards.tsx',
    'src/components/kpi/KpiCard.tsx',
  ])('%s ne formate aucun nombre autrement qu’avec `formatNumberFull`', (fichier) => {
    const source = fs.readFileSync(path.join(process.cwd(), fichier), 'utf8')
    expect(source).not.toMatch(/toLocaleString\s*\(/)
    expect(source).not.toMatch(/Intl\.NumberFormat/)
    expect(source).not.toMatch(/\bformatNumber(?!Full)\w*\s*\(/)
  })
})
