// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La grille de fiche lit les groupes de l'affichage, sur l'ordre gaté (story
 * `backlog-sommaire-11b-affichage-replie-store-brut`, AC3, AC4, AC6).
 *
 * Le store de fiche garde l'ordre admin non replié ; la grille replie. Scène du retrait (AC3) : H1,
 * F, H3 dans le store (l'état après le retrait de H2, ou un lien restauré tel quel), H1, H3, F à
 * l'écran. Un `half` retiré par un gate de données sort AVANT l'appariement (étape 2) : il ne laisse
 * jamais un orphelin au milieu d'un groupe.
 */
import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}))
vi.mock('@/components/dashboards/presentation/PhenoLinePresentation', () => ({ default: () => <div data-testid="pheno" /> }))
vi.mock('@/components/dashboards/presentation/RadialBarPhenologiePresentation', () => ({ default: () => <div data-testid="radial" /> }))
vi.mock('../sections/EspeceMapClientLoader', () => ({ default: () => null }))

import FicheCrossFilterBinding from '../FicheCrossFilterBinding'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import type { TerritoireBreakdownRow } from '@/lib/fiches/territoiresQuery'
import type { EspeceStatsPayload } from '@/types/fiche-espece'
import type { Bloc } from '@/lib/layoutConfig'
import { affichageFicheDeTest } from '@/test/dispositifFixture'

const ROWS: TerritoireBreakdownRow[] = [
  { type_territoire: 'com', code_zone: '80004', nom_zone: 'Abbeville', an_obs: 2023, mois_obs: 5, nb_obs: 200 },
]
const STATS: EspeceStatsPayload = {
  kpi: { nb_obs: 200, nb_communes: 1, an_min: 2010, an_max: 2025 },
  pheno: [{ mois_obs: 5, nb_obs: 200 }],
  annuel: [],
  anMois: [],
  donneesVolumineuses: false,
}

function monter(statsOrder: string[], blocs?: Bloc[], titres: 'page' | 'sommaire' = 'sommaire') {
  return render(
    <FicheStoreProvider ordreFiche={[]} context="espece" rows={ROWS} statsOrder={statsOrder} visibleStats={Object.fromEntries(statsOrder.map((k) => [k, true]))}>
      <FicheCrossFilterBinding affichage={affichageFicheDeTest('espece', blocs, titres)} stats={STATS} filterable cdRefNum={1} nomVern={null} lbNom="X" statuts={[]} />
    </FicheStoreProvider>,
  )
}

const visusRendues = (c: HTMLElement) => Array.from(c.querySelectorAll('[data-visu]')).map((n) => n.getAttribute('data-visu'))
const largeurDe = (c: HTMLElement, cle: string) =>
  c.querySelector(`[data-visu="${cle}"]`)!.className.includes('lg:col-span-2') ? 'pleine' : 'demi'

describe('AC3, scène du retrait sur la fiche : le store brut, la grille repliée', () => {
  it('store H1, F, H3 : la grille rend H1, H3, F, la paire en demi-largeur', () => {
    const { container } = monter(['phenologie', 'observationsAnnuelles', 'radialBarPheno'])
    expect(visusRendues(container)).toEqual(['phenologie', 'radialBarPheno', 'observationsAnnuelles'])
    expect(largeurDe(container, 'phenologie')).toBe('demi')
    expect(largeurDe(container, 'radialBarPheno')).toBe('demi')
    expect(largeurDe(container, 'observationsAnnuelles')).toBe('pleine')
  })

  it('un half seul reste en pleine largeur', () => {
    const { container } = monter(['phenologie', 'observationsAnnuelles'])
    expect(visusRendues(container)).toEqual(['phenologie', 'observationsAnnuelles'])
    expect(largeurDe(container, 'phenologie')).toBe('pleine')
  })
})

describe('AC6, mode page (verrou retiré par la story 13b)', () => {
  it('un layout `titres: page` rend une grille par section, sur le chemin public, repliée dans chaque section', () => {
    const blocs: Bloc[] = [
      { type: 'section', id: 'sec-aaaaaa', titre: 'A', blocs: [{ type: 'stat', cle: 'phenologie' }] },
      { type: 'section', id: 'sec-bbbbbb', titre: 'B', blocs: [{ type: 'stat', cle: 'observationsAnnuelles' }, { type: 'stat', cle: 'radialBarPheno' }] },
    ]
    const { container } = monter(['phenologie', 'observationsAnnuelles', 'radialBarPheno'], blocs, 'page')
    expect(container.querySelectorAll('[data-groupe-affiche]')).toHaveLength(2)
    // Plus de repli global : `radialBarPheno` reste dans sa section.
    expect(visusRendues(container)).toEqual(['phenologie', 'observationsAnnuelles', 'radialBarPheno'])
  })
})
