// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les graphiques que les DONNÉES d'un taxon retirent de sa fiche (story
 * `backlog-admin-31-graphiques-masques-par-les-donnees`, AC1).
 *
 * Une seule table, `clé → condition`, porte à la fois le prédicat (les gates de dégénérescence
 * 16-6, 18-7, 18-49, 18-56 et `backlog-statuts-c3`) et la phrase que l'admin lit sous la ligne du
 * graphique. Trois lecteurs, une seule source :
 *  - `ficheComposeStatsOrder` (`ficheVisibility.ts`) compose le défaut de la fiche ;
 *  - `gatedOutStatKeys` (`FicheTaxonCrossFilterBinding.tsx`) retire la carte du rendu ;
 *  - `FicheStatsToggle` retire la pastille du chipset (D2 : absence pure, ni rendu ni proposé).
 *
 * ⚠️ Un gate de données ajouté AILLEURS que dans cette table fait rougir la garde anti-dérive
 * (`__tests__/conditionsDonnees.test.ts`) : la fiche retirerait un graphique que l'écran admin
 * déclare visible, sans un mot (le mode de panne « l'écran ment »).
 *
 * Les prédicats de `heavyChartGates.ts` sont APPELÉS, jamais réécrits. Les phrases interpolent les
 * constantes de `ficheThresholds.ts` : aucun chiffre recopié. Module pur, importable par l'admin.
 */

import {
  ESPECE_CARDINALITY_GATE_MIN_ESPECES,
  FAMILLE_CARDINALITY_GATE_MIN_FAMILIES,
  GROUP_CARDINALITY_GATE_MIN_GROUPS,
  HIERARCHY_GATE_MIN_DIRECT_CHILDREN,
  HIERARCHY_GATE_MIN_POPULATED_LEVELS,
  STATUS_MASS_GATE_MIN_SPECIES,
} from '@/lib/ficheThresholds'
import {
  passesEspeceCardinalityGate,
  passesFamilleCardinalityGate,
  passesGroupCardinalityGate,
  passesHierarchyGate,
  passesStatusMassGate,
} from './heavyChartGates'
import { buildTaxoHierarchy } from './heavyChartTransforms'
import type { TaxonSaisonGroupePoint, TaxonStatutCubeEspece, TaxonStructureEspece } from '@/types/fiche-taxon'

/** Données de cube alimentant l'évaluation des gates (story 16-7, T3/T6). */
export interface FicheGateCube {
  statutsEspeces: ReadonlyArray<TaxonStatutCubeEspece>
  structureEspeces: ReadonlyArray<TaxonStructureEspece>
  structureSaison: ReadonlyArray<TaxonSaisonGroupePoint>
  /** Rang du taxon (raccourci gate hiérarchique : ≤ famille → faux d'emblée). */
  rang?: string
}

/** Les deux cubes lazy de la fiche taxon (16-2 statuts, 16-3 structure et saisonnalité). */
export type CubeFiche = 'statuts' | 'structure'

export interface ConditionDonnees {
  /** Vrai ⇒ le graphique reste. Faux ⇒ ABSENCE PURE (ni carte, ni pastille). */
  garde: (cube: FicheGateCube) => boolean
  /** La phrase de l'admin, sous la ligne du graphique (`/admin/especes/graphiques`). */
  libelle: string
  /** Les cubes que la garde lit : tant que l'un d'eux n'est pas chargé, le chipset ne juge pas. */
  cubes: readonly CubeFiche[]
}

/**
 * « un seul groupe » au seuil 2, « moins de N groupes » au-delà. Le seuil 2 est la valeur produit
 * des trois cardinalités ; la forme générale garde la phrase juste si une constante bouge.
 */
function sousSeuil(min: number, unSeul: string, pluriel: string): string {
  return min === 2 ? unSeul : `moins de ${min} ${pluriel}`
}

const PHRASE_STATUTS = 'l’instance ne fournit pas les statuts des espèces (Listes rouges, protections)'
const PHRASE_GROUPES = `le taxon compte ${sousSeuil(GROUP_CARDINALITY_GATE_MIN_GROUPS, 'un seul groupe', 'groupes')} (Oiseaux, Mammifères…)`

// Une garde par famille de gates : partagée par ses clés, elle n'est évaluée qu'une fois par cube.
const aDesStatuts = (c: FicheGateCube): boolean => c.statutsEspeces.length > 0
const masseDeStatuts = (c: FicheGateCube): boolean => passesStatusMassGate(c.statutsEspeces)
const hierarchie = (c: FicheGateCube): boolean =>
  c.structureEspeces.length > 0 && passesHierarchyGate(buildTaxoHierarchy(c.structureEspeces), c.rang)
const plusieursGroupes = (c: FicheGateCube): boolean =>
  c.structureSaison.length > 0 && passesGroupCardinalityGate(c.structureSaison)
const groupesEtStatuts = (c: FicheGateCube): boolean => plusieursGroupes(c) && aDesStatuts(c)
const plusieursFamilles = (c: FicheGateCube): boolean => passesFamilleCardinalityGate(c.structureEspeces)
const plusieursEspeces = (c: FicheGateCube): boolean => passesEspeceCardinalityGate(c.structureEspeces)

const STATUTS: ConditionDonnees = {
  garde: aDesStatuts,
  libelle: `Retiré quand ${PHRASE_STATUTS}.`,
  cubes: ['statuts'],
}
const MASSE: ConditionDonnees = {
  garde: masseDeStatuts,
  libelle: `Retiré d’une fiche quand le taxon compte moins de ${STATUS_MASS_GATE_MIN_SPECIES} espèces à statut (Liste rouge, protection ou ZNIEFF).`,
  cubes: ['statuts'],
}
/**
 * Gate hiérarchique (sunburst, treemap), ex-`FICHE_HIERARCHY_GATED` de `ficheVisibility.ts`.
 *
 * ⚠️ **Ce n'est PAS un garde-fou de VOLUME** : ne pas le lire comme tel, et surtout ne pas le
 * retirer en croyant supprimer un contournement de perf. Le volume est borné en amont par
 * `capTaxoHierarchy` / `HIERARCHY_LEAF_BUDGET` (`src/lib/ficheThresholds.ts`, story S1 du lot
 * `backlog-fiche-taxon-supra-gel-navigateur`), qui replie l'arbre au rang le plus fin tenant dans
 * le budget de feuilles.
 *
 * Ce qui subsiste ici est le **gate de dégénérescence** de la story 16-6 (A.10), une question de
 * **goût**, pas de coût : une forme « wahou » qui dégénère en un ou deux secteurs est un mauvais
 * rendu, quel que soit son nombre de marks. Le retirer ferait APPARAÎTRE les deux formes sur les
 * fiches famille et les arbres plats, une évolution produit visible, décidée par le PO comme
 * **hors** du périmètre perf (arbitrage AC6 option (b), 2026-08-01).
 *
 * ⚠️ Le gate est évalué sur l'arbre issu de `buildTaxoHierarchy` **avant** repli, volontairement :
 * la profondeur réelle du taxon décide de l'affichage, pas la profondeur résiduelle après
 * plafonnement (sans quoi tout gros taxon replié à l'ordre paraîtrait plat).
 */
const HIERARCHIE: ConditionDonnees = {
  garde: hierarchie,
  libelle: `Retiré des fiches famille, et d’une fiche dont le taxon compte moins de ${HIERARCHY_GATE_MIN_DIRECT_CHILDREN} sous-groupes directs ou moins de ${HIERARCHY_GATE_MIN_POPULATED_LEVELS} niveaux de classification.`,
  cubes: ['structure'],
}
const GROUPES: ConditionDonnees = {
  garde: plusieursGroupes,
  libelle: `Retiré d’une fiche quand ${PHRASE_GROUPES}.`,
  cubes: ['structure'],
}

export const CONDITIONS_DONNEES: Readonly<Record<string, ConditionDonnees>> = {
  // Cube statuts non vide (fallback 42P01 d'une instance sans `v_bdc_status` ⇒ cube vide).
  listesRouges: STATUTS,
  statutsReglementaires: STATUTS,
  // story `backlog-statuts-s4` : `fiche.repartitionLr` consomme le MÊME cube `/statuts`. Sans
  // cette ligne elle survivait à un cube VIDE. Chemin muet : instance mdv sans
  // `taxonomie.v_bdc_status` ⇒ la route rend `STATUTS_CUBE_VIDE` en 200 (fallback `PG_UNDEFINED`,
  // INV-005) ⇒ ses deux voisines disparaissent proprement, celle-ci reste,
  // `construireRepartitionLr([])` rend `nbPresentes === 0`, et le composant fait `return null`
  // À L'INTÉRIEUR de son `<div>` de colonne : une case PLEINE LARGEUR vide. Second chemin, sans
  // mdv : un taxon dont toutes les lignes du cube portent `cd_ref_sp: null` (descendance observée
  // au seul genre).
  'fiche.repartitionLr': STATUTS,
  // Masse critique d'espèces à statut (16-6, `backlog-statuts-c3`).
  waffleStatuts: MASSE,
  sankeyGroupesStatuts: MASSE,
  bumpStatutsLR: MASSE,
  // Profondeur de l'arbre (16-6, A.10) : un gate de goût, pas de coût (cf. `FICHE_HIERARCHY_GATED`).
  sunburstTaxo: HIERARCHIE,
  treemapTaxo: HIERARCHIE,
  // Cardinalité `group2_inpn` (18-7, 18-47, 18-50, 18-53, 18-55).
  heatmapGroupe: GROUPES,
  groupes: GROUPES,
  pieGroupes: GROUPES,
  swarmplotEspeces: GROUPES,
  evolutionGroupes: GROUPES,
  // Double gate (18-52) : cardinalité de groupe ET cube statuts non vide.
  chordStatuts: {
    garde: groupesEtStatuts,
    libelle: `Retiré d’une fiche quand ${PHRASE_GROUPES}, ou quand ${PHRASE_STATUTS}.`,
    cubes: ['statuts', 'structure'],
  },
  // Cardinalité famille (18-49).
  scatterRichesse: {
    garde: plusieursFamilles,
    libelle: `Retiré d’une fiche quand le taxon compte ${sousSeuil(FAMILLE_CARDINALITY_GATE_MIN_FAMILIES, 'une seule famille', 'familles')}.`,
    cubes: ['structure'],
  },
  // Cardinalité espèce (18-56).
  topEspeces: {
    garde: plusieursEspeces,
    libelle: `Retiré d’une fiche quand le taxon compte ${sousSeuil(ESPECE_CARDINALITY_GATE_MIN_ESPECES, 'une seule espèce', 'espèces')}.`,
    cubes: ['structure'],
  },
}

function retirees(cube: FicheGateCube, jugee: (c: ConditionDonnees) => boolean): ReadonlySet<string> {
  // Une garde partagée par plusieurs clés (l'arbre taxonomique notamment) n'est calculée qu'une fois.
  const verdicts = new Map<ConditionDonnees['garde'], boolean>()
  const out = new Set<string>()
  for (const [cle, condition] of Object.entries(CONDITIONS_DONNEES)) {
    if (!jugee(condition)) continue
    let passe = verdicts.get(condition.garde)
    if (passe === undefined) {
      passe = condition.garde(cube)
      verdicts.set(condition.garde, passe)
    }
    if (!passe) out.add(cle)
  }
  return out
}

/**
 * Les clés que les données du taxon retirent, cubes CONNUS. Un cube absent se passe vide : c'est
 * la politique de la composition et de la grille, qui cachent une carte tant que ses données n'ont
 * pas prouvé qu'elle se rend.
 */
export function clesRetireesParLesDonnees(cube: FicheGateCube): ReadonlySet<string> {
  return retirees(cube, () => true)
}

/** Un cube de gate dont les parties peuvent ne pas être chargées (`undefined` ou `null`). */
export interface FicheGateCubePartiel {
  statutsEspeces?: ReadonlyArray<TaxonStatutCubeEspece> | null
  structureEspeces?: ReadonlyArray<TaxonStructureEspece> | null
  structureSaison?: ReadonlyArray<TaxonSaisonGroupePoint> | null
  rang?: string
}

/**
 * Les clés que les données retirent, en ne jugeant QUE les conditions dont tous les cubes sont
 * chargés. C'est la politique du chipset : les cubes de la fiche taxon sont paresseux (chargés
 * seulement quand une visu consommatrice est demandée, `ficheLoadFlags.ts`), donc retirer une
 * pastille sur un cube inconnu la rendrait impossible à activer, pour toujours. La pastille
 * disparaît à l'arrivée du cube, comme la carte (anti-saut C.4).
 */
export function clesRetireesSurCubesConnus(cube: FicheGateCubePartiel): ReadonlySet<string> {
  const connus = new Set<CubeFiche>()
  if (cube.statutsEspeces != null) connus.add('statuts')
  if (cube.structureEspeces != null && cube.structureSaison != null) connus.add('structure')
  if (connus.size === 0) return new Set()
  return retirees(
    {
      statutsEspeces: cube.statutsEspeces ?? [],
      structureEspeces: cube.structureEspeces ?? [],
      structureSaison: cube.structureSaison ?? [],
      rang: cube.rang,
    },
    (condition) => condition.cubes.every((c) => connus.has(c)),
  )
}
