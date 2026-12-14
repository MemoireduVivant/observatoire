// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les items du fil d'Ariane taxonomique d'une fiche — **SOURCE UNIQUE**, story
 * `backlog-rangs-taxo-compaction-trou-mobile` (AC7).
 *
 * ── Pourquoi un module PUR et pas le composant ────────────────────────────────
 * ⛔ **Ce helper a d'abord vécu dans `FilArianeTaxonomique.tsx`, et c'était une faute.** Le
 * composant est `'use client'` et **mocké par une quarantaine de tests de fiche** (`vi.mock`
 * du module entier) : y loger une fonction que le CONTENU de la fiche appelle au rendu la
 * rendait `undefined` dans chacun d'eux — 35 tests rouges d'un coup, et pour une raison qui
 * n'a rien à voir avec ce qu'ils vérifient. Un helper pur appelé par un parent ne vit jamais
 * dans un module que ce parent mocke.
 *
 * ── Ce qu'il garantit ─────────────────────────────────────────────────────────
 * ⚠️ **La règle vivait en trois exemplaires** avant cette story : les cinq rangs écrits à la
 * main dans `FicheEspeceContent`, les mêmes cinq dans `FicheTaxonSupraContent`, et un filtre
 * de label vide dans le composant. Le fil d'Ariane appliquait *par chance* le bon
 * comportement (il sautait les rangs vides) pendant que l'arbre du vivant en appliquait un
 * autre (il les remplissait d'un nœud « Embranchement non renseigné ») — deux surfaces de la
 * même page, deux vérités, aucune alerte.
 */
import type { TaxonRangSupra } from '@/lib/taxonRang'
import { ligneeRangsRenseignes, type SourceRangs } from '@/lib/taxonLignee'

/**
 * Un item du fil d'Ariane taxonomique. `cdRef === null` ⇒ rendu texte non-lié
 * (dégradation = comportement READ-ONLY d'Epic 8).
 */
export type RangFilItem = {
  rang: TaxonRangSupra
  label: string
  cdRef: number | null
}

/**
 * La chaîne d'ancêtres affichable d'une fiche, rangs absents déjà écartés.
 *
 * ⛔ **Un rang absent ne produit AUCUN item**, jamais un item à label vide qu'un filtre en
 * aval devrait rattraper : c'est la différence entre « la règle est appliquée » et « la règle
 * est appliquée par le dernier qui y pense ».
 *
 * ⚠️ **`cdRef` absent ≠ rang absent.** Deux questions distinctes : « ce rang existe-t-il ? »
 * (le résolveur tranche) et « ai-je une cible de lien ? » (dégradation Epic 8). Les confondre
 * retirerait du fil un ancêtre réel au seul motif que son identifiant n'a pas été résolu.
 */
export function rangsFilDepuisIdentite(
  identite: SourceRangs | null | undefined,
  ancetres: Partial<Record<TaxonRangSupra, number | null>> | null | undefined
): RangFilItem[] {
  if (!identite) return []
  return ligneeRangsRenseignes(identite).map((seg) => ({
    rang: seg.rang,
    label: seg.nom,
    cdRef: ancetres?.[seg.rang] ?? null,
  }))
}
