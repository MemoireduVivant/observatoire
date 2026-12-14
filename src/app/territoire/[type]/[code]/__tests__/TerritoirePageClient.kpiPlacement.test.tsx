// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-kpi-placement-3-admin-et-territoire` — RENDU de la surface territoire, PAR MODE
 * (AC9, AC10, AC11, AC13, AC14).
 *
 * ⛔ **La panne que ce fichier existe pour rendre impossible : TROIS bandeaux.** Sans le gate de
 * la décision 4, un tenant en mode `'entete'` avec `show_header_kpis` à `true` — c'est-à-dire le
 * DÉFAUT, donc la majorité du parc — verrait les 2 chiffres de l'en-tête, PUIS les indicateurs
 * remontés, PUIS les filtres. Ça se voit au premier coup d'œil… et ça ne rougit dans aucun test
 * si personne n'écrit l'assertion. C'est le seul endroit du dépôt où elle est écrite.
 *
 * ⚠️ **Le mode `'flux'` compte autant que l'autre** : c'est l'état de TOUT LE PARC existant. Un
 * rendu « presque identique » y serait une régression subie par des tenants qui n'ont rien
 * réglé, pour une fonctionnalité qu'ils n'ont pas demandée.
 *
 * ⚠️ La branche `'entete'` n'est **PAS couvrable en E2E** (serveur Playwright sans DB ⇒
 * `resolveKpiPlacement` rend toujours `'flux'`) — même précédent que le shim `share_menu`,
 * `default_world` et `layers_config`. La preuve est ici, unitaire ; l'E2E ne couvre que la
 * non-régression du défaut (AC18).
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

function monter(opts: { kpiEpingle: boolean; showHeaderKpis?: boolean; kpiVisible?: boolean }) {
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
    />,
  )
}

const bandeaux = () => screen.queryAllByTestId('territoire-kpi-bandeau')
const doublonEnTete = () => screen.queryByTestId('territoire-header-kpis')

beforeEach(() => {
  useAppStore.setState({ communeData: null, speciesData: null })
})

describe('Mode `entete` — le bandeau remonte, le doublon s’efface (AC9, AC10, AC14)', () => {
  it('AC9 — le bandeau est rendu UNE fois et une seule', () => {
    monter({ kpiEpingle: true })
    expect(bandeaux()).toHaveLength(1)
  })

  it('AC14 — il précède RÉELLEMENT la barre de filtres dans le DOM (aucune remontée par CSS)', () => {
    monter({ kpiEpingle: true })
    const position = bandeaux()[0].compareDocumentPosition(screen.getByTestId('filter-bar'))
    expect(position & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  /**
   * ⛔ LE cas de la story. `show_header_kpis` vaut `true` (son défaut) : sans le gate, les deux
   * chiffres de l'en-tête S'AJOUTENT au bandeau remonté.
   */
  it('AC10 — les 2 chiffres de l’en-tête ne sont PAS rendus, flag ACTIF', () => {
    monter({ kpiEpingle: true, showHeaderKpis: true })
    expect(doublonEnTete()).toBeNull()
    expect(bandeaux()).toHaveLength(1)
  })

  it('AC10 — ni quand le flag est explicitement éteint (même résultat, autre chemin)', () => {
    monter({ kpiEpingle: true, showHeaderKpis: false })
    expect(doublonEnTete()).toBeNull()
  })

  it('AC13 — stat masquée ⇒ AUCUN bandeau, même épinglé', () => {
    monter({ kpiEpingle: true, kpiVisible: false })
    expect(bandeaux()).toHaveLength(0)
  })

  /**
   * ⛔ **LE cas trouvé en revue adverse (2026-09-03), et il rendait la page VIDE de chiffres.**
   * Gaté sur `kpiEpingle` seul, le doublon d'en-tête s'effaçait DEVANT UN BANDEAU ABSENT : le
   * visiteur qui masque « Indicateurs clés » — chipset, défaut admin, ou lien `?stats=` verrouillé
   * — perdait AUSSI les 2 chiffres d'en-tête, qu'il n'a jamais eu le pouvoir de masquer. Zéro bloc
   * de chiffres sur une page publique : l'autre panne que la décision 4 nomme, à côté des trois
   * bandeaux. La neutralisation suppose désormais un REMPLACEMENT effectif.
   */
  it('AC10/AC13 — stat masquée ⇒ l’en-tête REVIENT : jamais zéro chiffre sur la page', () => {
    monter({ kpiEpingle: true, kpiVisible: false, showHeaderKpis: true })
    expect(bandeaux()).toHaveLength(0)
    expect(doublonEnTete()).not.toBeNull()
  })

  /** Le flag reste maître de SON bloc : masquée + flag éteint ⇒ rien, comme en `'flux'`. */
  it('AC15 — … sauf si le tenant a éteint le flag, qui garde le dernier mot sur son bloc', () => {
    monter({ kpiEpingle: true, kpiVisible: false, showHeaderKpis: false })
    expect(bandeaux()).toHaveLength(0)
    expect(doublonEnTete()).toBeNull()
  })
})

describe('Mode `flux` — le parc existant, strictement inchangé (AC11, AC13)', () => {
  it('AC11 — le bandeau n’est PAS remonté au-dessus des filtres', () => {
    monter({ kpiEpingle: false })
    // Le double de `ZoneDashboards` n'est pas monté ici : ce que ce cas prouve est l'ABSENCE
    // d'insertion par le parent. Le rendu en flux est prouvé par le test de `ZoneDashboards`.
    expect(bandeaux()).toHaveLength(0)
  })

  it('AC11 — les 2 chiffres de l’en-tête restent gouvernés par `show_header_kpis`', () => {
    monter({ kpiEpingle: false, showHeaderKpis: true })
    expect(doublonEnTete()).not.toBeNull()
  })

  it('AC11 — et disparaissent quand le flag est à `false`, comme avant la story', () => {
    monter({ kpiEpingle: false, showHeaderKpis: false })
    expect(doublonEnTete()).toBeNull()
  })

  /**
   * ⚠️ Le défaut du parc n'est pas « le flag est à `true` », c'est « la clé n'existe pas ». Le
   * rendu lit `!== false` : un test qui ne jouerait que la valeur explicite laisserait passer
   * une bascule en `=== true`, qui éteindrait l'en-tête de toutes les instances vierges.
   */
  it('AC15 — flag ABSENT ⇒ en-tête rendu (le défaut réel du parc)', () => {
    monter({ kpiEpingle: false, showHeaderKpis: undefined })
    expect(doublonEnTete()).not.toBeNull()
  })
})
