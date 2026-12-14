// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ShareProvider } from '@/components/share/ShareContext'
import type { ShareWorld } from '@/components/share/shareWorld'

/**
 * AC5 — `isLinkReady` gate le bouton Copier (revue 14-3). Fichier SÉPARÉ parce qu'il faut mocker
 * l'Étage 1 pour piloter le lifting state, ce que `PartagerTab.test.tsx` ne peut pas se permettre
 * (il exerce le vrai éditeur Tiptap).
 *
 * Ce fichier prouve la MOITIÉ PARENT du contrat : « le parent désactive bien la copie quand on lui
 * dit que le lien n'est pas prêt ». L'autre moitié — « l'Étage 1 rend la main à son démontage » —
 * vit dans `partager/__tests__/SoignerApercu.test.tsx` : elle ne PEUT pas être prouvée ici, où
 * l'étage est un mock (un mock n'a pas le cleanup qu'on veut vérifier). Les deux ensemble
 * verrouillent le bug bloquant « replier le tiroir pendant un upload condamne le bouton Copier
 * pour toujours » — né du fait que les étages vivent dans un `Disclosure` qui DÉMONTE au repli, ce
 * que ni `PartageRapideTab` ni `LienTab` (des onglets, montés tant qu'actifs) ne subissaient.
 */

const BASE_URL = 'https://observatoire.example/territoire/com/80021'

// Étage 1 remplacé par un pilote de l'API de lifting state (`onLinkReadyChange`).
vi.mock('../partager/SoignerApercu', () => ({
  default: ({ onLinkReadyChange }: { onLinkReadyChange: (r: boolean) => void }) => (
    <div>
      <button onClick={() => onLinkReadyChange(false)}>upload-start</button>
      <button onClick={() => onLinkReadyChange(true)}>upload-done</button>
    </div>
  ),
}))
vi.mock('qrcode.react', () => ({ QRCodeSVG: () => <div /> }))

import PartagerTab from '../PartagerTab'

function makeWorld(): ShareWorld {
  return {
    identity: { nomZone: 'Abbeville', typeLabelSingular: 'commune', typeLabelPlural: 'communes' },
    shareMode: 'full',
    setShareMode: vi.fn(),
    scopeLabels: { filtered: 'Vue filtrée actuelle', full: 'Territoire entier' },
    contextLine: undefined,
    snapshot: () => ({ hasActiveFilters: false, filterSummary: '' }),
    snapshotNow: () => ({ hasActiveFilters: false, filterSummary: '' }),
    serializeLink: () => BASE_URL,
    activeUrl: BASE_URL,
    stats: { ficheStats: { nbEspeces: 10, nbObs: 100 } },
    // Forme D6 (14-5) : policy déjà résolue — `tabs` ordonné, `options` Record complet.
    tabsPolicy: {
      tabs: ['partager', 'pdf', 'fiche_synthese', 'donnees'],
      options: {
        qrcode: true, social: true, fiche_officielle: true,
        presenter: true, integrer: true, composition: true,
      },
    },
    speciesData: null,
    communeData: null,
    statsOrder: [],
    adminStatsLabels: {},
    filters: {} as never,
    removeFilter: vi.fn(),
    notify: vi.fn(),
  } as unknown as ShareWorld
}

function renderTab() {
  return render(
    <ShareProvider world={makeWorld()}>
      <PartagerTab
        enrichedUrl={BASE_URL}
        tiptapCharCount={0}
        tiptapContent={null}
        onContentChange={vi.fn()}
        shareOptions={{}}
        onShareOptionsChange={vi.fn()}
        siteLabel="Mon Observatoire"
      />
    </ShareProvider>
  )
}

const copyBtn = () => screen.getByRole('button', { name: /copier le lien/i })
const openEtage1 = () => fireEvent.click(screen.getByRole('button', { name: /soigner l’aperçu/i }))

describe('AC5 — isLinkReady gate le bouton Copier', () => {
  it('un upload en cours désactive la copie, sa résolution la réactive', () => {
    renderTab()
    expect(copyBtn()).not.toBeDisabled()

    openEtage1()
    fireEvent.click(screen.getByText('upload-start'))
    expect(copyBtn()).toBeDisabled() // ← ce que le test AC5 d'origine n'a jamais vérifié

    fireEvent.click(screen.getByText('upload-done'))
    expect(copyBtn()).not.toBeDisabled()
  })

  it('le gate est bien `isLinkReady`, pas un effet de bord de l’ouverture du tiroir', () => {
    // Sans cette assertion, un `disabled` câblé par erreur sur « le tiroir est ouvert » passerait
    // le test ci-dessus à l'identique.
    renderTab()
    openEtage1()
    expect(copyBtn()).not.toBeDisabled()
  })
})
