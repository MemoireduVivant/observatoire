// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { affichageFicheDeTest } from '@/test/dispositifFixture'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import { FicheActionsBarConnected } from '../FicheActionsBar'
import type { ShareConfig } from '@/lib/shareConfig'

/**
 * Tests Story 14-6 — `<FicheActionsBarConnected affichage={affichageFicheDeTest('espece')}>` (T2/T3).
 *
 * Vérifie le CÂBLAGE : le bouton « Télécharger » est gaté sur la composition fiche (foyer unique
 * `ficheDonneesTabEnabled`), et le geste pilote l'onglet d'ouverture de la MÊME modale (« Partager »
 * → `partager`, « Télécharger » → `donnees`). Le tronc `ShareExportModal` (dynamic import) est mocké
 * pour capturer la prop `initialTab` sans embarquer le vrai tronc (PDF/QR/zip).
 */

// Le `dynamic(() => import('@/components/export/ShareExportModal'))` du composant résout vers ce mock.
const modalProps: Array<Record<string, unknown>> = []
vi.mock('@/components/export/ShareExportModal', () => ({
  default: (props: Record<string, unknown>) => {
    modalProps.push(props)
    return <div data-testid="mock-modal" data-initial-tab={String(props.initialTab)} />
  },
}))

/** `share_config.fiche.tabs` incluant `donnees` ⇒ le gate ouvre (parité des défauts 14-8). */
const CONFIG_AVEC_DONNEES: ShareConfig = {
  territoire: { tabs: ['partager'], options: { partager: [] } },
  fiche: { tabs: ['partager', 'donnees'], options: { partager: ['qrcode', 'social'] } },
}

/** `share_config.fiche.tabs` SANS `donnees` ⇒ le gate ferme (un tenant l'a retiré). */
const CONFIG_SANS_DONNEES: ShareConfig = {
  territoire: { tabs: ['partager'], options: { partager: [] } },
  fiche: { tabs: ['partager', 'pdf', 'fiche_synthese'], options: { partager: ['qrcode', 'social'] } },
}

function mountConnected(shareConfig?: ShareConfig) {
  return render(
    <FicheStoreProvider shareConfig={shareConfig}>
      <FicheActionsBarConnected affichage={affichageFicheDeTest('espece')}
        canonicalPath="/espece/60585"
        titre="Renard roux"
        rang="espece"
        cdRef={60585}
        rangLabel="Espèce"
        kpi={{ nb_obs: 42, an_min: 2000, an_max: 2024 }}
      />
    </FicheStoreProvider>
  )
}

beforeEach(() => {
  modalProps.length = 0
})

describe('FicheActionsBarConnected — gate du bouton Télécharger (T2, AC3)', () => {
  it('composition fiche par DÉFAUT (donnees présent depuis 14-8) ⇒ bouton Télécharger rendu (3 boutons)', () => {
    mountConnected() // aucun shareConfig ⇒ défauts fiche : ['partager','pdf','fiche_synthese','donnees']
    expect(screen.getAllByRole('button')).toHaveLength(3)
    expect(
      screen.getByRole('button', { name: 'Télécharger les données de cette fiche' })
    ).toBeTruthy()
  })

  it('share_config.fiche.tabs incluant donnees ⇒ bouton Télécharger rendu (3 boutons)', () => {
    mountConnected(CONFIG_AVEC_DONNEES)
    expect(screen.getAllByRole('button')).toHaveLength(3)
    expect(
      screen.getByRole('button', { name: 'Télécharger les données de cette fiche' })
    ).toBeTruthy()
  })

  it('un tenant qui RETIRE donnees de share_config ⇒ pas de bouton Télécharger (2 boutons) — le gate ferme toujours', () => {
    mountConnected(CONFIG_SANS_DONNEES)
    expect(screen.getAllByRole('button')).toHaveLength(2)
    expect(screen.queryByRole('button', { name: /télécharger/i })).toBeNull()
  })
})

describe('FicheActionsBarConnected — boutons réglables (backlog-fiche-actions-tete-reglables, AC6/AC7)', () => {
  const aria = () => screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))
  const avecBoutons = (cfg: ShareConfig, boutons: ShareConfig['fiche']['boutons']): ShareConfig =>
    ({ ...cfg, fiche: { ...cfg.fiche, boutons } })

  it('boutons [partager] ⇒ seul « Partager »', () => {
    mountConnected(avecBoutons(CONFIG_AVEC_DONNEES, ['partager']))
    expect(aria()).toEqual(['Partager cette fiche'])
  })

  it('boutons [telecharger, lien] avec donnees composé ⇒ Télécharger puis Lien', () => {
    mountConnected(avecBoutons(CONFIG_AVEC_DONNEES, ['lien', 'telecharger']))
    expect(aria()).toEqual(['Télécharger les données de cette fiche', 'Copier le lien de la fiche'])
  })

  it('boutons [telecharger] sans donnees composé ⇒ Télécharger masqué (double condition)', () => {
    mountConnected(avecBoutons(CONFIG_SANS_DONNEES, ['telecharger', 'lien']))
    expect(aria()).toEqual(['Copier le lien de la fiche'])
  })
})

describe('FicheActionsBarConnected — geste → onglet d’ouverture (T2, AC2)', () => {
  it('clic Partager ouvre la MÊME modale sur initialTab="partager"', async () => {
    mountConnected(CONFIG_AVEC_DONNEES)
    fireEvent.click(screen.getByRole('button', { name: 'Partager cette fiche' }))
    await waitFor(() => expect(screen.getByTestId('mock-modal')).toBeTruthy())
    expect(screen.getByTestId('mock-modal').getAttribute('data-initial-tab')).toBe('partager')
  })

  it('clic Télécharger ouvre la MÊME modale sur initialTab="donnees"', async () => {
    mountConnected(CONFIG_AVEC_DONNEES)
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger les données de cette fiche' }))
    await waitFor(() => expect(screen.getByTestId('mock-modal')).toBeTruthy())
    expect(screen.getByTestId('mock-modal').getAttribute('data-initial-tab')).toBe('donnees')
  })

  it('un seul ShareExportModal est monté (instance unique pour les deux gestes)', async () => {
    mountConnected(CONFIG_AVEC_DONNEES)
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger les données de cette fiche' }))
    await waitFor(() => expect(screen.getAllByTestId('mock-modal')).toHaveLength(1))
  })
})
