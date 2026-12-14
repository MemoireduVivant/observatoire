// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — bandeau dégradé volume + opt-in interactivité (story opt-in #3, AC2/AC4/AC5 ;
 * découplage `tooLarge` story opt-in #5, AC1).
 *
 * `FicheTaxonDegradeBandeau` lit l'état runtime du store fiche (sous un vrai `FicheStoreProvider`)
 * et arbitre notice honnête + bouton « Activer les filtres », ou s'efface quand l'opt-in est armé.
 * `FicheTropLargeNotice` et `FicheOptInBouton` restent RÉELS (on teste l'orchestration + le câblage
 * du toggle, pas un markup mocké).
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import FicheTaxonDegradeBandeau from '../FicheTaxonDegradeBandeau'
import FicheOptInBouton from '../FicheOptInBouton'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'

function renderBandeau(props: { optinMasque?: boolean } = {}) {
  return render(
    <FicheStoreProvider ordreFiche={[]} context="taxon">
      <FicheTaxonDegradeBandeau count={1234} {...props} />
    </FicheStoreProvider>,
  )
}

describe('FicheTaxonDegradeBandeau — opt-in interactivité (story opt-in #3 / #5)', () => {
  it('opt-in désarmé + non masqué ⇒ notice + bouton « Activer les filtres » (AC2)', () => {
    renderBandeau()
    expect(screen.getByTestId('fiche-trop-large')).toBeTruthy()
    expect(screen.getByTestId('fiche-optin-bouton')).toBeTruthy()
    expect(screen.getByText('Activer les filtres sur ce taxon')).toBeTruthy()
  })

  it('story opt-in #5 (AC1) — bouton DÉCOUPLÉ de tooLarge : présent même sans matière territoires', () => {
    // Le bandeau ne reçoit plus de prop `tooLarge` ; le bouton est offert dès lors que le tenant
    // ne le masque pas (les domaines de filtre sont désormais sourcés sans /territoires). Avant
    // opt-in #5, un taxon `tooLarge` (Aves) n'avait PAS de bouton — c'est précisément le fix.
    renderBandeau()
    expect(screen.getByTestId('fiche-optin-bouton')).toBeTruthy()
  })

  it('flag tenant `optinMasque` ⇒ notice SANS bouton (vitrine lecture seule guidée, AC5)', () => {
    renderBandeau({ optinMasque: true })
    expect(screen.getByTestId('fiche-trop-large')).toBeTruthy()
    expect(screen.queryByTestId('fiche-optin-bouton')).toBeNull()
  })

  it('clic sur « Activer les filtres » ⇒ le bandeau s’efface (la barre de filtres prend le relais, AC4)', () => {
    renderBandeau()
    fireEvent.click(screen.getByTestId('fiche-optin-bouton'))
    // Opt-in armé → le bandeau (notice + bouton) disparaît entièrement.
    expect(screen.queryByTestId('fiche-trop-large')).toBeNull()
    expect(screen.queryByTestId('fiche-optin-bouton')).toBeNull()
  })
})

describe('FicheOptInBouton — bouton sobre (story opt-in #3)', () => {
  it('clic ⇒ appelle onActivate', () => {
    const onActivate = vi.fn()
    render(<FicheOptInBouton onActivate={onActivate} />)
    fireEvent.click(screen.getByTestId('fiche-optin-bouton'))
    expect(onActivate).toHaveBeenCalledTimes(1)
  })
})
