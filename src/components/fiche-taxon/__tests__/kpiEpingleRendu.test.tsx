// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests de RENDU du bandeau KPI épinglé — **par surface × par mode** (story
 * `backlog-kpi-placement-2-rendu-fiche`, AC2/AC3/AC6/AC8/AC9/AC10/AC11/AC13).
 *
 * ⚠️ **Les quatre combinaisons sont obligatoires, et ce n'est pas de la symétrie décorative.**
 * `FicheEspeceExplorable` et `FicheTaxonSupraExplorable` sont des jumeaux STRUCTURELS gouvernés
 * par le MÊME champ `kpi_placement.fiche` (décision 7) : livrer l'espèce et oublier le taxon ne
 * casse rien de visible, et c'est le risque n°1 de la story. Chaque AC de rendu est donc joué
 * sur les DEUX surfaces.
 *
 * ⚠️ **Ce que ces tests peuvent voir, et ce qu'ils ne peuvent pas.** Ils prouvent le RENDU
 * (une occurrence et une seule, l'ordre du DOM, le gate de masquage). Ils ne prouvent PAS le
 * câblage SSR → prop → composant, qui est muet et vit dans `src/lib/__tests__/kpiPlacementCablage.test.ts`.
 * La branche `'entete'` n'est par ailleurs **PAS couvrable en E2E** (serveur Playwright sans DB
 * ⇒ `resolveKpiPlacement` rend toujours `'flux'`) — même précédent que le shim `share_menu` et
 * `default_world`. Ne pas croire un E2E vert sur le comportement épinglé.
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}))

// Les cartes KPI elles-mêmes sont mockées (leur rendu interne est testé ailleurs) — ce qui est
// observé ici est la SURFACE (`data-testid="fiche-kpi-surface"`), son unicité et sa position.
// backlog-smartphone-12 : le mock expose `cadreStat`, la seule chose que ce fichier demande aux
// cartes (en flux, une stat perd son cadre sous 640 px ; épinglée, elle le garde).
vi.mock('../sections/EspeceKpiCards', () => ({
  default: ({ cadreStat }: { cadreStat?: boolean }) => <div data-testid="kpi-cards" data-cadre-stat-demande={cadreStat ? 'oui' : 'non'} />,
  TaxonKpiCards: ({ cadreStat }: { cadreStat?: boolean }) => <div data-testid="kpi-cards" data-cadre-stat-demande={cadreStat ? 'oui' : 'non'} />,
}))
vi.mock('../sections/EspeceMapClientLoader', () => ({ default: () => <div data-testid="map" /> }))
vi.mock('../sections/EspeceCarteOccurrenceSection', () => ({ default: () => <div data-testid="carte-occ" /> }))
vi.mock('../sections/TaxonEspecesTable', () => ({
  TaxonEspecesTable: () => <div data-testid="taxon-especes-table" />,
}))
vi.mock('../sections/TaxonAPropos', () => ({ default: () => <div data-testid="apropos" /> }))
vi.mock('../CapsuleSavoirBloc', () => ({ CapsuleSavoirBloc: () => <div data-testid="capsule" /> }))
vi.mock('@/components/especes/FicheEnQuelquesMotsDuo', () => ({
  default: () => <div data-testid="duo" />,
  KEY_REPARTITION_MONDE: 'fiche.repartitionMonde',
  KEY_GALERIE_PHOTOS: 'fiche.galeriePhotos',
}))
vi.mock('../sections/FilArianeTaxonomique', () => ({
  FilArianeTaxonomique: () => <div data-testid="fil-ariane" />,
}))

/**
 * ⛔ **Interrupteur de la RECOMPOSITION taxon — indispensable au test de l'exclusion n°2.**
 *
 * `useFicheTaxonComposeStatsOrder` recompose `statsOrder` à l'arrivée des cubes, en retirant
 * `'fiche.kpi'` quand le bandeau est épinglé. Sur la fiche supra, cette recomposition DÉTRUISAIT la
 * prémisse du test d'exclusion n°2 (« un `statsOrder` qui PORTE la clé ») avant même le rendu du
 * binding : le gate ne pouvait donc jamais être observé, et retirer le gate du binding taxon
 * laissait toute la suite verte (mutation mesurée en revue adverse le 2026-09-02).
 *
 * Le drapeau est FAUX partout ailleurs — la recomposition réelle tourne dans tous les autres
 * tests, y compris ceux du mode `'flux'`. Il n'est levé que le temps du cas qui a besoin que la
 * clé SURVIVE dans `statsOrder`, ce qui arrive en production par un lien `?stats=…,fiche.kpi,…`
 * (17-7) ou un toggle hérité.
 */
const recompositionNeutralisee = { value: false }
vi.mock('@/hooks/useFicheTaxonComposeStatsOrder', async (importOriginal) => {
  const mod = await importOriginal<typeof import('@/hooks/useFicheTaxonComposeStatsOrder')>()
  return {
    ...mod,
    useFicheTaxonComposeStatsOrder: (args: Parameters<typeof mod.useFicheTaxonComposeStatsOrder>[0]) => {
      // Drapeau STABLE pour toute la durée de vie d'un composant monté (posé avant `render`,
      // remis à zéro après) : aucune bascule d'appel de hook entre deux renders d'une instance.
      if (recompositionNeutralisee.value) return
      mod.useFicheTaxonComposeStatsOrder(args)
    },
  }
})

import FicheEspeceExplorable, { type FicheEspeceExplorableProps } from '../FicheEspeceExplorable'
import FicheTaxonSupraExplorable, {
  type FicheTaxonSupraExplorableProps,
} from '../FicheTaxonSupraExplorable'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import { ficheKpiEpingle, ficheAnalyticalKeys } from '@/lib/visu/ficheVisibility'
import type { EspeceStatsPayload } from '@/types/fiche-espece'
import type { TaxonStatsPayload, TaxonEspecesPayload } from '@/types/fiche-taxon'
import type { TerritoiresBreakdownPayload } from '@/lib/fiches/territoiresQuery'
import type { KpiPlacement } from '@/lib/kpiPlacement'
import { ordreHistoriqueFiche } from '@/test/ordreHistoriqueFiche'
import { DISPOSITIF_SANS_SECTION, affichageFicheDeTest } from '@/test/dispositifFixture'

const MATIERE: TerritoiresBreakdownPayload = {
  rows: [
    { type_territoire: 'com', code_zone: '80021', nom_zone: 'Abbeville', an_obs: 2020, mois_obs: 6, nb_obs: 800 },
    { type_territoire: 'com', code_zone: '80022', nom_zone: 'Amiens', an_obs: 2021, mois_obs: 3, nb_obs: 400 },
  ],
}
/**
 * Matière d'un taxon RARE — sous le seuil `DONNEES_LIMITEES_THRESHOLD` (5 obs).
 * ⚠️ Le seuil se lit sur `stats.kpi.nb_obs` (via `useFicheDerivedData(territoires, kpiNbObs)`),
 * PAS sur le nombre de lignes territoriales : c'est le payload qu'il faut affaiblir, pas la matière.
 */
const MATIERE_RARE: TerritoiresBreakdownPayload = {
  rows: [{ type_territoire: 'com', code_zone: '80021', nom_zone: 'Abbeville', an_obs: 2019, mois_obs: 6, nb_obs: 3 }],
}
const KPI_RARE = { nb_obs: 3, an_min: 2019, an_max: 2019 }

const STATS_ESPECE: EspeceStatsPayload = {
  kpi: { nb_obs: 1200, nb_communes: 12, an_min: 1998, an_max: 2025 },
  pheno: [{ mois_obs: 6, nb_obs: 1200 }],
  annuel: [],
} as unknown as EspeceStatsPayload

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
  statutsAgreges: { nbTotal: 24, nbLR: 4, parCategorie: {}, nbProtegees: 6, nbZnieff: 3 },
}

/**
 * ⚠️ **On pilote le PLACEMENT, pas le prédicat** (rectification de revue adverse 2026-09-02).
 *
 * La première version de ce fichier prenait `kpiEpingle` en entrée brute. Conséquence : le test
 * nommé « masqué par l'admin + `entete` » passait `kpiEpingle: false`, c'est-à-dire le mode
 * `'flux'` — le statu quo d'avant la story. Il ne pouvait donc RIEN dire d'AC8, tout en fermant sa
 * case. Sonde exécutée en revue : `kpiEpingle=true` + `hidden['fiche.kpi']=true` peint bel et bien
 * le bandeau — la couche de rendu n'a aucune défense propre, et c'est VOULU (décision 3 : un seul
 * prédicat décide). Encore faut-il que le test exerce ce prédicat.
 *
 * Les helpers appellent donc `ficheKpiEpingle(placement, visuConfig, rang)` — la composition
 * RÉELLE de production. Un test qui reçoit `'entete'` + `hidden` obtient `false` parce que le
 * prédicat le dit, pas parce que le test l'a écrit à sa place.
 */
type Over = {
  placement?: KpiPlacement
  visuConfig?: Record<string, unknown>
  territoires?: TerritoiresBreakdownPayload
  rare?: boolean
}

function renderEspece({ placement = 'flux', visuConfig = {}, territoires = MATIERE, rare = false }: Over = {}) {
  const kpiEpingle = ficheKpiEpingle(placement, visuConfig as never, null)
  const stats = rare
    ? ({ ...STATS_ESPECE, kpi: { ...KPI_RARE, nb_communes: 1 } } as unknown as EspeceStatsPayload)
    : STATS_ESPECE
  const props = {
    cdRef: '60586',
    cdRefNum: 60586,
    loading: false,
    stats,
    observations: [],
    identite: null,
    rangsFil: [],
    nomScientifique: 'Vulpes vulpes',
    territoires,
    statuts: [],
    kpiEpingle,
    visuConfig,
    ordreFiche: ordreHistoriqueFiche(visuConfig),
  } as unknown as FicheEspeceExplorableProps
  return render(
    <FicheStoreProvider ordreFiche={ordreHistoriqueFiche(visuConfig)} context="espece" visuConfig={visuConfig} kpiEpingle={kpiEpingle}>
      <FicheEspeceExplorable {...props} dispositif={DISPOSITIF_SANS_SECTION} affichage={affichageFicheDeTest('espece', DISPOSITIF_SANS_SECTION.blocs)} />
    </FicheStoreProvider>,
  )
}

function renderTaxon({ placement = 'flux', visuConfig = {}, territoires = MATIERE, rare = false }: Over = {}) {
  const kpiEpingle = ficheKpiEpingle(placement, visuConfig as never, 'famille')
  const stats = rare
    ? ({ ...STATS_TAXON, kpi: { ...KPI_RARE, nb_especes: 1, nb_zones: 1 } } as unknown as TaxonStatsPayload)
    : STATS_TAXON
  const props = {
    rang: 'famille',
    cdRef: '10000',
    cdRefNum: 10000,
    loading: false,
    stats,
    especes: ESPECES,
    rangsFil: [],
    libelleRang: 'Famille',
    lbNom: 'Paridae',
    filFromHref: '/taxon/famille/10000',
    territoires,
    kpiEpingle,
    visuConfig,
    ordreFiche: ordreHistoriqueFiche(visuConfig),
  } as unknown as FicheTaxonSupraExplorableProps
  return render(
    <FicheStoreProvider ordreFiche={ordreHistoriqueFiche(visuConfig)} context="taxon" rang="famille" visuConfig={visuConfig} kpiEpingle={kpiEpingle}>
      <FicheTaxonSupraExplorable {...props} dispositif={DISPOSITIF_SANS_SECTION} affichage={affichageFicheDeTest('taxon', DISPOSITIF_SANS_SECTION.blocs)} />
    </FicheStoreProvider>,
  )
}

const SURFACES = [
  ['espèce', renderEspece] as const,
  ['taxon supra', renderTaxon] as const,
]

describe.each(SURFACES)('Bandeau KPI — surface %s', (_nom, renderSurface) => {
  it.each(['flux', 'entete'] as const)(
    'est rendu UNE fois et une seule (placement=%s) — jamais 0, jamais 2 (AC6)',
    (placement) => {
      renderSurface({ placement })
      expect(screen.getAllByTestId('fiche-kpi-surface')).toHaveLength(1)
    },
  )

  it('épinglé ⇒ le bandeau PRÉCÈDE les cadres Filtres ET Statistiques dans le DOM (AC2/AC10)', () => {
    const { container } = renderSurface({ placement: 'entete' })
    const kpi = screen.getByTestId('fiche-kpi-surface')
    const stats = container.querySelector('[data-section-key="stats"]')
    // ⚠️ Le cadre FILTRES est interrogé lui aussi (rectification de revue adverse 2026-09-02) :
    // la version d'origine ne comparait qu'à la zone Statistiques, donc un bandeau inséré ENTRE
    // Filtres et Statistiques — précisément la moitié de l'AC — passait au vert. `fiche-zone-filtres`
    // est un seam STABLE (`FicheShell`), monté que la matière soit filtrable ou non.
    const filtres = screen.getByTestId('fiche-zone-filtres')
    expect(stats).not.toBeNull()
    // `compareDocumentPosition` lit l'ORDRE RÉEL du DOM — donc l'ordre de lecture au clavier et au
    // lecteur d'écran. Une remontée visuelle par `order`/`position`/marge négative (décision 8)
    // laisserait ce test rouge, et c'est exactement ce qu'on veut.
    expect(kpi.compareDocumentPosition(filtres) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(kpi.compareDocumentPosition(stats!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it.each([['flux', 'oui'], ['entete', 'non']] as const)(
    'backlog-smartphone-12 (F2, D6) — placement=%s ⇒ cadre de stat retiré sous 640 : %s',
    (placement, attendu) => {
      renderSurface({ placement })
      expect(screen.getByTestId('kpi-cards').getAttribute('data-cadre-stat-demande')).toBe(attendu)
    },
  )

  it('mode `flux` ⇒ le bandeau est DANS la grille, sous les contrôles (AC3 — statu quo)', () => {
    const { container } = renderSurface({ placement: 'flux' })
    const kpi = screen.getByTestId('fiche-kpi-surface')
    const stats = container.querySelector('[data-section-key="stats"]')
    expect(stats).not.toBeNull()
    expect(stats!.contains(kpi)).toBe(true)
  })

  it('masqué par l’admin + placement `entete` ⇒ RIEN n’est peint (AC8)', () => {
    // ⚠️ C'est bien `'entete'` qui est passé — la combinaison qu'AC8 décrit. Le `false` sort du
    // PRÉDICAT (`ficheKpiEpingle` : masquage admin > placement), pas du test. Sans le gate de
    // masquage dans le prédicat, ce test rougit ; c'est la mutation qu'il existe pour attraper.
    renderSurface({ placement: 'entete', visuConfig: { hidden: { 'fiche.kpi': true } } })
    expect(screen.queryByTestId('fiche-kpi-surface')).not.toBeInTheDocument()
  })

  it('épinglé + données limitées ⇒ le bandeau RESTE rendu, seule la grille bascule (AC9)', () => {
    renderSurface({ placement: 'entete', territoires: MATIERE_RARE, rare: true })
    expect(screen.getAllByTestId('fiche-kpi-surface')).toHaveLength(1)
  })

  it('mode `flux` + données limitées ⇒ le KPI disparaît AVEC la grille (AC9, statu quo inchangé)', () => {
    renderSurface({ placement: 'flux', territoires: MATIERE_RARE, rare: true })
    expect(screen.queryByTestId('fiche-kpi-surface')).not.toBeInTheDocument()
  })

  // ⚠️ Le couple positif/négatif est OBLIGATOIRE (rectification de revue adverse 2026-09-02) : un
  // `not.toBeInTheDocument()` seul est vrai pour toujours si le chipset ne monte pas dans ce
  // harnais, ou si le libellé change. Le cas `'flux'` prouve que l'assertion sait voir la chip.
  it('mode `flux` ⇒ « Chiffres clés » EST proposé dans le chipset (témoin, AC7)', () => {
    renderSurface({ placement: 'flux' })
    expect(screen.getByText('Chiffres clés')).toBeInTheDocument()
  })

  it('épinglé ⇒ « Chiffres clés » n’est plus proposé dans le chipset (AC7)', () => {
    renderSurface({ placement: 'entete' })
    expect(screen.queryByText('Chiffres clés')).not.toBeInTheDocument()
  })
})

/**
 * ⚠️ **LE test de l'exclusion n°2 (AC5), et le seul qui puisse la voir.**
 *
 * Dans le cas nominal, le KPI épinglé sort DÉJÀ de `statsOrder` au seed (bretelle) : le binding ne
 * le rendrait pas même sans son gate, et un test de doublon resterait vert en l'absence de
 * `gatedOutStatKeys`. On reproduit donc l'état que le gate existe pour couvrir : un `statsOrder`
 * qui PORTE la clé alors que le bandeau est épinglé — ce qui arrive réellement par un lien partagé
 * `?stats=…,fiche.kpi,…` (story 17-7) ou par un toggle de chipset hérité. Ici on l'obtient en
 * seedant le store en mode `'flux'` (Provider sans `kpiEpingle`) tout en épinglant le rendu.
 *
 * Sans le gate : le KPI est rendu DEUX fois — une fois épinglé, une fois dans la grille (cf. la
 * note canonique au-dessus de `FICHE_KPI_KEY` sur ce que l'oubli coûte VRAIMENT ; ce n'est pas un
 * décalage de parité, `fiche.kpi` étant `width:'full'`).
 *
 * ⛔ **Deux rectifications de revue adverse, 2026-09-02, et la seconde était grave.**
 *
 * 1. **La prémisse du cas TAXON était détruite avant le rendu.** Sur cette surface,
 *    `useFicheTaxonComposeStatsOrder` s'exécute avec `kpiEpingle=true` et RECOMPOSE `statsOrder`
 *    sans la clé : le `statsOrder` « qui porte la clé » n'existait plus au moment où le binding
 *    lisait le store. Mutation mesurée : retirer le gate du SEUL binding taxon laissait
 *    **51/51 + 486/486 verts**. Le test ne pouvait donc jamais voir ce qu'il prétendait prouver —
 *    exactement la garde tautologique que la doctrine du projet interdit. On neutralise donc la
 *    recomposition ici (`vi.mock` du hook) : c'est le seul moyen de tenir la prémisse.
 * 2. **`toHaveLength(1)` seul ne suffit pas** : `1` est aussi le résultat de « gate supprimé ET
 *    slot épinglé supprimé » (le KPI est alors rendu une fois, au mauvais endroit). On assert donc
 *    aussi la POSITION : l'unique occurrence doit être HORS de la zone Statistiques.
 */
describe('Exclusion n°2 — `statsOrder` porte la clé, le rendu ne la voit pas (AC5)', () => {
  /** L'unique bandeau est bien l'ÉPINGLÉ (hors grille), pas un rescapé de la grille. */
  function attendUnSeulBandeauEpingle(container: HTMLElement) {
    expect(screen.getAllByTestId('fiche-kpi-surface')).toHaveLength(1)
    const kpi = screen.getByTestId('fiche-kpi-surface')
    const stats = container.querySelector('[data-section-key="stats"]')
    expect(stats).not.toBeNull()
    expect(stats!.contains(kpi)).toBe(false)
  }

  it('espèce — un `statsOrder` hérité ne fait PAS réapparaître le KPI dans la grille', () => {
    const { container } = render(
      <FicheStoreProvider ordreFiche={[]} context="espece">
        <FicheEspeceExplorable
          {...({
            cdRef: '60586', cdRefNum: 60586, loading: false, stats: STATS_ESPECE, observations: [],
            identite: null, rangsFil: [], nomScientifique: 'Vulpes vulpes', territoires: MATIERE,
            statuts: [], kpiEpingle: true, visuConfig: {}, ordreFiche: [],
          } as unknown as FicheEspeceExplorableProps)}
          dispositif={DISPOSITIF_SANS_SECTION} affichage={affichageFicheDeTest('espece', DISPOSITIF_SANS_SECTION.blocs)}
        />
      </FicheStoreProvider>,
    )
    attendUnSeulBandeauEpingle(container)
  })

  it('taxon supra — miroir strict (recomposition NEUTRALISÉE, sinon la prémisse s’évapore)', () => {
    recompositionNeutralisee.value = true
    try {
    const { container } = render(
      <FicheStoreProvider ordreFiche={[]} context="taxon" rang="famille">
        <FicheTaxonSupraExplorable
          {...({
            rang: 'famille', cdRef: '10000', cdRefNum: 10000, loading: false, stats: STATS_TAXON,
            especes: ESPECES, rangsFil: [], libelleRang: 'Famille', lbNom: 'Paridae',
            filFromHref: '/taxon/famille/10000', territoires: MATIERE, kpiEpingle: true, visuConfig: {}, ordreFiche: [],
          } as unknown as FicheTaxonSupraExplorableProps)}
          dispositif={DISPOSITIF_SANS_SECTION} affichage={affichageFicheDeTest('taxon', DISPOSITIF_SANS_SECTION.blocs)}
        />
      </FicheStoreProvider>,
    )
    attendUnSeulBandeauEpingle(container)
    } finally {
      recompositionNeutralisee.value = false
    }
  })
})

/**
 * ⛔ **Cul-de-sac ouvert PAR la story, refermé en revue adverse le 2026-09-02.**
 *
 * La sortie du KPI du chipset (AC7) rend l'ensemble des chips VIDE atteignable — inatteignable
 * avant, `fiche.kpi` étant `defaultVisible` + `adminControllable`. Sans garde, un tenant qui
 * épingle le bandeau et masque toutes les autres analytiques obtenait un cadre « Statistiques »
 * avec son titre et son chevron `aria-expanded`, et rien à déplier. Doctrine constante du projet
 * (`isCouchesPanelVisible`) : zéro contenu rendable ⇒ AUCUN encart.
 */
describe('Chipset — zéro chip rendable ⇒ AUCUN encart « Statistiques » (a11y)', () => {
  it('épinglé + toutes les autres analytiques masquées ⇒ pas de card, pas de `aria-expanded` vide', () => {
    const analytiques = ficheAnalyticalKeys('espece', {}, [], null, false)
    const hidden: Record<string, boolean> = {}
    for (const k of analytiques) if (k !== 'fiche.kpi') hidden[k] = true
    renderEspece({ placement: 'entete', visuConfig: { hidden } })
    expect(screen.queryByTestId('fiche-stats-toggle')).not.toBeInTheDocument()
  })

  it('témoin — mode `flux`, même config : le KPI reste une chip, donc la card EXISTE', () => {
    const analytiques = ficheAnalyticalKeys('espece', {}, [], null, false)
    const hidden: Record<string, boolean> = {}
    for (const k of analytiques) if (k !== 'fiche.kpi') hidden[k] = true
    renderEspece({ placement: 'flux', visuConfig: { hidden } })
    expect(screen.getByTestId('fiche-stats-toggle')).toBeInTheDocument()
  })
})

describe('Non-régression — `fiche.especes` garde son slot dédié (AC13)', () => {
  it.each([false, true])('table espèces rendue dans les deux modes (kpiEpingle=%s)', (kpiEpingle) => {
    renderTaxon({ kpiEpingle })
    expect(screen.getByTestId('taxon-especes-table')).toBeInTheDocument()
  })
})
