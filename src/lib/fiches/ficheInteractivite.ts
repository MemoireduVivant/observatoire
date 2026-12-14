// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Défaut de l'OPT-IN conscient à l'interactivité en mode dégradé volume.
 *
 * ── Historique ──────────────────────────────────────────────────────────────
 * Story 18-42 (Phase 0, Option A) avait posé un drapeau **build** `INTERACTIVITE_FORCEE_OPTIN`
 * (constante figée `false`) comme point de réarmement unique de l'interactivité en mode dégradé.
 * Story opt-in #3 (`backlog-fiche-optin-3-bouton-optin-conscient`) le transforme en **état RUNTIME
 * par utilisateur/session** (store fiche, cf. `FicheStoreState.interactiviteOptIn`), piloté par le
 * bouton sobre « Activer les filtres sur ce taxon ». La constante build a donc disparu : ce module
 * ne porte plus que **la valeur par défaut** de cet état runtime.
 *
 * ── Sémantique ──────────────────────────────────────────────────────────────
 * `false` = mode dégradé en **LECTURE SEULE STRICTE** par défaut (18-42 préservé : aucune
 * interactivité, bandeau honnête + pilule « Lecture seule », override serveur désarmé). Le bouton
 * opt-in bascule l'état à `true` → l'override serveur (17-7) se ré-arme et les surfaces lourdes se
 * re-dérivent côté serveur (Chemin 2 du spike, mesuré 50–130 ms). Le défaut DOIT rester `false`
 * (tripwire `__tests__/ficheInteractivite.test.ts`) : naître `true` ré-ouvrirait le bug P0 « chip
 * actif-mais-inerte » sur les fiches volumineuses dès le 1ᵉʳ rendu, sans choix de l'utilisateur.
 */
export const INTERACTIVITE_OPTIN_DEFAULT = false
