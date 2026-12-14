// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-arbre-couleurs-3` : **comment la rampe des graphiques s'applique à l'arbre du
 * vivant** (Mosaïque, Empilement, Rayonnement, Couronne, Galaxie). Noyau PUR : sans React, sans
 * `pool`, importable d'un Client Component comme du schéma Zod.
 *
 * Trois champs de `theme` (D3-1), qui ne touchent jamais `chart_ramp` (S2-D1) :
 *  - `arbre_mode` : `'classe'` (une couleur par grand groupe, le rendu d'avant) ou `'lignee'` (des
 *    couleurs voisines pour les enfants directs de chaque ancre) ;
 *  - `arbre_tirage` : décale la position de rampe de chaque ancre, `0` = la répartition d'origine ;
 *  - `arbre_largeur` : l'écart entre couleurs voisines, borné par les ancres voisines (D3-5).
 *
 * ⛔ **ADR-26-22 tient** : la lignée DÉPLACE une position sur la rampe, elle ne fabrique aucune
 * teinte. Toute couleur reste `sampleRamp(t, ramp)` ; la géométrie (`positionAncre`, `refleter`,
 * `demiLargeurs`, `positionEnfant`) vit avec `PHI` dans `partitionLayout.ts`.
 *
 * Story `backlog-arbre-couleurs-6` : un quatrième champ, `arbre_epingles`, fixe la couleur d'un
 * grand groupe (D6-1 à D6-6). L'épingle remplace l'échantillon de rampe d'une ANCRE, jamais sa
 * clarté (`fillForNode`) : c'est la seule couleur de l'arbre qui ne sort pas de la rampe, et elle
 * est saisie par l'admin.
 *
 * Doc : `docs/admin-config/theme.md`, section « Couleurs de l'arbre du vivant ».
 */
import type { ThemeResolu } from '@/lib/themeResolve'

/** Les deux modes, le premier est le défaut (lu par `resolveTheme`). */
export const MODES_ARBRE = ['classe', 'lignee'] as const
export type ModeArbre = (typeof MODES_ARBRE)[number]

/** Les trois écarts ; le défaut est `'moyenne'`, pas le premier de la liste. */
export const LARGEURS_ARBRE = ['etroite', 'moyenne', 'large'] as const
export type LargeurArbre = (typeof LARGEURS_ARBRE)[number]
export const LARGEUR_ARBRE_DEFAUT: LargeurArbre = 'moyenne'

/** Bornes du tirage : un entier, hors bornes refusé à l'écriture, jamais ramené dans les bornes. */
export const TIRAGE_ARBRE = { min: 0, max: 99, defaut: 0 } as const

/**
 * Largeur TOTALE de l'éventail des enfants sur `[0, 1]` (D3-5), avant la borne des voisines. ⏳
 * Valeurs de départ, **à trancher au gate visuel** (AC12).
 */
export const CRAN_LIGNEE: Readonly<Record<LargeurArbre, number>> = { etroite: 0.08, moyenne: 0.16, large: 0.3 }

/**
 * Story `backlog-arbre-couleurs-6` (D6-1) : au plus 12 épingles, hors bornes refusé à l'écriture,
 * jamais ramené dans les bornes. Douze suffit à l'intention (quelques groupes phares).
 */
export const EPINGLES_ARBRE_MAX = 12

/** Couleur d'une épingle à l'écriture : `#rrggbb` en minuscules, rien d'autre (D6-1). */
export const COULEUR_EPINGLE_RE = /^#[0-9a-f]{6}$/

/** Une épingle stockée : le `cd_ref` d'une ancre de l'arbre et sa couleur. */
export interface EpingleArbre {
  cd_ref: number
  couleur: string
}

export interface ReglagesArbre {
  mode: ModeArbre
  tirage: number
  largeur: LargeurArbre
  /**
   * Story `backlog-arbre-couleurs-6` : `cd_ref` d'ancre → couleur saisie. Toujours posé par
   * `resolveReglagesArbre` ; absent ou vide, aucune épingle (le rendu d'avant la story).
   */
  epingles?: ReadonlyMap<number, string>
}

/** Le rendu d'avant la story, à l'octet (D3-2). */
export const REGLAGES_ARBRE_DEFAUT: ReglagesArbre = Object.freeze({
  mode: 'classe',
  tirage: TIRAGE_ARBRE.defaut,
  largeur: LARGEUR_ARBRE_DEFAUT,
  epingles: new Map<number, string>(),
})

/** Les replis des quatre champs sont ceux de `resolveTheme` : ce module ne fait que les assembler. */
export function resolveReglagesArbre(theme: ThemeResolu): ReglagesArbre & { epingles: ReadonlyMap<number, string> } {
  return Object.freeze({
    mode: theme.arbre_mode,
    tirage: theme.arbre_tirage,
    largeur: theme.arbre_largeur,
    epingles: new Map(theme.arbre_epingles.map((e) => [e.cd_ref, e.couleur] as const)),
  })
}
