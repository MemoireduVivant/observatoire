// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Message CANONIQUE du mode dégradé volume (story 18-38, AC3 — clôture parité filtrage taxon).
 *
 * SOURCE UNIQUE des libellés de la pilule grisée « Filtres indisponibles » : extrait des
 * littéraux inline (18-33/18-34) pour qu'AUCUNE surface ne diverge. Toutes les surfaces qui
 * grisent leur chip en mode dégradé (`fiche.especes` + les cubes annuels/statuts/composition/
 * carte basculés 18-34→18-37) consomment EXACTEMENT ces trois constantes via
 * `FiltresIndisponiblesPill` — un seul signal honnête, jamais N variantes.
 *
 * Le seuil `DONNEES_TROP_VOLUMINEUSES_THRESHOLD` (60 000) est mentionné dans le tooltip détaillé
 * et l'aria-label (AC3 : « mention du seuil acceptée si elle reste lisible ») pour qu'un filtre
 * éteint ne ressemble pas à un bug : l'utilisateur comprend POURQUOI (volume), pas seulement QUE.
 *
 * Pur (pas d'I/O, pas de JSX) — importable composant + test.
 */
import { formatNumberFull } from '@/utils/formatters'
import { DONNEES_TROP_VOLUMINEUSES_THRESHOLD } from '@/lib/ficheThresholds'

/** Seuil formaté « 60 000 » (fr-FR) pour les messages user-facing. */
const SEUIL = formatNumberFull(DONNEES_TROP_VOLUMINEUSES_THRESHOLD)

/** Libellé visible court de la pilule (masqué < sm, l'a11y porte le sens complet). */
export const FILTRES_INDISPONIBLES_LABEL = 'Filtres indisponibles'

/** Tooltip détaillé (survol `title`) — explique le POURQUOI + mentionne le seuil. */
export const FILTRES_INDISPONIBLES_TITLE = `Filtrage indisponible : au-delà de ${SEUIL} observations, le volume est trop important pour recalculer cette vue.`

/** Libellé a11y complet (`aria-label`) — canonique, partagé par TOUTES les surfaces grisées. */
export const FILTRES_INDISPONIBLES_ARIA = `Filtres indisponibles — au-delà de ${SEUIL} observations, le volume est trop important pour le filtrage interactif.`

/* ─────────────────────────────────────────────────────────────────────────────
 * story backlog-pilule-etat-unique (D1) — LIBELLÉ SURVIVANT : « Non filtré ».
 *
 * Les deux pilules d'état de la fiche (« Lecture seule » et « Filtres indisponibles ») avaient
 * la même cause unique et se doublaient dans le même en-tête. Une seule survit, et son libellé
 * porte le message SORTANT (l'état de la donnée), pas l'entrant (l'interaction perdue) :
 *
 *   - un clic mort s'auto-corrige en une seconde (l'utilisateur clique, rien ne bouge, il passe) ;
 *   - un CHIFFRE NON FILTRÉ LU COMME FILTRÉ produit une conclusion fausse — un naturaliste
 *     recopie un nombre d'espèces dans un rapport.
 *
 * Bénéfice dérivé : « Non filtré » est EXACT sur les 24 cartes, y compris `radarComparaison`, qui
 * n'a jamais été « lisible-seul » (il n'a jamais eu d'interaction à perdre) — « Lecture seule » y
 * était un arrondi sémantique.
 *
 * ⚠️ **LA CONSÉQUENCE D'ABORD, LE SEUIL ENSUITE.** L'ordre des deux phrases du `title` n'est pas
 * cosmétique : la première dit ce qui est faux dans ce que l'utilisateur lit, la seconde prouve
 * qu'il y a une RÈGLE et non une panne. Inverser l'ordre remet le message d'infrastructure devant
 * le message de lecture.
 * ───────────────────────────────────────────────────────────────────────────── */

/** Libellé visible court de la pilule d'état (masqué < sm, l'a11y porte le sens complet). */
export const NON_FILTRE_LABEL = 'Non filtré'

/** Tooltip détaillé (survol `title`) — conséquence de lecture d'abord, seuil ensuite. */
export const NON_FILTRE_TITLE = `Cette carte affiche l'ensemble des données et ne tient pas compte des filtres actifs. Au-delà de ${SEUIL} observations, le détail n'est pas chargé : le filtrage interactif est désactivé ici.`

/**
 * Libellé a11y complet (`aria-label`) — IDENTIQUE au `title` : le sens doit survivre au masquage
 * `< sm` du libellé visible. Canonique sur TOUTES les surfaces (aucune surcharge par surface, AC6).
 */
export const NON_FILTRE_ARIA = NON_FILTRE_TITLE
