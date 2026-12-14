// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { useMemo } from 'react'
import { useAppStore } from '@/store/useAppStore'
import { composerAffichage, modePageDe, segmenterLayout } from '@/lib/charts/composerAffichage'
import { PRESENTATION_PAR_DEFAUT, pilulesDansLaPage, titresEffectifs, type Bloc, type LayoutMondePublic } from '@/lib/layoutMonde'
import { largeurTerritoire } from '@/lib/statsRegistry/largeurs'
import type { StatsKeys } from '@/lib/statsRegistry'
import { AUCUNE_CLE_ECARTEE, ordreAffiche, type GroupesAffiches } from './groupesAffiches'

const AUCUN_BLOC: readonly Bloc[] = []

/**
 * Les groupes affichés de la page territoire (story `backlog-sommaire-11a`, AC6) : hook mince sur le
 * noyau `composerAffichage`.
 *
 * Sélectionne `statsOrder` et le monde `adminLayoutTerritoire` (stabilisé par `useMondeStable` en
 * amont, story 9), puis compose sous `useMemo` à dépendances primitives ou stables. Jamais un
 * sélecteur Zustand qui construit les groupes (R6-10), aucune stabilisation propre.
 *
 * `ecartees` : les clés allumées que la page ne rendra pas faute de données. D'identité stable au
 * site d'appel (mémoïsée), sinon chaque rendu recompose.
 *
 * Branché par la story 11b (C3), dans le commit où le store cesse de replier : la grille, la
 * comparaison, le chipset et le partage le lisent.
 */
export function useGroupesAffichesTerritoire(ecartees: ReadonlySet<string> = AUCUNE_CLE_ECARTEE): GroupesAffiches<StatsKeys> {
  const statsOrder = useAppStore((s) => s.statsOrder)
  const monde = useAppStore((s) => s.adminLayoutTerritoire)
  const blocs = monde?.blocs ?? AUCUN_BLOC
  // Story `backlog-bandeau-4` (D4-1) : les titres que la page applique (`lateral` rend par sections).
  const titres = titresEffectifs(monde?.presentation ?? PRESENTATION_PAR_DEFAUT.territoire)
  const ordre = monde?.presentation.ordre ?? PRESENTATION_PAR_DEFAUT.territoire.ordre
  // Correctif D-S37 : en `lateral`, l'arbre du bandeau latéral porte les pilules dès 1024 px.
  const pilules = pilulesDansLaPage(monde?.presentation ?? PRESENTATION_PAR_DEFAUT.territoire)

  const { groupes, modePage } = useMemo(
    () => composerAffichage<StatsKeys>({ statsOrder, blocs, mode: { titres, ordre }, getWidth: largeurTerritoire, ecartees }),
    [statsOrder, blocs, titres, ordre, ecartees],
  )
  const segments = useMemo(() => segmenterLayout<StatsKeys>(blocs), [blocs])
  return useMemo(() => ({ groupes, segments, modePage, pilulesDansLaPage: pilules }), [groupes, segments, modePage, pilules])
}

/**
 * Le booléen du mode page de la page territoire, sans composer les groupes (story `backlog-sommaire-13a`,
 * AC1, AC2) : la page le lit pour retirer l'encart « Statistiques ». C'est `modePageDe` du noyau, sur
 * les mêmes entrées que `useGroupesAffichesTerritoire` : jamais une relecture de `presentation.titres`
 * par un composant.
 */
export function useModePageTerritoire(): boolean {
  const monde = useAppStore((s) => s.adminLayoutTerritoire)
  return modePageDe(monde?.blocs ?? AUCUN_BLOC, titresEffectifs(monde?.presentation ?? PRESENTATION_PAR_DEFAUT.territoire))
}

/**
 * L'ordre affiché de la page territoire, à plat (story `backlog-sommaire-11b`, AC4) : les clés des
 * groupes, à la suite. Lu par les surfaces qui suivent l'écran sans rendre de grille par groupe (la
 * comparaison, le chipset, l'export) ; jamais par l'URL, qui porte `statsOrder` brut.
 */
export function useClesAfficheesTerritoire(): readonly StatsKeys[] {
  const { groupes } = useGroupesAffichesTerritoire()
  return useMemo(() => ordreAffiche(groupes), [groupes])
}

/**
 * La même composition, hors React, sur un état lu à l'instant (story `backlog-sommaire-11b`, AC4) :
 * l'export du ZIP capture l'ordre affiché au moment du clic (`snapshotNow`), sans attendre un rendu.
 * Mêmes entrées que le hook.
 */
export function ordreAfficheTerritoireDepuis(
  statsOrder: readonly StatsKeys[],
  monde: LayoutMondePublic<'territoire'> | null,
): StatsKeys[] {
  const { groupes } = composerAffichage<StatsKeys>({
    statsOrder,
    blocs: monde?.blocs ?? AUCUN_BLOC,
    mode: {
      titres: titresEffectifs(monde?.presentation ?? PRESENTATION_PAR_DEFAUT.territoire),
      ordre: monde?.presentation.ordre ?? PRESENTATION_PAR_DEFAUT.territoire.ordre,
    },
    getWidth: largeurTerritoire,
  })
  return ordreAffiche(groupes)
}
