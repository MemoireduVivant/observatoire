// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Ce que partagent les deux hooks de l'affichage (story `backlog-sommaire-11a`, AC6) :
 * `useGroupesAffichesTerritoire` et `useGroupesAffichesFiche`.
 */
import type { GroupeCompose, SegmentLayout } from '@/lib/charts/composerAffichage'
import type { DispositifSections, LayoutMondePublic, PilulesDansLaPage } from '@/lib/layoutMonde'
import type { ContexteFiche } from '@/lib/visu/sectionDisponibilite'
import type { TaxonRangSupra } from '@/lib/taxonRang'

/*
 * Le verrou du mode page (R11-6, ouvert en aperçu par la story 13a) est retiré par la story
 * `backlog-sommaire-13b` : le mode page est complet, `presentation.titres` est servi tel quel, en
 * public comme en aperçu.
 */

/** Ce que rend chaque hook : les groupes du flux, et les segments du layout pour le chipset. */
export interface GroupesAffiches<K extends string> {
  readonly groupes: readonly GroupeCompose<K>[]
  readonly segments: readonly SegmentLayout<K>[]
  /** Le booléen du noyau (`modePageDe`, story 13a, AC1) : jamais recalculé ailleurs. */
  readonly modePage: boolean
  /** Où `GroupePage` rend la rangée de pilules (`pilulesDansLaPage`, correctif D-S37 de `backlog-bandeau-5`). */
  readonly pilulesDansLaPage: PilulesDansLaPage
}

/** Défaut d'identité stable pour `ecartees` : jamais un `new Set()` au site d'appel. */
export const AUCUNE_CLE_ECARTEE: ReadonlySet<string> = new Set()

/**
 * L'ordre AFFICHÉ, à plat : les clés des groupes, à la suite (story `backlog-sommaire-11b`, AC4).
 * C'est ce que lisent les chipsets (cases actives) et les exports (PDF, PNG, capture du ZIP) ; jamais
 * l'URL, qui porte `statsOrder` brut (Q6-1). Dérivé, jamais stocké.
 */
export function ordreAffiche<K extends string>(groupes: readonly GroupeCompose<K>[]): K[] {
  return groupes.flatMap((g) => g.cles)
}

/**
 * Ce que la fiche transmet de son monde `espece` jusqu'aux points de rendu (story `backlog-sommaire-11b`,
 * AC4) : le binding, le chipset, le sommaire, les ancres et le partage. Construit UNE fois par fiche,
 * au Content (`useAffichageFiche`), depuis le monde stabilisé par `useMondeStable` (story 10) :
 * `dispositif` (table clé vers section, sections résolues) et les groupes de l'affichage dérivent de
 * ce même `monde`, jamais de deux dérivations.
 *
 * Lève la règle de la story 10 (« le monde ne descend pas plus bas que le Content ») : le monde
 * descend, dans cet objet, d'identité stable.
 */
export interface AffichageFiche {
  readonly monde: LayoutMondePublic<'espece'>
  readonly dispositif: DispositifSections
  readonly contexte: ContexteFiche['contexte']
  readonly rang: TaxonRangSupra | null
  /** Ce que la fiche peut rendre dans ce contexte (`clesRendablesFiche`) : la disponibilité des sections. */
  readonly rendables: ReadonlySet<string>
}
