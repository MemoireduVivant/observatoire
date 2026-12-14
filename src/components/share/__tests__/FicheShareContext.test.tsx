// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { affichageFicheDeTest } from '@/test/dispositifFixture'
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import { FicheShareProvider } from '../FicheShareContext'
import { useShareWorld } from '../ShareContext'
import type { ShareWorld } from '../shareWorld'

/**
 * Test-garde « la fiche ne partage JAMAIS un monde territoire » (story 14-2b, commit 5).
 *
 * Le bug qu'il interdit est SILENCIEUX : sans `FicheShareProvider`, le tronc s'auto-enveloppe en
 * `TerritoireShareProvider` (`ShareExportModal.tsx:1526-1536`, stratégie A). La modale s'ouvre,
 * ne crashe pas, n'émet aucune erreur — et partage l'URL/les filtres du monde TERRITOIRE depuis
 * une fiche. Aucun test fonctionnel de la modale ne verrait la différence : d'où cette garde sur
 * l'identité du world lui-même.
 */

function Probe({ onWorld }: { onWorld: (w: ShareWorld) => void }) {
  const world = useShareWorld()
  onWorld(world)
  return <div data-testid="probe">{world.identity.nomZone}</div>
}

function renderFicheWorld(props?: Partial<React.ComponentProps<typeof FicheShareProvider>>) {
  let captured: ShareWorld | null = null
  render(
    <FicheStoreProvider>
      <FicheShareProvider affichage={affichageFicheDeTest('espece')}
        canonicalPath="/espece/60585"
        titre="Renard roux"
        rangLabel="Espèce"
        kpi={{ nb_obs: 42, an_min: 2000, an_max: 2024 }}
        isOpen
        {...props}
      >
        <Probe onWorld={(w) => { captured = w }} />
      </FicheShareProvider>
    </FicheStoreProvider>
  )
  return captured as unknown as ShareWorld
}

describe('FicheShareProvider — garde d’isolation du world (14-2b c5)', () => {
  it('fournit un world de surface FICHE, jamais territoire', () => {
    const w = renderFicheWorld()
    expect(w.surface).toBe('fiche')
  })

  it('n’expose AUCUNE capacité de retrait de filtre (pastilles lecture seule, D4)', () => {
    // Le tronc ne rend la croix que si `removeFilter` existe : `undefined` ⇒ pas de bouton mort.
    expect(renderFicheWorld().removeFilter).toBeUndefined()
  })

  it('porte l’identité reçue en props (elle n’est pas dans le store fiche)', () => {
    const w = renderFicheWorld()
    expect(w.identity.nomZone).toBe('Renard roux')
    expect(w.identity.typeLabel).toBe('Espèce')
    expect(screen.getByTestId('probe').textContent).toBe('Renard roux')
  })

  it('applique la tabsPolicy fiche — Partager + Données (donnees ∈ défauts depuis 14-8) (AC5)', () => {
    // Forme D6 (14-5). 14-8 : `donnees` est dans les défauts fiche (pas de flag beta) ⇒ il apparaît ;
    // QR + réseaux inchangés, rien d'autre.
    const { tabs, options } = renderFicheWorld().tabsPolicy
    expect(tabs).toEqual(['partager', 'donnees'])
    expect(options.qrcode).toBe(true)
    expect(options.social).toBe(true)
    expect(options.fiche_officielle).toBe(false)
    expect(options.presenter).toBe(false)
    expect(options.integrer).toBe(false)
    expect(options.composition).toBe(false)
  })

  it('produit l’URL canonique de la FICHE (jamais une URL /territoire/)', () => {
    const w = renderFicheWorld()
    expect(w.activeUrl).toBe(`${window.location.origin}/espece/60585`)
    expect(w.activeUrl).not.toContain('/territoire/')
  })

  it('honore un canonicalPath de fiche taxon supra', () => {
    const w = renderFicheWorld({ canonicalPath: '/taxon/famille/186141', titre: 'Corvidae', rangLabel: 'Famille' })
    expect(w.activeUrl).toBe(`${window.location.origin}/taxon/famille/186141`)
    expect(w.identity.typeLabelSingular).toBe('Famille')
  })

  it('tient un KPI null (chargement) sans crasher', () => {
    const w = renderFicheWorld({ kpi: null })
    expect(w.surface).toBe('fiche')
    expect(w.stats.ficheStats.nbObs).toBe(0)
  })

  it('initialise shareMode sur « full » quand la fiche est fraîche (aucun filtre actif)', () => {
    // Store non filtré ⇒ pas de filtres actifs ⇒ mode « full » à l'ouverture (parité territoire).
    const w = renderFicheWorld()
    expect(w.snapshot().hasActiveFilters).toBe(false)
    expect(w.shareMode).toBe('full')
  })

  it('reflète les filtres du store fiche dans le snapshot', () => {
    const w = renderFicheWorld({}) // store vide
    expect(w.snapshot().filterSummary).toBe('')
    // La projection pose bien la forme FilterState attendue par le tronc.
    expect(w.filters.selectedMois).toBeNull()
    expect(w.filters.lieu).toBeNull()
  })
})
