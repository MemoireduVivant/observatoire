// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * GROUPEMENT des filtres par NATURE — les DEUX mondes (story 28-3.3, D1).
 *
 * NOYAU PUR (aucun React, aucun store, aucun `pool`). Troisième symbole du dossier
 * `src/lib/filters/`, qui a une doctrine écrite (`filterLabels.ts:14-19`) :
 * `filterLabels.ts` NOMME, `filterDisplayOrder.ts` ORDONNE, celui-ci GROUPE. Trois
 * responsabilités, trois modules, un dossier — « dès qu'il fait deux choses, chaque monde
 * voudra la sienne et il redeviendra une union de cas particuliers ».
 *
 * ⛔ **Rien à voir avec les SECTIONS de graphiques de 28-3.0** (`sectionOf`, `SECTION_ORDER`,
 * `SECTION_LABELS`, `data-section`). Celles-là répondent à « à quelle partie de la page
 * appartient cette VISUALISATION » ; celui-ci répond à « de quelle NATURE est ce FILTRE ».
 * Deux questions, deux sources, aucun import croisé — le mot « section » n'apparaît pas ici,
 * et la garde d'import de 28-3.0 doit rester à cinq fichiers.
 *
 * ⛔ **Aucune nouvelle union de catégories.** `FilterCategory` existe déjà
 * (`filterConfig.ts:9`) et porte le champ `category` de chaque `FilterDef` : un
 * `type FilterGroupId = 'taxonomie' | …` serait une SECONDE VÉRITÉ, désynchronisable au
 * premier filtre ajouté au registre.
 */
import type { FilterCategory, FilterDef } from '@/lib/filterConfig'

/**
 * ORDRE DES GROUPES = QUOI → STATUT → OÙ → QUAND, c'est-à-dire l'ordre canonique DÉJÀ acté
 * pour les pastilles (`FILTER_DISPLAY_ORDER`, `filterDisplayOrder.ts:25` : « le temps FERME la
 * liste : on dit "les rapaces, depuis 2000", pas "depuis 2000, les rapaces" »).
 *
 * ⚠️ **Il contredit délibérément le cadrage de 28-3.3** (« Taxonomie, Période, Statuts,
 * Territoire »), qui plaçait le temps en deuxième et le lieu en dernier. Le panneau rend les
 * DEUX dans la même vue — pastilles actives triées par `sortFilterDetails` en tête, groupes
 * juste en dessous : deux ordres contradictoires à trente pixels l'un de l'autre sont une
 * divergence que personne ne remarque et que personne ne peut expliquer.
 *
 * ⚠️ Un tableau littéral se permute sans que rien ne rougisse : la non-contradiction avec
 * `FILTER_DISPLAY_ORDER` est PROUVÉE par `filterGroups.test.ts` (AC2), pas déclarée ici.
 */
export const FILTER_GROUP_ORDER: readonly FilterCategory[] = ['taxo', 'statut', 'geo', 'temporel']

/**
 * Libellés des quatre groupes — les mots que le dépôt a DÉJÀ écrits (QUOI, STATUT, OÙ, QUAND,
 * `filterDisplayOrder.ts:25`), pour ne pas inventer un quatrième vocabulaire de filtre.
 *
 * `satisfies Record<FilterCategory, string>` est la FORCING FUNCTION (patron `CATEGORY_AXIS`,
 * `registry.ts:157`) : une catégorie ajoutée à `FilterCategory` ne compile pas sans son libellé.
 *
 * ⚠️ Deux frictions connues, arbitrées par le porteur (AC16) et assumées : « Quelles espèces »
 * recouvre aussi le règne et le phylum, qui ne sont pas des espèces ; et « Quand » côtoie, sur
 * la fiche, un contrôle « Depuis/Jusque l'année » qui porte déjà son propre nom. Toute
 * correction se fait DANS CETTE TABLE, jamais dans un call-site.
 *
 * ⛔ Ne pas réutiliser les libellés de `SECTION_LABELS` (28-3.0) : « Espèces », « Saisons »,
 * « Conservation », « Carte » nomment des sections de GRAPHIQUES. Deux surfaces, deux
 * vocabulaires, et c'est voulu.
 */
export const FILTER_GROUP_LABELS = {
  taxo: 'Quelles espèces',
  statut: 'Statuts',
  geo: 'Où',
  temporel: 'Quand',
} satisfies Record<FilterCategory, string>

/** Un groupe RENDABLE : jamais vide (cf. `grouperFiltres`). */
export interface FilterGroup {
  id: FilterCategory
  label: string
  /** Clés de filtre du groupe, dans l'ORDRE REÇU par `grouperFiltres`. */
  keys: string[]
}

/**
 * Groupe des clés de filtre par nature.
 *
 * ⛔ **Le registre est un PARAMÈTRE, jamais `getFilterByKey`** : ce dernier ne cherche que dans
 * `FILTER_REGISTRY` (`filterConfig.ts:148`), donc l'appeler depuis la fiche rendrait `undefined`
 * sur `lieu`, `annee` et `groupe` — et la fiche perdrait SILENCIEUSEMENT tous ses groupes.
 *
 * Contrat :
 * - aucun groupe VIDE n'est rendu (doctrine `isCouchesPanelVisible` : jamais un en-tête qui ne
 *   déplie rien — `geo` n'a AUCUN membre territoire, `taxo` aucun membre RENDU côté fiche) ;
 * - les groupes sortent dans l'ordre de `FILTER_GROUP_ORDER` ;
 * - l'ordre reçu est préservé À L'INTÉRIEUR de chaque groupe (c'est l'ordre de l'admin, résolu
 *   par `resolveTerritoireFilterSections` ou par `enabledAxes` côté fiche) ;
 * - une clé absente du registre passé est ignorée SILENCIEUSEMENT (une clé inconnue ne doit ni
 *   crasher le panneau, ni inventer un cinquième groupe).
 */
export function grouperFiltres(
  keys: readonly string[],
  registry: readonly FilterDef[],
): FilterGroup[] {
  const categorieDe = new Map<string, FilterCategory>(registry.map((f) => [f.key, f.category]))

  return FILTER_GROUP_ORDER
    .map((id): FilterGroup => ({
      id,
      label: FILTER_GROUP_LABELS[id],
      keys: keys.filter((k) => categorieDe.get(k) === id),
    }))
    .filter((g) => g.keys.length > 0)
}

/**
 * Un groupe est-il DÉPLIÉ à l'ouverture du panneau ? (D4)
 *
 * Ouvert ssi il porte au moins une valeur active, OU au moins un de ses membres appartient à la
 * section `defaut` du résolveur admin.
 *
 * ⚠️ **La seconde condition n'est pas décorative.** Avec la seule règle « ouvert si porteur d'une
 * valeur », un visiteur sans filtre, sur une instance où l'admin a rangé ses filtres taxonomiques
 * en « avancés », ouvrirait un panneau ENTIÈREMENT REPLIÉ : une table des matières là où il
 * attendait des contrôles — exactement ce que l'Epic refuse (§28-3.2, ⛔ « replier toutes les
 * sections par défaut »). La partition admin est conservée comme INTENTION (ce que l'admin met en
 * avant), jamais comme géométrie : pas de second niveau d'accordéon défaut/avancés sur 390 px.
 *
 * ⚠️ Le groupe est passé en entier (et non son seul id) parce qu'un groupe VIDE n'est jamais
 * ouvert — `grouperFiltres` n'en produit pas, mais un appelant qui en fabriquerait un ne doit pas
 * obtenir une région dépliée sur du vide.
 */
export function groupeOuvertParDefaut(
  groupe: FilterGroup,
  opts: { porteUneValeur: boolean; contientUnDefaut: boolean },
): boolean {
  if (groupe.keys.length === 0) return false
  return opts.porteUneValeur || opts.contientUnDefaut
}
