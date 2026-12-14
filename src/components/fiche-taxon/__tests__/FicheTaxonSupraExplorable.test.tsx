// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — corps explorable de la fiche TAXON SUPRA (Epic 15, 15-10b + prep-postEpic15-3).
 *
 * Vérifie le rendu 2 familles (prep-postEpic15-3 / AC5) :
 *   - AC1  : famille analytique cross-interactive (binding → applyFilterEvent) si matière filtrable
 *   - AC2bis/D5 : cas dégradé `tooLarge` → message éditorial + charts non interactifs + reste OK
 *   - AC2  : zone filtres collapsée sans matière ; remplie avec matière
 *   - AC3/AC4 : table « Espèces de ce taxon » (admin-only nav, registre `fiche.especes` ∈ taxon)
 *   - chipset utilisateur (`FicheStatsToggle`) présent ; statut LR ABSENT supra (espèce-only)
 *   - données limitées DYNAMIQUE → fallback DonneesLimitees, famille analytique masquée
 *
 * Les charts Nivo (feuilles) + carte MapLibre + blocs éditoriaux à fetch sont mockés — on teste
 * l'orchestration, pas leur rendu interne. Le binding réel `FicheTaxonCrossFilterBinding`,
 * `FicheFiltres`, `FicheTropLargeNotice`, `DonneesLimitees`, `FicheStatsToggle` restent RÉELS.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { EMPTY_FICHE_FILTERS } from '@/lib/fiches/filterEngine'

// story 18-56 — le binding appelle `useRouter()` (navigation du clic barre topEspeces) ; hors
// contexte App Router next/navigation jette ⇒ stub minimal (push no-op) pour le rendu en test.
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}))

vi.mock('../sections/EspeceKpiCards', () => ({
  TaxonKpiCards: () => <div data-testid="taxon-kpi" />,
}))
vi.mock('../sections/EspeceMapClientLoader', () => ({
  default: (props: { maillesEndpoint?: string }) => (
    <div data-testid="taxon-map" data-endpoint={props.maillesEndpoint ?? ''} />
  ),
}))
vi.mock('../sections/TaxonEspecesTable', () => ({
  TaxonEspecesTable: (props: { total: number; fromHref?: string | null; especes?: { cd_ref: string; nb_obs: number }[]; etatPilule?: string | null }) => (
    <div
      data-testid="taxon-especes-table"
      data-total={props.total}
      data-from={props.fromHref ?? ''}
      data-especes={(props.especes ?? []).map((e) => `${e.cd_ref}:${e.nb_obs}`).join(',')}
      data-etat={props.etatPilule ?? ''}
    />
  ),
}))
vi.mock('../sections/TaxonAPropos', () => ({
  default: () => <div data-testid="taxon-apropos" />,
}))
vi.mock('@/components/especes/FicheEnQuelquesMotsDuo', () => ({
  default: () => <div data-testid="en-quelques-mots" />,
  KEY_REPARTITION_MONDE: 'fiche.repartitionMonde',
  KEY_GALERIE_PHOTOS: 'fiche.galeriePhotos',
}))
vi.mock('../sections/FilArianeTaxonomique', () => ({
  FilArianeTaxonomique: () => <div data-testid="fil-ariane" />,
}))

import FicheTaxonSupraExplorable, {
  type FicheTaxonSupraExplorableProps,
} from '../FicheTaxonSupraExplorable'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import { FICHE_VISU_REGISTRY, isFilterableInContext } from '@/lib/fiches/registry'
import type { TaxonStatsPayload, TaxonEspecesPayload } from '@/types/fiche-taxon'
import type { TerritoiresBreakdownPayload } from '@/lib/fiches/territoiresQuery'
import type { AdminVisuConfigHistorique } from '@/test/ordreHistorique'
import { ordreHistoriqueFiche } from '@/test/ordreHistoriqueFiche'
import { DISPOSITIF_SANS_SECTION, affichageFicheDeTest } from '@/test/dispositifFixture'

const STATS: TaxonStatsPayload = {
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

const MATIERE: TerritoiresBreakdownPayload = {
  rows: [
    { type_territoire: 'com', code_zone: '80021', nom_zone: 'Antrain', an_obs: 2020, mois_obs: 6, nb_obs: 800 },
    { type_territoire: 'com', code_zone: '80022', nom_zone: 'Amiens', an_obs: 2021, mois_obs: 3, nb_obs: 400 },
  ],
}

function renderExplorable(over: Partial<FicheTaxonSupraExplorableProps> = {}) {
  const props: FicheTaxonSupraExplorableProps = {
    rang: 'famille',
    cdRef: '10000',
    cdRefNum: 10000,
    loading: false,
    stats: STATS,
    especes: ESPECES,
    rangsFil: [],
    libelleRang: 'Famille',
    lbNom: 'Paridae',
    filFromHref: '/taxon/famille/10000',
    territoires: null,
    ordreFiche: [],
    ...over,
  }
  return render(
    <FicheStoreProvider ordreFiche={[]} context="taxon">
      <FicheTaxonSupraExplorable {...props} dispositif={DISPOSITIF_SANS_SECTION} affichage={affichageFicheDeTest('taxon', DISPOSITIF_SANS_SECTION.blocs)} />
    </FicheStoreProvider>,
  )
}

describe('FicheTaxonSupraExplorable — famille analytique cross-filtering (AC1)', () => {
  it('matière filtrable → binding câblé + chipset + zone filtres remplie', () => {
    renderExplorable({ territoires: MATIERE })
    // Story 18-6 : « Phénologie » apparaît désormais 2× (titre du graphe + chip du chipset, fix P2)
    expect(screen.getAllByText('Phénologie').length).toBeGreaterThan(0)
    expect(screen.getByTestId('fiche-filtres')).toBeInTheDocument()
    expect(screen.queryByTestId('fiche-trop-large')).not.toBeInTheDocument()
    // chipset utilisateur monté
    expect(screen.getByRole('heading', { name: 'Statistiques' })).toBeInTheDocument()
  })

  it('pas de matière (route absente) → zone filtres collapsée', () => {
    renderExplorable({ territoires: { rows: [] } })
    // Story 18-6 : « Phénologie » apparaît désormais 2× (titre du graphe + chip du chipset, fix P2)
    expect(screen.getAllByText('Phénologie').length).toBeGreaterThan(0)
    expect(screen.queryByTestId('fiche-filtres')).not.toBeInTheDocument()
    expect(screen.queryByTestId('fiche-trop-large')).not.toBeInTheDocument()
  })

  it('statut LR ABSENT supra (entrée registre contexts:["espece"] uniquement)', () => {
    renderExplorable({ territoires: MATIERE })
    // 16-9 : libellé consolidé « Statuts de conservation » — toujours absent côté taxon supra
    // (l'indicateur statut espèce est contexts:["espece"]).
    expect(screen.queryByText('Statuts de conservation')).not.toBeInTheDocument()
  })
})

describe('FicheTaxonSupraExplorable — cas dégradé tooLarge (AC2bis / D5)', () => {
  const TOO_LARGE: TerritoiresBreakdownPayload = { rows: [], tooLarge: true, count: 277000 }

  it('AC1 — régime consultation : AUCUN contrôle de filtre ET AUCUNE pilule d\'état', () => {
    renderExplorable({ territoires: TOO_LARGE })
    // story 18-42 — le bandeau « Taxon trop large » est désormais rendu par le PARENT
    // (FicheTaxonSupraContent), plus par l'explorable : on n'attend plus `fiche-trop-large` ici.
    //
    // ⚠️ story backlog-pilule-etat-unique — LES DEUX ASSERTIONS SONT LIÉES, et c'est tout l'objet
    // de la story : la barre de filtres n'est PAS rendue en lecture seule stricte, et aucun filtre
    // ne peut venir de l'URL sur les fiches ⇒ l'utilisateur ne peut poser AUCUN filtre. Les 23
    // pilules « Lecture seule » permanentes prévenaient donc d'un problème qui ne peut pas se
    // produire, sous un bandeau global qui explique déjà le mode dégradé et porte l'opt-in.
    // Les asserter dans LE MÊME rendu est ce qui rend le lien non-régressable.
    expect(screen.queryByTestId('fiche-filtres')).not.toBeInTheDocument()
    expect(document.querySelector('[data-testid^="non-filtre-"]')).toBeNull()
    expect(screen.queryByTestId('especes-non-filtre')).toBeNull()
    // Story 18-6 : « Phénologie » apparaît désormais 2× (titre du graphe + chip du chipset, fix P2)
    expect(screen.getAllByText('Phénologie').length).toBeGreaterThan(0)
  })

  it('le reste de la fiche reste fonctionnel (carte + table espèces présentes)', () => {
    renderExplorable({ territoires: TOO_LARGE })
    expect(screen.getByTestId('taxon-map')).toBeInTheDocument()
    expect(screen.getByTestId('taxon-especes-table')).toBeInTheDocument()
  })
})

describe('FicheTaxonSupraExplorable — données limitées DYNAMIQUE', () => {
  it('kpi.nb_obs < seuil → fallback DonneesLimitees, famille analytique/carte/table masquées', () => {
    renderExplorable({
      stats: { ...STATS, kpi: { ...STATS.kpi, nb_obs: 3 } },
      territoires: null,
    })
    expect(screen.getByLabelText(/Section Données limitées/i)).toBeInTheDocument()
    expect(screen.queryByText('Phénologie')).not.toBeInTheDocument()
    expect(screen.queryByTestId('taxon-map')).not.toBeInTheDocument()
    expect(screen.queryByTestId('taxon-especes-table')).not.toBeInTheDocument()
  })
})

describe('FicheTaxonSupraExplorable — flux unifié : menus épinglés, contenu en ordre admin (18-14)', () => {
  it('filtres+chipset épinglés en tête ; éditoriaux listés en tête passent AU-DESSUS de la grille', () => {
    const visuConfig: AdminVisuConfigHistorique = {
      order: {
        fiche: [
          'fiche.positionTaxo', 'fiche.apropos', 'fiche.repartitionMonde', 'fiche.galeriePhotos',
          'fiche.pheno', 'fiche.kpi', 'fiche.topTerritoires', 'fiche.map',
          'fiche.especes',
        ],
      },
    }
    // Après la bascule (story `backlog-sommaire-10`), le composant ignore `visuConfig.order` : l'ordre
    // lui arrive dérivé du même `order.fiche`, par le vrai chemin de la page.
    renderExplorable({ territoires: MATIERE, visuConfig, ordreFiche: ordreHistoriqueFiche(visuConfig) })
    const chipset = screen.getByTestId('fiche-stats-toggle')
    const stats = screen.getByTestId('fiche-zone-stats')
    const apropos = screen.getByTestId('taxon-apropos')
    const table = screen.getByTestId('taxon-especes-table')
    // story 18-14 : le chipset « Statistiques » est ÉPINGLÉ en tête, AU-DESSUS des éditoriaux.
    expect(chipset.compareDocumentPosition(apropos) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // éditorial listé avant la 1ʳᵉ stat → passe AU-DESSUS de la grille de graphes (dé-épinglage).
    expect(apropos.compareDocumentPosition(stats) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // table « Espèces de ce taxon » (listée après les stats) → toujours après la grille.
    expect(stats.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('groupe analytique INSÉCABLE : un seul bloc stats même si l\'ordre admin intercale un éditorial entre deux clés analytiques', () => {
    const visuConfig: AdminVisuConfigHistorique = {
      order: {
        fiche: [
          'fiche.pheno', 'fiche.apropos', 'fiche.kpi', 'fiche.topTerritoires',
          'fiche.map', 'fiche.positionTaxo', 'fiche.repartitionMonde', 'fiche.galeriePhotos', 'fiche.especes',
        ],
      },
    }
    // Après la bascule (story `backlog-sommaire-10`), le composant ignore `visuConfig.order` : l'ordre
    // lui arrive dérivé du même `order.fiche`, par le vrai chemin de la page.
    renderExplorable({ territoires: MATIERE, visuConfig, ordreFiche: ordreHistoriqueFiche(visuConfig) })
    // une seule section analytique malgré le fiche.apropos intercalé entre pheno et kpi
    expect(screen.getAllByTestId('fiche-zone-stats')).toHaveLength(1)
    // Story 18-6 : « Phénologie » apparaît désormais 2× (titre du graphe + chip du chipset, fix P2)
    expect(screen.getAllByText('Phénologie').length).toBeGreaterThan(0)
    expect(screen.getByTestId('taxon-kpi')).toBeInTheDocument()
  })
})

describe('FicheTaxonSupraExplorable — affordance taxo descendante (AC3 / AC4)', () => {
  it('expose la table « Espèces de ce taxon » (registre : fiche.especes ∈ contexte taxon)', () => {
    renderExplorable({ territoires: MATIERE })
    expect(screen.getByTestId('taxon-especes-table')).toBeInTheDocument()
  })

  it('REGISTRE (lecture seule) : fiche.especes présent en `taxon`, ABSENT en `espece` (retiré sur espèce)', () => {
    const visu = FICHE_VISU_REGISTRY.find((v) => v.key === 'fiche.especes')
    expect(visu).toBeDefined()
    expect(visu!.contexts).toContain('taxon')
    expect(visu!.contexts).not.toContain('espece')
  })

  it('REGISTRE (lecture seule) : la visu taxo n\'est PAS filtrable (axe taxo ancré V1) ⇒ navigation, pas filtre', () => {
    const visu = FICHE_VISU_REGISTRY.find((v) => v.key === 'fiche.especes')!
    // Reste une NAVIGATION descendante (axe taxonomic ancré en contexte taxon) : pas un filtre.
    expect(isFilterableInContext(visu, 'taxon')).toBe(false)
    // Story 18-26 : DÉSORMAIS userToggleable (chip dans le chipset) — sa visibilité est pilotable,
    // mais elle n'émet jamais de FicheFilterEvent (rendue hors grille de graphes, slot séparé).
    expect(visu.userToggleable).toBe(true)
  })
})

describe('FicheTaxonSupraExplorable — squelette honnête de chargement (AC2/AC4, story skeleton-iso-layout)', () => {
  it('loading → ZoneSkeleton analytique (stats-skeleton) au lieu du 4+2 menteur, charts réels absents', () => {
    renderExplorable({ loading: true, stats: null, especes: null })
    const skeleton = screen.getByTestId('stats-skeleton')
    expect(skeleton).toBeInTheDocument()
    // Forme HONNÊTE : bloc analytique (chipset + charts), pas une grille de 4 KPI orpheline.
    expect(skeleton.querySelector('[data-slot-kind="analytics"]')).toBeInTheDocument()
    // Les charts réels n'apparaissent pas tant que la donnée n'est pas là.
    expect(screen.queryByText('Phénologie')).not.toBeInTheDocument()
  })

  it('loading → fil d\'Ariane prop-driven rendu IMMÉDIATEMENT (UX §7.3, pas masqué par le squelette)', () => {
    renderExplorable({ loading: true, stats: null, especes: null })
    expect(screen.getByTestId('fil-ariane')).toBeInTheDocument()
  })

  it('especes pas encore chargées → squelette table honnête (kind especes), sans écrire le store', () => {
    // stats prêtes mais especes null → la zone table montre son squelette dédié (AC4 par-donnée).
    renderExplorable({ loading: true, stats: STATS, especes: null, territoires: MATIERE })
    const especesSkeletons = document.querySelectorAll('[data-slot-kind="especes"]')
    expect(especesSkeletons.length).toBeGreaterThanOrEqual(1)
    expect(screen.queryByTestId('taxon-especes-table')).not.toBeInTheDocument()
  })
})

// Story `backlog-visites-13-retours-2026-10-29` (retours du 2026-10-30) : taxon volumineux, filtres
// ACTIVÉS, filtre « En danger » : la liste suit le cube que le serveur recalcule, sans « Non filtré ».
describe('FicheTaxonSupraExplorable — liste filtrée en dégradé volume, filtres activés (backlog-visites-13)', () => {
  const LISTE: TaxonEspecesPayload = {
    especes: [
      { cd_ref: '1', nom_vern: 'Triton', nom_valide: 'T', group2_inpn: 'Amphibiens', nb_obs: 5000, lrCode: 'LC', protege: true, znieff: false },
      { cd_ref: '2', nom_vern: 'Pélobate', nom_valide: 'P', group2_inpn: 'Amphibiens', nb_obs: 300, lrCode: 'EN', protege: true, znieff: false },
      { cd_ref: '3', nom_vern: 'Grenouille', nom_valide: 'G', group2_inpn: 'Amphibiens', nb_obs: 90, lrCode: 'EN', protege: true, znieff: false },
    ],
    statutsAgreges: { nbTotal: 3, nbLR: 3, parCategorie: { EN: 2, LC: 1 }, nbProtegees: 3, nbZnieff: 0 },
  }
  const CUBE_EN = {
    especes: [
      { cd_ref: '3', cd_ref_sp: '3', group2_inpn: 'Amphibiens', lrCode: 'EN', protege: true, znieff: false, annees: [{ an_obs: 2020, nb_obs: 90 }] },
      { cd_ref: '2', cd_ref_sp: '2', group2_inpn: 'Amphibiens', lrCode: 'EN', protege: true, znieff: false, annees: [{ an_obs: 2021, nb_obs: 300 }] },
    ],
  }

  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const corps = String(url).includes('/statuts/') ? CUBE_EN : String(url).includes('/stats/') ? { ...STATS, donneesVolumineuses: true } : {}
      return new Response(JSON.stringify(corps), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }))
  })
  afterEach(() => vi.unstubAllGlobals())

  function rendreVolumineuxFiltre(optIn: boolean) {
    return render(
      <FicheStoreProvider ordreFiche={[]} context="taxon" interactiviteOptIn={optIn} filters={{ ...EMPTY_FICHE_FILTERS, listeRouge: ['EN'] }}>
        <FicheTaxonSupraExplorable
          rang="classe" cdRef="914450" cdRefNum={914450} loading={false}
          stats={{ ...STATS, kpi: { ...STATS.kpi, nb_obs: 745000 }, donneesVolumineuses: true }}
          especes={LISTE} rangsFil={[]} libelleRang="Classe" lbNom="Amphibia" filFromHref="/taxon/classe/914450" territoires={MATIERE} ordreFiche={[]}
          dispositif={DISPOSITIF_SANS_SECTION} affichage={affichageFicheDeTest('taxon', DISPOSITIF_SANS_SECTION.blocs)}
        />
      </FicheStoreProvider>,
    )
  }

  it('filtres activés : seules les espèces en danger, leurs observations du cube, sans pastille « Non filtré »', async () => {
    rendreVolumineuxFiltre(true)
    await waitFor(() => expect(screen.getByTestId('taxon-especes-table').getAttribute('data-especes')).toBe('2:300,3:90'))
    expect(screen.getByTestId('taxon-especes-table').getAttribute('data-total')).toBe('2')
    expect(screen.getByTestId('taxon-especes-table').getAttribute('data-etat')).toBe('')
  })

  it('filtres non activés : la liste complète, comme avant', async () => {
    rendreVolumineuxFiltre(false)
    await new Promise((r) => setTimeout(r, 400))
    expect(screen.getByTestId('taxon-especes-table').getAttribute('data-especes')).toBe('1:5000,2:300,3:90')
  })
})
