// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — renderer de la FAMILLE ANALYTIQUE taxon supra, piloté par statsOrder
 * (prep-postEpic15-3 — AC5 / C5, ex-15-10b CS1). Miroir du test espèce : visus
 * (PAS de statut LR — `contexts:['espece']`), carte mailles, `TaxonKpiCards`.
 * Charts/carte MOCKÉS.
 */
import React from 'react'
import { afterEach, describe, it, expect, vi } from 'vitest'
import { act, render, screen, fireEvent, within } from '@testing-library/react'

// story 18-56 — le binding appelle `useRouter()` (navigation du clic barre topEspeces) ; hors
// contexte App Router next/navigation jette ⇒ stub minimal pour le rendu en test. `pushMock` est
// hoisté (spy STABLE entre rendus) pour asserter la NAVIGATION du clic barre (AC5).
const { pushMock } = vi.hoisted(() => ({ pushMock: vi.fn() }))
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: pushMock, replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}))

// Story `backlog-admin-31` (AC3) : depuis la story, la grille applique TOUTE la table
// `CONDITIONS_DONNEES`, gates de statuts et hiérarchique compris. Ce fichier teste la MÉCANIQUE de
// rendu des cartes (pilules, clics, grisage, drill) sur de petits cubes, dont plusieurs posent
// sunburst et treemap sur une famille : on y fige donc le périmètre historique de la grille
// (cardinalités groupe, famille, espèce, et le cube statuts du chord), en neutralisant les huit clés
// des gates de statuts et hiérarchique. Ces gates sont prouvés dans la grille par
// `src/lib/visu/__tests__/ficheTaxonGatedOutKeys.test.ts`, et à la source par
// `src/lib/fiches/__tests__/conditionsDonnees.test.ts`.
vi.mock('@/lib/fiches/conditionsDonnees', async (importOriginal) => {
  const reel = await importOriginal<typeof import('@/lib/fiches/conditionsDonnees')>()
  const horsPerimetreHistorique = new Set([
    'listesRouges',
    'statutsReglementaires',
    'fiche.repartitionLr',
    'waffleStatuts',
    'sankeyGroupesStatuts',
    'bumpStatutsLR',
    'sunburstTaxo',
    'treemapTaxo',
  ])
  return {
    ...reel,
    clesRetireesParLesDonnees: (cube: Parameters<typeof reel.clesRetireesParLesDonnees>[0]) =>
      new Set([...reel.clesRetireesParLesDonnees(cube)].filter((k) => !horsPerimetreHistorique.has(k))),
  }
})

// story 18-56 — TopEspecesBarPresentation MOCKÉE : expose `onSelect` via un bouton (clic barre
// simulé sans rendre Nivo) + `data-actions` pour vérifier la ligne d'action « voir la fiche ».
vi.mock('@/components/dashboards/presentation/TopEspecesBarPresentation', () => ({
  default: (props: { bars: unknown[]; onSelect?: (i: { cdRef: string }) => void; actions?: string[] }) => (
    <button
      data-testid="cap-topespeces"
      data-bars={JSON.stringify(props.bars)}
      data-actions={JSON.stringify(props.actions ?? null)}
      data-clickable={!!props.onSelect}
      onClick={() => props.onSelect?.({ cdRef: '60585' })}
    >top</button>
  ),
}))

vi.mock('../sections/EspeceKpiCards', () => ({
  TaxonKpiCards: ({ values, chip }: { values: { nb_obs: number; nb_especes: number; nb_zones: number }; chip?: React.ReactNode }) => (
    <div
      data-testid="cap-kpi"
      data-nb-obs={values.nb_obs}
      data-nb-especes={values.nb_especes}
      data-nb-zones={values.nb_zones}
    >
      {/* story 18-34 — le mock rend le `chip` (pilule grisée OU chip honnête) pour vérifier AC6. */}
      {chip}
    </div>
  ),
}))
vi.mock('../sections/EspeceMapClientLoader', () => ({
  default: (props: { maillesEndpoint?: string; ariaLabelOverride?: string }) => (
    <div data-testid="cap-map" data-endpoint={props.maillesEndpoint ?? ''} data-aria={props.ariaLabelOverride ?? ''} />
  ),
}))
// Présentations annuelles MOCKÉES (story 17-1) — exposent leurs `data` projetées pour
// asserter la re-dérivation (valeurs ≠ stats.annuel) sans rendre Nivo en jsdom.
vi.mock('@/components/dashboards/presentation/ObservationsAnnuellesBarPresentation', () => ({
  default: (props: { data: unknown }) => <div data-testid="cap-annuel" data-data={JSON.stringify(props.data)} />,
}))
vi.mock('@/components/dashboards/presentation/AccumulationCurvePresentation', () => ({
  default: (props: { data: unknown }) => <div data-testid="cap-accumulation" data-data={JSON.stringify(props.data)} />,
}))
vi.mock('@/components/dashboards/presentation/RichesseAnnuelleBarPresentation', () => ({
  default: (props: { data: unknown }) => <div data-testid="cap-richesse" data-data={JSON.stringify(props.data)} />,
}))
// story 18-58 — Découvertes MOCKÉE : expose `points` projetés + clickabilité + activeSelection.
vi.mock('@/components/dashboards/presentation/DecouvertesAnnuellesBarPresentation', () => ({
  default: (props: { points: unknown; onSelect?: unknown; activeSelection?: unknown; effortDisclaimer?: string }) => (
    <div
      data-testid="cap-decouvertes"
      data-points={JSON.stringify(props.points)}
      data-clickable={!!props.onSelect}
      data-active={props.activeSelection === undefined ? undefined : JSON.stringify(props.activeSelection)}
      data-disclaimer={props.effortDisclaimer ?? ''}
    />
  ),
  DECOUVERTES_SERIE_KEY: 'Nouvelles espèces',
}))
vi.mock('@/components/dashboards/presentation/EffortRichesseLinePresentation', () => ({
  default: (props: { series: unknown; onSelect?: unknown; activeSelection?: unknown }) => (
    <div
      data-testid="cap-effort-richesse"
      data-series={JSON.stringify(props.series)}
      data-clickable={!!props.onSelect}
      data-active={props.activeSelection === undefined ? undefined : JSON.stringify(props.activeSelection)}
    />
  ),
  EFFORT_RICHESSE_SERIE_IDS: { richesse: 'Espèces', effort: 'Observations' },
}))
// Présentations STATUTS MOCKÉES (story 17-3) — exposent leurs `data` projetées pour asserter
// la re-dérivation (≠ cube) sans rendre Nivo en jsdom.
// story 18-31 — `data-active` expose `activeSelection` (sérialisée) pour asserter la propagation
// du surlignage (grisage des catégories hors-sélection). `undefined` ⇒ attribut absent (ROUGE
// avant le fix : aucun `activeSelection` câblé sur les cases statuts du binding taxon).
vi.mock('@/components/dashboards/presentation/RedListBarPresentation', () => ({
  default: (props: { data: unknown; onSelect?: unknown; activeSelection?: unknown }) => <div data-testid="cap-redlist" data-data={JSON.stringify(props.data)} data-clickable={!!props.onSelect} data-active={props.activeSelection === undefined ? undefined : JSON.stringify(props.activeSelection)} />,
}))
vi.mock('@/components/dashboards/presentation/StatusTreemapPresentation', () => ({
  default: (props: { data: unknown; onSelect?: unknown; activeSelection?: unknown }) => <div data-testid="cap-treemap" data-data={JSON.stringify(props.data)} data-clickable={!!props.onSelect} data-active={props.activeSelection === undefined ? undefined : JSON.stringify(props.activeSelection)} />,
}))
// Waffle MOCKÉE (story 18-11) — expose `data` (re-dérivée via statutsFinal) + clickabilité.
vi.mock('@/components/dashboards/presentation/WaffleStatutsConservationPresentation', () => ({
  default: (props: { data: unknown; onSelect?: unknown; activeSelection?: unknown }) => <div data-testid="cap-waffle" data-data={JSON.stringify(props.data)} data-clickable={!!props.onSelect} data-active={props.activeSelection === undefined ? undefined : JSON.stringify(props.activeSelection)} />,
}))
// prep-postepic17-9 — heatmap saisonnalité MOCKÉE : capture `selectedMois` pour asserter que
// la fiche passe bien le filtre mensuel à la présentation (grisé des autres mois, parité territoire).
// story 18-16 — expose aussi `data-clickable` (présence onSelect) pour l'audit affordance tooLarge.
// story S2 — `onClick` invoque `onSelect({dim:'group2',value:'Oiseaux'})` pour asserter descente vs no-op terminal.
vi.mock('@/components/dashboards/presentation/HeatmapMoisGroupePresentation', () => ({
  default: (props: { selectedMois?: unknown; onSelect?: (s: unknown) => void }) => (
    <div data-testid="cap-heatmap" data-selected-mois={JSON.stringify(props.selectedMois ?? null)} data-clickable={!!props.onSelect} onClick={() => props.onSelect?.({ dim: 'group2', value: 'Oiseaux' })} />
  ),
}))
// story 18-16 — cubes lourds MOCKÉS : exposent `data-clickable` (présence du handler de clic) pour
// asserter qu'en tooLarge le handler est ABSENT (affordance off) sans rendre Nivo en jsdom.
// story S7 — `data-active-groupe`/`data-active-lr` exposent le grisage P6 DOUBLE (alimenté par le
// binding au titre du chord). `onClick` invoque le geste GROUPE `{dim:'groupe',value:'Oiseaux'}` (dim
// CODÉE EN DUR du vrai `SankeyPresentation`, routée vers l'axe `groupe` fiche par le traducteur S7).
vi.mock('@/components/dashboards/presentation/SankeyPresentation', () => ({
  default: (props: { onSelect?: (s: unknown) => void; activeGroupe?: unknown; activeLR?: unknown }) => (
    <button
      data-testid="cap-sankey"
      data-clickable={!!props.onSelect}
      data-active-groupe={props.activeGroupe == null ? undefined : JSON.stringify(props.activeGroupe)}
      data-active-lr={props.activeLR == null ? undefined : JSON.stringify(props.activeLR)}
      onClick={() => props.onSelect?.({ dim: 'groupe', value: 'Oiseaux' })}
    >sankey</button>
  ),
}))
// story 18-31 (suite) — `data-active-lr` expose `activeLR` (surlignage du bump). ⚠️ Le bump nomme
// sa prop `activeLR` (≠ `activeSelection`) et grise par CODE (seriesId='LC'), PAS par libellé →
// divergence assumée vs RedListBar/Waffle. `undefined` ⇒ attribut absent (ROUGE avant le fix).
vi.mock('@/components/dashboards/presentation/BumpStatutsLRPresentation', () => ({
  default: (props: { onSelect?: unknown; activeLR?: unknown }) => <div data-testid="cap-bump" data-clickable={!!props.onSelect} data-active-lr={props.activeLR == null ? undefined : JSON.stringify(props.activeLR)} />,
}))
// story 18-36 — `data-data` expose la hiérarchie projetée (sunburst/treemap) pour asserter la
// RE-DÉRIVATION de la composition (≠ cube `/structure` statique) sans rendre Nivo en jsdom.
// story S2 — `onClick` invoque `onSelect({dim:'famille',value:'Helicidae'})` (descente taxo) / no-op terminal.
vi.mock('@/components/dashboards/presentation/SunburstTaxonomiquePresentation', () => ({
  default: (props: { onSelect?: (s: unknown) => void; data?: unknown }) => <div data-testid="cap-sunburst" data-clickable={!!props.onSelect} data-data={JSON.stringify(props.data ?? null)} onClick={() => props.onSelect?.({ dim: 'famille', value: 'Helicidae' })} />,
}))
// story S2 — `onClick` invoque `onNodeSelect({level:'famille',id:'Helicidae'})` (geste structurel) / no-op terminal.
vi.mock('@/components/dashboards/presentation/TreemapTaxonomiquePresentation', () => ({
  default: (props: { onNodeSelect?: (s: unknown) => void; data?: unknown }) => <div data-testid="cap-treemap-taxo" data-clickable={!!props.onNodeSelect} data-data={JSON.stringify(props.data ?? null)} onClick={() => props.onNodeSelect?.({ level: 'famille', id: 'Helicidae' })} />,
}))
// story S2 — présentations « par groupe » MOCKÉES (non mockées avant : jamais rendues en test). Chaque
// `onClick` invoque le handler de descente groupe `{dim:'group2',value:'Oiseaux'}` ; l'évolution expose
// DEUX boutons (groupe vs année) pour vérifier l'orthogonalité de l'axe année (AC6).
vi.mock('@/components/dashboards/presentation/GroupBubblePresentation', () => ({
  // story S3 — `data-bubbles` (dataset zoomé/terminal) + `data-active` (nœud non-grisé) exposés pour AC9.
  default: (props: { onSelect?: (s: unknown) => void; bubbles?: unknown; activeGroupe?: unknown }) => (
    <button data-testid="cap-groupes" data-clickable={!!props.onSelect} data-bubbles={JSON.stringify(props.bubbles ?? null)} data-active={JSON.stringify(props.activeGroupe ?? null)} onClick={() => props.onSelect?.({ dim: 'group2', value: 'Oiseaux' })}>groupes</button>
  ),
}))
vi.mock('@/components/dashboards/presentation/PieGroupesPresentation', () => ({
  default: (props: { onSelect?: (s: unknown) => void }) => (
    <button data-testid="cap-pie-groupes" data-clickable={!!props.onSelect} onClick={() => props.onSelect?.({ dim: 'group2', value: 'Oiseaux' })}>pie</button>
  ),
}))
vi.mock('@/components/dashboards/presentation/SwarmplotEspecesPresentation', () => ({
  // story S3 — `data-data` (points zoomés/terminal) + `data-active` (espèce non-grisée) exposés pour AC9.
  default: (props: { onSelect?: (s: unknown) => void; data?: unknown; activeGroupe?: unknown }) => (
    <button data-testid="cap-swarm" data-clickable={!!props.onSelect} data-data={JSON.stringify(props.data ?? null)} data-active={JSON.stringify(props.activeGroupe ?? null)} onClick={() => props.onSelect?.({ dim: 'group2', value: 'Oiseaux' })}>swarm</button>
  ),
}))
vi.mock('@/components/dashboards/presentation/GroupsEvolutionStreamPresentation', () => ({
  default: (props: { onSelectGroupe?: (s: unknown) => void; onSelectYear?: (s: unknown) => void }) => (
    <div data-testid="cap-evolution-groupes" data-clickable-groupe={!!props.onSelectGroupe} data-clickable-year={!!props.onSelectYear}>
      <button data-testid="cap-evolution-groupe-btn" onClick={() => props.onSelectGroupe?.({ dim: 'group2', value: 'Oiseaux' })}>grp</button>
      <button data-testid="cap-evolution-year-btn" onClick={() => props.onSelectYear?.({ dim: 'annee', value: 2020 })}>yr</button>
    </div>
  ),
}))
// story 18-54 — funnel fraîcheur MOCKÉ : expose `data-data` (4 cohortes projetées) + `data-metric`
// (métrique-adaptative especes/observations) + `data-clickable` (display-only ⇒ toujours false) pour
// asserter la re-dérivation espèces vs le repli verbatim observations sans rendre Nivo en jsdom.
vi.mock('@/components/dashboards/presentation/FunnelFraicheurPresentation', () => ({
  default: (props: { data?: unknown; metricType?: string; onSelect?: unknown }) => <div data-testid="cap-funnel" data-data={JSON.stringify(props.data ?? null)} data-metric={props.metricType ?? ''} data-clickable={!!props.onSelect} />,
}))
vi.mock('@/components/dashboards/presentation/RadarComparaisonPresentation', () => ({
  default: () => <div data-testid="cap-radar" />,
}))

import FicheTaxonCrossFilterBinding from '../FicheTaxonCrossFilterBinding'
import { FicheStoreProvider, useFicheStore } from '@/store/FicheStoreProvider'
import { EMPTY_FICHE_FILTERS } from '@/lib/fiches/filterEngine'
import { NON_FILTRE_ARIA } from '@/lib/fiches/ficheDegradeMessages'
import type { TerritoireBreakdownRow } from '@/lib/fiches/territoiresQuery'
import type { ObservationFiltrableRow, StatutEspece } from '@/lib/fiches/observationsFiltrablesQuery'
import type { TaxonStatsPayload, TaxonStatutsCubePayload, TaxonStructureCubePayload } from '@/types/fiche-taxon'
import type { FicheFilterState } from '@/lib/fiches/types'
import { affichageFicheDeTest } from '@/test/dispositifFixture'

const ROWS: TerritoireBreakdownRow[] = [
  { type_territoire: 'com', code_zone: '80021', nom_zone: 'Antrain', an_obs: 2020, mois_obs: 6, nb_obs: 8 },
  { type_territoire: 'com', code_zone: '80021', nom_zone: 'Antrain', an_obs: 2021, mois_obs: 3, nb_obs: 4 },
  { type_territoire: 'com', code_zone: '80022', nom_zone: 'Amiens', an_obs: 2020, mois_obs: 6, nb_obs: 30 },
]

const STATS: TaxonStatsPayload = {
  kpi: { nb_obs: 100, nb_especes: 12, an_min: 2010, an_max: 2025, nb_zones: 2 },
  pheno: [{ mois_obs: 5, nb_obs: 100 }],
  annuel: [],
  decouvertes: [],
  anMois: [],
  donneesVolumineuses: false,
}

const LEGACY_ORDER = ['fiche.kpi', 'fiche.map']
const LEGACY_VISIBLE = Object.fromEntries(LEGACY_ORDER.map((k) => [k, true]))

function renderBinding(filterable = true) {
  return render(
    <FicheStoreProvider ordreFiche={[]} context="taxon" rows={ROWS} statsOrder={LEGACY_ORDER} visibleStats={LEGACY_VISIBLE}>
      <FicheTaxonCrossFilterBinding affichage={affichageFicheDeTest('taxon')}
        donneesVolumineuses={false}
        stats={STATS}
        filterable={filterable}
        rang="famille"
        cdRefNum={10000}
        lbNom="Paridae"
        maillesEndpoint="/api/taxons/famille/10000/mailles"
        mapAriaLabel="Carte de densité de famille Paridae"
      />
    </FicheStoreProvider>,
  )
}

// ─── story backlog-pilule-etat-unique — surface CARTE (`fiche.map`) ──────────────────────────
// ⚠️ Couverture UNITAIRE délibérée d'une surface historiquement prouvée en E2E
// (`carte-mailles-reactive-lr-18-37.spec.ts`) : la carte reflète la plupart des filtres par
// re-fetch serveur, SEULE l'intersection LR/statut passe par le grain-ligne. Son « ne reflète pas »
// est donc CONDITIONNÉ — sans axe LR/réglementaire actif, la carte dit vrai et ne doit rien
// signaler, même en dégradé volume. C'est la seule surface dont la condition n'est pas le simple
// « grain absent », donc la plus facile à sur-signaler par mégarde.
describe('FicheTaxonCrossFilterBinding — pilule d\'état de la carte de répartition', () => {
  function renderCarte(over: {
    donneesVolumineuses?: boolean
    filters?: Partial<FicheFilterState>
  }) {
    return render(
      <FicheStoreProvider ordreFiche={[]}
        context="taxon"
        rows={ROWS}
        statsOrder={LEGACY_ORDER}
        visibleStats={LEGACY_VISIBLE}
        filters={over.filters ? { ...EMPTY_FICHE_FILTERS, ...over.filters } : undefined}
      >
        <FicheTaxonCrossFilterBinding affichage={affichageFicheDeTest('taxon')}
          donneesVolumineuses={over.donneesVolumineuses ?? false}
          stats={STATS}
          filterable={false}
          rang="famille"
          cdRefNum={10000}
          lbNom="Paridae"
          maillesEndpoint="/api/taxons/famille/10000/mailles"
          mapAriaLabel="Carte"
        />
      </FicheStoreProvider>,
    )
  }

  it('dégradé volume + filtre LR ⇒ UNE pilule « Non filtré » sur la carte', () => {
    renderCarte({ donneesVolumineuses: true, filters: { listeRouge: 'VU' } })
    expect(document.querySelectorAll('[data-testid="non-filtre-fiche.map"]')).toHaveLength(1)
  })

  it('dégradé volume + filtre NON discriminant (mois) ⇒ AUCUNE pilule (la carte dit vrai)', () => {
    // Le mois descend au re-fetch serveur : la carte le REFLÈTE. Sur-signaler ici apprendrait à
    // l'utilisateur à ignorer la pilule — le coût exact que la story supprime ailleurs.
    renderCarte({ donneesVolumineuses: true, filters: { temporal: 6 } })
    expect(screen.queryByTestId('non-filtre-fiche.map')).toBeNull()
  })

  it('dégradé volume SANS filtre ⇒ AUCUNE pilule (AC1)', () => {
    renderCarte({ donneesVolumineuses: true })
    expect(screen.queryByTestId('non-filtre-fiche.map')).toBeNull()
  })

  it('taxon SERVI + filtre LR ⇒ AUCUNE pilule (intersection cd_ref opérante)', () => {
    renderCarte({ donneesVolumineuses: false, filters: { listeRouge: 'VU' } })
    expect(screen.queryByTestId('non-filtre-fiche.map')).toBeNull()
  })
})

describe('FicheTaxonCrossFilterBinding — rendu analytique statsOrder-driven (AC5)', () => {
  it('rend kpi + carte mailles, PAS de statut LR', () => {
    renderBinding()
    expect(screen.getByTestId('cap-kpi')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Section Carte de répartition' })).toBeInTheDocument()
    expect(screen.getByTestId('cap-map')).toHaveAttribute('data-endpoint', '/api/taxons/famille/10000/mailles')
    // pas de bloc statut LR (espèce-only)
    expect(screen.queryByTestId('cap-statuts')).not.toBeInTheDocument()
  })

  it('n\'importe JAMAIS le singleton territoire ni setFilter', async () => {
    const fs = await import('fs')
    const path = await import('path')
    const url = await import('url')
    const here = path.dirname(url.fileURLToPath(import.meta.url))
    const src = fs.readFileSync(path.join(here, '..', 'FicheTaxonCrossFilterBinding.tsx'), 'utf8')
    const importLines = src.split('\n').filter((l) => /^import\b/.test(l)).join('\n')
    expect(importLines).not.toMatch(/useAppStore|store\/slices/)
    const codeOnly = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
    expect(codeOnly).not.toMatch(/\bsetFilter\b/)
  })
})

// story 18-56 (AC5) — clic barre topEspeces = NAVIGATION vers /espece/[cd_ref], PAS un cross-filtre.
describe('FicheTaxonCrossFilterBinding — topEspeces : clic = NAVIGATION (story 18-56, AC5)', () => {
  const CUBE_STRUCTURE: TaxonStructureCubePayload = {
    especes: [
      { cd_ref: '60585', nom_valide: 'Vulpes vulpes', nom_vern: 'Renard', group2_inpn: 'Mammifères', famille: 'Canidae', ordre: null, classe: null, phylum: null, regne: null, annees: [{ an_obs: 2020, nb_obs: 10 }] },
      { cd_ref: '60630', nom_valide: 'Mustela nivalis', nom_vern: null, group2_inpn: 'Mammifères', famille: 'Mustelidae', ordre: null, classe: null, phylum: null, regne: null, annees: [{ an_obs: 2020, nb_obs: 5 }] },
    ],
    saisonnaliteGroupe: [],
  }

  function renderTopEspeces() {
    return render(
      <FicheStoreProvider ordreFiche={[]} context="taxon" rows={ROWS} statsOrder={['topEspeces']} visibleStats={{ topEspeces: true }}>
        <FicheTaxonCrossFilterBinding affichage={affichageFicheDeTest('taxon')}
          donneesVolumineuses={false}
          stats={STATS}
          filterable
          rang="ordre"
          cdRefNum={10000}
          lbNom="Carnivora"
          maillesEndpoint="/api/taxons/ordre/10000/mailles"
          mapAriaLabel="Carte de densité"
          cubeStructure={CUBE_STRUCTURE}
          fromHref="/territoire/com/80021"
        />
      </FicheStoreProvider>,
    )
  }

  it('clic barre → router.push(/espece/[cd_ref]?from=…), action « voir la fiche », ≥ 2 espèces ⇒ rendu', () => {
    pushMock.mockClear()
    renderTopEspeces()
    const card = screen.getByTestId('cap-topespeces')
    expect(card).toBeInTheDocument()
    // Ligne d'action « voir la fiche » (≠ « filtrer »), onSelect câblé (navigation = always-on).
    expect(card).toHaveAttribute('data-actions', JSON.stringify(['Cliquez pour voir la fiche de l\'espèce']))
    expect(card).toHaveAttribute('data-clickable', 'true')
    // Clic barre → NAVIGATION (router.push), PAS un cross-filtre.
    card.click()
    expect(pushMock).toHaveBeenCalledTimes(1)
    expect(pushMock).toHaveBeenCalledWith('/espece/60585?from=' + encodeURIComponent('/territoire/com/80021'))
  })

  it('taxon mono-spécifique (1 cd_ref) ⇒ topEspeces masqué (gate cardinalité runtime)', () => {
    render(
      <FicheStoreProvider ordreFiche={[]} context="taxon" rows={ROWS} statsOrder={['topEspeces']} visibleStats={{ topEspeces: true }}>
        <FicheTaxonCrossFilterBinding affichage={affichageFicheDeTest('taxon')}
          donneesVolumineuses={false}
          stats={STATS}
          filterable
          rang="famille"
          cdRefNum={10000}
          lbNom="Monotypidae"
          maillesEndpoint="/api/taxons/famille/10000/mailles"
          mapAriaLabel="Carte de densité"
          cubeStructure={{ especes: [CUBE_STRUCTURE.especes[0]], saisonnaliteGroupe: [] }}
          fromHref="/territoire/com/80021"
        />
      </FicheStoreProvider>,
    )
    expect(screen.queryByTestId('cap-topespeces')).not.toBeInTheDocument()
  })
})

// ─── Story 16-7 : rendu des stats promues taxon-only ──────────────────────────
// (la « mention sobre » de 16-7 a été supprimée par `backlog-statuts-c3` : sous le seuil de
//  masse, absence pure. Le seul test qui la concerne encore prouve son ABSENCE, plus bas.)
describe('FicheTaxonCrossFilterBinding — stats promues (story 16-7)', () => {
  const cube: TaxonStatutsCubePayload = {
    especes: [
      { cd_ref: '1', group2_inpn: 'Oiseaux', lrCode: 'VU', protege: true, znieff: false, annees: [] },
      { cd_ref: '2', group2_inpn: 'Oiseaux', lrCode: 'EN', protege: false, znieff: true, annees: [] },
    ],
  }

  const structure: TaxonStructureCubePayload = {
    especes: [{ cd_ref: '1', group2_inpn: 'Oiseaux', lrCode: 'VU', protege: true, znieff: false, annees: [] }],
    // ≥2 groupes `group2_inpn` ⇒ `heatmapGroupe` passe le gate de cardinalité (18-7) et reste rendue
    // sous le gate de RENDU 18-17 (ces tests vérifient le badge lecture-seule / l'interactivité, pas la dégénérescence).
    saisonnaliteGroupe: [
      { mois_obs: 5, group2_inpn: 'Oiseaux', nb_obs: 20 },
      { mois_obs: 5, group2_inpn: 'Mammifères', nb_obs: 8 },
    ],
  }

  function renderPromoted(
    statsOrder: string[],
    over: {
      cubeStatuts?: TaxonStatutsCubePayload | null
      cubeStructure?: TaxonStructureCubePayload | null
      filterable?: boolean
      readOnlyReason?: 'tooLarge' | null
      /** story backlog-pilule-etat-unique — filtre UTILISATEUR posé (moitié de la règle de pilule). */
      filters?: Partial<FicheFilterState>
    } = {},
  ) {
    const visible = Object.fromEntries(statsOrder.map((k) => [k, true]))
    return render(
      <FicheStoreProvider ordreFiche={[]}
        context="taxon"
        rows={ROWS}
        statsOrder={statsOrder}
        visibleStats={visible}
        filters={over.filters ? { ...EMPTY_FICHE_FILTERS, ...over.filters } : undefined}
      >
        <FicheTaxonCrossFilterBinding affichage={affichageFicheDeTest('taxon')}
          donneesVolumineuses={false}
          stats={STATS}
          filterable={over.filterable ?? false}
          readOnlyReason={over.readOnlyReason ?? null}
          rang="famille"
          cdRefNum={10000}
          lbNom="Paridae"
          maillesEndpoint="/api/taxons/famille/10000/mailles"
          mapAriaLabel="Carte"
          cubeStatuts={over.cubeStatuts ?? cube}
          cubeStructure={over.cubeStructure ?? structure}
        />
      </FicheStoreProvider>,
    )
  }

  it('rend une stat promue statuts (waffle) dans une carte titrée quand le cube a des espèces', () => {
    renderPromoted(['fiche.kpi', 'waffleStatuts'])
    // titre de section de la stat promue (FichePromotedChartCard + ficheVisuLabel)
    expect(screen.getByText('Espèces à statut')).toBeInTheDocument()
  })

  // ⚠️ Le test « rend la mention sobre full-width pour la clé synthétique » est SUPPRIMÉ avec la
  // mention (story `backlog-statuts-c3`).
  //
  // ⚠️ Ce test dit EXACTEMENT ce qu'il prouve, et pas plus — le nom qu'il portait d'abord
  // (« ne rend RIEN ») était faux, relevé en revue adverse : forcé jusqu'ici, l'ancienne clé
  // tombe sur `default: return null`, mais la grille l'a DÉJÀ enveloppée dans un `<div>`
  // porteur de son `colSpan` (`FicheCrossFilterBindingBase.tsx`) — il reste donc une case
  // vide pleine largeur, que deux `queryByText` ne peuvent pas voir. Ce qui empêche vraiment
  // ce cas, c'est le filtre EN AMONT (`buildFicheRestoreOptions`), verrouillé par
  // `ficheShareState.test.ts` : la clé héritée n'atteint jamais la grille.
  it('une clé de mention héritée ne rend plus de libellé statuts (backlog-statuts-c3)', () => {
    renderPromoted(['fiche.kpi', '__ficheStatutsMention'])
    // `/menacée/i` couvre déjà « menacées » (sous-chaîne) — une seule assertion, pas deux qui
    // font croire à un double mordant.
    //
    // ⚠️ `queryAllByText`, pas `queryByText` : le singulier JETTE `Found multiple elements`
    // dès que deux nœuds montés portent le mot. On obtiendrait alors une erreur
    // d'infrastructure au lieu d'un échec lisible, sur un fichier dont ce n'est pas le sujet.
    expect(screen.queryAllByText(/menacée/i)).toEqual([])
  })

  // story 18-11 (AC2/AC5) — listesRouges / réglementaire DÉSORMAIS CLIQUABLES (drill statut) :
  // la pastille « Lecture seule » (readOnlyHint) est RETIRÉE ; quand filterable, `onSelect` est
  // passé (affordance de filtre). Le badge `unfilteredHint` (dégradé) reste piloté par redrivable.
  it('listesRouges : plus de pastille « Lecture seule » ; cliquable quand filterable', () => {
    renderPromoted(['fiche.kpi', 'listesRouges'], { filterable: true })
    expect(screen.queryByLabelText('Lecture seule')).not.toBeInTheDocument()
    expect(screen.getByTestId('cap-redlist')).toHaveAttribute('data-clickable', 'true')
  })

  it('statutsReglementaires : plus de pastille « Lecture seule » ; cliquable quand filterable', () => {
    renderPromoted(['fiche.kpi', 'statutsReglementaires'], { filterable: true })
    expect(screen.queryByLabelText('Lecture seule')).not.toBeInTheDocument()
    expect(screen.getByTestId('cap-treemap')).toHaveAttribute('data-clickable', 'true')
  })

  it('waffle : re-dérive via statutsFinal + cliquable quand filterable (story 18-11, C1)', () => {
    renderPromoted(['fiche.kpi', 'waffleStatuts'], { filterable: true })
    expect(screen.getByTestId('cap-waffle')).toHaveAttribute('data-clickable', 'true')
  })

  // ─── Story 18-16 : badge « Lecture seule » par cube sur taxon tooLarge ──────────
  // Les cubes drillables encore gouvernés par `readOnlyReason='tooLarge'` + le testid de leur
  // présentation mockée. story 18-35 — `waffleStatuts` est SORTI de ce jeu : son honnêteté en
  // dégradé est désormais pilotée par `grainSkipped` (seuil 60 k, parité listesRouges/treemap), PAS
  // par `readOnlyReason='tooLarge'` (seuil 100 k, incohérent). Couvert par le bloc « grisage 18-35 »
  // ci-dessous. sankey/bump/heatmap/sunburst/treemapTaxo gardent `readOnlyReason` (hors périmètre).
  const CUBES: { key: string; testid: string }[] = [
    { key: 'sankeyGroupesStatuts', testid: 'cap-sankey' },
    { key: 'bumpStatutsLR', testid: 'cap-bump' },
    { key: 'heatmapGroupe', testid: 'cap-heatmap' },
    { key: 'sunburstTaxo', testid: 'cap-sunburst' },
    { key: 'treemapTaxo', testid: 'cap-treemap-taxo' },
  ]

  // ⚠️ story backlog-pilule-etat-unique (AC1) — RENVERSEMENT ASSUMÉ de 18-16/18-42 : en lecture
  // seule stricte SANS opt-in, la barre de filtres n'est PAS rendue et aucun filtre ne vient de
  // l'URL sur les fiches ⇒ l'utilisateur ne peut poser AUCUN filtre. Une pilule y prévenait d'un
  // problème qui ne peut pas se produire, sous un bandeau global qui explique déjà le mode dégradé.
  // Ce qui reste vrai de 18-16, et qui est testé ici, c'est la COUPURE de l'affordance de clic.
  it.each(CUBES)(
    'tooLarge sans filtre posable ⇒ $key ne rend AUCUNE pilule ET n\'a pas de handler de clic (AC1)',
    ({ key, testid }) => {
      renderPromoted(['fiche.kpi', key], { filterable: false, readOnlyReason: 'tooLarge' })
      expect(document.querySelector('[data-testid^="non-filtre-"]')).toBeNull()
      // affordance de clic OFF : la présentation ne reçoit AUCUN handler (déjà undefined, AC1).
      expect(screen.getByTestId(testid)).toHaveAttribute('data-clickable', 'false')
    },
  )

  it.each(CUBES)(
    'tooLarge AVEC filtre utilisateur ⇒ $key rend EXACTEMENT UNE pilule « Non filtré » (AC2)',
    ({ key, testid }) => {
      renderPromoted(['fiche.kpi', key], {
        filterable: false,
        readOnlyReason: 'tooLarge',
        filters: { listeRouge: 'VU' },
      })
      expect(document.querySelectorAll(`[data-testid="non-filtre-${key}"]`)).toHaveLength(1)
      expect(screen.getByTestId(testid)).toHaveAttribute('data-clickable', 'false')
    },
  )

  it.each(CUBES)(
    'non-tooLarge ⇒ $key NE rend PAS de badge et reste cliquable (AC2, zéro régression 18-10/18-11)',
    ({ key, testid }) => {
      renderPromoted(['fiche.kpi', key], { filterable: true, readOnlyReason: null })
      expect(document.querySelector('[data-testid^="non-filtre-"]')).toBeNull()
      expect(screen.getByTestId(testid)).toHaveAttribute('data-clickable', 'true')
    },
  )

  it('AC1 — les 5 cubes + le KPI en lecture seule stricte ⇒ ZÉRO pilule, 0 handler de clic', () => {
    // Renversement de 18-42 (« badge sur toutes les cartes ») : le bandeau global porte SEUL
    // l'explication en régime consultation. 6 pilules permanentes étaient du bruit, pas un signal.
    renderPromoted(['fiche.kpi', ...CUBES.map((c) => c.key)], { filterable: false, readOnlyReason: 'tooLarge' })
    expect(document.querySelectorAll('[data-testid^="non-filtre-"]')).toHaveLength(0)
    for (const { testid } of CUBES) {
      expect(screen.getByTestId(testid)).toHaveAttribute('data-clickable', 'false')
    }
  })

  it('AC2 — les 5 cubes + le KPI, filtre utilisateur posé ⇒ 6 pilules, JAMAIS deux sur une carte', () => {
    renderPromoted(['fiche.kpi', ...CUBES.map((c) => c.key)], {
      filterable: false,
      readOnlyReason: 'tooLarge',
      filters: { listeRouge: 'VU' },
    })
    const pilules = [...document.querySelectorAll('[data-testid^="non-filtre-"]')]
    expect(pilules).toHaveLength(6)
    // Zéro carte n'en rend deux : autant de testids DISTINCTS que de pilules.
    expect(new Set(pilules.map((p) => p.getAttribute('data-testid'))).size).toBe(6)
  })

  // ─── Story 18-35 : grisage honnête `grainSkipped` sur les 3 cartes statuts ──────────
  // Les 3 cartes re-dérivent/drillent déjà (17-3/18-11/18-31) ; 18-35 ajoute le grisage en mode
  // DÉGRADÉ VOLUME (`donneesVolumineuses` + filtre user posé ⇒ `isGrainSkipped` ⇒ matière grain-ligne
  // sautée, re-dérivation impossible). La pilule grisée « Filtres indisponibles » remplace alors le
  // chip — parité EXACTE avec `fiche.especes`/le KPI/les annuels. Ferme le trou 60 k–100 k.
  const STATUT_CARDS: { key: string; testid: string }[] = [
    { key: 'listesRouges', testid: 'cap-redlist' },
    { key: 'statutsReglementaires', testid: 'cap-treemap' },
    { key: 'waffleStatuts', testid: 'cap-waffle' },
  ]

  function renderDegrade(statKey: string, filtersOver: Partial<FicheFilterState>) {
    const visible = Object.fromEntries(['fiche.kpi', statKey].map((k) => [k, true]))
    return render(
      <FicheStoreProvider ordreFiche={[]}
        context="taxon"
        rows={ROWS}
        statsOrder={['fiche.kpi', statKey]}
        visibleStats={visible}
        filters={{ ...EMPTY_FICHE_FILTERS, ...filtersOver }}
      >
        <FicheTaxonCrossFilterBinding affichage={affichageFicheDeTest('taxon')}
          donneesVolumineuses
          stats={STATS}
          filterable={false}
          readOnlyReason={null}
          rang="famille"
          cdRefNum={10000}
          lbNom="Paridae"
          maillesEndpoint="/api/taxons/famille/10000/mailles"
          mapAriaLabel="Carte"
          cubeStatuts={cube}
          cubeStructure={structure}
        />
      </FicheStoreProvider>,
    )
  }

  it.each(STATUT_CARDS)(
    'AC1/AC6 — $key : dégradé volume + filtre user ⇒ pilule « Non filtré » (pas de chip menteur)',
    ({ key }) => {
      // filtre UTILISATEUR posé (liste rouge) sur un taxon volumineux (matière grain-ligne sautée).
      renderDegrade(key, { listeRouge: 'VU' })
      expect(screen.getByTestId(`non-filtre-${key}`)).toBeInTheDocument()
    },
  )

  it.each(STATUT_CARDS)(
    'AC1 — $key : dégradé volume SANS filtre user ⇒ AUCUNE pilule (rien à signaler)',
    ({ key }) => {
      renderDegrade(key, {})
      expect(screen.queryByTestId(`non-filtre-${key}`)).not.toBeInTheDocument()
    },
  )

  it.each(STATUT_CARDS)(
    'AC4 — $key : taxon SERVI (non dégradé) + filterable ⇒ pas de pilule, drill actif',
    ({ key, testid }) => {
      renderPromoted(['fiche.kpi', key], { filterable: true })
      expect(screen.queryByTestId(`non-filtre-${key}`)).not.toBeInTheDocument()
      expect(screen.getByTestId(testid)).toHaveAttribute('data-clickable', 'true')
    },
  )
})

// ─── Story 18-31 : garde-fou de CLASSE — propagation d'`activeSelection` (grisage) ──────────
// Le binding taxon a divergé du binding espèce : un `case` rendant une `*Presentation` qui
// DÉCLARE `activeSelection?` (surlignage) peut l'OUBLIER sans casser le typage (prop optionnelle)
// → grisage MUET (le clic filtre, mais aucun feedback visuel). Ce test PARAMÉTRIQUE monte le
// binding avec un filtre statut actif et ASSERTE que la présentation reçoit un `activeSelection`
// cohérent (`{dim, value}` non-`undefined`, value = LIBELLÉ affiché, pas le code/tag d'axe interne).
// ROUGE avant le fix (AC1/AC2) sur listesRouges/waffleStatuts/statutsReglementaires → VERT après.
// Assertion EXPLICITE des props (pas un snapshot — un snapshot laisserait passer `undefined`).
describe('FicheTaxonCrossFilterBinding — propagation activeSelection / grisage (story 18-31, AC3)', () => {
  // Cube à 2 statuts distincts : sous filtre `VU`/`protege`, l'autre catégorie doit GRISER
  // (verbatim — `obsFiltrables` vide ⇒ `redrivable=false` ⇒ cube servi tel quel, toutes catégories).
  const CUBE: TaxonStatutsCubePayload = {
    especes: [
      { cd_ref: '1', group2_inpn: 'Oiseaux', lrCode: 'VU', protege: true, znieff: false, annees: [] },
      { cd_ref: '2', group2_inpn: 'Oiseaux', lrCode: 'EN', protege: false, znieff: true, annees: [] },
    ],
  }

  function renderWithFilters(statKey: string, filters: Partial<FicheFilterState>) {
    return render(
      <FicheStoreProvider ordreFiche={[]}
        context="taxon"
        rows={ROWS}
        statsOrder={['fiche.kpi', statKey]}
        visibleStats={{ 'fiche.kpi': true, [statKey]: true }}
        filters={{ ...EMPTY_FICHE_FILTERS, ...filters }}
      >
        <FicheTaxonCrossFilterBinding affichage={affichageFicheDeTest('taxon')}
          donneesVolumineuses={false}
          stats={STATS}
          filterable
          rang="famille"
          cdRefNum={10000}
          lbNom="Paridae"
          maillesEndpoint="/api/taxons/famille/10000/mailles"
          mapAriaLabel="Carte"
          cubeStatuts={CUBE}
        />
      </FicheStoreProvider>,
    )
  }

  // key → présentation capturée + filtre statut représentatif + surlignage ATTENDU (dim/value).
  // value = LIBELLÉ (RedListBar/Waffle grisent par `category`/`id`=libellé ; le treemap par le
  // libellé de nœud) — JAMAIS le code `'VU'` / le tag `'protege'` stockés dans l'axe fiche.
  const ACTIVE_CASES: {
    key: string
    testid: string
    filters: Partial<FicheFilterState>
    expected: { dim: string; value: string }
  }[] = [
    { key: 'listesRouges', testid: 'cap-redlist', filters: { listeRouge: 'VU' }, expected: { dim: 'redListCategory', value: 'Vulnérable' } },
    { key: 'waffleStatuts', testid: 'cap-waffle', filters: { listeRouge: 'VU' }, expected: { dim: 'redListCategory', value: 'Vulnérable' } },
    { key: 'statutsReglementaires', testid: 'cap-treemap', filters: { statutReglementaire: 'protege' }, expected: { dim: 'statutReglementaire', value: 'Protégé' } },
  ]

  it.each(ACTIVE_CASES)(
    'filtre actif ⇒ $key reçoit un activeSelection cohérent (grisage non muet)',
    ({ key, testid, filters, expected }) => {
      renderWithFilters(key, filters)
      const el = screen.getByTestId(testid)
      const raw = el.getAttribute('data-active')
      expect(raw, `${key} : activeSelection ABSENT (grisage muet — case sans activeSelection ?)`).not.toBeNull()
      expect(JSON.parse(raw!)).toEqual(expected)
    },
  )

  it.each(ACTIVE_CASES)(
    'AUCUN filtre ⇒ $key reçoit activeSelection.value=null (couleurs normales, pas de grisage)',
    ({ key, testid }) => {
      renderWithFilters(key, {})
      const el = screen.getByTestId(testid)
      const raw = el.getAttribute('data-active')
      expect(raw, `${key} : activeSelection ABSENT à filtre vide`).not.toBeNull()
      expect(JSON.parse(raw!).value).toBeNull()
    },
  )

  // story 18-31 (suite) — le bump « Évolution des listes rouges » est le SECOND oubli de la même
  // classe, raté par l'audit AC2 car il nomme sa prop `activeLR` (≠ `activeSelection`) et grise par
  // CODE (seriesId='LC'), PAS par libellé → il reçoit `ctx.filters.listeRouge` BRUT (pas reconverti).
  // ROUGE avant le fix (aucun `activeLR` câblé) → VERT après. Assertion explicite (pas un snapshot).
  it('bumpStatutsLR : filtre actif ⇒ activeLR = CODE brut (grisage des séries hors-sélection)', () => {
    renderWithFilters('bumpStatutsLR', { listeRouge: 'VU' })
    const raw = screen.getByTestId('cap-bump').getAttribute('data-active-lr')
    expect(raw, 'bumpStatutsLR : activeLR ABSENT (grisage muet — case sans activeLR ?)').not.toBeNull()
    expect(JSON.parse(raw!)).toBe('VU') // CODE brut, JAMAIS le libellé 'Vulnérable' (le bump grise par seriesId)
  })

  it('bumpStatutsLR : AUCUN filtre ⇒ activeLR absent/null (couleurs normales)', () => {
    renderWithFilters('bumpStatutsLR', {})
    // `activeLR` null ⇒ le mock omet l'attribut (isHighlighting=false côté présentation).
    expect(screen.getByTestId('cap-bump').getAttribute('data-active-lr')).toBeNull()
  })

  // story S7 (ADR-18Cx-01 D2) — le sankey rejoint le grisage P6 DOUBLE (miroir chord). `activeGroupe`
  // (libellé group2 brut via `activeGroupeFromFilters`) + `activeLR` (CODE brut `filters.listeRouge`).
  // Grisage INDÉPENDANT du redrive (lu des filtres, pas de l'univers) ⇒ alimenté même en repli cube.
  it('sankeyGroupesStatuts : filtre groupe actif ⇒ activeGroupe = libellé group2 brut (grisage gauche non muet)', () => {
    renderWithFilters('sankeyGroupesStatuts', { groupe: 'Oiseaux' })
    const raw = screen.getByTestId('cap-sankey').getAttribute('data-active-groupe')
    expect(raw, 'sankeyGroupesStatuts : activeGroupe ABSENT (grisage groupe muet — case sans activeGroupe ?)').not.toBeNull()
    expect(JSON.parse(raw!)).toBe('Oiseaux')
  })

  it('sankeyGroupesStatuts : filtre LR actif ⇒ activeLR = CODE brut (grisage droit, miroir chord/bump)', () => {
    renderWithFilters('sankeyGroupesStatuts', { listeRouge: 'VU' })
    const raw = screen.getByTestId('cap-sankey').getAttribute('data-active-lr')
    expect(raw, 'sankeyGroupesStatuts : activeLR ABSENT (grisage LR muet — case sans activeLR ?)').not.toBeNull()
    expect(JSON.parse(raw!)).toBe('VU') // CODE brut, JAMAIS le libellé 'Vulnérable'
  })

  it('sankeyGroupesStatuts : AUCUN filtre ⇒ activeGroupe ET activeLR absents (rendu byte-identique, props additifs)', () => {
    renderWithFilters('sankeyGroupesStatuts', {})
    const el = screen.getByTestId('cap-sankey')
    expect(el.getAttribute('data-active-groupe')).toBeNull()
    expect(el.getAttribute('data-active-lr')).toBeNull()
  })
})

// ─── prep-postepic17-9 : surlignage mensuel de la heatmap saisonnalité (parité territoire) ──
describe('FicheTaxonCrossFilterBinding — heatmap saisonnalité : selectedMois câblé (prep-postepic17-9)', () => {
  const STRUCTURE: TaxonStructureCubePayload = {
    especes: [],
    // ≥2 groupes `group2_inpn` ⇒ `heatmapGroupe` passe le gate de cardinalité (18-7/18-17) et reste
    // rendue (ce bloc teste le surlignage mensuel `selectedMois`, pas la dégénérescence de groupe).
    saisonnaliteGroupe: [
      { mois_obs: 4, group2_inpn: 'Oiseaux', nb_obs: 10 },
      { mois_obs: 5, group2_inpn: 'Oiseaux', nb_obs: 20 },
      { mois_obs: 5, group2_inpn: 'Mammifères', nb_obs: 6 },
    ],
  }
  function renderHeatmap(filters?: Partial<FicheFilterState>) {
    return render(
      <FicheStoreProvider ordreFiche={[]}
        context="taxon"
        rows={ROWS}
        statsOrder={['heatmapGroupe']}
        visibleStats={{ heatmapGroupe: true }}
        filters={filters ? { ...EMPTY_FICHE_FILTERS, ...filters } : undefined}
      >
        <FicheTaxonCrossFilterBinding affichage={affichageFicheDeTest('taxon')}
          donneesVolumineuses={false}
          stats={STATS}
          filterable
          rang="famille"
          cdRefNum={10000}
          lbNom="Paridae"
          maillesEndpoint="/api/taxons/famille/10000/mailles"
          mapAriaLabel="Carte"
          cubeStructure={STRUCTURE}
        />
      </FicheStoreProvider>,
    )
  }

  it('mois filtré ⇒ la heatmap reçoit `selectedMois` (grisé des autres mois)', () => {
    renderHeatmap({ temporal: [4, 5] })
    expect(screen.getByTestId('cap-heatmap')).toHaveAttribute('data-selected-mois', '[4,5]')
  })

  it('aucun mois filtré ⇒ `selectedMois` null (pas de grisé)', () => {
    renderHeatmap()
    expect(screen.getByTestId('cap-heatmap')).toHaveAttribute('data-selected-mois', 'null')
  })
})

// ─── Story 18-17 : gate de RENDU heatmapGroupe dégénérée (fix défaut 18-7) ──────────
// AC3 — le test qui MANQUAIT à 18-7 : le prédicat `passesGroupCardinalityGate` était vert en
// ISOLATION mais le chemin réel (statsOrder → grille) contournait le gate quand un toggle/restore
// réintroduisait `heatmapGroupe` hors compose gaté. Ici on injecte `heatmapGroupe` DIRECTEMENT dans
// `statsOrder` (= ce que produit un toggle chipset / un `?stats=heatmapGroupe`) avec un cube
// mono-groupe-signifiant et on prouve que la heatmap N'EST PAS rendue (gate appliqué au RENDU).
describe('FicheTaxonCrossFilterBinding — gate de rendu heatmapGroupe (story 18-17)', () => {
  const MONO_GROUPE: TaxonStructureCubePayload = {
    especes: [],
    // cas réel Columbidae : 1 seul `group2_inpn` signifiant (« Oiseaux »), 12 mois valides.
    saisonnaliteGroupe: Array.from({ length: 12 }, (_, i) => ({ mois_obs: i + 1, group2_inpn: 'Oiseaux', nb_obs: 100 + i })),
  }
  const MULTI_GROUPE: TaxonStructureCubePayload = {
    especes: [],
    saisonnaliteGroupe: [
      { mois_obs: 5, group2_inpn: 'Oiseaux', nb_obs: 30 },
      { mois_obs: 5, group2_inpn: 'Mammifères', nb_obs: 12 },
    ],
  }
  function renderWith(cubeStructure: TaxonStructureCubePayload) {
    return render(
      <FicheStoreProvider ordreFiche={[]}
        context="taxon"
        rows={ROWS}
        statsOrder={['fiche.kpi', 'heatmapGroupe']}
        visibleStats={{ 'fiche.kpi': true, heatmapGroupe: true }}
      >
        <FicheTaxonCrossFilterBinding affichage={affichageFicheDeTest('taxon')}
          donneesVolumineuses={false}
          stats={STATS}
          filterable
          rang="famille"
          cdRefNum={10000}
          lbNom="Columbidae"
          maillesEndpoint="/api/taxons/famille/10000/mailles"
          mapAriaLabel="Carte"
          cubeStructure={cubeStructure}
        />
      </FicheStoreProvider>,
    )
  }

  it('AC1/AC3 — heatmapGroupe DANS statsOrder + cube mono-groupe ⇒ heatmap ABSENTE du rendu (chemin réel)', () => {
    renderWith(MONO_GROUPE)
    // présente dans statsOrder (toggle/restore), mais le gate de RENDU 18-17 la retire de la grille.
    expect(screen.queryByTestId('cap-heatmap')).not.toBeInTheDocument()
    // pas de demi-case orpheline : le KPI reste, la grille est cohérente.
    expect(screen.getByTestId('cap-kpi')).toBeInTheDocument()
  })

  it('AC2 — cube ≥2 groupes signifiants ⇒ heatmap PRÉSENTE (pas de sur-masquage)', () => {
    renderWith(MULTI_GROUPE)
    expect(screen.getByTestId('cap-heatmap')).toBeInTheDocument()
  })
})

// ─── Story 17-1 : re-dérivation client des 3 surfaces annuelles (taxon) ───────
describe('FicheTaxonCrossFilterBinding — re-dérivation annuels/accumulation/richesse (story 17-1)', () => {
  // stats.annuel SERVEUR (vérité-terrain) — volontairement DIVERGENT des valeurs que
  // le grain-ligne re-dérivera, pour prouver que la carte sert bien la matière filtrée.
  const STATS_RICHE: TaxonStatsPayload = {
    ...STATS,
    annuel: [{ an_obs: 2020, nb_obs: 999, nb_especes: 50 }],
  }
  const ANNUEL_ORDER = ['observationsAnnuelles', 'fiche.accumulationObs', 'richesseAnnuelle']
  const ANNUEL_VISIBLE = Object.fromEntries(ANNUEL_ORDER.map((k) => [k, true]))

  // Matière grain-ligne (com) : 2019 → cd_ref 1 ; 2020 → cd_ref 1 + 2.
  const OBS: ObservationFiltrableRow[] = [
    { type_territoire: 'com', code_zone: '80001', nom_zone: 'A', an_obs: 2020, mois_obs: 6, cd_ref: '1', nom_valide: 'Sp1', nom_vern: null, group1_inpn: null, group2_inpn: null, ordre: null, famille: null, classe: null, phylum: null, regne: null, nb_obs: 10 },
    { type_territoire: 'com', code_zone: '80001', nom_zone: 'A', an_obs: 2020, mois_obs: 6, cd_ref: '2', nom_valide: 'Sp2', nom_vern: null, group1_inpn: null, group2_inpn: null, ordre: null, famille: null, classe: null, phylum: null, regne: null, nb_obs: 20 },
    { type_territoire: 'com', code_zone: '80001', nom_zone: 'A', an_obs: 2019, mois_obs: 4, cd_ref: '1', nom_valide: 'Sp1', nom_vern: null, group1_inpn: null, group2_inpn: null, ordre: null, famille: null, classe: null, phylum: null, regne: null, nb_obs: 5 },
  ]

  function SeedObs({ rows, statuts }: { rows: ObservationFiltrableRow[]; statuts: Record<string, StatutEspece> }) {
    const setObsFiltrables = useFicheStore((s) => s.setObsFiltrables)
    React.useEffect(() => {
      setObsFiltrables(rows, statuts)
    }, [setObsFiltrables, rows, statuts])
    return null
  }

  function renderAnnuel(opts: { obsFiltrables: ObservationFiltrableRow[] }) {
    // Filtre actif (borne année ≥ 2000) ⇒ anyAxis vrai ⇒ re-dérivation si matière dispo.
    const filters = { ...EMPTY_FICHE_FILTERS, annee: { min: 2000, max: null } }
    return render(
      <FicheStoreProvider ordreFiche={[]} context="taxon" rows={ROWS} statsOrder={ANNUEL_ORDER} visibleStats={ANNUEL_VISIBLE} filters={filters}>
        <SeedObs rows={opts.obsFiltrables} statuts={{}} />
        <FicheTaxonCrossFilterBinding affichage={affichageFicheDeTest('taxon')}
          donneesVolumineuses={false}
          stats={STATS_RICHE}
          filterable
          rang="famille"
          cdRefNum={10000}
          lbNom="Paridae"
          maillesEndpoint="/api/taxons/famille/10000/mailles"
          mapAriaLabel="Carte"
        />
      </FicheStoreProvider>,
    )
  }

  it('matière grain-ligne peuplée + filtre actif ⇒ les 3 surfaces re-dérivent (≠ stats.annuel) et PAS de badge', async () => {
    renderAnnuel({ obsFiltrables: OBS })

    const annuel = JSON.parse((await screen.findByTestId('cap-annuel')).getAttribute('data-data')!)
    // annuel re-dérivé : 2019→5, 2020→30 (pas le 999 serveur).
    expect(annuel).toEqual([
      { year: '2019', Observations: 5 },
      { year: '2020', Observations: 30 },
    ])

    const richesse = JSON.parse(screen.getByTestId('cap-richesse').getAttribute('data-data')!)
    // richesse re-dérivée : 2019→1 espèce, 2020→2 espèces (pas le 50 serveur).
    expect(richesse).toEqual([
      { year: '2019', 'Espèces': 1 },
      { year: '2020', 'Espèces': 2 },
    ])

    const accumulation = JSON.parse(screen.getByTestId('cap-accumulation').getAttribute('data-data')!)
    // cumul d'OBSERVATIONS (jamais nb_especes) : 5 puis 5+30=35.
    expect(accumulation.map((p: { y: number }) => p.y)).toEqual([5, 35])
  })

  it('matière grain-ligne absente (dégradé) ⇒ source stats.annuel verbatim', async () => {
    renderAnnuel({ obsFiltrables: [] })

    const annuel = JSON.parse((await screen.findByTestId('cap-annuel')).getAttribute('data-data')!)
    // pas de re-dérivation : valeur serveur 999.
    expect(annuel).toEqual([{ year: '2020', Observations: 999 }])

    const richesse = JSON.parse(screen.getByTestId('cap-richesse').getAttribute('data-data')!)
    expect(richesse).toEqual([{ year: '2020', 'Espèces': 50 }])
  })
})

// ─── Story 18-57 : effortRichesse re-dérivé (4ᵉ consommateur de annuelFinal) ─────
describe('FicheTaxonCrossFilterBinding — effortRichesse re-dérivé (story 18-57, AC4/AC5)', () => {
  const STATS_RICHE: TaxonStatsPayload = {
    ...STATS,
    annuel: [{ an_obs: 2020, nb_obs: 999, nb_especes: 50 }],
  }
  const ER_ORDER = ['effortRichesse']
  const ER_VISIBLE = { effortRichesse: true }
  const OBS: ObservationFiltrableRow[] = [
    { type_territoire: 'com', code_zone: '80001', nom_zone: 'A', an_obs: 2020, mois_obs: 6, cd_ref: '1', nom_valide: 'Sp1', nom_vern: null, group1_inpn: null, group2_inpn: null, ordre: null, famille: null, classe: null, phylum: null, regne: null, nb_obs: 10 },
    { type_territoire: 'com', code_zone: '80001', nom_zone: 'A', an_obs: 2020, mois_obs: 6, cd_ref: '2', nom_valide: 'Sp2', nom_vern: null, group1_inpn: null, group2_inpn: null, ordre: null, famille: null, classe: null, phylum: null, regne: null, nb_obs: 20 },
    { type_territoire: 'com', code_zone: '80001', nom_zone: 'A', an_obs: 2019, mois_obs: 4, cd_ref: '1', nom_valide: 'Sp1', nom_vern: null, group1_inpn: null, group2_inpn: null, ordre: null, famille: null, classe: null, phylum: null, regne: null, nb_obs: 5 },
  ]

  function SeedObs({ rows }: { rows: ObservationFiltrableRow[] }) {
    const setObsFiltrables = useFicheStore((s) => s.setObsFiltrables)
    React.useEffect(() => { setObsFiltrables(rows, {}) }, [setObsFiltrables, rows])
    return null
  }

  function renderER(opts: { obsFiltrables: ObservationFiltrableRow[]; filters?: Partial<FicheFilterState> }) {
    const filters = { ...EMPTY_FICHE_FILTERS, annee: { min: 2000, max: null }, ...opts.filters }
    return render(
      <FicheStoreProvider ordreFiche={[]} context="taxon" rows={ROWS} statsOrder={ER_ORDER} visibleStats={ER_VISIBLE} filters={filters}>
        <SeedObs rows={opts.obsFiltrables} />
        <FicheTaxonCrossFilterBinding affichage={affichageFicheDeTest('taxon')}
          donneesVolumineuses={false}
          stats={STATS_RICHE}
          filterable
          rang="famille"
          cdRefNum={10000}
          lbNom="Paridae"
          maillesEndpoint="/api/taxons/famille/10000/mailles"
          mapAriaLabel="Carte"
        />
      </FicheStoreProvider>,
    )
  }

  it('matière grain-ligne + filtre actif ⇒ 2 séries re-dérivées [richesse, effort] (≠ stats.annuel), cliquable', async () => {
    renderER({ obsFiltrables: OBS })
    const el = await screen.findByTestId('cap-effort-richesse')
    const series = JSON.parse(el.getAttribute('data-series')!)
    expect(series.map((s: { id: string }) => s.id)).toEqual(['Espèces', 'Observations'])
    const esp = series.find((s: { id: string }) => s.id === 'Espèces')
    const obs = series.find((s: { id: string }) => s.id === 'Observations')
    // richesse re-dérivée : 2019→1, 2020→2 (pas le 50 serveur). effort : 2019→5, 2020→30 (pas 999).
    expect(esp.data).toEqual([{ an_obs: 2019, value: 1 }, { an_obs: 2020, value: 2 }])
    expect(obs.data).toEqual([{ an_obs: 2019, value: 5 }, { an_obs: 2020, value: 30 }])
    expect(el.getAttribute('data-clickable')).toBe('true')
  })

  it('SET année surligné (anneeSelect) sans effondrer l\'axe X (excludeYearSelection)', async () => {
    renderER({ obsFiltrables: OBS, filters: { selectedAnnees: [2020] } })
    const el = await screen.findByTestId('cap-effort-richesse')
    const series = JSON.parse(el.getAttribute('data-series')!)
    const obs = series.find((s: { id: string }) => s.id === 'Observations')
    // L'axe X garde les 2 années (le SET n'est PAS appliqué aux données — anti-effondrement).
    expect(obs.data.map((p: { an_obs: number }) => p.an_obs)).toEqual([2019, 2020])
    // L'année du set est surlignée via activeSelection (anneeHighlightValue → tableau d'années présentes).
    const active = JSON.parse(el.getAttribute('data-active')!)
    expect(active).toEqual({ dim: 'annee', value: [2020] })
  })

  it('matière absente (dégradé) ⇒ stats.annuel verbatim pour les 2 séries', async () => {
    renderER({ obsFiltrables: [] })
    const el = await screen.findByTestId('cap-effort-richesse')
    const series = JSON.parse(el.getAttribute('data-series')!)
    const esp = series.find((s: { id: string }) => s.id === 'Espèces')
    const obs = series.find((s: { id: string }) => s.id === 'Observations')
    expect(esp.data).toEqual([{ an_obs: 2020, value: 50 }])
    expect(obs.data).toEqual([{ an_obs: 2020, value: 999 }])
  })
})

// ─── Story 18-58 : decouvertesAnnuelles re-dérivé (série dédiée decouvertesFinal) ───
describe('FicheTaxonCrossFilterBinding — decouvertesAnnuelles re-dérivé (story 18-58, AC5/AC6)', () => {
  const STATS_DEC: TaxonStatsPayload = {
    ...STATS,
    decouvertes: [{ an_obs: 2020, nb_especes: 99 }], // verbatim serveur (≠ re-dérivé)
  }
  const DEC_ORDER = ['decouvertesAnnuelles']
  const DEC_VISIBLE = { decouvertesAnnuelles: true }
  // A : 2019+2020 → primeur 2019 ; B : 2020 → 2020.
  const OBS: ObservationFiltrableRow[] = [
    { type_territoire: 'com', code_zone: '80001', nom_zone: 'A', an_obs: 2019, mois_obs: 4, cd_ref: '1', nom_valide: 'Sp1', nom_vern: null, group1_inpn: null, group2_inpn: null, ordre: null, famille: null, classe: null, phylum: null, regne: null, nb_obs: 5 },
    { type_territoire: 'com', code_zone: '80001', nom_zone: 'A', an_obs: 2020, mois_obs: 6, cd_ref: '1', nom_valide: 'Sp1', nom_vern: null, group1_inpn: null, group2_inpn: null, ordre: null, famille: null, classe: null, phylum: null, regne: null, nb_obs: 10 },
    { type_territoire: 'com', code_zone: '80001', nom_zone: 'A', an_obs: 2020, mois_obs: 6, cd_ref: '2', nom_valide: 'Sp2', nom_vern: null, group1_inpn: null, group2_inpn: null, ordre: null, famille: null, classe: null, phylum: null, regne: null, nb_obs: 20 },
  ]

  function SeedObs({ rows }: { rows: ObservationFiltrableRow[] }) {
    const setObsFiltrables = useFicheStore((s) => s.setObsFiltrables)
    React.useEffect(() => { setObsFiltrables(rows, {}) }, [setObsFiltrables, rows])
    return null
  }

  function renderDec(opts: { obsFiltrables: ObservationFiltrableRow[]; filters?: Partial<FicheFilterState> }) {
    const filters = { ...EMPTY_FICHE_FILTERS, annee: { min: 2000, max: null }, ...opts.filters }
    return render(
      <FicheStoreProvider ordreFiche={[]} context="taxon" rows={ROWS} statsOrder={DEC_ORDER} visibleStats={DEC_VISIBLE} filters={filters}>
        <SeedObs rows={opts.obsFiltrables} />
        <FicheTaxonCrossFilterBinding affichage={affichageFicheDeTest('taxon')}
          donneesVolumineuses={false}
          stats={STATS_DEC}
          filterable
          rang="famille"
          cdRefNum={10000}
          lbNom="Paridae"
          maillesEndpoint="/api/taxons/famille/10000/mailles"
          mapAriaLabel="Carte"
        />
      </FicheStoreProvider>,
    )
  }

  it('matière grain-ligne + filtre actif ⇒ première année par cd_ref re-dérivée (≠ stats.decouvertes), cliquable', async () => {
    renderDec({ obsFiltrables: OBS })
    const el = await screen.findByTestId('cap-decouvertes')
    const points = JSON.parse(el.getAttribute('data-points')!)
    // primeur A=2019, B=2020 → 2019:1, 2020:1 (PAS le 99 serveur).
    expect(points).toEqual([
      { année: '2019', 'Nouvelles espèces': 1 },
      { année: '2020', 'Nouvelles espèces': 1 },
    ])
    expect(el.getAttribute('data-clickable')).toBe('true')
    // P-EFFORT : disclaimer passé (Décision J).
    expect(el.getAttribute('data-disclaimer')).toContain('effort de prospection')
  })

  it('SET année surligné (anneeSelect) sans effondrer l\'axe X (excludeYearSelection P14)', async () => {
    renderDec({ obsFiltrables: OBS, filters: { selectedAnnees: [2020] } })
    const el = await screen.findByTestId('cap-decouvertes')
    const points = JSON.parse(el.getAttribute('data-points')!)
    // L'axe X garde les 2 années (le SET n'est PAS appliqué aux données — anti-effondrement).
    expect(points.map((p: { année: string }) => p.année)).toEqual(['2019', '2020'])
    // L'année du set est surlignée via activeSelection (anneeHighlightValue).
    const active = JSON.parse(el.getAttribute('data-active')!)
    expect(active).toEqual({ dim: 'annee', value: [2020] })
  })

  it('matière absente (dégradé) ⇒ stats.decouvertes verbatim', async () => {
    renderDec({ obsFiltrables: [] })
    const el = await screen.findByTestId('cap-decouvertes')
    const points = JSON.parse(el.getAttribute('data-points')!)
    expect(points).toEqual([{ année: '2020', 'Nouvelles espèces': 99 }])
  })

  it('payload CACHÉ sans clé `decouvertes` (304 pré-18-58) ⇒ pas de crash, série vide', async () => {
    // Régression : un corps `/stats` d'avant 18-58 servi en 304 n'a pas la clé `decouvertes`.
    // La garde `?? []` du binding doit éviter le `TypeError: undefined.filter` (crashFilterDerive).
    const STATS_SANS_DEC = { ...STATS_DEC, decouvertes: undefined } as unknown as TaxonStatsPayload
    expect(() =>
      render(
        <FicheStoreProvider ordreFiche={[]} context="taxon" rows={ROWS} statsOrder={DEC_ORDER} visibleStats={DEC_VISIBLE} filters={{ ...EMPTY_FICHE_FILTERS, annee: { min: 2000, max: null } }}>
          <SeedObs rows={[]} />
          <FicheTaxonCrossFilterBinding affichage={affichageFicheDeTest('taxon')}
            donneesVolumineuses={false}
            stats={STATS_SANS_DEC}
            filterable
            rang="famille"
            cdRefNum={10000}
            lbNom="Paridae"
            maillesEndpoint="/api/taxons/famille/10000/mailles"
            mapAriaLabel="Carte"
          />
        </FicheStoreProvider>,
      ),
    ).not.toThrow()
    const el = await screen.findByTestId('cap-decouvertes')
    expect(JSON.parse(el.getAttribute('data-points')!)).toEqual([])
  })
})

// ─── Story 17-2 : KPI taxon re-dérivé du grain-ligne ─────────────────────────────
describe('FicheTaxonCrossFilterBinding — KPI re-dérivé (story 17-2)', () => {
  const KPI_ORDER = ['fiche.kpi']
  const KPI_VISIBLE = Object.fromEntries(KPI_ORDER.map((k) => [k, true]))

  // Matière grain-ligne (com) : mois 6 → cd_ref 1+2 (zones 80001+80002) ; mois 1 → cd_ref 1.
  const OBS: ObservationFiltrableRow[] = [
    { type_territoire: 'com', code_zone: '80001', nom_zone: 'A', an_obs: 2020, mois_obs: 6, cd_ref: '1', nom_valide: 'Sp1', nom_vern: null, group1_inpn: null, group2_inpn: null, ordre: null, famille: null, classe: null, phylum: null, regne: null, nb_obs: 10 },
    { type_territoire: 'com', code_zone: '80002', nom_zone: 'B', an_obs: 2021, mois_obs: 6, cd_ref: '2', nom_valide: 'Sp2', nom_vern: null, group1_inpn: null, group2_inpn: null, ordre: null, famille: null, classe: null, phylum: null, regne: null, nb_obs: 20 },
    { type_territoire: 'com', code_zone: '80001', nom_zone: 'A', an_obs: 2019, mois_obs: 1, cd_ref: '1', nom_valide: 'Sp1', nom_vern: null, group1_inpn: null, group2_inpn: null, ordre: null, famille: null, classe: null, phylum: null, regne: null, nb_obs: 5 },
  ]

  function SeedObs({ rows, statuts }: { rows: ObservationFiltrableRow[]; statuts: Record<string, StatutEspece> }) {
    const setObsFiltrables = useFicheStore((s) => s.setObsFiltrables)
    React.useEffect(() => {
      setObsFiltrables(rows, statuts)
    }, [setObsFiltrables, rows, statuts])
    return null
  }

  function renderKpi(opts: { obsFiltrables: ObservationFiltrableRow[]; filters: Record<string, unknown> }) {
    const filters = { ...EMPTY_FICHE_FILTERS, ...opts.filters }
    return render(
      <FicheStoreProvider ordreFiche={[]} context="taxon" rows={ROWS} statsOrder={KPI_ORDER} visibleStats={KPI_VISIBLE} filters={filters}>
        <SeedObs rows={opts.obsFiltrables} statuts={{}} />
        <FicheTaxonCrossFilterBinding affichage={affichageFicheDeTest('taxon')}
          donneesVolumineuses={false}
          stats={STATS}
          filterable
          rang="famille"
          cdRefNum={10000}
          lbNom="Paridae"
          maillesEndpoint="/api/taxons/famille/10000/mailles"
          mapAriaLabel="Carte"
        />
      </FicheStoreProvider>,
    )
  }

  it('matière peuplée + filtre temporel ⇒ KPI re-dérivé (≠ stats.kpi)', async () => {
    renderKpi({ obsFiltrables: OBS, filters: { temporal: 6 } })

    const kpi = await screen.findByTestId('cap-kpi')
    // re-dérivé mois 6 : nb_obs 30 (≠ 100 serveur), nb_especes {1,2}=2 (≠ 12), nb_zones {80001,80002}=2.
    expect(kpi).toHaveAttribute('data-nb-obs', '30')
    expect(kpi).toHaveAttribute('data-nb-especes', '2')
    expect(kpi).toHaveAttribute('data-nb-zones', '2')
  })

  it('matière absente (dégradé) + filtre actif ⇒ source stats.kpi verbatim', async () => {
    renderKpi({ obsFiltrables: [], filters: { temporal: 6 } })

    const kpi = await screen.findByTestId('cap-kpi')
    // pas de re-dérivation : valeurs serveur (stats.kpi).
    expect(kpi).toHaveAttribute('data-nb-obs', '100')
    expect(kpi).toHaveAttribute('data-nb-especes', '12')
  })

  it('filtre LIEU seul ⇒ KPI re-dérivé sur la zone', async () => {
    renderKpi({ obsFiltrables: OBS, filters: { geographic: '80001' } })

    const kpi = await screen.findByTestId('cap-kpi')
    // re-dérivé zone 80001 : nb_obs 10+5=15 (cd_ref 1, deux mois), nb_especes {1}=1, nb_zones {80001}=1.
    expect(kpi).toHaveAttribute('data-nb-obs', '15')
    expect(kpi).toHaveAttribute('data-nb-especes', '1')
    expect(kpi).toHaveAttribute('data-nb-zones', '1')
  })
})

// ─── Story 17-3 : statuts re-dérivés (listesRouges + statutsReglementaires) ─────
describe('FicheTaxonCrossFilterBinding — statuts re-dérivés / badge dégradé (story 17-3)', () => {
  const STATUTS_ORDER = ['listesRouges', 'statutsReglementaires']
  const STATUTS_VISIBLE = Object.fromEntries(STATUTS_ORDER.map((k) => [k, true]))

  // Cube `/statuts` SERVEUR (source de repli) — volontairement DIVERGENT du grain-ligne :
  // une seule espèce EN non réglementée, pour prouver que la re-dérivation sert bien la matière.
  const CUBE: TaxonStatutsCubePayload = {
    especes: [{ cd_ref: '9', group2_inpn: 'Oiseaux', lrCode: 'EN', protege: false, znieff: false, annees: [] }],
  }

  // Matière grain-ligne (com) : 3 espèces distinctes. cd_ref '3' SANS entrée statut (AC3, 15/16).
  const OBS: ObservationFiltrableRow[] = [
    { type_territoire: 'com', code_zone: '80001', nom_zone: 'A', an_obs: 2020, mois_obs: 6, cd_ref: '1', nom_valide: 'Sp1', nom_vern: null, group1_inpn: null, group2_inpn: null, ordre: null, famille: null, classe: null, phylum: null, regne: null, nb_obs: 10 },
    { type_territoire: 'com', code_zone: '80002', nom_zone: 'B', an_obs: 2021, mois_obs: 5, cd_ref: '2', nom_valide: 'Sp2', nom_vern: null, group1_inpn: null, group2_inpn: null, ordre: null, famille: null, classe: null, phylum: null, regne: null, nb_obs: 20 },
    { type_territoire: 'com', code_zone: '80001', nom_zone: 'A', an_obs: 2019, mois_obs: 4, cd_ref: '3', nom_valide: 'Sp3-sans-statut', nom_vern: null, group1_inpn: null, group2_inpn: null, ordre: null, famille: null, classe: null, phylum: null, regne: null, nb_obs: 5 },
  ]
  const STATUTS: Record<string, StatutEspece> = {
    '1': { lrCode: 'VU', protege: true, znieff: false },
    '2': { lrCode: 'LC', protege: false, znieff: true },
    // '3' VOLONTAIREMENT absent.
  }

  function SeedObs({ rows, statuts }: { rows: ObservationFiltrableRow[]; statuts: Record<string, StatutEspece> }) {
    const setObsFiltrables = useFicheStore((s) => s.setObsFiltrables)
    React.useEffect(() => {
      setObsFiltrables(rows, statuts)
    }, [setObsFiltrables, rows, statuts])
    return null
  }

  function renderStatuts(opts: { obsFiltrables: ObservationFiltrableRow[]; cubeStatuts?: TaxonStatutsCubePayload | null }) {
    // Filtre actif (borne année ≥ 2000) ⇒ anyAxis vrai ⇒ re-dérivation si matière + cube dispo.
    const filters = { ...EMPTY_FICHE_FILTERS, annee: { min: 2000, max: null } }
    return render(
      <FicheStoreProvider ordreFiche={[]} context="taxon" rows={ROWS} statsOrder={STATUTS_ORDER} visibleStats={STATUTS_VISIBLE} filters={filters}>
        <SeedObs rows={opts.obsFiltrables} statuts={STATUTS} />
        <FicheTaxonCrossFilterBinding affichage={affichageFicheDeTest('taxon')}
          donneesVolumineuses={false}
          stats={STATS}
          filterable
          rang="famille"
          cdRefNum={10000}
          lbNom="Paridae"
          maillesEndpoint="/api/taxons/famille/10000/mailles"
          mapAriaLabel="Carte"
          cubeStatuts={'cubeStatuts' in opts ? opts.cubeStatuts : CUBE}
        />
      </FicheStoreProvider>,
    )
  }

  it('matière + cube dispo + filtre actif ⇒ les 2 surfaces re-dérivent (≠ cube), « Non évalué » présent (AC3)', async () => {
    renderStatuts({ obsFiltrables: OBS })

    // Le mock capture la prop `data` (spread de l'adaptateur) ⇒ `redlist` EST le tableau RedListBarDatum[].
    const redlist = JSON.parse((await screen.findByTestId('cap-redlist')).getAttribute('data-data')!)
    // re-dérivé : 3 espèces distinctes ⇒ 3 catégories LR (VU, LC, Non évalué) — PAS le cube (EN seul).
    const categories = redlist.map((d: { category: string }) => d.category)
    expect(redlist).toHaveLength(3)
    expect(categories).toContain('Non évalué') // AC3 : cd_ref 3 sans statut, jamais de crash
    expect(categories).not.toContain('En danger') // la catégorie EN du cube n'apparaît PAS

    // `treemap` EST le nœud StatusTreemapNode {id,value,children} (ou null si aucune espèce).
    const treemap = JSON.parse(screen.getByTestId('cap-treemap').getAttribute('data-data')!)
    // re-dérivé : protégé {1}=1, ZNIEFF {2}=1, non réglementé {3}=1.
    const byId = Object.fromEntries(treemap.children.map((c: { id: string; value: number }) => [c.id, c.value]))
    expect(byId).toEqual({ 'Protégé': 1, 'Déterminant ZNIEFF': 1, 'Non réglementé': 1 })
  })

  it('matière absente (dégradé) ⇒ cube /statuts verbatim sur les 2 cartes', async () => {
    renderStatuts({ obsFiltrables: [] })

    const redlist = JSON.parse((await screen.findByTestId('cap-redlist')).getAttribute('data-data')!)
    // pas de re-dérivation : cube (EN seul) ⇒ 1 catégorie.
    expect(redlist).toHaveLength(1)
    expect(redlist[0].category).toBe('En danger')
  })

  it('cube absent (mdv sans /statuts) ⇒ distribution vide (pas de re-dérivation sans repli)', async () => {
    renderStatuts({ obsFiltrables: OBS, cubeStatuts: null })

    const redlist = JSON.parse((await screen.findByTestId('cap-redlist')).getAttribute('data-data')!)
    // redrivable=false (cube null) ⇒ source `[]` ⇒ aucune barre.
    expect(redlist).toHaveLength(0)
  })
})

// ─── Story 18-34 (AC6) : honnêteté `grainSkipped` unifiée — pilule grisée « Filtres
//     indisponibles » sur les 3 cartes annuelles + le KPI en mode dégradé volume + filtre user ──
describe('FicheTaxonCrossFilterBinding — grainSkipped pilule grisée (story 18-34, AC6)', () => {
  const ALL_ORDER = ['fiche.kpi', 'observationsAnnuelles', 'fiche.accumulationObs', 'richesseAnnuelle']
  const ALL_VISIBLE = Object.fromEntries(ALL_ORDER.map((k) => [k, true]))
  const OBS_36: ObservationFiltrableRow[] = [
    { type_territoire: 'com', code_zone: '80001', nom_zone: 'A', an_obs: 2020, mois_obs: 6, cd_ref: '1', nom_valide: 'Sp1', nom_vern: null, group1_inpn: null, group2_inpn: null, ordre: null, famille: null, classe: null, phylum: null, regne: null, nb_obs: 10 },
  ]

  function Seed({ rows }: { rows: ObservationFiltrableRow[] }) {
    const setObsFiltrables = useFicheStore((s) => s.setObsFiltrables)
    React.useEffect(() => {
      setObsFiltrables(rows, {})
    }, [setObsFiltrables, rows])
    return null
  }

  function renderAll(opts: { donneesVolumineuses: boolean; obsFiltrables: ObservationFiltrableRow[]; filters: Record<string, unknown> }) {
    const filters = { ...EMPTY_FICHE_FILTERS, ...opts.filters }
    return render(
      <FicheStoreProvider ordreFiche={[]} context="taxon" rows={ROWS} statsOrder={ALL_ORDER} visibleStats={ALL_VISIBLE} filters={filters}>
        <Seed rows={opts.obsFiltrables} />
        <FicheTaxonCrossFilterBinding affichage={affichageFicheDeTest('taxon')}
          donneesVolumineuses={opts.donneesVolumineuses}
          stats={STATS}
          filterable={opts.obsFiltrables.length > 0}
          rang="famille"
          cdRefNum={10000}
          lbNom="Paridae"
          maillesEndpoint="/api/taxons/famille/10000/mailles"
          mapAriaLabel="Carte"
        />
      </FicheStoreProvider>,
    )
  }

  const PILL_IDS = [
    'non-filtre-fiche.kpi',
    'non-filtre-observationsAnnuelles',
    'non-filtre-fiche.accumulationObs',
    'non-filtre-richesseAnnuelle',
  ]

  it('dégradé volume (Columbidae 107 k) + filtre user ⇒ pilule « Non filtré » sur les 4 surfaces, chips supprimés', async () => {
    // donneesVolumineuses=true + obsFiltrables=[] (matière sautée) + filtre user (mois 6).
    renderAll({ donneesVolumineuses: true, obsFiltrables: [], filters: { temporal: 6 } })
    await screen.findByTestId('cap-kpi')
    for (const id of PILL_IDS) {
      const pill = screen.getByTestId(id).querySelector('[aria-label]') as HTMLElement
      expect(pill.getAttribute('aria-label')).toBe(NON_FILTRE_ARIA)
      // EXACTEMENT une pilule par surface (AC2) — jamais deux empilées.
      expect(document.querySelectorAll(`[data-testid="${id}"]`)).toHaveLength(1)
    }
  })

  it('dégradé volume SANS filtre user (défaut seul) ⇒ AUCUNE pilule (pas de mensonge à signaler)', async () => {
    renderAll({ donneesVolumineuses: true, obsFiltrables: [], filters: {} })
    await screen.findByTestId('cap-kpi')
    for (const id of PILL_IDS) {
      expect(screen.queryByTestId(id)).toBeNull()
    }
  })

  it('taxon SERVI (matière grain-ligne présente) + filtre user ⇒ AUCUNE pilule (chip actif, re-dérivation OK)', async () => {
    renderAll({ donneesVolumineuses: false, obsFiltrables: OBS_36, filters: { temporal: 6 } })
    await screen.findByTestId('cap-kpi')
    for (const id of PILL_IDS) {
      expect(screen.queryByTestId(id)).toBeNull()
    }
  })
})

// ─── Story 18-36 : composition (sunburst/treemap) re-dérivée du grain-ligne ──────────
describe('FicheTaxonCrossFilterBinding — composition re-dérivée (story 18-36, AC2/AC5)', () => {
  const COMPO_ORDER = ['sunburstTaxo', 'treemapTaxo']
  const COMPO_VISIBLE = Object.fromEntries(COMPO_ORDER.map((k) => [k, true]))

  // Cube `/structure` STATIQUE — leaf sum 999 (vérité-terrain serveur, divergente du grain re-dérivé).
  const CUBE: TaxonStructureCubePayload = {
    especes: [
      { cd_ref: '1', nom_valide: 'Sp1', nom_vern: null, group2_inpn: 'Oiseaux', famille: 'Laniidae', ordre: 'Passeriformes', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia', annees: [{ an_obs: 2020, nb_obs: 999 }] },
    ],
    saisonnaliteGroupe: [],
  }
  // Matière grain-ligne (com) : Sp1 en 2019 (5) + 2020 (10) → re-dérive à leaf sum 15.
  const OBS: ObservationFiltrableRow[] = [
    { type_territoire: 'com', code_zone: '80001', nom_zone: 'A', an_obs: 2020, mois_obs: 6, cd_ref: '1', nom_valide: 'Sp1', nom_vern: null, group1_inpn: null, group2_inpn: 'Oiseaux', ordre: 'Passeriformes', famille: 'Laniidae', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia', nb_obs: 10 },
    { type_territoire: 'com', code_zone: '80001', nom_zone: 'A', an_obs: 2019, mois_obs: 4, cd_ref: '1', nom_valide: 'Sp1', nom_vern: null, group1_inpn: null, group2_inpn: 'Oiseaux', ordre: 'Passeriformes', famille: 'Laniidae', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia', nb_obs: 5 },
  ]

  function Seed({ rows }: { rows: ObservationFiltrableRow[] }) {
    const setObsFiltrables = useFicheStore((s) => s.setObsFiltrables)
    React.useEffect(() => {
      setObsFiltrables(rows, {})
    }, [setObsFiltrables, rows])
    return null
  }

  // Somme des `value` des feuilles (espèces) de l'arbre sunburst/treemap projeté.
  function leafSum(node: { value?: number; children?: unknown[] } | null): number {
    if (!node) return 0
    if (!node.children || node.children.length === 0) return node.value ?? 0
    return (node.children as { value?: number; children?: unknown[] }[]).reduce((s, c) => s + leafSum(c), 0)
  }

  function renderCompo(opts: {
    donneesVolumineuses: boolean
    obsFiltrables: ObservationFiltrableRow[]
    filterable: boolean
    filters: Record<string, unknown>
  }) {
    const filters = { ...EMPTY_FICHE_FILTERS, ...opts.filters }
    return render(
      <FicheStoreProvider ordreFiche={[]} context="taxon" rows={ROWS} statsOrder={COMPO_ORDER} visibleStats={COMPO_VISIBLE} filters={filters}>
        <Seed rows={opts.obsFiltrables} />
        <FicheTaxonCrossFilterBinding affichage={affichageFicheDeTest('taxon')}
          donneesVolumineuses={opts.donneesVolumineuses}
          stats={STATS}
          filterable={opts.filterable}
          rang="ordre"
          cdRefNum={10000}
          lbNom="Passeriformes"
          maillesEndpoint="/api/taxons/ordre/10000/mailles"
          mapAriaLabel="Carte"
          cubeStructure={CUBE}
        />
      </FicheStoreProvider>,
    )
  }

  it('AC2 — matière grain-ligne + filtre actif ⇒ sunburst + treemap RECOMPOSÉS (leaf sum 15 ≠ 999 cube)', async () => {
    // borne année ≥ 2000 ⇒ anyAxis vrai (hors taxo) ⇒ re-dérivation via redriveSurface(excludeAxis:'taxo').
    renderCompo({ donneesVolumineuses: false, obsFiltrables: OBS, filterable: true, filters: { annee: { min: 2000, max: null } } })
    const sun = JSON.parse((await screen.findByTestId('cap-sunburst')).getAttribute('data-data')!)
    const tree = JSON.parse(screen.getByTestId('cap-treemap-taxo').getAttribute('data-data')!)
    expect(leafSum(sun)).toBe(15)
    expect(leafSum(tree)).toBe(15)
  })

  it('AC2 — drill `taxo` SEUL ne re-dérive PAS l\'arbre (excludeAxis:\'taxo\' ⇒ cube verbatim 999)', async () => {
    // poser SEULEMENT taxo ⇒ anyAxis faux ⇒ arbre complet servi verbatim (le drill zoome, ne re-dérive pas).
    renderCompo({ donneesVolumineuses: false, obsFiltrables: OBS, filterable: true, filters: { taxo: ['Passeriformes'] } })
    const sun = JSON.parse((await screen.findByTestId('cap-sunburst')).getAttribute('data-data')!)
    expect(leafSum(sun)).toBe(999)
    // le drill reste câblé (onSelect présent).
    expect(screen.getByTestId('cap-sunburst')).toHaveAttribute('data-clickable', 'true')
  })

  it('AC5 — dégradé volume (grain sauté) + filtre user ⇒ cube verbatim (999) + drill ACTIF, PAS de pilule grisée', async () => {
    // 60 k–100 k : donneesVolumineuses + obsFiltrables=[] (grain sauté) MAIS filterable (pas encore tooLarge).
    renderCompo({ donneesVolumineuses: true, obsFiltrables: [], filterable: true, filters: { annee: { min: 2000, max: null } } })
    const sun = JSON.parse((await screen.findByTestId('cap-sunburst')).getAttribute('data-data')!)
    // arbre `/structure` servi verbatim (re-dérivation impossible, matière grain-ligne absente).
    expect(leafSum(sun)).toBe(999)
    // drill `taxo` TOUJOURS actif (le cube est présent) + AUCUNE pilule grisée (≠ cartes statuts 18-35 :
    // la composition garde son chip de drill via unfilteredHint+coexistChipWithHint, pas la pilule).
    expect(screen.getByTestId('cap-sunburst')).toHaveAttribute('data-clickable', 'true')
    expect(screen.queryByTestId('non-filtre-sunburstTaxo')).toBeNull()
    expect(screen.queryByTestId('non-filtre-treemapTaxo')).toBeNull()
  })

  it('AC2 — taxon servi SANS filtre ⇒ cube verbatim (999), pas de re-dérivation inutile', async () => {
    renderCompo({ donneesVolumineuses: false, obsFiltrables: OBS, filterable: true, filters: {} })
    const sun = JSON.parse((await screen.findByTestId('cap-sunburst')).getAttribute('data-data')!)
    expect(leafSum(sun)).toBe(999)
  })
})

// ─── Story opt-in #4 : interactivité PAR CARTE en mode dégradé volume + opt-in ──────────
// Le garde-fou anti-mensonge (AC5) : en opt-in (override serveur ré-armé, `filterable` global
// TOUJOURS faux car le grain-ligne client reste sauté), seules les cartes SERVER-BACKED
// (re-fetch 17-7 résolu : annuels/statuts/phéno) redeviennent interactives — badge + clic +
// infobulle. Les cartes VERBATIM (composition/sankey/bump/calendrier/funnel/heatmap : aucune
// voie de re-filtrage en dégradé) RESTENT honnêtement en lecture seule (pilule « Lecture seule »,
// jamais cliquables). On prouve les DEUX faces sur le MÊME rendu opt-in.
describe('FicheTaxonCrossFilterBinding — interactivité par carte en opt-in dégradé (story opt-in #4)', () => {
  const SERVER_STATS: TaxonStatsPayload = {
    kpi: { nb_obs: 42, nb_especes: 3, an_min: 2010, an_max: 2025, nb_zones: 1 },
    pheno: [{ mois_obs: 5, nb_obs: 42 }],
    annuel: [{ an_obs: 2020, nb_obs: 42, nb_especes: 3 }],
    decouvertes: [{ an_obs: 2020, nb_especes: 3 }],
    anMois: [],
    donneesVolumineuses: true,
  }
  const SERVER_STATUTS: TaxonStatutsCubePayload = {
    especes: [{ cd_ref: '9', group2_inpn: 'Oiseaux', lrCode: 'VU', protege: true, znieff: false, annees: [] }],
  }
  const STRUCT: TaxonStructureCubePayload = {
    especes: [{ cd_ref: '9', group2_inpn: 'Oiseaux', annees: [] } as never],
    saisonnaliteGroupe: [
      { mois_obs: 5, group2_inpn: 'Oiseaux', nb_obs: 20 },
      { mois_obs: 5, group2_inpn: 'Mammifères', nb_obs: 8 },
    ],
  }

  // Rendu DÉGRADÉ. `optIn` ⇒ override serveur RÉSOLU (stats + statutsCube non null) + `readOnlyReason`
  // null (la lecture seule stricte 18-42 est levée par l'opt-in). Sans `optIn` ⇒ override inactif +
  // `readOnlyReason='tooLarge'` (lecture seule stricte, AC6 dégradé-sans-opt-in inchangé).
  function renderOptIn(statsOrder: string[], optIn: boolean, filters?: Partial<FicheFilterState>) {
    const visible = Object.fromEntries(statsOrder.map((k) => [k, true]))
    return render(
      <FicheStoreProvider ordreFiche={[]}
        context="taxon"
        rows={ROWS}
        statsOrder={statsOrder}
        visibleStats={visible}
        filters={filters ? { ...EMPTY_FICHE_FILTERS, ...filters } : undefined}
      >
        <FicheTaxonCrossFilterBinding affichage={affichageFicheDeTest('taxon')}
          donneesVolumineuses
          stats={STATS}
          filterable={false}
          readOnlyReason={optIn ? null : 'tooLarge'}
          rang="famille"
          cdRefNum={10000}
          lbNom="Paridae"
          maillesEndpoint="/api/taxons/famille/10000/mailles"
          mapAriaLabel="Carte"
          cubeStatuts={SERVER_STATUTS}
          cubeStructure={STRUCT}
          serverOverride={
            optIn ? { active: true, stats: SERVER_STATS, statutsCube: SERVER_STATUTS } : null
          }
        />
      </FicheStoreProvider>,
    )
  }

  it('AC2/AC3/AC4 — carte SERVER-BACKED (listesRouges) ⇒ cliquable + PAS de pilule « Lecture seule »', () => {
    renderOptIn(['fiche.kpi', 'listesRouges'], true, { listeRouge: 'VU' })
    // handler de clic produit MALGRÉ `filterable` global faux (interactivité par carte) → infobulle restaurée.
    expect(screen.getByTestId('cap-redlist')).toHaveAttribute('data-clickable', 'true')
    // pas de signal mensonger sur une carte redevenue interactive : elle REFLÈTE le filtre.
    expect(screen.queryByTestId('non-filtre-listesRouges')).toBeNull()
  })

  it('AC5 — carte VERBATIM (sunburstTaxo) + filtre posé ⇒ INERTE + pilule « Non filtré » honnête', () => {
    // ⚠️ Le cas que la règle générale ne doit PAS perdre : en opt-in armé, `readOnlyReason` global
    // est `null` mais la carte est servie VERBATIM alors que la barre de filtres EXISTE. C'est le
    // seul régime où la pilule est vraiment nécessaire — la brancher sur le seul « grain absent »
    // la ferait disparaître ici, en silence.
    renderOptIn(['fiche.kpi', 'sunburstTaxo'], true, { listeRouge: 'VU' })
    expect(screen.getByTestId('cap-sunburst')).toHaveAttribute('data-clickable', 'false')
    expect(screen.getByTestId('non-filtre-sunburstTaxo')).toBeInTheDocument()
  })

  // ⛔ **`fiche.repartitionLr` est VERBATIM en opt-in armé, et c'est VOULU** : son memo refuse
  // délibérément `serverStatutsEspeces`, qui a l'axe `listeRouge` appliqué CÔTÉ SERVEUR — le
  // servir rétablirait l'auto-filtrage par la porte de derrière. Elle appartient donc à
  // `OPTIN_VERBATIM_READONLY_KEYS`, et son omission était MUETTE et bornée à ce seul régime :
  // `readOnlyReason` global est `null`, `serverBacked` rend `grainSkippedBase` faux ⇒ aucune
  // pilule, et la branche `else` rendait un `FicheChipBadge filterable={false}` qui rend `null`
  // par contrat. Des chiffres NON filtrés à côté de cartes filtrées, sans un seul signal.
  // Relevé en revue adverse.
  it('AC5 bis — `fiche.repartitionLr` (VERBATIM par contrat) porte sa pilule en opt-in armé', () => {
    renderOptIn(['fiche.kpi', 'fiche.repartitionLr'], true, { listeRouge: 'VU' })
    expect(screen.getByTestId('non-filtre-fiche.repartitionLr')).toBeInTheDocument()
  })

  it('AC1 — carte VERBATIM en opt-in SANS filtre posé ⇒ aucune pilule (rien à signaler)', () => {
    renderOptIn(['fiche.kpi', 'sunburstTaxo'], true)
    expect(screen.queryByTestId('non-filtre-sunburstTaxo')).toBeNull()
  })

  it('AC5 — sankey/bump/heatmap/treemap restent INERTES en opt-in (jamais cliquables-mais-inertes)', () => {
    renderOptIn(['fiche.kpi', 'sankeyGroupesStatuts', 'bumpStatutsLR', 'heatmapGroupe', 'treemapTaxo'], true)
    expect(screen.getByTestId('cap-sankey')).toHaveAttribute('data-clickable', 'false')
    expect(screen.getByTestId('cap-bump')).toHaveAttribute('data-clickable', 'false')
    expect(screen.getByTestId('cap-heatmap')).toHaveAttribute('data-clickable', 'false')
    expect(screen.getByTestId('cap-treemap-taxo')).toHaveAttribute('data-clickable', 'false')
  })

  it('AC6 — dégradé SANS opt-in : listesRouges N\'est PAS interactive, et AUCUNE pilule (AC1)', () => {
    // 18-42 est RENVERSÉ sur la pilule (aucun filtre n'est posable), conservé sur l'affordance.
    renderOptIn(['fiche.kpi', 'listesRouges'], false)
    expect(screen.getByTestId('cap-redlist')).toHaveAttribute('data-clickable', 'false')
    expect(document.querySelector('[data-testid^="non-filtre-"]')).toBeNull()
  })
})

// ─── Story 18-54 : funnelFraicheur métrique-adaptatif (re-dérive espèces / repli verbatim obs) ──
describe('FicheTaxonCrossFilterBinding — funnelFraicheur métrique-adaptatif (story 18-54)', () => {
  const CY = new Date().getFullYear()
  const FUNNEL_ORDER = ['funnelFraicheur']
  const FUNNEL_VISIBLE = { funnelFraicheur: true }

  // Repli verbatim P-VOL — payload `/annuel` (buildFunnelCohortsFromAnnuel) : CY (5) + CY-3 (10) ∈ 10a/5a,
  // CY-20 (100) seulement dans l'historique ⇒ total=115, 10a=15, 5a=15, ya=5 (somme nb_obs, OBSERVATIONS).
  const STATS_FUNNEL: TaxonStatsPayload = {
    ...STATS,
    annuel: [
      { an_obs: CY, nb_obs: 5 },
      { an_obs: CY - 3, nb_obs: 10 },
      { an_obs: CY - 20, nb_obs: 100 },
    ],
  }

  function mk(over: Partial<ObservationFiltrableRow>): ObservationFiltrableRow {
    return {
      type_territoire: 'com', code_zone: '80001', nom_zone: 'A', an_obs: CY, mois_obs: 6, cd_ref: '1',
      nom_valide: 'Sp1', nom_vern: null, group1_inpn: null, group2_inpn: null, ordre: null, famille: null,
      classe: null, phylum: null, regne: null, nb_obs: 1, ...over,
    }
  }

  function Seed({ rows }: { rows: ObservationFiltrableRow[] }) {
    const setObsFiltrables = useFicheStore((s) => s.setObsFiltrables)
    React.useEffect(() => { setObsFiltrables(rows, {}) }, [setObsFiltrables, rows])
    return null
  }

  function renderFunnel(opts: {
    obsFiltrables: ObservationFiltrableRow[]
    filterable: boolean
    donneesVolumineuses?: boolean
    filters?: Record<string, unknown>
  }) {
    const filters = { ...EMPTY_FICHE_FILTERS, ...(opts.filters ?? {}) }
    return render(
      <FicheStoreProvider ordreFiche={[]} context="taxon" rows={ROWS} statsOrder={FUNNEL_ORDER} visibleStats={FUNNEL_VISIBLE} filters={filters}>
        <Seed rows={opts.obsFiltrables} />
        <FicheTaxonCrossFilterBinding affichage={affichageFicheDeTest('taxon')}
          donneesVolumineuses={opts.donneesVolumineuses ?? false}
          stats={STATS_FUNNEL}
          filterable={opts.filterable}
          rang="classe"
          cdRefNum={10000}
          lbNom="Aves"
          maillesEndpoint="/api/taxons/classe/10000/mailles"
          mapAriaLabel="Carte"
        />
      </FicheStoreProvider>,
    )
  }

  const cohorts = () => JSON.parse(screen.getByTestId('cap-funnel').getAttribute('data-data')!)

  // 3 espèces : sp1 (CY, Oiseaux) ∈ toutes fenêtres ; sp2 (CY-7, Oiseaux) ∈ 10a/hist (PAS 5a) ;
  // sp3 (CY-8, Mammifères) ∈ 10a/hist (PAS 5a). ⇒ total=3, 10a=3, 5a=1, ya=1.
  const OBS_3SP = () => [
    mk({ cd_ref: '1', an_obs: CY, group2_inpn: 'Oiseaux' }),
    mk({ cd_ref: '2', an_obs: CY - 7, group2_inpn: 'Oiseaux' }),
    mk({ cd_ref: '3', an_obs: CY - 8, group2_inpn: 'Mammifères' }),
  ]

  it('AC3/AC5 — SERVI (grain présent) ⇒ metricType=especes + cohortes d\'ESPÈCES DISTINCTES re-dérivées', async () => {
    renderFunnel({ obsFiltrables: OBS_3SP(), filterable: true })
    await screen.findByTestId('cap-funnel')
    expect(screen.getByTestId('cap-funnel')).toHaveAttribute('data-metric', 'especes')
    // espèces distinctes (pas un volume nb_obs) : total=3, 10a=3, 5a=1, ya=1.
    expect(cohorts()).toEqual({ total_historique: 3, depuis_10_ans: 3, depuis_5_ans: 1, cette_annee: 1 })
    // display-only : jamais cliquable. Pas de pilule (grain servi ⇒ la carte reflète les filtres).
    expect(screen.getByTestId('cap-funnel')).toHaveAttribute('data-clickable', 'false')
    expect(screen.queryByTestId('non-filtre-funnelFraicheur')).toBeNull()
  })

  it('AC3 — un filtre NON-année (groupe) recompose les 4 étages (preuve re-dérivation)', async () => {
    renderFunnel({ obsFiltrables: OBS_3SP(), filterable: true, filters: { groupe: ['Oiseaux'] } })
    await screen.findByTestId('cap-funnel')
    // Restreint à Oiseaux : sp1 (CY) + sp2 (CY-7) ⇒ total=2, 10a=2, 5a=1 (sp1), ya=1 (sp1).
    expect(cohorts()).toEqual({ total_historique: 2, depuis_10_ans: 2, depuis_5_ans: 1, cette_annee: 1 })
  })

  it('AC5/AC6 — DÉGRADÉ volume (grain sauté) + filtre user ⇒ repli verbatim observations + UNE pilule', async () => {
    renderFunnel({ obsFiltrables: [], filterable: false, donneesVolumineuses: true, filters: { temporal: 6 } })
    await screen.findByTestId('cap-funnel')
    expect(screen.getByTestId('cap-funnel')).toHaveAttribute('data-metric', 'observations')
    // buildFunnelCohortsFromAnnuel(STATS_FUNNEL.annuel) — VOLUME d'observations (somme nb_obs).
    expect(cohorts()).toEqual({ total_historique: 115, depuis_10_ans: 15, depuis_5_ans: 15, cette_annee: 5 })
    expect(document.querySelectorAll('[data-testid="non-filtre-funnelFraicheur"]')).toHaveLength(1)
  })

  it('AC5 (story backlog-pilule-etat-unique) — DÉGRADÉ volume SANS filtre user ⇒ AUCUNE pilule', async () => {
    // ⚠️ Le défaut nommé de la story : `funnelGrainSkipped` était le seul drapeau BARE (sans garde
    // `isFicheFilterUserEmpty`) branché sur la pilule ⇒ double pilule PERMANENTE, sur un taxon dense,
    // sans qu'aucun filtre soit posé. La garde est désormais dans `pilulesEtat`, pas par carte.
    renderFunnel({ obsFiltrables: [], filterable: false, donneesVolumineuses: true, filters: {} })
    await screen.findByTestId('cap-funnel')
    expect(document.querySelector('[data-testid^="non-filtre-"]')).toBeNull()
  })

  it('AC4 (Piège #1) — excludeIncompleteYear=true ⇒ la cohorte cette_annee compte QUAND MÊME l\'année en cours', async () => {
    // 1 espèce vue uniquement en CY + flag d'exclusion d'année en cours posé. Si `currentYear` était passé
    // aux opts du moteur, ficheBaseUniverse amputerait CY ⇒ cette_annee=0. Il ne l'est PAS (parité territoire).
    const obs = [mk({ cd_ref: '9', an_obs: CY, group2_inpn: 'Oiseaux' })]
    renderFunnel({ obsFiltrables: obs, filterable: true, filters: { excludeIncompleteYear: true } })
    await screen.findByTestId('cap-funnel')
    expect(cohorts().cette_annee).toBe(1)
    expect(cohorts().total_historique).toBe(1)
  })

  it('AC3 — axe ANNÉE neutralisé (excludeAxis:\'annee\') : borne/SET ne changent PAS les cohortes ; mois OUI', async () => {
    // sp1 CY-8 (mois 6, ∈ 10a, pas 5a) ; sp2 CY (mois 3, ∈ toutes).
    const obs = [
      mk({ cd_ref: '1', an_obs: CY - 8, mois_obs: 6, group2_inpn: 'Oiseaux' }),
      mk({ cd_ref: '2', an_obs: CY, mois_obs: 3, group2_inpn: 'Mammifères' }),
    ]
    // baseline (aucun filtre) : total=2, 10a=2, 5a=1 (sp2), ya=1 (sp2).
    const baseline = { total_historique: 2, depuis_10_ans: 2, depuis_5_ans: 1, cette_annee: 1 }

    const { unmount } = renderFunnel({ obsFiltrables: obs, filterable: true })
    await screen.findByTestId('cap-funnel')
    expect(cohorts()).toEqual(baseline)
    unmount()

    // BORNE annee min=CY-2 : si non neutralisée, sp1 (CY-8) tomberait ⇒ total=1. Neutralisée ⇒ baseline INCHANGÉ.
    const r2 = renderFunnel({ obsFiltrables: obs, filterable: true, filters: { annee: { min: CY - 2, max: null } } })
    await screen.findByTestId('cap-funnel')
    expect(cohorts()).toEqual(baseline)
    r2.unmount()

    // SET selectedAnnees=[CY] : si non neutralisé, ne garderait que sp2 ⇒ total=1. Neutralisé ⇒ baseline INCHANGÉ.
    const r3 = renderFunnel({ obsFiltrables: obs, filterable: true, filters: { selectedAnnees: [CY] } })
    await screen.findByTestId('cap-funnel')
    expect(cohorts()).toEqual(baseline)
    r3.unmount()

    // Filtre MOIS=6 (NON-année) : DOIT recomposer ⇒ seul sp1 (mois 6) ⇒ total=1, 10a=1, 5a=0, ya=0.
    renderFunnel({ obsFiltrables: obs, filterable: true, filters: { temporal: 6 } })
    await screen.findByTestId('cap-funnel')
    expect(cohorts()).toEqual({ total_historique: 1, depuis_10_ans: 1, depuis_5_ans: 0, cette_annee: 0 })
  })
})

// ─── Story S2 : câblage gestuel `onSelect` + terminal `no-op` (≠ undefined) ───────────
// AC7 — pour chacun des 7 charts taxo-drillables : (a) état INTERACTIF non-terminal ⇒ handler DÉFINI
// et un clic simulé POSE le bon maillon (descente via applyFilterEvent) ; (b) état INTERACTIF terminal
// (filtres posés jusqu'au `terminalRangFor` du chart, S1) ⇒ handler DÉFINI (≠ undefined) ET un clic
// simulé NE POSE AUCUN maillon de descente (`no-op`) ; (c) mode dégradé/lecture seule ⇒ `undefined`
// toléré (parité existant). Lecture de l'état via un PROBE abonné au store (`useFicheStore`).
describe('FicheTaxonCrossFilterBinding — drill gestuel + terminal no-op (story S2, AC7)', () => {
  // Cube ≥ 2 groupes `group2_inpn` ⇒ les 5 charts « par groupe » passent le gate de cardinalité
  // runtime (gatedOutStatKeys) ; especes hiérarchisées ⇒ sunburst/treemap rendent.
  const S2_STRUCTURE: TaxonStructureCubePayload = {
    especes: [
      { cd_ref: '1', nom_valide: 'Parus major', nom_vern: null, group2_inpn: 'Oiseaux', famille: 'Paridae', ordre: 'Passeriformes', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia', annees: [{ an_obs: 2020, nb_obs: 10 }] },
      { cd_ref: '2', nom_valide: 'Vulpes vulpes', nom_vern: null, group2_inpn: 'Mammifères', famille: 'Canidae', ordre: 'Carnivora', classe: 'Mammalia', phylum: 'Chordata', regne: 'Animalia', annees: [{ an_obs: 2020, nb_obs: 5 }] },
    ],
    saisonnaliteGroupe: [
      { mois_obs: 5, group2_inpn: 'Oiseaux', nb_obs: 20 },
      { mois_obs: 5, group2_inpn: 'Mammifères', nb_obs: 8 },
    ],
  }

  // PROBE abonné au store : expose les axes de filtre après chaque clic (descente vs no-op).
  function FilterProbe() {
    const filters = useFicheStore((s) => s.filters)
    return (
      <div
        data-testid="probe"
        data-groupe={JSON.stringify(filters.groupe ?? null)}
        data-taxo={JSON.stringify(filters.taxo ?? null)}
        data-taxocol={filters.taxoCol ?? ''}
        data-annees={JSON.stringify(filters.selectedAnnees ?? null)}
      />
    )
  }

  // rang `phylum` : chaîne = [classe, group2, ordre, famille] ⇒ `famille` et `nom_valide` (hors
  // chaîne) sont des terminaux ATTEIGNABLES (un rang feuille comme `famille` les rendrait inatteignables).
  function renderS2(statKey: string, filtersOver: Partial<FicheFilterState> = {}, filterable = true) {
    return render(
      <FicheStoreProvider ordreFiche={[]}
        context="taxon"
        rows={ROWS}
        statsOrder={[statKey]}
        visibleStats={{ [statKey]: true }}
        filters={{ ...EMPTY_FICHE_FILTERS, ...filtersOver }}
      >
        <FilterProbe />
        <FicheTaxonCrossFilterBinding affichage={affichageFicheDeTest('taxon')}
          donneesVolumineuses={false}
          stats={STATS}
          filterable={filterable}
          rang="phylum"
          cdRefNum={10000}
          lbNom="Chordata"
          maillesEndpoint="/api/taxons/phylum/10000/mailles"
          mapAriaLabel="Carte"
          cubeStructure={S2_STRUCTURE}
        />
      </FicheStoreProvider>,
    )
  }

  const groupe = () => JSON.parse(screen.getByTestId('probe').getAttribute('data-groupe')!)
  const taxo = () => JSON.parse(screen.getByTestId('probe').getAttribute('data-taxo')!)
  const taxoCol = () => screen.getByTestId('probe').getAttribute('data-taxocol')
  const annees = () => JSON.parse(screen.getByTestId('probe').getAttribute('data-annees')!)

  // Les 5 charts « par groupe » (descente = axe `groupe`). Terminal `famille` SAUF swarm (`nom_valide`).
  const GROUPE_CHARTS: { key: string; testid: string; terminalFilters: Partial<FicheFilterState> }[] = [
    { key: 'heatmapGroupe', testid: 'cap-heatmap', terminalFilters: { taxo: ['Aramus'], taxoCol: 'famille' } },
    { key: 'groupes', testid: 'cap-groupes', terminalFilters: { taxo: ['Aramus'], taxoCol: 'famille' } },
    { key: 'pieGroupes', testid: 'cap-pie-groupes', terminalFilters: { taxo: ['Aramus'], taxoCol: 'famille' } },
    { key: 'swarmplotEspeces', testid: 'cap-swarm', terminalFilters: { taxo: ['Parus major'], taxoCol: 'nom_valide' } },
  ]

  it.each(GROUPE_CHARTS)(
    '$key : non-terminal ⇒ handler défini + clic POSE le maillon groupe (descente)',
    ({ key, testid }) => {
      renderS2(key)
      const el = screen.getByTestId(testid)
      expect(el).toHaveAttribute('data-clickable', 'true')
      expect(groupe()).toBeNull() // plancher
      fireEvent.click(el)
      // descente : maillon group2 posé via applyFilterEvent. Mono-valeur ⇒ l'axe `groupe` est
      // normalisé en SCALAIRE par `reduceByMode` (≠ l'axe `taxo` toujours tableau).
      expect(groupe()).toBe('Oiseaux')
    },
  )

  it.each(GROUPE_CHARTS)(
    '$key : terminal ⇒ handler DÉFINI (≠ undefined) ET clic = no-op (aucune descente)',
    ({ key, testid, terminalFilters }) => {
      renderS2(key, terminalFilters)
      const el = screen.getByTestId(testid)
      // AC1/AC3 — handler vivant au terminal (plus de `onSelect=undefined`).
      expect(el).toHaveAttribute('data-clickable', 'true')
      fireEvent.click(el)
      // AC3 — no-op : AUCUN maillon `groupe` posé (l'axe taxo terminal reste intact, orthogonal).
      expect(groupe()).toBeNull()
    },
  )

  // sunburstTaxo (descente = axe `taxo`, terminal `famille`).
  it('sunburstTaxo : non-terminal ⇒ handler défini + clic POSE le maillon taxo (descente)', () => {
    renderS2('sunburstTaxo')
    const el = screen.getByTestId('cap-sunburst')
    expect(el).toHaveAttribute('data-clickable', 'true')
    expect(taxo()).toBeNull()
    fireEvent.click(el)
    expect(taxo()).toEqual(['Helicidae'])
    expect(taxoCol()).toBe('famille')
  })

  it('sunburstTaxo : terminal (famille) ⇒ handler DÉFINI ET clic = no-op (taxo inchangé)', () => {
    renderS2('sunburstTaxo', { taxo: ['Aramus'], taxoCol: 'famille' })
    const el = screen.getByTestId('cap-sunburst')
    expect(el).toHaveAttribute('data-clickable', 'true')
    fireEvent.click(el)
    // no-op : le clic n'aurait posé `Helicidae` que via une descente ; l'état terminal reste intact.
    expect(taxo()).toEqual(['Aramus'])
    expect(taxoCol()).toBe('famille')
  })

  // treemapTaxo (geste STRUCTUREL `onNodeSelect`, terminal `nom_valide`).
  it('treemapTaxo : non-terminal ⇒ onNodeSelect défini + clic POSE le maillon taxo (descente)', () => {
    renderS2('treemapTaxo')
    const el = screen.getByTestId('cap-treemap-taxo')
    expect(el).toHaveAttribute('data-clickable', 'true')
    expect(taxo()).toBeNull()
    fireEvent.click(el)
    expect(taxo()).toEqual(['Helicidae'])
    expect(taxoCol()).toBe('famille')
  })

  it('treemapTaxo : terminal (espèce) ⇒ onNodeSelect DÉFINI ET clic = no-op (taxo inchangé)', () => {
    renderS2('treemapTaxo', { taxo: ['Parus major'], taxoCol: 'nom_valide' })
    const el = screen.getByTestId('cap-treemap-taxo')
    expect(el).toHaveAttribute('data-clickable', 'true')
    fireEvent.click(el)
    expect(taxo()).toEqual(['Parus major'])
    expect(taxoCol()).toBe('nom_valide')
  })

  // evolutionGroupes (AC6) : axe GROUPE gated au terminal ; axe ANNÉE orthogonal TOUJOURS actif.
  it('evolutionGroupes : non-terminal ⇒ onSelectGroupe pose le maillon groupe (descente)', () => {
    renderS2('evolutionGroupes')
    expect(screen.getByTestId('cap-evolution-groupes')).toHaveAttribute('data-clickable-groupe', 'true')
    fireEvent.click(screen.getByTestId('cap-evolution-groupe-btn'))
    expect(groupe()).toBe('Oiseaux') // mono-valeur ⇒ scalaire (cf. axe groupe)
  })

  it('evolutionGroupes : terminal ⇒ onSelectGroupe DÉFINI mais no-op (pas de descente groupe)', () => {
    renderS2('evolutionGroupes', { taxo: ['Aramus'], taxoCol: 'famille' })
    expect(screen.getByTestId('cap-evolution-groupes')).toHaveAttribute('data-clickable-groupe', 'true')
    fireEvent.click(screen.getByTestId('cap-evolution-groupe-btn'))
    expect(groupe()).toBeNull()
  })

  it('evolutionGroupes : onSelectYear (axe année orthogonal) reste ACTIF même au terminal groupe (AC6)', () => {
    renderS2('evolutionGroupes', { taxo: ['Aramus'], taxoCol: 'famille' })
    expect(screen.getByTestId('cap-evolution-groupes')).toHaveAttribute('data-clickable-year', 'true')
    expect(annees()).toEqual([]) // défaut EMPTY_FICHE_FILTERS.selectedAnnees = []
    fireEvent.click(screen.getByTestId('cap-evolution-year-btn'))
    // l'année se pose (surlignage `anneeSelect`) quel que soit le niveau de drill groupe.
    expect(annees()).toEqual([2020])
  })

  // AC1 (réserve) — mode dégradé/lecture seule : `promotedSelect` → undefined ⇒ handler ABSENT,
  // LÉGITIME (coupure de volume, distincte de la coupure terminale rejetée). Non forcé en no-op.
  it('mode lecture seule (filterable=false) ⇒ handler undefined toléré (parité existant, pas de no-op forcé)', () => {
    renderS2('groupes', {}, false)
    expect(screen.getByTestId('cap-groupes')).toHaveAttribute('data-clickable', 'false')
  })
})

// ─── Story S3 (ADR-18Cx-01 D3/D4) : zoom au currentCol + grisage terminal (AC9) ────────
// Couvre `groupes` (terminal famille) + `swarmplotEspeces` (terminal nom_valide). Asserte sur la
// DÉRIVATION (props rendues), pas le pixel : (a) zoom ordre, (b) terminal famille fratrie parent
// immédiat >1, (c) active-node = selectedNode, (d) plancher group2 inchangé.
describe('FicheTaxonCrossFilterBinding — zoom currentCol + grisage terminal (story S3, AC9)', () => {
  // Grain dénormalisé : Gastéropodes a 2 ordres ; Stylommatophora a 2 familles (Helicidae 2 espèces,
  // Hygromiidae) ; Architaenioglossa 1 famille (Viviparidae) ; Bivalves = 2e group2 (gate cardinalité).
  const OBS_TAXO: ObservationFiltrableRow[] = [
    { type_territoire: 'com', code_zone: '80001', nom_zone: 'A', an_obs: 2020, mois_obs: 5, cd_ref: '1', nom_valide: 'Helix pomatia', nom_vern: 'Escargot', group1_inpn: null, group2_inpn: 'Gastéropodes', ordre: 'Stylommatophora', famille: 'Helicidae', classe: null, phylum: null, regne: null, nb_obs: 100 },
    { type_territoire: 'com', code_zone: '80001', nom_zone: 'A', an_obs: 2020, mois_obs: 6, cd_ref: '5', nom_valide: 'Cornu aspersum', nom_vern: null, group1_inpn: null, group2_inpn: 'Gastéropodes', ordre: 'Stylommatophora', famille: 'Helicidae', classe: null, phylum: null, regne: null, nb_obs: 60 },
    { type_territoire: 'com', code_zone: '80001', nom_zone: 'A', an_obs: 2020, mois_obs: 6, cd_ref: '2', nom_valide: 'Hygromia cinctella', nom_vern: null, group1_inpn: null, group2_inpn: 'Gastéropodes', ordre: 'Stylommatophora', famille: 'Hygromiidae', classe: null, phylum: null, regne: null, nb_obs: 40 },
    { type_territoire: 'com', code_zone: '80001', nom_zone: 'A', an_obs: 2020, mois_obs: 5, cd_ref: '3', nom_valide: 'Viviparus viviparus', nom_vern: null, group1_inpn: null, group2_inpn: 'Gastéropodes', ordre: 'Architaenioglossa', famille: 'Viviparidae', classe: null, phylum: null, regne: null, nb_obs: 10 },
    { type_territoire: 'com', code_zone: '80001', nom_zone: 'A', an_obs: 2020, mois_obs: 7, cd_ref: '4', nom_valide: 'Unio crassus', nom_vern: null, group1_inpn: null, group2_inpn: 'Bivalves', ordre: 'Unionida', famille: 'Unionidae', classe: null, phylum: null, regne: null, nb_obs: 5 },
  ]
  // Cube saisonnalité ≥2 group2 → passe le gate de cardinalité (groupes/swarm rendus).
  const CUBE: TaxonStructureCubePayload = {
    especes: [],
    saisonnaliteGroupe: [
      { mois_obs: 5, group2_inpn: 'Gastéropodes', nb_obs: 210 },
      { mois_obs: 7, group2_inpn: 'Bivalves', nb_obs: 5 },
    ],
  }

  function SeedObs({ rows }: { rows: ObservationFiltrableRow[] }) {
    const setObsFiltrables = useFicheStore((s) => s.setObsFiltrables)
    React.useEffect(() => { setObsFiltrables(rows, {}) }, [setObsFiltrables, rows])
    return null
  }

  function renderS3(statKey: string, filtersOver: Partial<FicheFilterState>) {
    const filters = { ...EMPTY_FICHE_FILTERS, ...filtersOver }
    return render(
      <FicheStoreProvider ordreFiche={[]} context="taxon" rows={ROWS} statsOrder={[statKey]} visibleStats={{ [statKey]: true }} filters={filters}>
        <SeedObs rows={OBS_TAXO} />
        <FicheTaxonCrossFilterBinding affichage={affichageFicheDeTest('taxon')}
          donneesVolumineuses={false}
          stats={STATS}
          filterable
          rang="phylum"
          cdRefNum={10000}
          lbNom="Mollusca"
          maillesEndpoint="/api/taxons/phylum/10000/mailles"
          mapAriaLabel="Carte"
          cubeStructure={CUBE}
        />
      </FicheStoreProvider>,
    )
  }

  const ids = (testid: string) =>
    JSON.parse(screen.getByTestId(testid).getAttribute('data-bubbles')!).map((b: { id: string }) => b.id)

  it('AC9(d) — plancher (aucun axe) ⇒ bulles = group2 (inchangé) + activeGroupe nul', () => {
    renderS3('groupes', {})
    expect(ids('cap-groupes').sort()).toEqual(['Bivalves', 'Gastéropodes'])
    expect(screen.getByTestId('cap-groupes').getAttribute('data-active')).toBe('null')
  })

  it('AC9(a) — niveau ordre posé ⇒ bulles = ORDRES sous Gastéropodes (clés ≠ group2)', () => {
    renderS3('groupes', { groupe: 'Gastéropodes', taxo: ['Stylommatophora'], taxoCol: 'ordre' })
    expect(ids('cap-groupes').sort()).toEqual(['Architaenioglossa', 'Stylommatophora'])
  })

  it('AC9(c) — active-node = selectedNode au niveau courant (ordre) ⇒ 1 nœud non-grisé', () => {
    renderS3('groupes', { groupe: 'Gastéropodes', taxo: ['Stylommatophora'], taxoCol: 'ordre' })
    expect(JSON.parse(screen.getByTestId('cap-groupes').getAttribute('data-active')!)).toBe('Stylommatophora')
  })

  it('AC9(b) — terminal famille ⇒ fratrie du PARENT IMMÉDIAT (>1), selectedNode inclus, PAS toutes les familles du group2 racine', () => {
    renderS3('groupes', { groupe: 'Gastéropodes', taxo: ['Helicidae'], taxoCol: 'famille' })
    const fam = ids('cap-groupes')
    expect(fam.length).toBeGreaterThan(1) // jamais un singleton effondré (D3)
    expect(fam).toContain('Helicidae') // selectedNode présent
    expect(fam).toContain('Hygromiidae') // sœur sous Stylommatophora
    expect(fam).not.toContain('Viviparidae') // sous Architaenioglossa (autre ordre) ⇒ EXCLUE (anti-cohorte-large)
    // active-node = la famille cliquée (garde sa couleur, frères grisés — D4)
    expect(JSON.parse(screen.getByTestId('cap-groupes').getAttribute('data-active')!)).toBe('Helicidae')
  })

  it('AC9 — swarmplotEspeces terminal nom_valide ⇒ fratrie = espèces sous la même famille (>1), espèce active', () => {
    renderS3('swarmplotEspeces', { groupe: 'Gastéropodes', taxo: ['Helix pomatia'], taxoCol: 'nom_valide' })
    const points = JSON.parse(screen.getByTestId('cap-swarm').getAttribute('data-data')!) as Array<{ groupe: string; nomValide: string }>
    const noms = points.map((p) => p.nomValide).sort()
    expect(noms).toEqual(['Cornu aspersum', 'Helix pomatia']) // 2 espèces sous Helicidae, pas Hygromia
    expect(JSON.parse(screen.getByTestId('cap-swarm').getAttribute('data-active')!)).toBe('Helix pomatia')
  })
})

// ─── AC4 (story backlog-pilule-etat-unique) : radarComparaison suit la RÈGLE GÉNÉRALE ────────────
//
// ⚠️ Le radar était la carte-symptôme n°1 de la story : SEULE des 24 à ne pas recevoir de
// `readOnlyReason`, elle affichait « Filtres indisponibles » là où les 23 autres disaient « Lecture
// seule » — signal divergent pour un état identique. Le code a été aligné ; sans ces deux cas, rien
// ne le retenait aligné : le §Volume de test annonçait « + cas radar », il n'avait pas été écrit.
describe('FicheTaxonCrossFilterBinding — radarComparaison : même règle que les 23 autres (AC4)', () => {
  const RADAR_ORDER = ['radarComparaison']
  const RADAR_VISIBLE = { radarComparaison: true }

  function renderRadar(filters: Record<string, unknown>) {
    return render(
      <FicheStoreProvider ordreFiche={[]}
        context="taxon"
        rows={ROWS}
        statsOrder={RADAR_ORDER}
        visibleStats={RADAR_VISIBLE}
        filters={{ ...EMPTY_FICHE_FILTERS, ...filters }}
      >
        <FicheTaxonCrossFilterBinding affichage={affichageFicheDeTest('taxon')}
          donneesVolumineuses
          stats={STATS}
          filterable={false}
          rang="classe"
          cdRefNum={10000}
          lbNom="Aves"
          maillesEndpoint="/api/taxons/classe/10000/mailles"
          mapAriaLabel="Carte"
        />
      </FicheStoreProvider>,
    )
  }

  it('dégradé volume + filtre user ⇒ EXACTEMENT une pilule « Non filtré » (plus de signal divergent)', () => {
    renderRadar({ temporal: 6 })
    expect(document.querySelectorAll('[data-testid="non-filtre-radarComparaison"]')).toHaveLength(1)
    // Le libellé a11y est le CANONIQUE partagé — aucune surcharge par surface (AC6).
    expect(document.querySelector('[data-testid="non-filtre-radarComparaison"] [aria-label]'))
      .toHaveAttribute('aria-label', NON_FILTRE_ARIA)
  })

  it('dégradé volume SANS filtre user ⇒ AUCUNE pilule (la garde générale D5 s\'y applique aussi)', () => {
    renderRadar({})
    expect(document.querySelector('[data-testid^="non-filtre-"]')).toBeNull()
  })
})

// ─── Non-régression code-review : la CASCADE de la carte ne démasque pas un chip orphelin ───────
//
// ⚠️ Tant que la pilule dépendait du seul `readOnlyReason`, la branche `else` de la carte de
// répartition était INATTEIGNABLE en lecture seule stricte. La garde « filtre UTILISATEUR actif »
// l'a rendue atteignable — et le chip qui s'y trouve n'avait, seul de toutes les surfaces de fiche,
// aucun gate `filterable`. Sur un tenant dont le défaut admin pose une borne d'année, la carte
// servait alors un bouton « Supprimer le filtre » ACTIF dans un régime où la barre de filtres n'est
// pas rendue : le visiteur pouvait retirer la borne sans aucun moyen de la remettre.
describe('FicheTaxonCrossFilterBinding — carte : lecture seule stricte ⇒ ni pilule NI chip actif', () => {
  const ANNEE_ADMIN = 2000

  function renderCarte() {
    return render(
      <FicheStoreProvider ordreFiche={[]}
        context="taxon"
        rows={ROWS}
        statsOrder={['fiche.map']}
        visibleStats={{ 'fiche.map': true }}
        defautAnneeDebut={ANNEE_ADMIN}
      >
        <FicheTaxonCrossFilterBinding affichage={affichageFicheDeTest('taxon')}
          donneesVolumineuses
          stats={STATS}
          filterable={false}
          readOnlyReason="tooLarge"
          rang="classe"
          cdRefNum={10000}
          lbNom="Aves"
          maillesEndpoint="/api/taxons/classe/10000/mailles"
          mapAriaLabel="Carte"
        />
      </FicheStoreProvider>,
    )
  }

  it('le défaut admin de borne année ne fait apparaître NI pilule (AC1/AC3) NI affordance de retrait', () => {
    renderCarte()
    // AC1/AC3 — le défaut admin n'est pas un filtre utilisateur : aucune pilule.
    expect(document.querySelector('[data-testid^="non-filtre-"]')).toBeNull()
    // …et la branche `else` ne doit pas non plus offrir un retrait que rien ne permet de défaire.
    expect(screen.queryByRole('button', { name: /Supprimer le filtre/i })).toBeNull()
  })
})

// ─── Story `backlog-statuts-s4` — AC7/AC8 : le bloc ne se refiltre pas sur SON PROPRE axe ───
//
// ⚠️ **C'est LE test que la story exige nommément** : « Testé, pas laissé en évidence de couloir :
// l'échec passe la CI en vert (le bloc s'affiche, les chiffres sont cohérents, ils sont simplement
// inutiles). » Rien d'autre ne mord sur la disparition de `listeRouge: null` dans le memo — ni le
// type-checker, ni les tests de rendu du composant (qui reçoivent un modèle déjà calculé), ni les
// E2E (le serveur Playwright tourne sans DB, donc sans statuts).
//
// La vérification est de l'ordre du DIFFÉRENTIEL : on rend deux fois le MÊME bloc, avec et sans
// filtre sur son axe, et on exige que le texte soit IDENTIQUE. Un test qui n'assertait qu'un
// dénominateur en dur serait vert sur une fixture où le filtre ne retire rien.
//
// ⛔ **DEUX GARDES, DEUX PORTES — et pendant un temps une seule était réellement gardée.** Le memo
// porte l'auto-exclusion à DEUX endroits : (1) `listeRouge` exclu d'`anyAxis` (poser cet axe SEUL
// ne bascule pas vers la re-dérivation) et (2) `neutralized = { ...filters, listeRouge: null }`
// (quand un AUTRE axe déclenche la re-dérivation, l'axe possédé n'y entre pas). Les quatre
// premiers tests ci-dessous ne posent que `listeRouge` : `anyAxis` est donc faux, les deux rendus
// comparés retombent sur le cube VERBATIM, et `statutsFromRows` n'est JAMAIS appelé. Muter la
// garde (2) — l'« harmonisation » de `neutralized` sur `filters` par symétrie avec `statutsDerive`,
// c'est-à-dire le réflexe exact décrit au Debug Log n°2 de la story — les laissait TOUS VERTS.
// Mesuré en revue adverse. Le cas qui mord est le dernier : `listeRouge` **avec un second axe**.
describe('FicheTaxonCrossFilterBinding — auto-exclusion de `fiche.repartitionLr` (AC7/AC8)', () => {
  const OBS_LR: ObservationFiltrableRow[] = [
    { type_territoire: 'com', code_zone: '80021', nom_zone: 'A', an_obs: 2020, mois_obs: 6, cd_ref: '1', cd_ref_sp: '1', nom_valide: 'Sp1', nom_vern: null, group1_inpn: null, group2_inpn: 'Oiseaux', ordre: 'O', famille: 'F', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia', nb_obs: 10 },
    { type_territoire: 'com', code_zone: '80021', nom_zone: 'A', an_obs: 2020, mois_obs: 6, cd_ref: '2', cd_ref_sp: '2', nom_valide: 'Sp2', nom_vern: null, group1_inpn: null, group2_inpn: 'Oiseaux', ordre: 'O', famille: 'F', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia', nb_obs: 8 },
    { type_territoire: 'com', code_zone: '80021', nom_zone: 'A', an_obs: 2020, mois_obs: 6, cd_ref: '3', cd_ref_sp: '3', nom_valide: 'Sp3', nom_vern: null, group1_inpn: null, group2_inpn: 'Oiseaux', ordre: 'O', famille: 'F', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia', nb_obs: 6 },
    { type_territoire: 'com', code_zone: '80021', nom_zone: 'A', an_obs: 2020, mois_obs: 6, cd_ref: '4', cd_ref_sp: '4', nom_valide: 'Sp4', nom_vern: null, group1_inpn: null, group2_inpn: 'Oiseaux', ordre: 'O', famille: 'F', classe: 'Aves', phylum: 'Chordata', regne: 'Animalia', nb_obs: 4 },
  ]
  // 2 VU, 1 LC, 1 sans statut ⇒ 3 évaluées sur 4 présentes. Filtrer sur VU réduirait à 2/2.
  const STATUTS_LR: Record<string, StatutEspece> = {
    '1': { lrCode: 'VU', protege: false, znieff: false },
    '2': { lrCode: 'VU', protege: false, znieff: false },
    '3': { lrCode: 'LC', protege: false, znieff: false },
  }
  const CUBE_LR: TaxonStatutsCubePayload = {
    especes: [
      { cd_ref: '1', cd_ref_sp: '1', group2_inpn: 'Oiseaux', lrCode: 'VU', protege: false, znieff: false, annees: [] },
      { cd_ref: '2', cd_ref_sp: '2', group2_inpn: 'Oiseaux', lrCode: 'VU', protege: false, znieff: false, annees: [] },
      { cd_ref: '3', cd_ref_sp: '3', group2_inpn: 'Oiseaux', lrCode: 'LC', protege: false, znieff: false, annees: [] },
      { cd_ref: '4', cd_ref_sp: '4', group2_inpn: 'Oiseaux', lrCode: null, protege: false, znieff: false, annees: [] },
    ],
  }

  function SeedLr({ rows, statuts }: { rows: ObservationFiltrableRow[]; statuts: Record<string, StatutEspece> }) {
    const setObsFiltrables = useFicheStore((s) => s.setObsFiltrables)
    React.useEffect(() => { setObsFiltrables(rows, statuts) }, [setObsFiltrables, rows, statuts])
    return null
  }

  function renderRepartition(filtersOver: Partial<FicheFilterState>) {
    return render(
      <FicheStoreProvider ordreFiche={[]}
        context="taxon"
        rows={ROWS}
        statsOrder={['fiche.repartitionLr']}
        visibleStats={{ 'fiche.repartitionLr': true }}
        filters={{ ...EMPTY_FICHE_FILTERS, ...filtersOver }}
      >
        <SeedLr rows={OBS_LR} statuts={STATUTS_LR} />
        <FicheTaxonCrossFilterBinding affichage={affichageFicheDeTest('taxon')}
          donneesVolumineuses={false}
          stats={STATS}
          filterable
          rang="famille"
          cdRefNum={10000}
          lbNom="Paridae"
          maillesEndpoint="/api/taxons/famille/10000/mailles"
          mapAriaLabel="Carte"
          cubeStatuts={CUBE_LR}
        />
      </FicheStoreProvider>,
    )
  }

  const bloc = () => screen.getByRole('region', { name: /Répartition Liste rouge/i })
  /** Les CHIFFRES du bloc — sans la ligne de retour, qui elle DOIT apparaître (AC9). */
  const chiffres = () => ({
    // Le dénominateur (« 3 espèces évaluées sur 4 présentes ») et TOUTES les lignes, catégories
    // comme non-évaluées : c'est l'ensemble de ce que l'axe possédé ne doit pas faire bouger.
    // Requête SÉMANTIQUE (et non un sélecteur de structure) : le dénominateur doit rester
    // trouvable par ce que le visiteur LIT, pas par la place qu'il occupe dans le DOM — sinon
    // le test rougit au prochain ajustement de mise en page sans qu'aucun chiffre ait bougé.
    denominateur: within(bloc()).getByText(/espèces? évaluées? sur/).textContent,
    lignes: screen.getAllByRole('list').map((ul) => ul.textContent),
  })

  it('AC7 — un filtre sur l\'axe POSSÉDÉ ne change AUCUN chiffre du bloc', () => {
    const { unmount } = renderRepartition({})
    const sansFiltre = chiffres()
    unmount()

    renderRepartition({ listeRouge: 'VU' })
    // Le bloc conserve ses catégories ET ses effectifs : sans l'auto-exclusion il n'afficherait
    // plus que « VU · 100 % » et le visiteur ne pourrait plus passer de VU à LC sans annuler.
    // ⚠️ On compare le DIFFÉRENTIEL, pas un chiffre en dur : une assertion sur « 3 évaluées »
    // seule resterait verte sur une fixture où le filtre ne retire rien.
    expect(chiffres()).toEqual(sansFiltre)
    expect(screen.getByRole('button', { name: /portant un statut LC/i })).toBeInTheDocument()
    // …et la ligne de retour, elle, est bien APPARUE (AC9.2) : le bloc est stable, pas muet.
    expect(bloc().textContent).toMatch(/Filtre appliqué : Liste rouge\s*VU/)
  })

  it('AC8 — le dénominateur ne bouge PAS sous son propre axe (« 3 évaluées sur 4 présentes »)', () => {
    renderRepartition({ listeRouge: 'VU' })
    // Sans l'auto-exclusion du dénominateur : « 2 évaluées sur 2 présentes », soit 100 %
    // d'évaluation sur un taxon qui en évalue 75 %. Un mensonge propre.
    expect(bloc().textContent).toMatch(/3\s*espèces évaluées sur\s*4\s*présentes/)
  })

  it('AC7 — mais le bloc RÉAGIT bien aux AUTRES axes (sinon il serait inerte, pas auto-exclu)', () => {
    // Une année sans observation vide le périmètre : la preuve que la neutralisation est
    // CIBLÉE sur `listeRouge` et n'a pas débranché le memo tout entier.
    renderRepartition({ selectedAnnees: [1900] })
    expect(screen.queryByRole('region', { name: /Répartition Liste rouge/i })).toBeNull()
  })

  it('AC6 — la ligne cliquée est MARQUÉE (le filtre est visible, il n\'est simplement pas réappliqué)', () => {
    renderRepartition({ listeRouge: 'VU' })
    expect(screen.getByRole('button', { name: /portant un statut VU/i })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: /portant un statut LC/i })).toHaveAttribute('aria-pressed', 'false')
  })

  // ⚠️ **LE test qui mord sur `neutralized`, et le seul.** Les quatre précédents comparent deux
  // rendus du cube VERBATIM (cf. le ⛔ de l'en-tête). Ici un SECOND axe est posé — `geographic`,
  // choisi parce qu'il ne retire AUCUNE ligne de la fixture (les 4 obs sont sur `80021`) : le
  // memo bascule sur `statutsFromRows`, et c'est là seulement que la neutralisation de l'axe
  // possédé existe. Le différentiel oppose donc deux rendus RE-DÉRIVÉS, le second avec
  // `listeRouge` en plus.
  //
  // Sous mutation (`neutralized` → `filters`), le bloc affiche « 2 espèces évaluées sur 2
  // présentes » : 100 % d'évaluation sur un taxon qui en évalue 75 %, et la ligne `LC`
  // disparue — le « mensonge propre » d'AC8, mot pour mot. Vérifié par mutation, pas par
  // relecture.
  it('AC7/AC8 — l\'axe possédé est neutralisé AUSSI quand un AUTRE axe déclenche la re-dérivation', () => {
    const { unmount } = renderRepartition({ geographic: '80021' })
    const sansLr = chiffres()
    // Garde-fou de la fixture : le second axe ne doit rien retirer, sinon le différentiel
    // comparerait deux périmètres différents et ne prouverait rien.
    expect(sansLr.denominateur).toMatch(/3\s*espèces évaluées sur\s*4\s*présentes/)
    unmount()

    renderRepartition({ geographic: '80021', listeRouge: 'VU' })
    expect(chiffres()).toEqual(sansLr)
    expect(screen.getByRole('button', { name: /portant un statut LC/i })).toBeInTheDocument()
  })
})

// ─── story backlog-sommaire-2 (AC4) : la carte n'est montée qu'à l'APPROCHE du lecteur ──────────
// ⛔ GARDE-FOU PERMANENT, sur un OBSERVABLE du mécanisme, jamais sur le code du remède. Montée
// d'office, la carte de la fiche taxon était instanciée loin sous le premier écran ; dès que son
// canvas WebGL entrait dans la marge de peinture du navigateur (fenêtre + 4 000 px à 1 440 × 900), il était
// composé, et un compositeur logiciel le relisait à chaque image dessinée par MapLibre (2,2 s de
// tâches longues sur Carcinidae, relevé `mesures/2026-10-18-sommaire-2/releve.md`). L'observable
// est donc : AUCUNE carte n'existe tant que sa sentinelle n'a pas vu le lecteur approcher.
// ⚠️ jsdom n'a pas d'`IntersectionObserver`, et la sentinelle MONTE dans ce cas (repli D3 de
// 28-5.2) : sans le faux observateur ci-dessous, ce test serait vert sur une carte montée d'office.
describe('FicheTaxonCrossFilterBinding : carte montée à l’approche du lecteur (backlog-sommaire-2, AC4)', () => {
  afterEach(() => vi.unstubAllGlobals())

  /** Un faux observateur qui ne déclenche que sur ordre, et sait ce qu'il observe. */
  function installerObservateur() {
    const observateurs: { rappel: IntersectionObserverCallback; cibles: Element[] }[] = []
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        private o: { rappel: IntersectionObserverCallback; cibles: Element[] }
        constructor(rappel: IntersectionObserverCallback) {
          this.o = { rappel, cibles: [] }
          observateurs.push(this.o)
        }
        observe(el: Element) { this.o.cibles.push(el) }
        unobserve() {}
        disconnect() { this.o.cibles = [] }
        takeRecords() { return [] }
      },
    )
    /** Le lecteur approche de `zone` : seuls les observateurs d'un élément de la zone sont avertis. */
    return (zone: Element) => {
      for (const o of observateurs) {
        const dedans = o.cibles.filter((c) => zone.contains(c))
        if (dedans.length === 0) continue
        o.rappel(dedans.map((target) => ({ isIntersecting: true, target }) as unknown as IntersectionObserverEntry), {} as IntersectionObserver)
      }
    }
  }

  it('loin du lecteur : la place de la carte est réservée, AUCUNE carte n’est montée', () => {
    installerObservateur()
    renderBinding()
    const section = screen.getByRole('region', { name: 'Section Carte de répartition' })
    expect(within(section).queryByTestId('cap-map')).toBeNull()
    expect(within(section).getByRole('status', { name: 'Chargement de la carte' })).toBeInTheDocument()
  })

  it('le lecteur approche : la carte se monte, et le placeholder s’efface', () => {
    const approcher = installerObservateur()
    renderBinding()
    const section = screen.getByRole('region', { name: 'Section Carte de répartition' })
    act(() => approcher(section))
    expect(within(section).getByTestId('cap-map')).toHaveAttribute('data-endpoint', '/api/taxons/famille/10000/mailles')
    expect(within(section).queryByRole('status', { name: 'Chargement de la carte' })).toBeNull()
  })
})
