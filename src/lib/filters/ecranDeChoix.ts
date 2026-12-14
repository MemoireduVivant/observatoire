// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * LE CONTRAT DE L'ÉCRAN DE CHOIX, sans rendu (story backlog-smartphone-4, D1, D4, D10).
 *
 * Dans une feuille plein écran, un filtre est une LIGNE (« Famille : Toutes › ») qui ouvre un
 * écran de choix, écran suivant de la même feuille (`FeuilleEcranSuivant`). Ce module dit ce que
 * l'écran consomme (`SourceChoix`), ce que la ligne résume (`resumeLigne`) et quand l'écran porte
 * une recherche (`avecRecherche`). Le rendu vit dans `src/components/filters/EcranDeChoix.tsx`.
 *
 * ⚠️ `options` arrive DÉJÀ FILTRÉ par la requête : chaque source garde son moteur de recherche
 * (`filtrerSuggestionsRang` pour les rangs de l'accueil Espèce, l'index du champ unifié et l'API
 * du choroplèthe pour la story 5). L'écran n'en a pas : il affiche ce qu'on lui donne.
 *
 * Une option suit le contrat du dépôt : `value` = latin (ou code), `label` = français
 * (`docs/store-reference.md` § « Libellés des rangs »).
 *
 * ⛔ Module pur : ni React, ni store.
 */

import { normaliserRecherche } from './rechercheTaxonUnifiee'

/** Une valeur proposée par l'écran. */
export interface OptionChoix {
  value: string
  label: string
  /** Nombre d'espèces qui portent la valeur, affiché à droite. */
  compte?: number
  /** Section de la liste (champ unifié, choroplèthe : story 5). */
  groupe?: string
  /**
   * Visible mais non cochable : une valeur sans espèce sous les autres filtres la viderait
   * (même règle que les pastilles d'avant, `FiltresStatutsEspeces`).
   */
  inerte?: boolean
  /** Pastille de couleur devant le libellé (catégories UICN de la Liste rouge). */
  couleur?: string
  /**
   * Seconde ligne, sous le libellé (story backlog-smartphone-5) : le nom scientifique d'une
   * espèce, le rang et le parent d'un taxon (« famille · Orchidaceae »). Les listes flottantes la
   * portaient déjà ; sans elle, deux homonymes vernaculaires seraient indiscernables à l'écran.
   */
  detail?: string
  /**
   * Série `backlog-noms-fr` (D-N10) : la seconde ligne s'écrit en ROMAIN. Le latin d'un rang supra
   * (« Aves », « Famille · Turdidae ») n'est pas en italique, qui ne vaut que du genre jusqu'en
   * dessous. Absent : italique, le nom scientifique d'une espèce.
   */
  detailRomain?: boolean
  /**
   * Le libellé est un latin d'espèce sans nom français (série `backlog-noms-fr`, story 4, D-N10) :
   * en italique. Absent : romain.
   */
  labelItalique?: boolean
  /**
   * Alias du fichier des noms (rang supra : le nom savant qu'un nom d'usage remplace, « Paridés »
   * pour Mésanges) : cherchés par `filtrerListeFermee`, jamais affichés. Absent sans alias.
   */
  alias?: readonly string[]
}

/** Ce que l'écran consomme. La requête est un état local de la ligne (jamais le store). */
export interface SourceChoix {
  requete: string
  setRequete: (requete: string) => void
  /** Déjà filtrées par `requete`. */
  options: readonly OptionChoix[]
  chargement: boolean
  /** Valeurs posées. */
  valeurs: readonly string[]
  /**
   * Applique le choix (même appel qu'avant la ligne). En choix simple, l'écran revient au menu
   * après l'appel, sauf si celui-ci rend `false` (une confirmation attend, type de lieu).
   */
  onChoisir: (valeur: string) => void | boolean
  multiple: boolean
  /** Valeurs trouvées mais non affichées (« … et 12 autres : précisez la saisie »). */
  reste?: number
}

/**
 * Seuil d'une liste courte, à coches et sans recherche : celui du réglementaire
 * (`SEUIL_SUGGESTIONS_REGL` de `filtresStatutsAccueil.ts`, égalité gardée par le test), recopié
 * ici pour que la couche `filters` ne dépende pas de celle de l'accueil Espèce.
 */
export const SEUIL_LISTE_COURTE = 12

/**
 * Plafond d'affichage d'un écran avec recherche (story backlog-smartphone-5, D2) : celui des rangs
 * de l'accueil Espèce (`MAX_SUGGESTIONS_RANG` de `suggestionsRang.ts`, égalité gardée par le test),
 * recopié pour la même raison que le seuil. Au-delà : « … et N autres : précisez la saisie ».
 * ⛔ Pas de virtualisation : elle retirerait au clavier l'accès aux options non rendues.
 */
export const PLAFOND_AFFICHAGE = 50

/**
 * D4 : recherche quand le domaine est ouvert (familles, lieux : des centaines de valeurs) ou
 * qu'une liste fermée dépasse le seuil ; coches sans recherche sinon.
 */
export function avecRecherche(domaine: { ouvert: true } | { taille: number }): boolean {
  return 'ouvert' in domaine ? true : domaine.taille > SEUIL_LISTE_COURTE
}

/** D10 : le premier mot du nom actuel du champ, « Toutes les familles » ⇒ « Toutes ». */
export function videDepuisNom(nom: string): string {
  return nom.trim().split(/\s+/)[0] ?? ''
}

/**
 * D10 : le résumé d'une ligne. Aucune valeur ⇒ `vide` ; une ⇒ son libellé ; plusieurs ⇒
 * « {premier libellé} + {N − 1} ». Le texte complet est le nom accessible de la ligne (WCAG
 * 2.5.3 : il contient le texte visible), la troncature est faite en CSS.
 */
export function resumeLigne(
  titre: string,
  valeurs: readonly string[],
  libelleDe: (valeur: string) => string,
  vide: string,
): { valeur: string; texte: string } {
  const valeur =
    valeurs.length === 0
      ? vide
      : valeurs.length === 1
        ? libelleDe(valeurs[0])
        : `${libelleDe(valeurs[0])} + ${valeurs.length - 1}`
  return { valeur, texte: `${titre} : ${valeur}` }
}

const sansRequete = () => {}

/**
 * La source d'une liste fermée, sans recherche (D4) : la requête est vide et le reste nul.
 * `options` est la liste entière.
 */
export function sourceListeFermee(source: Pick<SourceChoix, 'options' | 'valeurs' | 'onChoisir' | 'multiple'>): SourceChoix {
  return { ...source, requete: '', setRequete: sansRequete, chargement: false }
}

/**
 * La recherche locale d'une liste fermée devenue longue (`CustomSelect` au-delà du seuil, story
 * backlog-smartphone-5, D2) : sans accents ni casse, sur le libellé français et sur la valeur
 * (latin ou code), dans l'ordre reçu ; au plus `plafond` options, le reste compté.
 */
export function filtrerListeFermee(
  options: readonly OptionChoix[],
  requete: string,
  plafond: number = PLAFOND_AFFICHAGE,
): { options: OptionChoix[]; reste: number } {
  const q = normaliserRecherche(requete)
  const trouvees = q
    ? options.filter((o) => [o.label, o.value, ...(o.alias ?? [])].some((t) => normaliserRecherche(t).includes(q)))
    : [...options]
  return { options: trouvees.slice(0, plafond), reste: Math.max(0, trouvees.length - plafond) }
}
