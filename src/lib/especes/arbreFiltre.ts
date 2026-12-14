// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-filtres-especes-10` (F8) — **l'arbre du vivant réagit aux filtres de l'accueil.**
 *
 * Deux façons de montrer ce que les filtres ont gardé :
 *  - **griser** : l'arbre reste entier, les nœuds hors sélection sont éteints (rendu atténué,
 *    `aria-disabled`, clic sans effet). Lisible tant que la sélection est LARGE ;
 *  - **retirer** : l'arbre est élagué en amont du layout, seuls les ancêtres des espèces retenues
 *    restent. Lisible quand la sélection est ÉTROITE (sinon quelques nœuds allumés dans 900 éteints).
 *
 * Le mode `auto` (défaut) choisit selon la part des nœuds actifs, avec une hystérésis pour que la
 * vue ne bascule pas à chaque clic ; l'admin peut forcer l'un des deux (`representations_config
 * .filtrage`, liste fermée).
 *
 * ⛔ Module PUR : ni React, ni `pool`. La page résout le mode ; les représentations ne lisent que
 * `arbreDeSource(source)` et `etatNoeud`.
 *
 * ⚠️ **La sélection de l'arbre ignore les filtres de LIGNÉE** (règne → famille), voir
 * `filtresHorsLignee` : ce sont les filtres que l'arbre pose lui-même par un clic.
 */
import { buildTaxoTree, type TaxonDatum } from './buildTaxoTree'
import { buildAncres, buildSiblingIndex, CLASSE_LEVEL, findDatumChain, nodeCoordOf, partitionNodeId } from './partitionLayout'
import { formatNumberFull } from '@/utils/formatters'
import type { HierarchySource, SupraCoord } from '@/components/dashboards/representations/types'
import type { CatalogueTaxoFilters } from '@/hooks/useCatalogueEspeces'
import type { EspeceCatalogue } from '@/types/espece-catalogue'

// ─── Réglage admin (AC4) ─────────────────────────────────────────────────────

/**
 * **Les seuls modes qu'un tenant peut choisir.** Une seule liste pour l'écriture (schéma Zod, qui
 * l'importe), la lecture (`resolveFiltrage`) et l'écran admin : même discipline que
 * `MIN_ZOOM_CHOICES`. Ajouter un choix est additif ; en retirer un ferait retomber au défaut, sans
 * rien dire, les tenants qui l'ont stocké.
 */
export const FILTRAGE_CHOICES = ['auto', 'griser', 'retirer'] as const
export type FiltrageChoice = (typeof FILTRAGE_CHOICES)[number]

/** Absent = défaut. Le défaut n'est jamais écrit en base (le composeur retire la clé). */
export const DEFAULT_FILTRAGE: FiltrageChoice = 'auto'

/** Libellés de l'écran admin, par intention. `Record` complet : un choix sans libellé ne compile pas. */
export const FILTRAGE_LIBELLE: Readonly<Record<FiltrageChoice, string>> = Object.freeze({
  auto: 'Automatique',
  griser: 'Toujours griser',
  retirer: 'Toujours retirer',
})

/** Ce que chaque mode fait, dit en une ligne sous le libellé. */
export const FILTRAGE_AIDE: Readonly<Record<FiltrageChoice, string>> = Object.freeze({
  auto: 'Grise les groupes hors filtres quand la sélection est large, les retire quand elle est étroite.',
  griser: 'Garde l’arbre entier et éteint les groupes que les filtres ont écartés.',
  retirer: 'Ne garde que les groupes qui contiennent une espèce retenue.',
})

/** `true` si `raw` est un des `FILTRAGE_CHOICES` (égalité exacte). Ne throw jamais. */
export function isFiltrageChoice(raw: unknown): raw is FiltrageChoice {
  return typeof raw === 'string' && (FILTRAGE_CHOICES as readonly string[]).includes(raw)
}

/**
 * **Le juge** : `raw` s'il appartient à la liste, sinon le défaut. `fail-open` sur le statu quo
 * (le mode automatique, celui d'une instance vierge), jamais d'arrondi vers un choix voisin.
 */
export function resolveFiltrage(raw?: unknown): FiltrageChoice {
  return isFiltrageChoice(raw) ? raw : DEFAULT_FILTRAGE
}

/**
 * **La source** : la valeur STOCKÉE à la racine de `representations_config` (`filtrage`), ou
 * `undefined`. Rend la valeur brute, non jugée, comme `readStoredMinZoom` : la légalité reste le
 * travail de `resolveFiltrage`. Un `filtrage` posé sous un bloc de représentation n'est pas lu : le
 * réglage vaut pour les sept.
 */
export function readStoredFiltrage(raw: unknown): string | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const v = (raw as { filtrage?: unknown }).filtrage
  return typeof v === 'string' ? v : undefined
}

// ─── Sélection ───────────────────────────────────────────────────────────────

/**
 * Les filtres de l'accueil SANS les cinq clés de lignée (règne → famille).
 *
 * ⛔ **Ne pas « compléter » en y remettant la lignée.** Ce sont les filtres que l'arbre pose
 * lui-même par un clic (`setLineageFocus`). Les compter dans la sélection éteindrait tous les
 * frères du nœud cliqué ; un clic sur un nœud éteint ne faisant rien (AC6), le visiteur ne pourrait
 * plus passer des Oiseaux aux Mammifères depuis l'arbre. Même règle que les menus déroulants, qui
 * s'excluent eux-mêmes de leur propre facettage. Le groupe INPN, la Liste rouge et le statut
 * réglementaire restent : ce sont des filtres que l'arbre ne pose pas.
 */
export function filtresHorsLignee(f: CatalogueTaxoFilters): CatalogueTaxoFilters {
  return {
    ...f,
    selectedRegne: null,
    selectedPhylum: null,
    selectedClasse: null,
    selectedOrdre: null,
    selectedFamille: null,
  }
}

/**
 * Les taxons retenus, en clé de la source (`String(cd_ref)`), ou `null` si les filtres n'ont rien
 * retiré.
 *
 * `retenus` est le catalogue sous filtre d'observation PUIS facetté par `filtresHorsLignee` : la
 * même dérivation que la liste, lignée exceptée. `facetCatalogue` et la surcouche rendent la
 * référence d'entrée quand rien n'est actif : l'égalité de référence suffit à dire « aucun filtre ».
 */
export function selectionDepuisCatalogues(
  catalogue: readonly EspeceCatalogue[],
  retenus: readonly EspeceCatalogue[]
): ReadonlySet<string> | null {
  if (retenus === catalogue) return null
  return new Set(retenus.map((e) => String(e.cd_ref)))
}

// ─── Arbre ───────────────────────────────────────────────────────────────────

export type EtatNoeud = 'actif' | 'eteint'

/**
 * État d'un nœud sous les filtres (AC1). La sélection est déjà repliée dans le nœud par
 * `buildTaxoTree` (`retenues`) : `undefined` = aucun filtre, donc actif.
 */
export function etatNoeud(noeud: { readonly retenues?: number }): EtatNoeud {
  return noeud.retenues === 0 ? 'eteint' : 'actif'
}

/**
 * **Élague** un arbre annoté (AC1, AC3) : ne restent que les nœuds qui portent une espèce retenue,
 * donc les ancêtres de chaque espèce retenue. `value` et `ownValue` passent aux RETENUES (la taille
 * d'un arc ou d'un carreau suit la sélection) ; `total` garde le compte du catalogue.
 *
 * Un arbre non annoté est rendu tel quel : sans filtre, il n'y a rien à élaguer. Un arbre dont rien
 * n'est retenu rend `null`.
 *
 * ⚠️ **La part propre d'un nœud interne se DÉDUIT, elle n'est pas stockée** : `retenues` vaut la
 * part propre plus la somme des enfants (une espèce n'est portée que par un nœud), donc la part
 * propre est la différence. Un nœud interne dont tous les enfants tombent mais qui garde des
 * espèces propres devient une feuille portant ces espèces (INV-008 : sans quoi elles
 * disparaîtraient du compte de leur branche).
 */
export function elaguer(arbre: TaxonDatum): TaxonDatum | null {
  if (arbre.retenues === undefined) return arbre
  const visite = (n: TaxonDatum): TaxonDatum | null => {
    const retenues = n.retenues ?? 0
    if (retenues === 0) return null
    const enfants = n.children ?? []
    const gardes = enfants.map(visite).filter((c): c is TaxonDatum => c !== null)
    const propres = retenues - enfants.reduce((s, c) => s + (c.retenues ?? 0), 0)
    const { children: _c, value: _v, ownValue: _o, ...reste } = n
    if (gardes.length > 0) {
      return { ...reste, children: gardes, ...(propres > 0 ? { ownValue: propres } : {}) }
    }
    return { ...reste, value: propres }
  }
  // La racine `Vivant` n'est pas un taxon : elle reste dès qu'un règne reste.
  const racine = visite(arbre)
  return racine && (racine.children?.length ?? 0) > 0 ? racine : null
}

/**
 * L'arbre que dessine une représentation : `buildTaxoTree` de la source, annoté si un filtrage est
 * posé, élagué en mode retirer. **Seule porte** des sept représentations vers leur arbre : l'élagage
 * se fait ici, une fois, et aucune représentation ne connaît les modes.
 */
export function arbreDeSource(source: HierarchySource): TaxonDatum | null {
  const { speciesData, observedCdRefs, cdRefByNode, filtrage } = source
  const arbre = buildTaxoTree(speciesData, observedCdRefs, cdRefByNode, filtrage)
  if (!arbre || filtrage?.mode !== 'retirer') return arbre
  figerIndexDeTeinte(arbre)
  return elaguer(arbre)
}

/**
 * Pose sur chaque nœud ses index de teinte calculés sur l'arbre COMPLET (`indexClasse`,
 * `indexFratrie`, `niveauAncre`, `cdRefAncre`), avant l'élagage : `elaguer` les recopie, `buildAncres` et
 * `buildSiblingIndex` les lisent. Une branche garde donc sa couleur sous filtre (gate visuel du
 * 2026-10-02 : « pas logique de changer de couleur »).
 */
function figerIndexDeTeinte(arbre: TaxonDatum): void {
  const { classeOf: classes, niveauAncreOf, ligneeOf, cdRefAncreOf, nbAncres } = buildAncres(arbre)
  const fratries = buildSiblingIndex(arbre)
  const visite = (n: TaxonDatum) => {
    const classe = classes.get(n)
    // `classe >= 0` couvre aussi les ancres sans classe (story `backlog-arbre-couleurs-2`, D2-2) ; le
    // niveau de l'ancre est figé avec, sans quoi la racine implicite d'un arbre élagué deviendrait
    // sa propre ancre et décalerait d'un palier la clarté de ses descendants.
    if (classe !== undefined && classe >= 0) {
      n.indexClasse = classe
      n.niveauAncre = niveauAncreOf.get(n) ?? CLASSE_LEVEL
      // Story `backlog-arbre-couleurs-3` : la lignée et le compte d'ancres de l'arbre complet.
      n.nbAncres = nbAncres
      const j = ligneeOf.get(n)
      if (j !== undefined) n.indexLignee = j
      // Story `backlog-arbre-couleurs-6` : l'épingle suit l'ancre, pas la racine de l'arbre élagué.
      n.cdRefAncre = cdRefAncreOf.get(n) ?? null
    }
    n.indexFratrie = fratries.get(n)
    n.children?.forEach(visite)
  }
  visite(arbre)
}

/**
 * **Racine implicite** de l'arbre élagué : la chaîne des nœuds à enfant unique sous `Vivant`,
 * jusqu'au premier qui se ramifie (gate visuel du 2026-10-02). Sous « Oiseaux », la vue s'ouvre
 * alors sur Oiseaux, exactement comme après un double clic, au lieu d'empiler Animaux › Cordés ›
 * Oiseaux sur une ligne. ⚠️ **Sans poser de filtre** : c'est une façon de regarder, pas une
 * sélection. `null` quand il n'y a rien à descendre (plusieurs règnes, arbre non élagué).
 *
 * ⚠️ On ne descend jamais sur un nœud SANS enfant : une racine de vue sans descendance ferait un
 * dessin vide (même garde que `racineEffective`).
 */
export function racineImplicite(arbre: TaxonDatum | null): TaxonDatum[] | null {
  if (!arbre || arbre.retenues === undefined) return null
  const chaine: TaxonDatum[] = []
  let n = arbre
  while (n.children?.length === 1 && (n.children[0].children?.length ?? 0) > 0) {
    n = n.children[0]
    chaine.push(n)
  }
  return chaine.length > 0 ? chaine : null
}

/**
 * Le nœud désigné par une coordonnée est-il éteint (AC6) ? Résolu par `findDatumChain`, la MÊME
 * première occurrence en pré-ordre que le re-root et la Couronne : en cas d'homonymie, la garde
 * juge le nœud que les représentations ont dessiné. Introuvable ou arbre non annoté : `false`
 * (un geste n'est jamais bloqué faute d'information).
 */
export function coordEteinte(arbre: TaxonDatum | null, coord: SupraCoord): boolean {
  if (!arbre || arbre.retenues === undefined) return false
  const chaine = findDatumChain(arbre, partitionNodeId(coord))
  const noeud = chaine?.at(-1)
  return !!noeud && etatNoeud(noeud) === 'eteint'
}

/** Parcourt les nœuds hors racine. */
function chaqueNoeud(arbre: TaxonDatum, f: (n: TaxonDatum, parent: TaxonDatum) => void): void {
  const visite = (n: TaxonDatum) =>
    n.children?.forEach((c) => {
      f(c, n)
      visite(c)
    })
  visite(arbre)
}

/** Part des nœuds actifs (racine exclue), entre 0 et 1. Arbre non annoté ou vide : 1. */
export function partActive(arbre: TaxonDatum): number {
  let total = 0
  let actifs = 0
  chaqueNoeud(arbre, (n) => {
    total += 1
    if (etatNoeud(n) === 'actif') actifs += 1
  })
  return total === 0 ? 1 : actifs / total
}

/**
 * Identifiant `${rang}:${nom}` de la racine implicite (`racineImplicite`), pour les représentations
 * qui re-rootent par identifiant (`buildPartition`, `rootId`). `null` sans racine implicite, ou si
 * son dernier maillon n'est pas un nœud filtrable (bucket des rangs vides).
 */
export function idRacineImplicite(arbre: TaxonDatum | null): string | null {
  const dernier = racineImplicite(arbre)?.at(-1)
  if (!dernier || dernier.isUnknown) return null
  const coord = nodeCoordOf(dernier.name, dernier.level ?? 0)
  return coord ? partitionNodeId(coord) : null
}

/**
 * Attributs DOM d'un nœud éteint (AC1, mode griser), les mêmes sur toutes les représentations :
 * `data-etat` sert de sonde aux tests et de prise au CSS, `aria-disabled` dit l'état aux AT là où
 * le nœud est exposé (la table). Objet vide pour un nœud actif : rien n'est posé hors filtre.
 */
export function attributsNoeud(noeud: { readonly retenues?: number }): { 'data-etat'?: 'eteint'; 'aria-disabled'?: true } {
  return etatNoeud(noeud) === 'eteint' ? { 'data-etat': 'eteint', 'aria-disabled': true } : {}
}

/**
 * La pastille du mode retirer (gate visuel du 2026-10-02) : « Arbre réduit aux 601 espèces
 * retenues (sur 11 089) ». Lu sur la racine annotée, donc en espèces distinctes (INV-004).
 * ⛔ **Jamais « groupes »** : sur cette page le mot désigne le groupe INPN, un naturaliste lirait
 * « 18 groupes masqués » comme 18 groupes d'espèces. `null` sans annotation.
 */
export function libelleArbreReduit(racine: { readonly retenues?: number; readonly total?: number }): string | null {
  if (racine.retenues === undefined || racine.total === undefined) return null
  const total = formatNumberFull(racine.total)
  return racine.retenues > 1
    ? `Arbre réduit aux ${formatNumberFull(racine.retenues)} espèces retenues (sur ${total})`
    : `Arbre réduit à ${racine.retenues} espèce retenue (sur ${total})`
}

/** Ligne d'infobulle d'un nœud éteint : elle remplace l'affordance de geste, qu'il n'a plus (AC6). */
export const NOEUD_ETEINT_TOOLTIP = 'Écarté par les filtres'

/**
 * « 4 sur 61 espèces » (AC3), ou `null` quand il n'apprend rien : sans filtre, ou quand tout le
 * nœud est retenu. ⚠️ « 10 sur 10 » était affiché sous un filtre de groupe, qui découpe l'arbre
 * selon ses branches (gate visuel du 2026-10-02 : « je ne comprends pas l'intérêt ») ; le « sur »
 * ne sert qu'aux filtres qui coupent DANS une branche (Liste rouge, réglementaire, années).
 */
export function libelleComptesNoeud(noeud: { readonly retenues?: number; readonly total?: number }): string | null {
  if (noeud.retenues === undefined || noeud.total === undefined) return null
  if (noeud.retenues === noeud.total) return null
  const pluriel = noeud.total > 1 ? 's' : ''
  return `${formatNumberFull(noeud.retenues)} sur ${formatNumberFull(noeud.total)} espèce${pluriel}`
}

// ─── Mode automatique (AC2) ──────────────────────────────────────────────────

export type ModeArbre = 'complet' | 'griser' | 'retirer'

/**
 * Seuil de bascule du mode automatique, en part de nœuds actifs : au-dessus, griser ; en dessous,
 * retirer. ⚠️ **Proposé à 30 %, à fixer au gate visuel (AC7)** sur un catalogue réel.
 */
export const SEUIL_AUTO = 0.3

/**
 * Demi-largeur de la bande d'hystérésis autour du seuil. Dans la bande, le mode précédent tient : un
 * filtre qui fait osciller la part autour de 30 % ne fait pas sauter la vue d'un mode à l'autre.
 */
export const HYSTERESIS_AUTO = 0.05

/** Le mode automatique pour une part de nœuds actifs, sachant le mode d'avant (`null` au premier). */
export function modeAutomatique(part: number, precedent: 'griser' | 'retirer' | null): 'griser' | 'retirer' {
  if (part >= SEUIL_AUTO + HYSTERESIS_AUTO) return 'griser'
  if (part <= SEUIL_AUTO - HYSTERESIS_AUTO) return 'retirer'
  return precedent ?? (part >= SEUIL_AUTO ? 'griser' : 'retirer')
}

/**
 * Le mode de l'arbre (AC2, AC4) : `complet` sans sélection, sinon le forçage admin, sinon le mode
 * automatique. `arbreAnnote` est l'arbre ENTIER annoté par la sélection (`null` = aucune sélection).
 *
 * ⚠️ **Rien de retenu ⇒ griser, même forcé à retirer** : un arbre vide n'explique rien, et la liste
 * dit déjà « aucune espèce ». L'arbre éteint montre au moins ce que les filtres ont tout écarté.
 */
export function resoudreModeArbre(
  choix: FiltrageChoice,
  arbreAnnote: TaxonDatum | null,
  precedent: 'griser' | 'retirer' | null
): ModeArbre {
  if (!arbreAnnote || arbreAnnote.retenues === undefined) return 'complet'
  if (arbreAnnote.retenues === 0) return 'griser'
  if (choix !== 'auto') return choix
  return modeAutomatique(partActive(arbreAnnote), precedent)
}
