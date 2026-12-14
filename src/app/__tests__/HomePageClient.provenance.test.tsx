// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-instances-gbif-5a-bloc-provenance` — S1 (accueil bureau) et S2 (accueil étroit).
 *
 * Les deux branches (`hidden lg:flex` / `flex lg:hidden`) sont dans le DOM ; la CSS choisit
 * laquelle se voit. On attend donc DEUX lignes quand une provenance est déclarée : une par
 * branche, dont une seule est visible à un gabarit donné. Montage repris de
 * `HomePageClient.rangeeKpi.28-1-1.test.tsx`.
 */
import React from 'react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, screen, cleanup, fireEvent, within } from '@testing-library/react'
import type { AdminConfig } from '@/lib/adminConfig'
import { WIDE_LAYOUT_QUERY } from '@/lib/responsive/breakpoints'

vi.mock('@/components/Map', () => ({ default: () => <div data-testid="mock-map" /> }))
vi.mock('@/components/Sidebar', () => ({ default: () => <div data-testid="mock-sidebar" /> }))
vi.mock('@/components/StatsPanel', () => ({ default: () => <div data-testid="mock-stats" /> }))
vi.mock('@/components/ToggleSwitch', () => ({ default: () => null }))
vi.mock('@/lib/data/home', () => ({
  loadGlobalStats: vi.fn(() => Promise.resolve({ totalObs: 0, totalEsp: 0 })),
}))

const mockState = {
  communeData: null,
  selectedCommune: null,
  setSelectedCommune: vi.fn(),
  showCommunes: false,
  setShowCommunes: vi.fn(),
  show3D: false,
  setShow3D: vi.fn(),
  mapStyle: 'streets',
  setMapStyle: vi.fn(),
  clickToNavigateMode: false,
  setClickToNavigateMode: vi.fn(),
  activeTerritoireType: 'com' as const,
  initPublicConfig: vi.fn(),
  // Story A3 (AC11) — setter de la mention de source des contours.
  setAttributionGeo: vi.fn(),
  adminBasemapsConfig: null,
}

vi.mock('@/store/useAppStore', () => ({
  useAppStore: <T,>(selector?: (s: typeof mockState) => T) =>
    selector ? selector(mockState) : mockState,
}))

import HomePageClient from '../HomePageClient'
import { ProvenanceProvider } from '@/components/ProvenanceProvider'
import { resolveProvenance, type Provenance } from '@/lib/provenance'

const baseProps = {
  basemapsConfig: { predefined: ['streets'], custom: [], labels: {} } as unknown as AdminConfig['basemaps'],
  featuresConfig: {} as AdminConfig['features'],
  typesTerritoire: [],
  editorialConfig: {} as AdminConfig['editorial'],
  seoConfig: { title: 'obs', subtitle: 'obs' } as AdminConfig['seo'],
}

/**
 * `matchMedia` déterministe : le gabarit ÉTROIT, celui qui porte la rangée (patron 28-1.4).
 *
 * ⚠️ **Toutes les requêtes rendent `false`, et c'est écrit en clair depuis la revue adverse
 * du 2026-09-05.** La rédaction d'origine était `query === WIDE_LAYOUT_QUERY ? false : false`
 * — deux branches identiques, donc une comparaison morte qui donnait l'apparence d'un gabarit
 * discriminé. Le piège n'est pas la ligne inutile : c'est que le prochain qui voudra tester la
 * branche LARGE croira qu'il suffit d'inverser une valeur déjà câblée, alors que rien ne l'est.
 * `WIDE_LAYOUT_QUERY` reste importé et nommé ci-dessous parce que c'est LUI que le composant
 * interroge (`src/lib/responsive/breakpoints.ts`) : le jour où il faudra le gabarit large,
 * c'est cette constante qui devra rendre `true`, et aucune autre.
 */
function stubMatchMediaEtroit() {
  window.matchMedia = vi.fn((query: string) => ({
    // Gabarit étroit : `WIDE_LAYOUT_QUERY` (≥ 1024) ne matche pas, et rien d'autre non plus.
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
  })) as unknown as typeof window.matchMedia
}

const matchMediaOriginal = window.matchMedia

beforeEach(() => {
  try { sessionStorage.clear() } catch { /* ignore */ }
  vi.clearAllMocks()
  stubMatchMediaEtroit()
})

afterEach(() => {
  cleanup()
  window.matchMedia = matchMediaOriginal
})

function monter(provenance: Provenance | null) {
  return render(
    <ProvenanceProvider valeur={provenance}>
      <HomePageClient {...baseProps} />
    </ProvenanceProvider>,
  )
}

const lignes = () => screen.queryAllByTestId('provenance-ligne')
const PROV = resolveProvenance({ source: 'GBIF', qualificatif_especes: 'tous règnes' })

describe('Accueil territoire — provenance (S1, S2)', () => {
  it('AC1 — sans provenance : aucune ligne, aucun qualificatif, libellés inchangés', () => {
    monter(null)
    expect(lignes()).toHaveLength(0)
    expect(screen.queryByText(/tous règnes/)).toBeNull()
    expect(screen.getAllByText('Espèces').length).toBeGreaterThanOrEqual(2)
  })

  // Story backlog-mobile-1 (D10, AC11) — la ligne étroite a QUITTÉ l'en-tête : elle qualifie des
  // chiffres qui n'y sont plus en petit. backlog-mobile-2 l'avait repliée derrière un (i) dans le
  // tiroir ; backlog-mobile-10 (D1, D2) la retire du tiroir : le gabarit étroit n'en a plus aucune.
  const ouvrirTiroir = () => fireEvent.click(screen.getByRole('button', { name: 'Menu de la page' }))

  it('AC2 — la seule ligne est celle du bureau, tiroir fermé comme ouvert', () => {
    monter(PROV)
    expect(lignes()).toHaveLength(1)
    ouvrirTiroir()
    expect(lignes()).toHaveLength(1)
    // Story backlog-bandeau-7 (D7-1) : le menu est rendu en portail sur `<body>`, hors du conteneur.
    const tiroir = document.getElementById('mobile-menu-panel') as HTMLElement
    expect(tiroir).not.toBeNull()
    expect(within(tiroir).queryAllByTestId('provenance-ligne')).toHaveLength(0)
    expect(within(tiroir).queryByRole('button', { name: 'À propos des données' })).toBeNull()
    // Plus rien sous l'en-tête du menu. Story backlog-bandeau-7 (D7-6) : le X a quitté la card
    // « Territoires » pour l'en-tête du dialogue, qui ne porte aucune ligne non plus.
    const x = screen.getByRole('button', { name: 'Fermer le menu' })
    expect(tiroir.contains(x)).toBe(true)
    expect(x.closest('.modern-card')).toBeNull()
  })

  it('AC6 — S1 : qualificatif sous « Espèces » ; tiroir ouvert : aucune ligne qualifiée', () => {
    monter(PROV)
    // S1 : nœud à part sous le libellé.
    expect(screen.getByText('tous règnes')).toBeTruthy()
    ouvrirTiroir()
    // Le tiroir ne porte plus la ligne qualifiée (backlog-mobile-10, D2).
    const avecQualif = lignes().filter((l) => l.textContent?.startsWith('Espèces comptées : tous règnes'))
    expect(avecQualif).toHaveLength(0)
    // Les libellés des compteurs ne changent pas.
    expect(screen.getAllByText('Espèces').length).toBeGreaterThanOrEqual(2)
  })
})
