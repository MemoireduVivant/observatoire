// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * L'instantané DOM des chemins historiques (story `backlog-sommaire-13a-titres-dans-la-page-rendu`,
 * AC1, R13-4) : sans section, et en mode sommaire, territoire et fiches rendent EXACTEMENT le flux
 * livré par les stories 11b et 12. Mêmes nœuds, même ordre, même encart.
 *
 * ⛔ **Figé en littéral au SHA `eca7f47c`** (fin de la 12, 11b comprise), dans le premier commit de la
 * story 13a, AVANT tout changement de rendu. Les fichiers `__instantanes__/*.html` ne se réécrivent
 * jamais avec `-u` pour faire passer un diff de la 13a : un écart ici est un écart du chemin
 * historique, donc un défaut.
 *
 * Re-figés une fois, par la story `backlog-bandeau-3` (2026-10-22), sur les deux fiches seulement : le
 * menu de la page change VOLONTAIREMENT le chemin historique sous 1024 px. Seuls écarts, vérifiés au
 * diff : la barre du menu (`data-menu-page-barre`, `lg:hidden`) en tête de la pile de l'explorable,
 * et `max-lg:hidden` sur la zone filtres. Aucun autre nœud n'a bougé.
 *
 * Re-figés une deuxième fois, par la story `backlog-sommaire-17` (2026-10-23), sur les deux fiches
 * seulement (le territoire n'y monte pas l'encart) : l'encart « Statistiques » change VOLONTAIREMENT
 * (D17-6, D-S34). Seuls écarts, vérifiés au diff : la case cochée perd `opacity: 0.9` et lit
 * `--color-on-degrade` pour son texte et sa croix (son fond, chaîne comprise, est identique : même
 * rang) ; chaque case décochée commence par un « + » `aria-hidden`. Aucun autre nœud n'a bougé.
 *
 * Re-figés une troisième fois, par la story `backlog-visites-13-retours-2026-10-29` (2026-10-29), sur
 * le territoire et la fiche taxon : des ancres de visite guidée, sans effet de rendu. Seuls écarts,
 * vérifiés au diff : `data-tour="territoire.groupes"` sur la carte « Groupes taxonomiques » ; une
 * enveloppe `<div data-tour="fiche.especes">` autour de la liste des espèces de la fiche taxon.
 * Aucun autre nœud n'a bougé.
 *
 * Re-figés une quatrième fois, les six, à la montée de `lucide-react` 1. Seuls écarts, vérifiés au
 * diff : les tracés des icônes redessinées, et deux classes d'alias ajoutées sur leur `<svg>`
 * (`lucide-bar-chart-2`, `lucide-shield-exclamation-point`) ; aucune classe ni aucun attribut perdu.
 * Aucun autre nœud n'a bougé.
 *
 * Re-figés une cinquième fois, les quatre des fiches, quand l'état vide a perdu son animation.
 * Seul écart, vérifié au diff : le dessin de l'état vide (l'icône fixe à la place du `<svg>`
 * normalisé de l'animation, `data-etat-vide` sur sa racine). Aucun autre nœud n'a bougé.
 *
 * Seuls les identifiants de `useId()` sont normalisés : un `useId` ajouté plus haut dans l'arbre
 * décale leur numérotation sans changer un nœud.
 */
import React from 'react'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { act, render } from '@testing-library/react'
import type { CommuneData } from '@/utils/dataJoiner'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}))
vi.mock('@/components/dashboards/KpiCards', () => ({ default: () => <div data-testid="kpi-cards" /> }))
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
import ZoneDashboards from '../ZoneDashboards'
import FicheEspeceExplorable, { type FicheEspeceExplorableProps } from '../fiche-taxon/FicheEspeceExplorable'
import FicheTaxonSupraExplorable, { type FicheTaxonSupraExplorableProps } from '../fiche-taxon/FicheTaxonSupraExplorable'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import { PRESENTATION_PAR_DEFAUT, deriverDispositif, type Bloc, type Titres } from '@/lib/layoutConfig'
import type { StatsKeys } from '@/lib/statsRegistry'
import type { EspeceStatsPayload } from '@/types/fiche-espece'
import type { TaxonStatsPayload, TaxonEspecesPayload } from '@/types/fiche-taxon'
import type { TerritoiresBreakdownPayload } from '@/lib/fiches/territoiresQuery'
import { DISPOSITIF_PROPOSE, DISPOSITIF_SANS_SECTION, affichageFicheDeTest } from '@/test/dispositifFixture'

const ETAT_INITIAL = useAppStore.getState()
const CODE = '80021'

/**
 * Normalise ce qui ne dit rien du chemin : les `id` de `useId()` (`:r1:`, `«r1»` ou `_r_1_` selon
 * la version de React ; leur numéro dépend des rendus précédents du fichier), et un attribut
 * `style` vide. Un nœud par ligne : un écart se lit dans le diff.
 */
const normaliser = (html: string) =>
  html
    .replace(/:r[0-9a-z]+:|«r[0-9a-z]+»|_r_[0-9a-z]+_/g, ':id:')
    // Un `style` vidé après un premier rendu (React laisse `style=""`) dépend du minutage.
    .replace(/ style=""/g, '')
    .replace(/></g, '>\n<')

/**
 * Le flux, pas l'intérieur d'un graphique : chaque zone `[data-chart-key]` est vidée avant la
 * sérialisation. Les graphiques arrivent par `next/dynamic` et mesurent leur largeur au rendu ; sous
 * charge, l'un est peint et l'autre pas encore, sans qu'un nœud du flux change.
 */
function serialiser(container: HTMLElement): string {
  const copie = container.cloneNode(true) as HTMLElement
  for (const zone of copie.querySelectorAll('[data-chart-key]')) zone.innerHTML = ''
  return normaliser(copie.innerHTML)
}

/** Laisse les `next/dynamic` se résoudre : l'instantané ne doit pas dépendre d'un tick. */
async function stabiliser() {
  for (let i = 0; i < 5; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
}

const MATIERE: TerritoiresBreakdownPayload = {
  rows: [
    { type_territoire: 'com', code_zone: '80021', nom_zone: 'Abbeville', an_obs: 2020, mois_obs: 6, nb_obs: 800 },
    { type_territoire: 'com', code_zone: '80022', nom_zone: 'Amiens', an_obs: 2021, mois_obs: 3, nb_obs: 400 },
  ],
}

beforeEach(() => {
  useAppStore.setState(ETAT_INITIAL, true)
})

// ─── Territoire ──────────────────────────────────────────────────────────────

async function territoire(blocs: readonly Bloc[], titres: Titres) {
  useAppStore.setState({
    communeData: new Map([[CODE, { nom: 'Zone de test', observations: [] } as unknown as CommuneData]]),
    speciesData: new Map(),
    adminLayoutTerritoire: { blocs: [...blocs] as never, presentation: { ...PRESENTATION_PAR_DEFAUT.territoire, titres }, origine: 'reglee' },
  })
  useAppStore.getState().setStatsFromURL(['kpiCards', 'groupes', 'listesRouges', 'phenologie', 'accumulationCurve', 'topEspeces'] as StatsKeys[])
  const { container } = render(<ZoneDashboards sectionDe={deriverDispositif({ blocs: [...blocs] as never }).sectionDe} codeZone={CODE} type="com" />)
  await stabiliser()
  return serialiser(container)
}

describe('AC1, instantané du territoire', () => {
  it('sans section', async () => {
    await expect(await territoire([], 'page')).toMatchFileSnapshot('./__instantanes__/territoire-sans-section.html')
  })
  it('avec sections, mode sommaire', async () => {
    await expect(await territoire(DISPOSITIF_PROPOSE.blocs, 'sommaire')).toMatchFileSnapshot('./__instantanes__/territoire-sections-sommaire.html')
  })
})

// ─── Fiche espèce ────────────────────────────────────────────────────────────

const STATS_ESPECE = {
  kpi: { nb_obs: 1200, nb_communes: 12, an_min: 1998, an_max: 2025 },
  pheno: [{ mois_obs: 6, nb_obs: 1200 }],
  annuel: [],
} as unknown as EspeceStatsPayload

async function espece(blocs: readonly Bloc[], titres: Titres) {
  const props = {
    cdRef: '4564',
    cdRefNum: 4564,
    loading: false,
    stats: STATS_ESPECE,
    observations: [],
    identite: { nom_vern: 'Pinson des arbres' } as unknown as FicheEspeceExplorableProps['identite'],
    rangsFil: [],
    nomScientifique: 'Fringilla coelebs',
    territoires: MATIERE,
    statuts: [],
    visuConfig: {},
    ordreFiche: [],
  } as unknown as FicheEspeceExplorableProps
  const affichage = affichageFicheDeTest('espece', blocs, titres)
  const { container } = render(
    <FicheStoreProvider ordreFiche={[]} context="espece">
      <FicheEspeceExplorable {...props} dispositif={affichage.dispositif} affichage={affichage} />
    </FicheStoreProvider>,
  )
  await stabiliser()
  return serialiser(container)
}

describe('AC1, instantané de la fiche espèce', () => {
  it('sans section', async () => {
    await expect(await espece(DISPOSITIF_SANS_SECTION.blocs, 'page')).toMatchFileSnapshot('./__instantanes__/espece-sans-section.html')
  })
  it('avec sections, mode sommaire', async () => {
    await expect(await espece(DISPOSITIF_PROPOSE.blocs, 'sommaire')).toMatchFileSnapshot('./__instantanes__/espece-sections-sommaire.html')
  })
})

// ─── Fiche taxon supra ───────────────────────────────────────────────────────

const STATS_TAXON: TaxonStatsPayload = {
  kpi: { nb_obs: 1200, nb_especes: 24, an_min: 1998, an_max: 2025, nb_zones: 87 },
  pheno: [{ mois_obs: 6, nb_obs: 1200 }],
  annuel: [],
  decouvertes: [],
  anMois: [],
  donneesVolumineuses: false,
}
const ESPECES: TaxonEspecesPayload = {
  especes: [],
  statutsAgreges: { nbTotal: 24, nbLR: 4, parCategorie: { EN: 1, VU: 2, NT: 1, LC: 18 }, nbProtegees: 6, nbZnieff: 3 },
}

async function taxon(blocs: readonly Bloc[], titres: Titres) {
  const props: FicheTaxonSupraExplorableProps = {
    rang: 'famille',
    cdRef: '10000',
    cdRefNum: 10000,
    loading: false,
    stats: STATS_TAXON,
    especes: ESPECES,
    rangsFil: [],
    libelleRang: 'Famille',
    lbNom: 'Paridae',
    filFromHref: '/taxon/famille/10000',
    territoires: MATIERE,
    ordreFiche: [],
  } as FicheTaxonSupraExplorableProps
  const affichage = affichageFicheDeTest('taxon', blocs, titres, 'famille')
  const { container } = render(
    <FicheStoreProvider ordreFiche={[]} context="taxon">
      <FicheTaxonSupraExplorable {...props} dispositif={affichage.dispositif} affichage={affichage} />
    </FicheStoreProvider>,
  )
  await stabiliser()
  return serialiser(container)
}

describe('AC1, instantané de la fiche taxon', () => {
  it('sans section', async () => {
    await expect(await taxon(DISPOSITIF_SANS_SECTION.blocs, 'page')).toMatchFileSnapshot('./__instantanes__/taxon-sans-section.html')
  })
  it('avec sections, mode sommaire', async () => {
    await expect(await taxon(DISPOSITIF_PROPOSE.blocs, 'sommaire')).toMatchFileSnapshot('./__instantanes__/taxon-sections-sommaire.html')
  })
})
