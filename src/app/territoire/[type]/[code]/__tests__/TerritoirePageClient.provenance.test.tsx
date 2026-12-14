// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-instances-gbif-5a-bloc-provenance` — S3/S4 : **UNE ligne de provenance par page
 * territoire, jamais deux, jamais zéro**, dans les quatre états `kpi_placement` ×
 * `visibleStats.kpiCards` (D-5a-6, note S3/S4 ; AC2).
 *
 * ⚠️ Même limite que `TerritoirePageClient.kpiPlacement.test.tsx`, et elle est dite plutôt que
 * cachée : `ZoneDashboards` est chargé par `dynamic({ ssr: false })` et n'est PAS monté dans le
 * tick du `render`. Ce fichier compte donc les lignes rendues par le PARENT, et y ajoute celle du
 * site EN FLUX, dont l'existence est prouvée ailleurs :
 *   - `ZoneDashboards.kpiPlacement.test.tsx` prouve que `ZoneDashboards` rend
 *     `TerritoireKpiBandeau` SI ET SEULEMENT SI `!kpiEpingle && visibleStats.kpiCards` ;
 *   - `provenanceRendu`/le cas « bandeau » ci-dessous prouvent que `TerritoireKpiBandeau` porte
 *     exactement UNE ligne ;
 *   - `provenanceCablage.test.ts` (garde statique) verrouille les deux conditions dans le source.
 * ⇒ total = lignes du parent + (flux ET visible ? 1 : 0), et ce total doit valoir 1.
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
import { ProvenanceProvider } from '@/components/ProvenanceProvider'
import { resolveProvenance, type Provenance } from '@/lib/provenance'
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

function monter(opts: {
  kpiEpingle: boolean
  showHeaderKpis?: boolean
  kpiVisible?: boolean
  provenance?: Provenance | null
}) {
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
    <ProvenanceProvider valeur={opts.provenance ?? null}>
    <TerritoirePageClient
      type="com"
      code={CODE}
      // Requises depuis `backlog-lr-territoire-verdict-partage` ; la définition patrimoniale y est
      // lue au rendu (backlog-patrimoniale-definition-instance, AC7).
      statutsConfig={resolveStatutsConfig(undefined)}
      regionRef={[]}
      statsConfig={[]}
      layoutTerritoire={LAYOUT_SANS_LIGNE}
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
    />
    </ProvenanceProvider>,
  )
}

const bandeaux = () => screen.queryAllByTestId('territoire-kpi-bandeau')
const doublonEnTete = () => screen.queryByTestId('territoire-header-kpis')

beforeEach(() => {
  useAppStore.setState({ communeData: null, speciesData: null })
})

const PROV = resolveProvenance({ source: 'GBIF', qualificatif_especes: 'tous règnes' })
const lignes = () => screen.queryAllByTestId('provenance-ligne')

describe.each([
  { mode: 'entete', kpiEpingle: true, kpiVisible: true },
  { mode: 'entete', kpiEpingle: true, kpiVisible: false },
  { mode: 'flux', kpiEpingle: false, kpiVisible: true },
  { mode: 'flux', kpiEpingle: false, kpiVisible: false },
])('état $mode + bandeau visible=$kpiVisible', ({ kpiEpingle, kpiVisible }) => {
  it('exactement UNE ligne sur la page', () => {
    monter({ kpiEpingle, kpiVisible, showHeaderKpis: true, provenance: PROV })
    const siteEnFlux = !kpiEpingle && kpiVisible ? 1 : 0
    expect(lignes().length + siteEnFlux).toBe(1)
  })

  it('AC1 — aucune ligne sans provenance', () => {
    monter({ kpiEpingle, kpiVisible, showHeaderKpis: true, provenance: null })
    expect(lignes()).toHaveLength(0)
  })
})

describe('placement de la ligne', () => {
  it('bandeau épinglé : la ligne vit DANS le bandeau', () => {
    monter({ kpiEpingle: true, kpiVisible: true, provenance: PROV })
    expect(lignes()).toHaveLength(1)
    expect(lignes()[0].closest('[data-testid="territoire-kpi-bandeau"]')).not.toBeNull()
  })

  it('aucun bandeau : la ligne vit sous l’en-tête, hors de tout bandeau', () => {
    monter({ kpiEpingle: false, kpiVisible: false, provenance: PROV })
    expect(lignes()).toHaveLength(1)
    expect(lignes()[0].closest('[data-testid="territoire-kpi-bandeau"]')).toBeNull()
  })

  it('en-tête masqué par le tenant ET aucun bandeau : la ligne reste (une page de chiffres garde sa source)', () => {
    monter({ kpiEpingle: false, kpiVisible: false, showHeaderKpis: false, provenance: PROV })
    expect(lignes()).toHaveLength(1)
  })
})

describe('S3 — qualificatif sous « Espèces » dans l’en-tête (AC6)', () => {
  it('AC6 — rendu sous le libellé, qui ne change pas', () => {
    monter({ kpiEpingle: false, showHeaderKpis: true, provenance: PROV })
    const entete = screen.getByTestId('territoire-header-kpis')
    expect(entete.textContent).toContain('Espèces')
    expect(entete.textContent).toContain('tous règnes')
  })

  it('AC1 — sans provenance : aucun qualificatif', () => {
    monter({ kpiEpingle: false, showHeaderKpis: true, provenance: null })
    expect(screen.getByTestId('territoire-header-kpis').textContent).not.toContain('tous règnes')
  })
})
