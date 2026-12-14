// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-sommaire-10-bascule-lecteurs-fiches` (AC10, R10-3) : l'ordre des visus est dérivé
 * UNE fois par fiche, et un rechargement RSC qui rend un `layoutEspece` égal en valeur mais neuf en
 * référence ne le recalcule pas.
 *
 * Le cas réel : `EspeceMap` fait un `router.replace('?map=…')` à chaque bascule de mode de la carte,
 * et le rechargement RSC rend des props neuves de même valeur. Chaîne montée de bout en bout :
 * `EspecePageClient` (réel, `useMondeStable`) → `FicheTaxon` (réel) → `FicheEspeceContent` (réel,
 * `useMemo(() => aplatirMonde(layoutEspece), [layoutEspece])`). L'espion porte sur `aplatirMonde`.
 *
 * Mutations consignées (Debug Log de la story) : la dérivation placée dans le rendu sans `useMemo`
 * fait rougir le premier cas ; `useMondeStable(layoutEspece)` remplacé par `layoutEspece` aussi.
 *
 * Revue de la story : la chaîne taxon (`TaxonPageClient` → `FicheTaxon` → `FicheTaxonSupraContent`)
 * porte la même garde, mêmes mutations (useMemo retiré du Content, `useMondeStable` retiré de la
 * page), chacune rougit les deux cas taxon.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { render } from '@testing-library/react'

const { espionAplatir } = vi.hoisted(() => ({ espionAplatir: { appels: 0 } }))
vi.mock('@/lib/layoutMonde', async (orig) => {
  const mod = await orig<typeof import('@/lib/layoutMonde')>()
  return {
    ...mod,
    aplatirMonde: (...a: Parameters<typeof mod.aplatirMonde>) => {
      espionAplatir.appels++
      return mod.aplatirMonde(...a)
    },
  }
})
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
  usePathname: () => '/espece/60630',
  useSearchParams: () => new URLSearchParams(),
}))

// --- Mocks ---

vi.mock('@/hooks/useFicheEspeceData', () => ({
  useFicheEspeceData: vi.fn(),
}))

// Chaîne taxon (revue de la story 10) : le hook de données est mocké sur le modèle de
// `FicheTaxonSupraContent.test.tsx`, la table descendante aussi (aucun fetch ici).
const { useFicheTaxonDataMock } = vi.hoisted(() => ({ useFicheTaxonDataMock: vi.fn() }))
vi.mock('@/hooks/useFicheTaxonData', () => ({
  useFicheTaxonData: (...args: unknown[]) => useFicheTaxonDataMock(...args),
  DONNEES_LIMITEES_THRESHOLD: 5,
}))
vi.mock('@/components/fiche-taxon/sections/TaxonEspecesTable', () => ({
  TaxonEspecesTable: () => <div data-testid="taxon-especes-table" />,
}))

// Story 9-6 : nouvelle signature `rangs[]` + rangCourant + fromHref. Le mock
// sérialise rangs en JSON pour assertions sur les libellés + cd_ref propagés.
vi.mock('@/components/fiche-taxon/sections/FilArianeTaxonomique', () => ({
  FilArianeTaxonomique: (props: {
    rangs?: Array<{ rang: string; label: string; cdRef: number | null }>
    genre?: string | null
    rangCourant?: string
    fromHref?: string | null
  }) => (
    <div
      data-testid="fil-ariane"
      data-rangs={JSON.stringify(props.rangs ?? [])}
      data-rang-courant={props.rangCourant ?? ''}
      data-genre={props.genre ?? ''}
      data-from={props.fromHref ?? ''}
    />
  ),
}))

vi.mock('@/components/fiche-taxon/sections/EspeceIdentite', () => ({
  EspeceTitreCard: ({ identite }: { identite: { lb_nom: string; nom_vern: string | null } }) => (
    <div
      data-testid="espece-titre"
      data-lb-nom={identite.lb_nom}
      data-nom-vern={identite.nom_vern ?? ''}
    />
  ),
  TaxonTitreCard: () => <div data-testid="taxon-titre" />,
}))

// L'organe statut de la fiche espèce (`fiche.statutsDetail`). Le mock portait sur
// `EspeceStatutsBar` (même fichier que la carte de titre) jusqu'au retrait de l'encart
// consolidé, le 2026-08-06 — c'est le RÔLE qui est testé ici, pas le composant.
vi.mock('@/components/fiche-taxon/sections/BlocStatutsEspece', () => {
  const Bloc = ({ statuts }: { statuts: Array<{ cd_type_statut: string }> }) => (
    <div data-testid="espece-statuts-detail" data-count={statuts.length} />
  )
  return { BlocStatutsEspece: Bloc, default: Bloc }
})

// prep-postEpic15-3 : le monolithe EspeceStatsRelations est décomposé — le binding réel rend
// les feuilles analytiques (mockées pour éviter le canvas Nivo en jsdom). `espece-kpi` sert de
// proxy « famille analytique montée ».
vi.mock('@/components/fiche-taxon/sections/EspeceKpiCards', () => ({
  default: () => <div data-testid="espece-kpi" />,
  TaxonKpiCards: () => <div data-testid="espece-kpi" />,
}))
vi.mock('@/components/fiche-taxon/sections/DonneesLimitees', () => ({
  default: ({ nbObs, observations }: { nbObs: number; observations: unknown[] }) => (
    <div
      data-testid="donnees-limitees"
      data-nb-obs={nbObs}
      data-obs-count={observations.length}
    />
  ),
}))

// B6 : `prechargerCarteOccurrence` est un mock à part — permet aux tests ci-dessous
// d'asserter qu'il est appelé, y compris dans les cas `loading: true`. `vi.hoisted`
// est nécessaire : `vi.mock` est lui-même hissé au-dessus de tout `const` du fichier.
const { mockPrechargerCarteOccurrence } = vi.hoisted(() => ({ mockPrechargerCarteOccurrence: vi.fn() }))
vi.mock('@/components/fiche-taxon/sections/EspeceMapClientLoader', () => ({
  default: ({ cdRef, urlMap, nbObs, nbCommunes }: { cdRef: number; urlMap?: string; nbObs: number; nbCommunes: number }) => (
    <div
      data-testid="espece-map"
      data-cd-ref={cdRef}
      data-url-map={urlMap ?? ''}
      data-nb-obs={nbObs}
      data-nb-communes={nbCommunes}
    />
  ),
  prechargerCarteOccurrence: mockPrechargerCarteOccurrence,
}))

// Section « À propos » (prep-postepic10-14) — stub : son rendu propre est testé dans
// sections/__tests__/TaxonAPropos.test.tsx (évite un fetch /description réel ici).
vi.mock('@/components/fiche-taxon/sections/TaxonAPropos', () => ({
  default: ({ rang, cdRef }: { rang: string; cdRef: number }) => (
    <div data-testid="taxon-apropos" data-rang={rang} data-cd-ref={cdRef} />
  ),
}))

// Duo « En quelques mots » scindé (story 16-10) — stub : son rendu propre (carte +
// carrousel + masquage par-stat + getColSpan) est testé dans
// especes/__tests__/FicheEnQuelquesMotsDuo.test.tsx (évite des fetch /repartition + /media ici).
// Le mock doit ré-exporter les clés nommées consommées par le `switch` de l'explorable.
vi.mock('@/components/especes/FicheEnQuelquesMotsDuo', () => ({
  default: ({ nomScientifique }: { nomScientifique: string }) => (
    <div data-testid="en-quelques-mots" data-nom={nomScientifique} />
  ),
  KEY_REPARTITION_MONDE: 'fiche.repartitionMonde',
  KEY_GALERIE_PHOTOS: 'fiche.galeriePhotos',
}))

import { useFicheEspeceData } from '@/hooks/useFicheEspeceData'
import EspecePageClient from '@/app/espece/[cd_ref]/EspecePageClient'
import TaxonPageClient from '@/app/taxon/[rang]/[id]/TaxonPageClient'
import type { TaxonIdentiteServer } from '@/lib/especeServerData'
import { resolveLayoutConfig, type LayoutMondePublic } from '@/lib/layoutConfig'
import { resolveStatutsConfig } from '@/lib/statutsConfig'

const mockUse = vi.mocked(useFicheEspeceData)

const IDENTITE_ROW = {
  cd_ref: '60630',
  lb_nom: 'Lutra lutra',
  nom_complet: 'Lutra lutra (Linnaeus, 1758)',
  nom_vern: "Loutre d'Europe",
  lb_auteur: '(Linnaeus, 1758)',
  group1_inpn: 'Vertébrés',
  group2_inpn: 'Mammifères',
  regne: 'Animalia',
  phylum: 'Chordata',
  classe: 'Mammalia',
  ordre: 'Carnivora',
  famille: 'Mustelidae',
  genre: 'Lutra',
  cdRefAncetres: {
    regne: 100,
    phylum: 200,
    classe: 300,
    ordre: 400,
    famille: 500,
  },
}

const STATUTS_FIXTURE = [
  {
    cd_type_statut: 'LRN',
    code_statut: 'VU',
    label_statut: 'VU',
    cd_sig: null,
    lb_type_statut: 'Liste Rouge nationale',
    regroupement_type: 'Liste rouge',
  },
]

// Stats payload type-safe pour les fixtures (kpi ≥ 5 obs → pas de DonneesLimitees)
const STATS_FIXTURE = {
  kpi: { nb_obs: 100, nb_communes: 12, an_min: 2010, an_max: 2025 },
  pheno: [{ mois_obs: 5, nb_obs: 100 }],
  topTerritoires: { type: 'com', items: [] },
}

const STATS_LIMITEES = {
  kpi: { nb_obs: 2, nb_communes: 1, an_min: 2020, an_max: 2024 },
  pheno: [],
  topTerritoires: { type: 'com', items: [] },
}

// Helper pour bâtir un retour useFicheEspeceData (Story 8-6 — ajout observations + donneesLimitees)
function makeReturn(overrides: Partial<{
  loading: boolean
  error: string | null
  identite: typeof IDENTITE_ROW | null
  statuts: typeof STATUTS_FIXTURE
  stats: typeof STATS_FIXTURE | null
  observations: { observations: Array<{ id: number; date: string; an: number; mois: number; jour: number; observateur: string }> } | null
  donneesLimitees: boolean
}> = {}) {
  return {
    loading: overrides.loading ?? false,
    error: overrides.error ?? null,
    data: {
      identite: overrides.identite === null
        ? null
        : { identite: overrides.identite ?? IDENTITE_ROW, statuts: overrides.statuts ?? [] },
      stats: overrides.stats === undefined ? null : overrides.stats,
      observations: overrides.observations ?? null,
    },
    donneesLimitees: overrides.donneesLimitees ?? false,
  } as ReturnType<typeof useFicheEspeceData>
}


const VISU = {}
const STATUTS = resolveStatutsConfig(undefined)
const monde = (stored: unknown): LayoutMondePublic<'espece'> => {
  const { blocs, presentation, origine } = resolveLayoutConfig('espece', stored, { stats_config: [], visu_config: VISU })
  return { blocs, presentation, origine }
}
const RANGE = { version: 1, mondes: { espece: { blocs: [{ type: 'stat', cle: 'calendarObs' }, { type: 'stat', cle: 'fiche.kpi' }] } } }

const page = (layoutEspece: LayoutMondePublic<'espece'>) => (
  <EspecePageClient
    cdRef={60630}
    fromHref={null}
    visuConfig={VISU}
    statutsConfig={STATUTS}
    definitionPatrimoniale={STATUTS.patrimoniale}
    layoutEspece={layoutEspece}
  />
)

const IDENTITE_TAXON: TaxonIdentiteServer = {
  cdRef: 10000,
  rang: 'famille',
  lbNom: 'Paridae',
  regne: 'Animalia',
  phylum: 'Chordata',
  classe: 'Aves',
  ordre: 'Passeriformes',
  famille: 'Paridae',
  cdRefAncetres: { regne: 1, phylum: 2, classe: 3, ordre: 4, famille: 10000 },
}

// Même forme que `mockState()` de `FicheTaxonSupraContent.test.tsx` : chargé, au-dessus du seuil.
const RETOUR_TAXON = {
  loading: false,
  error: null,
  data: {
    stats: { kpi: { nb_obs: 1200, nb_especes: 24, an_min: 1998, an_max: 2025, nb_zones: 87 }, pheno: [], annuel: [], decouvertes: [], anMois: [] },
    especes: { especes: [], statutsAgreges: { nbTotal: 24, nbLR: 4, parCategorie: { EN: 1, VU: 2, NT: 1, LC: 18 }, nbProtegees: 6, nbZnieff: 3 } },
  },
  donneesLimitees: false,
  territoires: null,
}

const pageTaxon = (layoutEspece: LayoutMondePublic<'espece'>) => (
  <TaxonPageClient
    rang="famille"
    cdRef={10000}
    fromHref={null}
    initialIdentite={IDENTITE_TAXON}
    visuConfig={VISU}
    definitionPatrimoniale={STATUTS.patrimoniale}
    layoutEspece={layoutEspece}
  />
)

beforeEach(() => {
  mockUse.mockReset()
  mockUse.mockReturnValue(makeReturn({ stats: STATS_FIXTURE }))
  useFicheTaxonDataMock.mockReset()
  useFicheTaxonDataMock.mockReturnValue(RETOUR_TAXON)
  espionAplatir.appels = 0
})

describe('AC10, l’ordre des visus est dérivé une fois et tient un rechargement RSC', () => {
  it('un rerendu dont le monde est égal en valeur mais neuf en référence ne réaplatit pas', () => {
    const { rerender } = render(page(monde(undefined)))
    const apresMontage = espionAplatir.appels
    expect(apresMontage).toBeGreaterThan(0)
    rerender(page(monde(undefined)))
    rerender(page(monde(undefined)))
    expect(espionAplatir.appels).toBe(apresMontage)
  })

  it('un monde modifié réaplatit une fois, et une seule', () => {
    // Construits AVANT la mesure : la réconciliation de `resolveLayoutConfig` appelle elle aussi
    // `aplatirMonde`, et ce n'est pas la fiche.
    const range1 = monde(RANGE)
    const range2 = monde(RANGE)
    const { rerender } = render(page(monde(undefined)))
    const apresMontage = espionAplatir.appels
    rerender(page(range1))
    expect(espionAplatir.appels).toBe(apresMontage + 1)
    rerender(page(range2))
    expect(espionAplatir.appels).toBe(apresMontage + 1)
  })
})

/**
 * Revue de la story 10 : la même garde sur la chaîne taxon, `TaxonPageClient` (réel,
 * `useMondeStable`) → `FicheTaxon` (réel) → `FicheTaxonSupraContent` (réel,
 * `useMemo(() => aplatirMonde(layoutEspece), [layoutEspece])`).
 */
describe('AC10 (revue), la même garde sur la fiche taxon supra', () => {
  it('un rerendu dont le monde est égal en valeur mais neuf en référence ne réaplatit pas', () => {
    const { rerender } = render(pageTaxon(monde(undefined)))
    const apresMontage = espionAplatir.appels
    expect(apresMontage).toBeGreaterThan(0)
    expect(useFicheTaxonDataMock).toHaveBeenCalled()
    rerender(pageTaxon(monde(undefined)))
    rerender(pageTaxon(monde(undefined)))
    expect(espionAplatir.appels).toBe(apresMontage)
  })

  it('un monde modifié réaplatit une fois, et une seule', () => {
    const range1 = monde(RANGE)
    const range2 = monde(RANGE)
    const { rerender } = render(pageTaxon(monde(undefined)))
    const apresMontage = espionAplatir.appels
    rerender(pageTaxon(range1))
    expect(espionAplatir.appels).toBe(apresMontage + 1)
    rerender(pageTaxon(range2))
    expect(espionAplatir.appels).toBe(apresMontage + 1)
  })
})
