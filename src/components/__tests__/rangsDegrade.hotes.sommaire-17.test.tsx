// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-17` (AC2, D17-2) : sur les trois hôtes réels, la case cochée du chipset et la
 * pilule enfoncée du sommaire d'une même statistique ont le MÊME fond. Le chipset calcule ses rangs
 * sur sa liste ; l'hôte calcule les siens sur la même liste et les pose par `RangsDegradeContext`.
 * Un hôte qui oublie son fournisseur fait retomber ses pilules au milieu du dégradé : ce test rougit.
 *
 * Mode « titres dans le sommaire », pilules allumées : l'encart « Statistiques » est dans la page et
 * les pilules dans le panneau flottant, les deux coexistent (D17-6).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, fireEvent, render, screen, waitFor, cleanup } from '@testing-library/react'
import type { CommuneData } from '@/utils/dataJoiner'
import { mockIntersectionObserver } from '@/test/mockIntersectionObserver'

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
vi.mock('@/components/FilterBar', () => ({ default: () => <div data-testid="filter-bar" /> }))
vi.mock('@/components/SpeciesTable', () => ({ default: () => <div data-testid="species-table" /> }))
vi.mock('@/components/ListePatrimoniale', () => ({ default: () => <div data-testid="liste-patrimoniale" /> }))
vi.mock('@/components/dashboards/KpiCards', () => ({ default: () => <div data-testid="kpi-cards" /> }))
vi.mock('@/components/ObsMap', () => ({ default: () => <div data-testid="obs-map" /> }))
vi.mock('@/components/dashboards/GroupBubble', () => ({ default: () => <div data-testid="group-bubble" /> }))
vi.mock('@/components/fiche-taxon/sections/EspeceKpiCards', () => ({
  default: () => <div data-testid="kpi-cards" />,
  TaxonKpiCards: () => <div data-testid="taxon-kpi" />,
}))
vi.mock('@/components/fiche-taxon/sections/EspeceMapClientLoader', () => ({ default: () => <div data-testid="map" /> }))
vi.mock('@/components/fiche-taxon/sections/EspeceCarteOccurrenceSection', () => ({ default: () => <div data-testid="carte-occ" /> }))
vi.mock('@/components/fiche-taxon/sections/TaxonAPropos', () => ({ default: () => <div data-testid="apropos" /> }))
vi.mock('@/components/fiche-taxon/sections/TaxonEspecesTable', () => ({ TaxonEspecesTable: () => <div data-testid="taxon-especes-table" /> }))
vi.mock('@/components/fiche-taxon/CapsuleSavoirBloc', () => ({ CapsuleSavoirBloc: () => <div data-testid="capsule" /> }))
vi.mock('@/components/especes/FicheEnQuelquesMotsDuo', () => ({
  default: () => <div data-testid="duo" />,
  KEY_REPARTITION_MONDE: 'fiche.repartitionMonde',
  KEY_GALERIE_PHOTOS: 'fiche.galeriePhotos',
}))
vi.mock('@/components/fiche-taxon/sections/FilArianeTaxonomique', () => ({ FilArianeTaxonomique: () => <div data-testid="fil-ariane" /> }))

import { useAppStore } from '@/store/useAppStore'
import TerritoirePageClient from '@/app/territoire/[type]/[code]/TerritoirePageClient'
import FicheEspeceExplorable, { type FicheEspeceExplorableProps } from '../fiche-taxon/FicheEspeceExplorable'
import FicheTaxonSupraExplorable, { type FicheTaxonSupraExplorableProps } from '../fiche-taxon/FicheTaxonSupraExplorable'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import { resolveStatutsConfig } from '@/lib/statutsConfig'
import { PreviewProvider } from '@/components/PreviewProvider'
import { PRESENTATION_PAR_DEFAUT, deriverDispositif, type LayoutMondePublic } from '@/lib/layoutMonde'
import { clesRendablesFiche, contexteFiche } from '@/lib/visu/sectionDisponibilite'
import { fondDuRang } from '@/lib/charts/degradeDesStatistiques'
import type { AffichageFiche } from '@/hooks/groupesAffiches'
import type { StatsKeys } from '@/lib/statsRegistry'
import type { TaxonRangSupra } from '@/lib/taxonRang'
import type { EspeceStatsPayload } from '@/types/fiche-espece'
import type { TaxonStatsPayload, TaxonEspecesPayload } from '@/types/fiche-taxon'
import type { TerritoiresBreakdownPayload } from '@/lib/fiches/territoiresQuery'
import { DISPOSITIF_PROPOSE } from '@/test/dispositifFixture'

const ETAT_INITIAL = useAppStore.getState()
let io: ReturnType<typeof mockIntersectionObserver> | null = null
beforeEach(() => {
  useAppStore.setState(ETAT_INITIAL, true)
  io = mockIntersectionObserver()
})
afterEach(() => {
  cleanup()
  io?.restaurer()
  io = null
})

/** Pour chaque case cochée : son fond, celui de la pilule enfoncée de la même clé. */
async function comparerCasesEtPilules() {
  await waitFor(() => expect(screen.getAllByTestId('chipset-case-active').length).toBeGreaterThan(1), { timeout: 5000 })
  fireEvent.click(screen.getByTestId('section-toc-trigger'))
  const pilules = new Map(screen.getAllByTestId('sommaire-pilule').map((p) => [p.getAttribute('data-stat-key'), p]))
  const enfoncees = [...pilules.values()].filter((p) => p.getAttribute('aria-pressed') === 'true')
  expect(enfoncees.length, 'anti-vide : des pilules enfoncées').toBeGreaterThan(1)
  const cases = new Map(screen.getAllByTestId('chipset-case-active').map((c) => [c.getAttribute('data-cle'), c]))
  const comparees: string[] = []
  for (const p of enfoncees) {
    const cle = p.getAttribute('data-stat-key')!
    const caseCochee = cases.get(cle)
    expect(caseCochee, `la pilule enfoncée ${cle} a sa case cochée`).toBeDefined()
    expect(p.style.background, cle).toBe(caseCochee!.style.background)
    comparees.push(cle)
  }
  // Anti-tautologie : au moins deux couleurs distinctes (sinon un fond constant passerait).
  expect(new Set(enfoncees.map((p) => p.style.background)).size).toBeGreaterThan(1)
  // Aucune pilule enfoncée n'est au milieu du dégradé par défaut de rang (carte absente).
  const total = cases.size
  if (total % 2 === 0) for (const p of enfoncees) expect(p.style.background).not.toBe(fondDuRang(undefined))
  return comparees
}

/** Le monde des tests : le layout proposé, titres dans le sommaire, pilules allumées. */
const PRESENTATION = (base: (typeof PRESENTATION_PAR_DEFAUT)['territoire']) => ({
  ...base,
  titres: 'sommaire' as const,
  sommaire: { ...base.sommaire, pilules: true },
})

describe('AC2, territoire : la case et la pilule d’une même statistique ont le même fond', () => {
  it('titres dans le sommaire, panneau ouvert', async () => {
    useAppStore.setState({
      communeData: new Map([['80021', { nom: 'Zone de test', observations: [] } as unknown as CommuneData]]),
      speciesData: new Map(),
    })
    const layout = {
      blocs: DISPOSITIF_PROPOSE.blocs,
      presentation: PRESENTATION(PRESENTATION_PAR_DEFAUT.territoire),
      origine: 'reglee',
    } as unknown as LayoutMondePublic<'territoire'>
    render(
      <PreviewProvider valeur="brouillon">
        <TerritoirePageClient
          type="com"
          code="80021"
          statutsConfig={resolveStatutsConfig(undefined)}
          regionRef={[]}
          statsConfig={[]}
          layoutTerritoire={layout}
          typesTerritoire={[]}
          featuresConfig={{} as never}
          filtersConfig={[]}
          basemapsConfig={undefined as never}
        />
      </PreviewProvider>,
    )
    act(() => useAppStore.getState().setStatsFromURL(['kpiCards', 'groupes', 'listesRouges', 'phenologie', 'accumulationCurve', 'topEspeces'] as StatsKeys[]))
    expect((await comparerCasesEtPilules()).length).toBeGreaterThan(1)
  })
})

const MATIERE: TerritoiresBreakdownPayload = {
  rows: [{ type_territoire: 'com', code_zone: '80021', nom_zone: 'Abbeville', an_obs: 2020, mois_obs: 6, nb_obs: 800 }],
}

function affichageFiche(contexte: 'espece' | 'taxon', rang: TaxonRangSupra | null): AffichageFiche {
  const monde = {
    blocs: DISPOSITIF_PROPOSE.blocs,
    presentation: PRESENTATION(PRESENTATION_PAR_DEFAUT.espece),
    origine: 'reglee',
  } as unknown as LayoutMondePublic<'espece'>
  const ctx = contexteFiche(contexte, rang)
  return { monde, dispositif: deriverDispositif(monde), contexte, rang, rendables: ctx ? clesRendablesFiche(ctx, {}, false) : new Set() }
}

describe('AC2, fiches : la case et la pilule d’une même statistique ont le même fond', () => {
  it('fiche espèce', async () => {
    const affichage = affichageFiche('espece', null)
    const props = {
      cdRef: '4564',
      cdRefNum: 4564,
      loading: false,
      stats: { kpi: { nb_obs: 1200, nb_communes: 12, an_min: 1998, an_max: 2025 }, pheno: [{ mois_obs: 6, nb_obs: 1200 }], annuel: [] } as unknown as EspeceStatsPayload,
      observations: [],
      identite: { nom_vern: 'Pinson des arbres' } as unknown as FicheEspeceExplorableProps['identite'],
      rangsFil: [],
      nomScientifique: 'Fringilla coelebs',
      territoires: MATIERE,
      statuts: [],
      visuConfig: {},
      ordreFiche: [],
    } as unknown as FicheEspeceExplorableProps
    render(
      <FicheStoreProvider ordreFiche={[]} context="espece">
        <FicheEspeceExplorable {...props} dispositif={affichage.dispositif} affichage={affichage} />
      </FicheStoreProvider>,
    )
    expect((await comparerCasesEtPilules()).length).toBeGreaterThan(1)
  })

  it('fiche taxon supra', async () => {
    const affichage = affichageFiche('taxon', 'famille')
    const stats: TaxonStatsPayload = {
      kpi: { nb_obs: 1200, nb_especes: 24, an_min: 1998, an_max: 2025, nb_zones: 87 },
      pheno: [{ mois_obs: 6, nb_obs: 1200 }],
      annuel: [],
      decouvertes: [],
      anMois: [],
      donneesVolumineuses: false,
    }
    const especes: TaxonEspecesPayload = {
      especes: [],
      statutsAgreges: { nbTotal: 24, nbLR: 4, parCategorie: { EN: 1, VU: 2, NT: 1, LC: 18 }, nbProtegees: 6, nbZnieff: 3 },
    }
    const props = {
      rang: 'famille',
      cdRef: '10000',
      cdRefNum: 10000,
      loading: false,
      stats,
      especes,
      rangsFil: [],
      libelleRang: 'Famille',
      lbNom: 'Paridae',
      filFromHref: '/taxon/famille/10000',
      territoires: MATIERE,
      ordreFiche: [],
    } as FicheTaxonSupraExplorableProps
    render(
      <FicheStoreProvider ordreFiche={[]} context="taxon">
        <FicheTaxonSupraExplorable {...props} dispositif={affichage.dispositif} affichage={affichage} />
      </FicheStoreProvider>,
    )
    expect((await comparerCasesEtPilules()).length).toBeGreaterThan(1)
  })
})
