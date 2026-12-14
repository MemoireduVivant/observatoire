// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-instances-gbif-5a-bloc-provenance` — RENDU de la ligne de provenance et du
 * qualificatif sur les cartes KPI (AC1, AC2, AC6, AC13).
 *
 * ⚠️ L'E2E tourne SANS base : il ne voit que la branche AC1 (aucune provenance). Les branches
 * AC2 à AC6 ne sont prouvées qu'ici, par des rendus, et par la garde de câblage statique
 * (`provenanceCablage.test.ts`).
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ProvenanceProvider } from '../ProvenanceProvider'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import ProvenanceLigne from '../ProvenanceLigne'
import { resolveProvenance, type Provenance } from '@/lib/provenance'
import { TaxonKpiCards } from '../fiche-taxon/sections/EspeceKpiCards'

vi.mock('@/hooks/useMarquePerf', () => ({ useMarquePerf: () => undefined }))
vi.mock('@/components/fiche-taxon/FicheChipBadge', () => ({ default: () => null }))

const COMPLETE = resolveProvenance({
  source: 'GBIF',
  extraction_le: '2026-09-22',
  referentiel: 'TaxRef v18',
  perimetre: 'polygone du PNR Livradois-Forez',
  qualificatif_especes: 'tous règnes',
  taxons_non_apparies: 363,
  taxons_apparies: 3500,
})!

// Les surfaces KPI lisent le store de la fiche depuis la story `backlog-filtres-especes-11` (part du
// KPI sous filtre) : elles ne sont jamais rendues hors de son provider dans l'application.
function avec(valeur: Provenance | null, ui: React.ReactElement) {
  return render(
    <FicheStoreProvider>
      <ProvenanceProvider valeur={valeur}>{ui}</ProvenanceProvider>
    </FicheStoreProvider>
  )
}

const lignes = () => screen.queryAllByTestId('provenance-ligne')
const normalise = (s: string | null) => (s ?? '').replace(/[  ]/g, ' ')

describe('ProvenanceLigne', () => {
  it('AC1 — hors provider : aucun nœud (et jamais d’exception)', () => {
    const { container } = render(<ProvenanceLigne />)
    expect(container.innerHTML).toBe('')
  })

  it('AC1 — provider à `null` : aucun nœud', () => {
    const { container } = avec(null, <ProvenanceLigne />)
    expect(container.innerHTML).toBe('')
  })

  it('AC2 — bloc complet, dans l’ordre, joint par « · »', () => {
    avec(COMPLETE, <ProvenanceLigne />)
    expect(lignes()).toHaveLength(1)
    expect(normalise(lignes()[0].textContent)).toBe(
      'Source : GBIF · extraction du 22 septembre 2026 · TaxRef v18 · périmètre : polygone du PNR Livradois-Forez · 363 taxons non rattachés à TaxRef (90,6 % rattachés)',
    )
  })

  it('AC13 — ne commence jamais par un séparateur, n’est jamais `aria-hidden`', () => {
    avec(resolveProvenance({ source: 'GBIF', referentiel: 'TaxRef v18' }), <ProvenanceLigne />)
    const l = lignes()[0]
    expect(l.textContent).toBe('Source : GBIF · TaxRef v18')
    expect(l.textContent!.startsWith('·')).toBe(false)
    expect(l.closest('[aria-hidden="true"]')).toBeNull()
    // Texte réel, pas une image.
    expect(l.querySelector('img, svg')).toBeNull()
  })

  it('`avecQualificatif` place le qualificatif en tête', () => {
    avec(COMPLETE, <ProvenanceLigne avecQualificatif />)
    expect(normalise(lignes()[0].textContent)).toMatch(/^Espèces comptées : tous règnes · Source : GBIF/)
  })
})

describe('TaxonKpiCards — le qualificatif en sous-libellé (AC6, S6)', () => {
  const VALUES = { nb_obs: 11, nb_especes: 3, an_min: 2001, an_max: 2020, nb_zones: 4 } as never

  it('AC1 — sans provenance, le HTML est BYTE-IDENTIQUE à celui d’avant la story', () => {
    // Même comparaison que `EspeceKpiCards.variant.test.tsx` : l'absence de prop ne doit
    // produire AUCUN nœud de plus que le rendu historique.
    const sans = renderToStaticMarkup(<TaxonKpiCards values={VALUES} />)
    const nul = renderToStaticMarkup(<TaxonKpiCards values={VALUES} provenance={null} />)
    const sansQualif = renderToStaticMarkup(
      <TaxonKpiCards values={VALUES} provenance={resolveProvenance({ source: 'GBIF' })} />,
    )
    expect(nul).toBe(sans)
    expect(sansQualif).toBe(sans)
    expect(sans).toContain('Espèces présentes')
    expect(sans).not.toContain('tous règnes')
  })

  it('AC6 — avec qualificatif : libellé INCHANGÉ, qualificatif rendu à part', () => {
    render(<TaxonKpiCards values={VALUES} provenance={COMPLETE} />)
    expect(screen.getByText('Espèces présentes')).toBeTruthy()
    expect(screen.getByText('tous règnes')).toBeTruthy()
  })
})

describe('Surfaces KPI des fiches — une ligne par fiche, espèce comme taxon (S6)', () => {
  it('EspeceKpiSurface : une ligne sous le bandeau, aucune sans provenance', async () => {
    const { EspeceKpiSurface } = await import('../fiche-taxon/FicheKpiSurface')
    const values = { nb_obs: 11, nb_communes: 2, an_min: 2001, an_max: 2020 } as never
    const { unmount } = avec(null, <EspeceKpiSurface values={values} filterable={false} />)
    expect(lignes()).toHaveLength(0)
    unmount()
    avec(COMPLETE, <EspeceKpiSurface values={values} filterable={false} />)
    expect(lignes()).toHaveLength(1)
    // La ligne vit DANS le cadre commun, donc suit le bandeau dans ses deux modes.
    expect(lignes()[0].closest('[data-testid="fiche-kpi-surface"]')).not.toBeNull()
  })

  it('TaxonKpiSurface : une ligne ET le qualificatif sous « Espèces présentes »', async () => {
    const { TaxonKpiSurface } = await import('../fiche-taxon/FicheKpiSurface')
    const kpi = { nb_obs: 11, nb_especes: 3, an_min: 2001, an_max: 2020, nb_zones: 4 } as never
    avec(COMPLETE, <TaxonKpiSurface kpi={kpi} redrivable={false} etatPilule={null} />)
    expect(lignes()).toHaveLength(1)
    expect(screen.getByText('tous règnes')).toBeTruthy()
  })
})
