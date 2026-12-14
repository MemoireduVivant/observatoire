// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Écran d'attente UNIQUE des fiches et de l'accueil Espèces, pour TOUTE l'attente :
 * `loading.tsx` du segment (A), repli `loading:` du `dynamic({ ssr: false })` (B) et client
 * monté pendant ses `fetch` (C). Un squelette n'a le droit d'exister que s'il est remplacé
 * directement par le contenu qu'il dessine : ici c'est cet écran qui remplace A et B, donc
 * il doit être là dès la première image.
 *
 * Territoire + espèce + taxon supra + comparaison + accueil Espèces.
 *
 * Markup repris du loader inline historique de `TerritoirePageClient` (carte glassmorphism
 * plein écran + spinner ambre + « Chargement des données… » + sous-titre). Source UNIQUE pour garantir la cohérence cross-surface demandée :
 * « charger une fiche — territoire ou taxon — = le même écran, la même logique ».
 *
 * Le sous-titre est une string DÉJÀ FORMATÉE par l'appelant, sur le modèle
 * « {libellé} : {nom} » (le « : » est porté côté appelant, jamais par le composant) :
 *   - territoire  → « {type de territoire} : {nom de zone} »
 *   - espèce      → « Espèce : {nom vernaculaire ou scientifique} »
 *   - taxon supra → « {libellé de rang} : {nom du taxon} »
 * Quand le nom n'est pas encore connu, l'appelant passe le libellé seul (pas de « : »).
 *
 * En A et B, aucun nom n'est connu (`loading.tsx` ne reçoit pas les params) : le sous-titre
 * est omis, MAIS la ligne reste rendue (espace insécable) pour que la carte ait la même
 * hauteur qu'en C. L'arrivée du nom est alors le seul changement visible.
 * ⛔ Aucune animation d'entrée : A, B et C sont trois montages distincts, elle clignoterait.
 *
 * ⚠️ **Largeur FIXE de la carte** (`w-full max-w-md`, revue adverse 2026-09-30) : dimensionnée
 * par son contenu, elle prenait la largeur du titre en A et B, puis s'élargissait en C dès
 * qu'un nom long arrivait (« Parc naturel régional : PNR Baie de Somme Picardie Maritime »),
 * donc se décalait. Un nom long passe désormais à la ligne dans une carte immobile en largeur.
 * `px-4` sur le conteneur : gouttière de 16 px à 390 px, la carte ne déborde plus.
 *
 * ⚠️ `role="status"` SANS `aria-busy` : sur une région live, `aria-busy="true"` demande aux
 * lecteurs d'écran de différer l'annonce jusqu'au retour à `false`, qui n'arrive jamais ici
 * (l'écran est démonté, pas basculé). Il rendait la région muette.
 *
 * La roue est `<Spinner>` (story backlog-admin-18) : sa couleur suit la « Couleur de chargement »
 * réglée à `/admin/couleurs`, l'ambre par défaut.
 */
import { Spinner } from '@/components/ui/Spinner'

interface FicheLoadingScreenProps {
  /** Sous-titre déjà formaté « {libellé} : {nom} » (ou libellé seul si nom inconnu). Optionnel : ligne réservée. */
  subtitle?: string
}

export function FicheLoadingScreen({ subtitle }: FicheLoadingScreenProps) {
  return (
    <div className="min-h-screen flex items-center justify-center px-4" role="status">
      <div className="modern-card shadow-xl rounded-2xl p-12 text-center w-full max-w-md">
        <Spinner taille={80} surface="fiche" className="mx-auto mb-6" />
        <h2 className="text-2xl font-bold text-gradient mb-4">Chargement des données...</h2>
        <p className="data-label-unified text-lg">{subtitle?.trim() ? subtitle : '\u00a0'}</p>
      </div>
    </div>
  )
}
