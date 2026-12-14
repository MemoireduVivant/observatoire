// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { useMemo } from 'react'
import { useFicheStore } from '@/store/FicheStoreProvider'
import { composerAffichage, modePageDe, segmenterLayout, type DisponibiliteFiche } from '@/lib/charts/composerAffichage'
import { deriverDispositif, pilulesDansLaPage, titresEffectifs, type LayoutMondePublic } from '@/lib/layoutMonde'
import { largeurFiche } from '@/lib/fiches/largeurs'
import { clesRendablesFiche, contexteFiche, type ContexteFiche } from '@/lib/visu/sectionDisponibilite'
import { EMPTY_VISU_CONFIG, type AdminVisuConfig } from '@/lib/visu/toggleableVisu'
import type { TaxonRangSupra } from '@/lib/taxonRang'
import { AUCUNE_CLE_ECARTEE, type AffichageFiche, type GroupesAffiches } from './groupesAffiches'

/** Le contexte de disponibilité de la fiche ; une fiche taxon sans rang n'en a pas. */
function disponibiliteDe(contexte: ContexteFiche['contexte'], rang: TaxonRangSupra | null, rendables: ReadonlySet<string>): DisponibiliteFiche | undefined {
  if (contexte === 'espece') return { ctx: { contexte: 'espece' }, rendables }
  return rang === null ? undefined : { ctx: { contexte: 'taxon', rang }, rendables }
}

/** Aucun éditorial dans la grille analytique : ils ont leurs propres emplacements (story 13a). */
const AUCUN_EDITORIAL: readonly string[] = []

/**
 * Les groupes affichés d'une fiche espèce ou taxon (story `backlog-sommaire-11a`, AC6) : hook mince
 * sur le noyau `composerAffichage`, lu dans le store fiche de son Provider.
 *
 * `monde` : le monde `espece` stabilisé par `useMondeStable` au premier maillon client (story 10),
 * reçu en argument, jamais recomposé. `rendables` (`clesRendablesDuContexte`), `editoriaux` et
 * `ecartees` : d'identité stable au site d'appel. Le contexte se passe en primitives (`contexte`,
 * `rang`) : jamais un objet construit au site d'appel. L'ordre des fiches est toujours celui de
 * l'admin.
 */
export function useGroupesAffichesFiche(
  monde: LayoutMondePublic<'espece'>,
  contexte: ContexteFiche['contexte'],
  rang: TaxonRangSupra | null,
  rendables: ReadonlySet<string>,
  editoriaux: readonly string[],
  ecartees: ReadonlySet<string> = AUCUNE_CLE_ECARTEE,
): GroupesAffiches<string> {
  const statsOrder = useFicheStore((s) => s.statsOrder)
  const blocs = monde.blocs
  // Story `backlog-bandeau-4` (D4-1) : les titres que la page applique (`lateral` rend par sections).
  const titres = titresEffectifs(monde.presentation)
  // Correctif D-S37 : en `lateral`, l'arbre du bandeau latéral porte les pilules dès 1024 px.
  const pilules = pilulesDansLaPage(monde.presentation)

  const { groupes, modePage } = useMemo(
    () =>
      composerAffichage<string>({
        statsOrder,
        blocs,
        mode: { titres, ordre: 'admin' },
        getWidth: largeurFiche,
        ecartees,
        editoriaux,
        disponibilite: disponibiliteDe(contexte, rang, rendables),
      }),
    [statsOrder, blocs, titres, ecartees, editoriaux, contexte, rang, rendables],
  )
  const segments = useMemo(
    () => segmenterLayout<string>(blocs, disponibiliteDe(contexte, rang, rendables)),
    [blocs, contexte, rang, rendables],
  )
  return useMemo(() => ({ groupes, segments, modePage, pilulesDansLaPage: pilules }), [groupes, segments, modePage, pilules])
}

/**
 * Les groupes de la grille analytique d'une fiche (story `backlog-sommaire-11b`, AC4) : le même hook,
 * lu sur l'`AffichageFiche` que le Content a construit. `ecartees` : les clés que la grille ne rend
 * pas (gate de données du binding, ou ce que le chipset ne propose pas), d'identité stable.
 */
export function useGroupesAffichesDeLaFiche(affichage: AffichageFiche, ecartees: ReadonlySet<string> = AUCUNE_CLE_ECARTEE): GroupesAffiches<string> {
  return useGroupesAffichesFiche(affichage.monde, affichage.contexte, affichage.rang, affichage.rendables, AUCUN_EDITORIAL, ecartees)
}

/**
 * Le booléen du mode page d'une fiche, sans composer les groupes (story `backlog-sommaire-13a`, AC1,
 * AC2) : l'explorable le lit pour retirer l'encart « Statistiques » et rendre son flux par groupes.
 * C'est `modePageDe` du noyau, sur les mêmes entrées que `useGroupesAffichesFiche` : jamais une
 * relecture de `presentation.titres` par un composant. Une section indisponible sur cette fiche ne le
 * change pas.
 */
export function useModePageFiche(affichage: AffichageFiche): boolean {
  return modePageDe(affichage.monde.blocs, titresEffectifs(affichage.monde.presentation))
}

/**
 * Construit l'`AffichageFiche` d'une fiche, une fois, au Content (story `backlog-sommaire-11b`, AC4).
 * `monde` est le monde `espece` stabilisé (`useMondeStable`, story 10) : chaque mémo n'a que des
 * dépendances stables. `dispositif` ne dépend que du monde, les clés rendables du contexte et de la
 * config.
 */
export function useAffichageFiche(
  monde: LayoutMondePublic<'espece'>,
  contexte: ContexteFiche['contexte'],
  rang: TaxonRangSupra | null,
  visuConfig: AdminVisuConfig | undefined,
  kpiEpingle: boolean,
): AffichageFiche {
  const dispositif = useMemo(() => deriverDispositif(monde), [monde])
  const rendables = useMemo(() => {
    const ctx = contexteFiche(contexte, rang)
    return ctx ? clesRendablesFiche(ctx, visuConfig ?? EMPTY_VISU_CONFIG, kpiEpingle) : AUCUNE_CLE_ECARTEE
  }, [contexte, rang, visuConfig, kpiEpingle])
  return useMemo(() => ({ monde, dispositif, contexte, rang, rendables }), [monde, dispositif, contexte, rang, rendables])
}
