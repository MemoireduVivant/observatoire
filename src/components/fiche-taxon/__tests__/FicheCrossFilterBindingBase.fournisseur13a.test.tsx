// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le binding devient un fournisseur de rendu en mode « titres dans la page » (story
 * `backlog-sommaire-13a-titres-dans-la-page-rendu`, AC14, R13-6) : monté une fois, il ne rend plus
 * la grille, il fournit `renderStat` et les clés écartées au composant de groupes de l'explorable.
 * Inerte (`actif={false}`), il reste monté et ne fournit rien.
 */
import React, { useEffect } from 'react'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}))
const montagesPheno = { n: 0 }
vi.mock('@/components/dashboards/presentation/PhenoLinePresentation', () => ({
  default: function PhenoSimulee() {
    useEffect(() => {
      montagesPheno.n++
    }, [])
    return <div data-testid="pheno" />
  },
}))
vi.mock('@/components/dashboards/presentation/RadialBarPhenologiePresentation', () => ({ default: () => <div data-testid="radial" /> }))
vi.mock('../sections/EspeceMapClientLoader', () => ({ default: () => null }))
vi.mock('../sections/EspeceKpiCards', () => ({ default: () => <div data-testid="kpi" />, TaxonKpiCards: () => null }))

import FicheCrossFilterBinding from '../FicheCrossFilterBinding'
import GroupesFichePage from '../GroupesFichePage'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import { PreviewProvider } from '@/components/PreviewProvider'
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
const BLOCS: Bloc[] = [
  { type: 'stat', cle: 'fiche.kpi' },
  { type: 'section', id: 'sec-saisons', titre: 'Saisons', blocs: [{ type: 'stat', cle: 'phenologie' }, { type: 'stat', cle: 'radialBarPheno' }] },
]
const ORDRE = ['fiche.kpi', 'phenologie', 'radialBarPheno']
const AFFICHAGE = affichageFicheDeTest('espece', BLOCS, 'page')
const AUCUN: readonly string[] = []

function Arbre({ actif, kpiEpingle = false, ordre = ORDRE }: { actif: boolean; kpiEpingle?: boolean; ordre?: string[] }) {
  return (
    <PreviewProvider valeur="brouillon">
      <FicheStoreProvider ordreFiche={[]} context="espece" rows={ROWS} statsOrder={ordre} visibleStats={Object.fromEntries(ordre.map((k) => [k, true]))}>
        <FicheCrossFilterBinding affichage={AFFICHAGE} stats={STATS} filterable cdRefNum={1} nomVern={null} lbNom="X" statuts={[]} kpiEpingle={kpiEpingle} actif={actif}>
          <GroupesFichePage affichage={AFFICHAGE} editoriaux={AUCUN} pilotables={new Set(ORDRE)} allumees={new Set(ORDRE)} rendreHorsGrille={() => null} />
        </FicheCrossFilterBinding>
      </FicheStoreProvider>
    </PreviewProvider>
  )
}

const visusDe = (c: Element) => Array.from(c.querySelectorAll('[data-visu]')).map((n) => n.getAttribute('data-visu'))

beforeEach(() => {
  montagesPheno.n = 0
})

describe('AC14, le binding fournit le rendu au flux par groupes', () => {
  it('actif : chaque groupe rend ses cartes par le binding, une grille par groupe, aucune grille propre au binding', () => {
    const { container } = render(<Arbre actif />)
    const grilles = Array.from(container.querySelectorAll('[data-groupe-affiche]'))
    expect(grilles.map((g) => g.getAttribute('data-groupe-affiche'))).toEqual(['racine:fiche.kpi', 'sec-saisons'])
    expect(visusDe(grilles[1])).toEqual(['phenologie', 'radialBarPheno'])
    // Chaque grille est dans son groupe : le binding n'en rend aucune hors des groupes.
    for (const g of grilles) expect(g.closest('[data-groupe-page]')).not.toBeNull()
    expect(screen.getByTestId('pheno')).toBeTruthy()
  })

  it('les clés écartées par le binding (KPI épinglé) sortent des groupes', () => {
    const { container } = render(<Arbre actif kpiEpingle />)
    expect(visusDe(container)).not.toContain('fiche.kpi')
  })

  it('inerte : aucune carte ; redevenu actif, la carte revient une fois', () => {
    const { container, rerender } = render(<Arbre actif />)
    expect(montagesPheno.n).toBe(1)
    rerender(<Arbre actif={false} />)
    expect(visusDe(container)).toEqual([])
    // Story 13b (AC10) : sous binding inerte, une section toute analytique n'est pas rendue (rien
    // à y montrer, aucune pilule) ; seules les sections à éditorial gardent leur titre.
    expect(screen.queryByRole('heading', { level: 2, name: 'Saisons' })).toBeNull()
    rerender(<Arbre actif />)
    // La carte revient (montée à nouveau : elle avait disparu), une seule fois.
    expect(montagesPheno.n).toBe(2)
    expect(screen.getAllByTestId('pheno')).toHaveLength(1)
  })
})

describe('Story 13b (AC4) : « tout décoché » en mode page', () => {
  it('jamais le message du binding qui renvoie au chipset ; la section dit « Aucune statistique affichée »', () => {
    const { container } = render(<Arbre actif ordre={[]} />)
    expect(container.textContent).not.toMatch(/réactivez|chipset/)
    const saisons = container.querySelector('[data-groupe-page="sec-saisons"]')!
    expect(saisons.querySelector('[data-ligne-aucune-statistique]')?.textContent).toBe('Aucune statistique affichée')
  })
})
