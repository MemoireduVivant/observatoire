// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bandeau-5-contenant-bandeau` : la page territoire en disposition `lateral` (AC6,
 * AC8, AC10, AC16). Même harnais que `TerritoirePageClient.kpiPlacement.test.tsx` (sous-arbres
 * lourds substitués) : ce fichier prouve la décision DU PARENT, où chaque bloc est rendu. La
 * géométrie (320 px, une colonne, rien sous 1024 px) est prouvée par l'E2E du bandeau latéral.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { CommuneData } from '@/utils/dataJoiner'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}))

vi.mock('@/hooks/useTerritoireData', () => ({
  useTerritoireData: () => ({ loading: false, error: null, nomZone: 'Zone de test' }),
}))
vi.mock('@/hooks/usePresentationMode', () => ({
  usePresentationMode: () => ({
    isPresenting: false, currentIndex: 0, totalCharts: 0,
    enterPresentation: vi.fn(), exitPresentation: vi.fn(), goNext: vi.fn(), goPrev: vi.fn(),
  }),
}))

// Repères d'ORDRE (AC14) et substituts des sous-arbres lourds.
//
// ⚠️ **`ZoneDashboards` n'est PAS monté ici, et ce fichier ne prouve donc PAS à lui seul « une
// fois et une seule »** (rectification de la revue adverse 2026-09-03 : le commentaire d'origine
// affirmait un double qui n'a jamais existé — une assertion non exécutable, exactement la classe
// de mensonge confortable que la doctrine du projet traque). `ZoneDashboards` est chargé par
// `dynamic({ ssr: false })` et ne se résout pas dans le tick du `render` : ce que ces cas prouvent
// est la décision DU PARENT (insère / n'insère pas). L'exclusion du second site est prouvée par
// `ZoneDashboards.kpiPlacement.test.tsx`, et leur mutuelle exclusion par la garde statique
// `kpiPlacementCablageTerritoire.test.ts` — c'est ELLE qui rougit si `!kpiEpingle` disparaît du
// dashboard. Ne pas lire le vert d'ici comme un acquittement du comptage global.
vi.mock('@/components/FilterBar', () => ({ default: () => <div data-testid="filter-bar" /> }))
vi.mock('@/components/StatsToggle', () => ({ default: () => <div data-testid="stats-toggle" />, libelleCaseTerritoire: (key: string) => key }))
vi.mock('@/components/SpeciesTable', () => ({ default: () => <div /> }))
vi.mock('@/components/ListePatrimoniale', () => ({ default: () => <div /> }))
vi.mock('@/components/dashboards/KpiCards', () => ({ default: () => <div data-testid="kpi-cards" /> }))

import { useAppStore } from '@/store/useAppStore'
import TerritoirePageClient from '../TerritoirePageClient'
import { resolveStatutsConfig } from '@/lib/statutsConfig'
import { layoutTerritoireSansLigne } from '@/test/layoutMondeFixture'

const LAYOUT_SANS_LIGNE = layoutTerritoireSansLigne()

const CODE = '80021'

/** Une zone minimale mais RÉELLE : sans elle, le composant sort par `if (!currentZone)`. */
function communeData(): Map<string, CommuneData> {
  return new Map([[CODE, {
    nom: 'Zone de test',
    observations: [
      { 'Insee': CODE, 'Cd Ref': 1, 'Nb Obs': 3, 'An Obs': 2024, 'Mois Obs': 5 },
    ],
  } as unknown as CommuneData]])
}

function monter(opts: { kpiEpingle: boolean; showHeaderKpis?: boolean; kpiVisible?: boolean; layout?: typeof LAYOUT_SANS_LIGNE }) {
  useAppStore.setState({
    communeData: communeData(),
    speciesData: new Map(),
    visibleStats: {
      ...useAppStore.getState().visibleStats,
      kpiCards: opts.kpiVisible ?? true,
      listeEspeces: false,
      listePatrimoniale: false,
    },
  })
  return render(
    <TerritoirePageClient
      type="com"
      code={CODE}
      // Requises depuis `backlog-lr-territoire-verdict-partage` ; la définition patrimoniale y est
      // lue au rendu (backlog-patrimoniale-definition-instance, AC7).
      statutsConfig={resolveStatutsConfig(undefined)}
      regionRef={[]}
      statsConfig={[]}
      layoutTerritoire={opts.layout ?? LAYOUT_SANS_LIGNE}
      typesTerritoire={[]}
      // ⚠️ `show_header_kpis` est posé SEULEMENT quand le cas le demande : `undefined` n'est pas
      // une commodité de test, c'est l'état RÉEL d'une instance vierge (la clé n'existe pas), et
      // le rendu lit `!== false`. Le cas AC15 en dépend.
      featuresConfig={
        (opts.showHeaderKpis === undefined ? {} : { show_header_kpis: opts.showHeaderKpis }) as never
      }
      filtersConfig={[]}
      basemapsConfig={undefined as never}
      kpiEpingle={opts.kpiEpingle}
    />,
  )
}


const enLateral = (layout = LAYOUT_SANS_LIGNE) => ({ ...layout, presentation: { ...layout.presentation, disposition: 'lateral' as const } })
const AVEC_SECTIONS = {
  ...LAYOUT_SANS_LIGNE,
  blocs: [
    { type: 'section' as const, id: 'sec-vivant01', titre: 'Ce qui vit ici', blocs: [{ type: 'stat' as const, cle: 'groupes' }] },
    { type: 'section' as const, id: 'sec-temps001', titre: 'Au fil de l’année', blocs: [{ type: 'stat' as const, cle: 'phenologie' }] },
  ],
}

beforeEach(() => {
  useAppStore.setState({ communeData: null, speciesData: null })
  document.body.innerHTML = ''
})

describe('la page territoire en bandeau latéral (backlog-bandeau-5)', () => {
  it('la tête, en colonne, puis les chiffres épinglés, puis le résumé des filtres, dans le bandeau latéral', () => {
    const { container } = monter({ kpiEpingle: true, layout: enLateral() })
    const bandeau = container.querySelector('[data-bandeau-lateral]')!
    expect(bandeau).not.toBeNull()
    const tete = bandeau.querySelector('[data-tete-fiche]')!
    expect(tete.hasAttribute('data-tete-colonne')).toBe(true)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    const kpi = screen.getByTestId('territoire-kpi-bandeau')
    const filtres = screen.getByTestId('filter-bar')
    expect(bandeau.contains(kpi)).toBe(true)
    expect(bandeau.contains(filtres)).toBe(true)
    expect(tete.compareDocumentPosition(kpi) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(kpi.compareDocumentPosition(filtres) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // Une seule barre de filtres montée (celle du bandeau latéral, qui publie le compte), un seul bandeau.
    expect(screen.getAllByTestId('filter-bar')).toHaveLength(1)
    expect(screen.getAllByTestId('territoire-kpi-bandeau')).toHaveLength(1)
  })

  it('le sommaire est dans le bandeau latéral ; plus de bouton flottant', () => {
    const { container } = monter({ kpiEpingle: false, layout: enLateral(AVEC_SECTIONS) })
    const sommaire = screen.getByTestId('bandeau-lateral-sommaire')
    expect(container.querySelector('[data-bandeau-lateral]')!.contains(sommaire)).toBe(true)
    expect(screen.getAllByRole('navigation', { name: 'Sections de la page' })).toHaveLength(1)
    expect(document.querySelector('[data-testid="section-toc-trigger"]')).toBeNull()
    expect(document.querySelector('[data-sommaire-flottant]')).toBeNull()
  })

  it('classique : aucun attribut du bandeau latéral, la barre de filtres et le bouton à leur place (AC16)', () => {
    const { container } = monter({ kpiEpingle: false, layout: AVEC_SECTIONS })
    for (const sel of ['[data-mise-en-page-laterale]', '[data-bandeau-lateral]', '[data-une-colonne]', '[data-tete-colonne]']) {
      expect(container.querySelector(sel)).toBeNull()
    }
    expect(screen.getAllByTestId('filter-bar')).toHaveLength(1)
    expect(document.querySelector('[data-testid="section-toc-trigger"]')).not.toBeNull()
  })
})
