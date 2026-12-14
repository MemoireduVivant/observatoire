// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

/**
 * Onglet « Données » — story 14-12 (D3/D4).
 *
 * Ce fichier prouve les nouveautés 14-12 côté surface TERRITOIRE :
 *   - le `ScopeSegmented` (toggle « Vue filtrée / Territoire entier ») est RELOCALISÉ ici, entre le
 *     bandeau récap et la grille de formats (AC3) ;
 *   - le libellé du bandeau est RÉACTIF au périmètre — h3 ET suffixe (AC4).
 *
 * ⚠️ jsdom ne calcule AUCUN layout : la position « entre bandeau et grille » (AC3) se prouve par
 * l'ORDRE DU DOM, pas par géométrie. La réactivité du count (`speciesData.size`) est simulée en
 * passant la bonne taille par mode — dans l'app c'est `activeSpeciesData` (keyé `shareMode`) qui
 * la fournit ; ici on prouve la logique du TEXTE autour du nombre, seule chose que 14-12 change.
 */

vi.mock('@/utils/dataExport', () => ({
  exportToCSV: vi.fn(),
  exportToXLSX: vi.fn().mockResolvedValue(undefined),
  buildFilterSuffix: vi.fn(() => ''),
}))
vi.mock('@/lib/data/share', () => ({
  loadTerritoireGpkg: vi.fn(),
  describeGpkgError: vi.fn(async () => 'err'),
}))
vi.mock('@/lib/fiches/ficheRepartitionCsv', () => ({
  buildFicheRepartitionCsvBlob: vi.fn(() => new Blob(['csv'])),
}))

import DonneesTab from '../DonneesTab'
import { ShareProvider } from '@/components/share/ShareContext'
import type { ShareWorld, ShareMode } from '@/components/share/shareWorld'
import type { SpeciesData } from '@/utils/dataJoiner'

const SCOPE_LABELS = { filtered: 'Vue filtrée actuelle', full: 'Territoire entier' }

function makeSpecies(n: number): Map<string, SpeciesData> {
  const m = new Map<string, SpeciesData>()
  for (let i = 0; i < n; i++) m.set(String(i), {} as SpeciesData)
  return m
}

function makeTerritoireWorld(shareMode: ShareMode, hasActiveFilters: boolean, over: Partial<ShareWorld> = {}): ShareWorld {
  return {
    surface: 'territoire',
    identity: { nomZone: 'Amiens', typeLabel: 'Communes', typeLabelSingular: 'Commune' },
    shareMode,
    setShareMode: vi.fn(),
    scopeLabels: SCOPE_LABELS,
    contextLine: undefined,
    snapshot: () => ({ filters: {} as never, statsOrder: [], filterSummary: '', hasActiveFilters }),
    snapshotNow: () => ({ statsOrder: [], statsOrderAffiche: [], filters: {} as never }),
    serializeLink: vi.fn(() => 'https://observatoire.example/territoire/com/80021'),
    activeUrl: 'https://observatoire.example/territoire/com/80021',
    stats: {
      activeSpeciesData: null,
      ficheStats: { nbObs: 0, nbEspeces: 0, anneeRecente: 2024, groupeDominant: '', top5: [] },
      signaStats: { topGroupes: [], phenoMensuelle: [] },
      terrainStats: { topEspecesMois: [], phenoParMois: [], periodePic: '', moisCourant: 1, topGroupesMois: [] },
      periodeMin: 2020,
      periodeMax: 2024,
      fichePeriodeDebut: 2020,
      fichePeriodeFin: 2024,
      activeFicheFilterSummary: '',
    },
    tabsPolicy: { tabs: ['partager', 'donnees'], options: {} as never },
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

function renderTab(world: ShareWorld, speciesData: Map<string, SpeciesData> | null, enFeuille?: boolean) {
  return render(
    <ShareProvider world={world}>
      <DonneesTab
        enFeuille={enFeuille}
        speciesData={speciesData}
        nomZone="Amiens"
        typeZone="Communes"
        periodeDebut={2020}
        periodeFin={2024}
        type="com"
        code="80021"
        onDownloadZip={vi.fn()}
        zipLoading={false}
      />
    </ShareProvider>
  )
}

// ─────────────────────────────────────────────────────────────────────────────
// AC3 — le toggle est rendu ENTRE le bandeau et la grille
// ─────────────────────────────────────────────────────────────────────────────

describe('AC3 — ScopeSegmented relocalisé dans l’onglet Données (territoire)', () => {
  it('rend le segmented, positionné APRÈS le bandeau récap et AVANT la grille de formats', () => {
    renderTab(makeTerritoireWorld('filtered', true), makeSpecies(199))
    const h3 = screen.getByRole('heading', { level: 3 })
    const segmented = screen.getByRole('radiogroup')
    const csvBtn = screen.getByRole('button', { name: 'Télécharger CSV' })

    // Ordre DOM : bandeau (h3) → segmented → grille (1ère carte).
    expect(h3.compareDocumentPosition(segmented) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(segmented.compareDocumentPosition(csvBtn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('« Vue filtrée » est désactivée quand aucun filtre actif (§4ter — pas de faux choix)', () => {
    renderTab(makeTerritoireWorld('full', false), makeSpecies(850))
    expect(screen.getByRole('radio', { name: /vue filtrée actuelle/i })).toBeDisabled()
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// AC4 — libellé du bandeau réactif et honnête
// ─────────────────────────────────────────────────────────────────────────────

describe('AC4 — bandeau réactif au périmètre', () => {
  it('mode « Territoire entier » : « Export du territoire entier », count non filtré, SANS « filtres appliqués »', () => {
    renderTab(makeTerritoireWorld('full', true), makeSpecies(850))
    expect(screen.getByRole('heading', { level: 3 }).textContent).toBe('Export du territoire entier')
    expect(screen.getByText('850 taxons')).toBeTruthy()
    // Même avec des filtres actifs, en mode `full` on n'exporte PAS filtré ⇒ pas de suffixe menteur.
    expect(screen.queryByText(/filtres appliqués/i)).toBeNull()
  })

  it('mode « Vue filtrée » + filtres : « Export du périmètre actuel » + « , filtres appliqués »', () => {
    renderTab(makeTerritoireWorld('filtered', true), makeSpecies(199))
    expect(screen.getByRole('heading', { level: 3 }).textContent).toBe('Export du périmètre actuel')
    // Le count et le suffixe cohabitent dans le même <p>.
    const p = screen.getByText(/199 taxons/i)
    expect(p.textContent).toContain('199 taxons')
    expect(p.textContent).toContain(', filtres appliqués')
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// AC6 (garde) — la surface fiche n'a PAS ce toggle
// ─────────────────────────────────────────────────────────────────────────────

describe('AC6 — surface fiche : aucun toggle périmètre', () => {
  it('branche fiche (ficheRepartition présent) ⇒ pas de ScopeSegmented', () => {
    const ficheWorld = makeTerritoireWorld('full', false, {
      surface: 'fiche',
      ficheRepartition: {
        rows: [],
        filters: {} as never,
        identity: { cdRef: '60585', nomTaxon: 'Vulpes vulpes' },
      } as never,
    })
    renderTab(ficheWorld, null)
    // La carte fiche est rendue, mais pas de radiogroup périmètre.
    expect(screen.getByText(/Export de la répartition/i)).toBeTruthy()
    expect(screen.queryByRole('radiogroup')).toBeNull()
  })
})

describe('backlog-smartphone-3 (D4) — en feuille, l’onglet ne défile pas seul', () => {
  const ficheWorld = () => makeTerritoireWorld('full', false, {
    surface: 'fiche',
    ficheRepartition: { rows: [], filters: {} as never, identity: { cdRef: '60585', nomTaxon: 'Vulpes vulpes' } } as never,
  })

  it.each([
    ['territoire', () => makeTerritoireWorld('filtered', true), makeSpecies(3)],
    ['fiche', ficheWorld, null],
  ] as const)('%s : racine sans `overflow-y-auto` en feuille, avec au bureau', (_nom, monde, especes) => {
    const { container, unmount } = renderTab(monde(), especes, true)
    expect((container.firstElementChild as HTMLElement).className).not.toContain('overflow-y-auto')
    unmount()
    // Témoin : sans `enFeuille`, la racine défile comme avant (bureau, 14-9).
    const bureau = renderTab(monde(), especes)
    expect((bureau.container.firstElementChild as HTMLElement).className).toContain('overflow-y-auto')
  })
})
