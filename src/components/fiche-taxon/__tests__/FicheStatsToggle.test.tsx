// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — FicheStatsToggle (story 12-2 / T5, AC3).
 *
 * Le chipset consomme `ficheAnalyticalKeys(context, visuConfig)` : une visu masquée
 * par l'admin disparaît du chipset (chips actifs ET inactifs), et le store seedé via
 * le Provider ne la monte pas. Config absente ⇒ chipset complet (INV-E).
 */
import React from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import FicheStatsToggle from '../FicheStatsToggle'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import type { AdminVisuConfig } from '@/lib/visu/toggleableVisu'
import { ordreHistoriqueFiche } from '@/test/ordreHistoriqueFiche'
import { DISPOSITIF_SANS_SECTION, segmentsDu, affichageFicheDeTest } from '@/test/dispositifFixture'

function renderChipset(visuConfig?: AdminVisuConfig) {
  return render(
    <FicheStoreProvider ordreFiche={ordreHistoriqueFiche(visuConfig)} context="espece" visuConfig={visuConfig}>
      <FicheStatsToggle dispositif={DISPOSITIF_SANS_SECTION} affichage={affichageFicheDeTest('espece', DISPOSITIF_SANS_SECTION.blocs)} segments={segmentsDu(DISPOSITIF_SANS_SECTION)} ordreFiche={ordreHistoriqueFiche(visuConfig)} context="espece" visuConfig={visuConfig} />
    </FicheStoreProvider>,
  )
}

describe('FicheStatsToggle — masquage admin (AC3)', () => {
  it('config absente → les visus analytiques fiche espèce sont présentes (INV-E)', () => {
    renderChipset()
    // Libellé de `fiche.statutsDetail`. C'était « Statuts de conservation » (`fiche.statutLr`)
    // jusqu'au retrait du badge consolidé, le 2026-08-06.
    expect(screen.getByText('Détail des statuts')).toBeTruthy()
    expect(screen.getByText('Chiffres clés')).toBeTruthy()
  })

  it('visu masquée (hidden) → absente du chipset (actifs + inactifs)', () => {
    renderChipset({ hidden: { 'fiche.kpi': true } })
    expect(screen.queryByText('Chiffres clés')).toBeNull()
    // une visu non masquée reste présente
    // Libellé de `fiche.statutsDetail`. C'était « Statuts de conservation » (`fiche.statutLr`)
    // jusqu'au retrait du badge consolidé, le 2026-08-06.
    expect(screen.getByText('Détail des statuts')).toBeTruthy()
  })

  it('18-6 AC2 — une stat PROMUE rendue par défaut a un chip (Phénologie, espèce)', () => {
    // Avant 18-6, les promues étaient rendues mais ABSENTES du chipset (P2). Désormais l'union
    // analytique les expose : phénologie (seedée visible espèce) apparaît comme chip actif.
    renderChipset()
    expect(screen.getByText('Phénologie')).toBeTruthy()
  })

  it('18-6 AC2 — une promue masquée admin disparaît du chipset (clé nue)', () => {
    renderChipset({ hidden: { phenologie: true } })
    expect(screen.queryByText('Phénologie')).toBeNull()
    expect(screen.getByText('Chiffres clés')).toBeTruthy()
  })
})

describe('FicheStatsToggle : clés retirées par les données (story backlog-admin-31, AC4)', () => {
  function renderTaxon(clesRetirees?: ReadonlySet<string>) {
    return render(
      <FicheStoreProvider ordreFiche={[]} context="taxon">
        <FicheStatsToggle dispositif={DISPOSITIF_SANS_SECTION} affichage={affichageFicheDeTest('taxon', DISPOSITIF_SANS_SECTION.blocs)} segments={segmentsDu(DISPOSITIF_SANS_SECTION)} ordreFiche={[]} context="taxon" rang="classe" clesRetirees={clesRetirees} />
      </FicheStoreProvider>,
    )
  }

  it('une clé retirée par les données n’a pas de pastille', () => {
    renderTaxon(new Set(['sunburstTaxo']))
    expect(screen.queryByText('Composition taxonomique')).toBeNull()
    expect(screen.getByText('Phénologie')).toBeTruthy()
  })

  it('sans la prop, la pastille est là (cubes pas encore chargés : comportement inchangé)', () => {
    renderTaxon()
    expect(screen.getByText('Composition taxonomique')).toBeTruthy()
  })

  it('sans la prop ou avec un ensemble vide, rendu identique à l’octet', () => {
    const sans = renderTaxon().container.innerHTML
    const vide = renderTaxon(new Set()).container.innerHTML
    expect(vide).toBe(sans)
  })
})

/**
 * Revue de la story `backlog-sommaire-7` : une fiche taxon sans rang n'a pas de contexte de
 * disponibilité (`contexteFiche('taxon', null)` rend `undefined`) et le chipset la lisait comme le
 * monde territoire, sections réservées à l'espèce comprises. `rang` est donc requis quand `context`
 * vaut `taxon` : la garde est au typage (`npm run typecheck:tests` rougit si la directive ne sert plus).
 */
describe('FicheStatsToggle : une fiche taxon porte son rang (revue de la story 7)', () => {
  const props = {
    dispositif: DISPOSITIF_SANS_SECTION,
    affichage: affichageFicheDeTest('taxon', DISPOSITIF_SANS_SECTION.blocs, 'sommaire', 'classe'),
    segments: segmentsDu(DISPOSITIF_SANS_SECTION),
    ordreFiche: [] as readonly string[],
  }

  it('sans rang, le contexte taxon ne compile pas ; avec, il compile', () => {
    // @ts-expect-error `rang` est requis sur une fiche taxon.
    const sansRang = <FicheStatsToggle {...props} context="taxon" />
    const avecRang = <FicheStatsToggle {...props} context="taxon" rang="classe" />
    // @ts-expect-error une fiche espèce n'a pas de rang.
    const especeAvecRang = <FicheStatsToggle {...props} context="espece" rang="classe" />
    expect([sansRang, avecRang, especeAvecRang]).toHaveLength(3)
  })
})
