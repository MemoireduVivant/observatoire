// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { createMockStoreState } from '@/test/mockStore'

/**
 * Tests AC3/AC5 — émission de `share_click` depuis la modale Partager (story analytics-2).
 *
 * DEUX RÔLES :
 *
 * 1. Prouver les **7 cibles** de la liste fermée (`SHARE_CLICK_TARGETS`). Un `target` manquant
 *    ne casse rien à l'écran : le chiffre de rayonnement d'analytics-3 est simplement faux,
 *    en silence. Ce test est la seule chose qui le voie.
 *
 * 2. **Le garde anti-PII.** L'URL enrichie (`enrichedUrl`) porte `?meta=` = du texte libre
 *    rédigé par l'utilisateur + l'UUID d'une image uploadée, et le snippet d'intégration
 *    porte l'URL complète. Ils sont à une variable de distance du payload. Le garde énumère
 *    TOUS les appels captés et refuse la moindre trace d'URL — il est là pour arrêter le
 *    futur développeur bien intentionné qui « enrichit le payload pour le debug ».
 *
 * Le harnais de rendu (mocks Tiptap/qrcode/store + `makeWorld`) est repris de
 * `PartagerTab.test.tsx` : sans lui, le rendu explose sur Tiptap.
 */

vi.mock('qrcode.react', () => ({
  QRCodeSVG: ({ value }: { value: string }) => <div data-testid="qrcode-svg">{value}</div>,
}))
vi.mock('@/store/useAppStore', () => {
  const impl = vi.fn((selector: (s: unknown) => unknown) => selector(createMockStoreState()))
  ;(impl as unknown as { getState: () => unknown }).getState = () => createMockStoreState()
  return { useAppStore: impl }
})
vi.mock('@tiptap/react', () => ({
  useEditor: vi.fn(() => ({
    getJSON: () => ({ type: 'doc', content: [] }),
    getText: () => '',
    chain: () => ({ focus: () => ({ setLink: () => ({ run: vi.fn() }) }) }),
    isActive: () => false,
  })),
  EditorContent: () => <div data-testid="tiptap-editor" />,
}))
vi.mock('@tiptap/starter-kit', () => ({ default: { configure: vi.fn(() => ({})) } }))
vi.mock('@tiptap/extension-link', () => ({ default: { configure: vi.fn(() => ({})) } }))
vi.mock('@/lib/analytics/track', () => ({ track: vi.fn() }))

import PartagerTab from '../PartagerTab'
import { ShareProvider } from '@/components/share/ShareContext'
import type { ShareWorld, ShareLinkOptions } from '@/components/share/shareWorld'
import type { ShareOptionId } from '@/lib/shareConfig'
import { track } from '@/lib/analytics/track'
import { SHARE_CLICK_TARGETS, SHARE_CLICK_TARGETS_MODALE } from '@/lib/analytics/shareTargets'

const mockTrack = vi.mocked(track)

const ALL_OPTIONS: Record<ShareOptionId, boolean> = {
  qrcode: true,
  social: true,
  fiche_officielle: true,
  presenter: true,
  integrer: true,
  composition: true,
}

/** URL PIÉGÉE — porte une note rédigée par l'utilisateur, exactement comme en production. */
const BASE_URL =
  'https://observatoire.example/territoire/com/80021?meta=eyJ0ZXh0IjoiUmVuZGV6LXZvdXMgY2hleiBtb2kifQ'

function makeWorld(over: Partial<ShareWorld> = {}): ShareWorld {
  return {
    surface: 'territoire',
    identity: { nomZone: 'Amiens', typeLabel: 'Communes', typeLabelSingular: 'Commune' },
    shareMode: 'full',
    setShareMode: vi.fn(),
    scopeLabels: { filtered: 'Vue filtrée actuelle', full: 'Territoire entier' },
    contextLine: undefined,
    snapshot: () => ({ filters: {} as never, statsOrder: [], filterSummary: '', hasActiveFilters: false }),
    snapshotNow: () => ({ statsOrder: [], statsOrderAffiche: [], filters: {} as never }),
    serializeLink: vi.fn((_: { options?: ShareLinkOptions }) => BASE_URL),
    activeUrl: BASE_URL,
    stats: {
      activeSpeciesData: null,
      ficheStats: { nbObs: 123, nbEspeces: 42, anneeRecente: 2024, groupeDominant: 'Oiseaux', top5: [] },
      signaStats: { topGroupes: [], phenoMensuelle: [] },
      terrainStats: { topEspecesMois: [], phenoParMois: [], periodePic: '', moisCourant: 1, topGroupesMois: [] },
      periodeMin: 2020,
      periodeMax: 2024,
      fichePeriodeDebut: 2020,
      fichePeriodeFin: 2024,
      activeFicheFilterSummary: '',
    },
    tabsPolicy: { tabs: ['partager'], options: ALL_OPTIONS },
    speciesData: null,
    communeData: null,
    statsOrder: [],
    statsOrderAffiche: [],
    adminStatsLabels: {},
    filters: {} as never,
    removeFilter: vi.fn(),
    notify: vi.fn(),
    ...over,
  }
}

function renderTab(props: Partial<React.ComponentProps<typeof PartagerTab>> = {}) {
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
        {...props}
      />
    </ShareProvider>
  )
}

const openTiroir = (name: RegExp) => fireEvent.click(screen.getByRole('button', { name }))

beforeEach(() => {
  vi.clearAllMocks()
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
    writable: true,
    configurable: true,
  })
})

// Le stub de `window.open` était rétabli en DERNIÈRE instruction de chaque test : la première
// assertion qui échouait le laissait en place pour tout le reste du fichier, et la cascade
// d'échecs parasites masquait la cause réelle. Le nettoyage appartient au harnais.
afterEach(() => {
  vi.unstubAllGlobals()
})

const targetsOf = () => mockTrack.mock.calls.map(([, p]) => p?.target)

describe('share_click — les 7 cibles de la liste fermée', () => {
  it('« lien » — copie du lien, APRÈS confirmation du presse-papiers', async () => {
    renderTab()
    fireEvent.click(screen.getByRole('button', { name: /copier le lien/i }))

    await waitFor(() => expect(mockTrack).toHaveBeenCalledWith('share_click', { target: 'lien' }))
    expect(mockTrack).toHaveBeenCalledTimes(1)
  })

  it("« lien » — AUCUNE émission si la copie échoue (presse-papiers indisponible)", async () => {
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) },
      writable: true,
      configurable: true,
    })
    renderTab()
    fireEvent.click(screen.getByRole('button', { name: /copier le lien/i }))

    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalled())
    expect(mockTrack).not.toHaveBeenCalled()
  })

  it.each([
    [/partager par email/i, 'email'],
    [/partager sur twitter/i, 'twitter'],
    [/partager sur linkedin/i, 'linkedin'],
    [/partager sur facebook/i, 'facebook'],
  ])('« %s » émet le target %s', (label, target) => {
    vi.stubGlobal('open', vi.fn(() => ({})))
    renderTab()
    openTiroir(/qr code et réseaux/i)
    fireEvent.click(screen.getByRole('button', { name: label }))

    expect(mockTrack).toHaveBeenCalledWith('share_click', { target })
  })

  it('« integrer » — copie du code HTML, une seule écriture presse-papiers', async () => {
    renderTab()
    openTiroir(/autres façons de partager/i)
    fireEvent.click(screen.getByRole('button', { name: /copier le code html/i }))

    await waitFor(() =>
      expect(mockTrack).toHaveBeenCalledWith('share_click', { target: 'integrer' })
    )
    expect(mockTrack).toHaveBeenCalledTimes(1)
    // Régression gardée : émettre via un SECOND `onCopyText` écrirait deux fois.
    expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(1)
  })

  it('« presenter » — émis à l’ACTIVATION du mode présentation', () => {
    renderTab({ shareOptions: {} })
    openTiroir(/options avancées/i)
    fireEvent.click(screen.getByText(/mode présentation/i))

    expect(mockTrack).toHaveBeenCalledWith('share_click', { target: 'presenter' })
  })

  it('« presenter » — RIEN à la désactivation (un tâtonnement n’est pas deux partages)', () => {
    renderTab({ shareOptions: { viewPresent: true } })
    openTiroir(/options avancées/i)
    fireEvent.click(screen.getByText(/mode présentation/i))

    expect(mockTrack).not.toHaveBeenCalled()
  })
})

describe('share_click — garde anti-PII (le point dur)', () => {
  it("aucun payload émis ne contient d'URL, de query `meta` ni de HTML", async () => {
    vi.stubGlobal('open', vi.fn(() => ({})))
    renderTab()
    fireEvent.click(screen.getByRole('button', { name: /copier le lien/i }))
    openTiroir(/qr code et réseaux/i)
    fireEvent.click(screen.getByRole('button', { name: /partager sur twitter/i }))
    openTiroir(/autres façons de partager/i)
    fireEvent.click(screen.getByRole('button', { name: /copier le code html/i }))

    await waitFor(() => expect(mockTrack.mock.calls.length).toBeGreaterThanOrEqual(3))

    for (const [eventType, payload] of mockTrack.mock.calls) {
      const serialized = JSON.stringify(payload ?? {})
      expect(eventType).toBe('share_click')
      expect(serialized).not.toContain('http')
      expect(serialized).not.toContain('meta=')
      expect(serialized).not.toContain('<')
      expect(serialized, 'aucun nom de domaine').not.toMatch(/\b[a-z0-9-]+\.[a-z]{2,}\b/i)
    }
  })

  it('tout target émis appartient à la liste fermée SHARE_CLICK_TARGETS', async () => {
    vi.stubGlobal('open', vi.fn(() => ({})))
    renderTab()
    fireEvent.click(screen.getByRole('button', { name: /copier le lien/i }))
    openTiroir(/qr code et réseaux/i)
    fireEvent.click(screen.getByRole('button', { name: /partager par email/i }))

    await waitFor(() => expect(mockTrack.mock.calls.length).toBeGreaterThanOrEqual(2))
    for (const target of targetsOf()) {
      expect(SHARE_CLICK_TARGETS).toContain(target)
    }
  })

  /**
   * RÉCIPROQUE (ajoutée en revue) — les tests ci-dessus prouvent « émis ⊆ liste ». L'inclusion
   * inverse manquait : ajouter une 8ᵉ entrée à `SHARE_CLICK_TARGETS` sans la câbler, ou
   * débrancher une émission existante, laissait tout vert et le rayonnement d'analytics-3
   * faux en silence. Ce test rend le titre « les 7 cibles » auto-vérifiant.
   */
  it('les 7 cibles de la liste fermée sont TOUTES réellement câblées (liste ⊆ émis)', async () => {
    vi.stubGlobal('open', vi.fn(() => ({})))
    renderTab({ shareOptions: {} })

    fireEvent.click(screen.getByRole('button', { name: /copier le lien/i }))
    openTiroir(/qr code et réseaux/i)
    for (const label of [
      /partager par email/i,
      /partager sur twitter/i,
      /partager sur linkedin/i,
      /partager sur facebook/i,
    ]) {
      fireEvent.click(screen.getByRole('button', { name: label }))
    }
    openTiroir(/autres façons de partager/i)
    fireEvent.click(screen.getByRole('button', { name: /copier le code html/i }))
    openTiroir(/options avancées/i)
    fireEvent.click(screen.getByText(/mode présentation/i))

    // ⚠️ La modale émet les cibles de la MODALE ; `vue_especes` vient du bouton de `/especes`,
    // dont le câblage est prouvé par `PartagerVueBouton.test.tsx` (qui vérifie aussi que c'est la
    // SEULE cible hors modale : une 9ᵉ devra y être prouvée à son tour).
    await waitFor(() =>
      expect(new Set(targetsOf()).size).toBe(SHARE_CLICK_TARGETS_MODALE.length)
    )
    expect([...new Set(targetsOf())].sort()).toEqual([...SHARE_CLICK_TARGETS_MODALE].sort())
  })
})
