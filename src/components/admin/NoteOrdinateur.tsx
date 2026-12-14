// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-4.5 (AC7) — **une phrase à l'entrée de l'administration, et rien d'autre.**
 *
 * ⛔ **Ce composant ne fait AUCUN responsive admin.** Ni gabarit, ni mise en page, ni cible
 * tactile, ni mesure. C'est le mot exact de l'Epic 28 : *« ce n'est pas du responsive admin,
 * c'est de la politesse »*. La règle R7 (`/admin/*` hors doctrine, `testIgnore` côté
 * Playwright) reste entière — elle refuse d'engager le produit dans trois semaines de travail
 * pour des écrans qu'on paramètre au bureau, pas de dire une phrase vraie à qui arrive dessus
 * avec un téléphone dans la main.
 *
 * ⛔ **Toute autre modification de `/admin/*` sort du périmètre**, y compris « pendant qu'on
 * y est » : la sidebar admin sur téléphone, le tableau de `/admin/statistiques`, la modale de
 * `/admin/securite`. C'est exactement le scénario que R7 existe pour empêcher.
 *
 * ## Trois choix, et leur raison
 *
 * - **`lg:hidden`, jamais `md:` ni `xl:`** (R1, trois gabarits). Au-dessus de 1024 px
 *   l'administration se manie normalement : la note n'y a rien à dire.
 * - **CSS, jamais `matchMedia`** (R2). Rien de coûteux ni d'irréversible ne dépend de cette
 *   ligne : elle apparaît ou non, c'est tout.
 * - **Server Component.** Il n'a ni état, ni écouteur, ni interaction — et il est rendu par un
 *   layout serveur, aux cinq portes.
 *
 * ⚠️ **`shrink-0` n'est pas décoratif** : à la cinquième porte, ce nœud est un item direct de
 * `flex-1 flex flex-col overflow-y-auto`, exactement là où `OperatorBanner` et `SandboxBanner`
 * le portent tous les deux. Sans lui, la seule protection est le `min-height: auto` implicite
 * des items flex — que tout `min-h-0` ou tout `overflow` posé demain sur ce nœud ou son
 * conteneur écrase **sans qu'aucun test ne rougisse** (les tests ne lisent que `lg:hidden`).
 * Relevé en revue adverse le 2026-09-06.
 *
 * ⚠️ `components/admin/` est **hors périmètre** de la garde du plancher typographique
 * (`plancherTypographique.garde.test.ts`, liste `HORS_PERIMETRE`) : `text-sm` est ici un choix
 * de lisibilité, pas une obligation de garde.
 */
import { Monitor } from 'lucide-react'

/** ⛔ VERBATIM. La reformuler, c'est changer ce que le produit promet à l'exploitant. */
const PHRASE = "L'administration se règle sur ordinateur."

export function NoteOrdinateur() {
  return (
    // theme-color-exempt: encadré d'avertissement, palette produit
    <div className="lg:hidden shrink-0 flex items-center gap-2 px-4 py-3 text-sm text-gray-700 bg-amber-50 border-b border-amber-200">
      <Monitor size={16} aria-hidden="true" className="shrink-0 text-amber-700" />
      <span>{PHRASE}</span>
    </div>
  )
}
