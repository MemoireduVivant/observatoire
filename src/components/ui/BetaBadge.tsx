// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Badge « Bêta » (story 14-4, AC7/AC8) — **un seul composant**, consommé par l'écran admin
 * (`/admin/partage`, où Léa active la feature) ET par la modale publique (onglet PDF /
 * Fiche synthèse, toggle « Mode présentation »).
 *
 * Pourquoi partagé plutôt que deux `<span>` jumeaux : l'AC8 exige « même mot, même couleur »
 * de l'admin jusqu'à l'utilisateur — le badge voyage identique le long du geste. Deux copies
 * divergeraient au premier restyle, et la promesse « c'est le même objet » avec elles.
 *
 * A11y : le badge est **informatif, pas une action** — `<span>` nu, aucun `role`, aucun
 * `tabIndex` (patron `SortableToggleList.tsx`, « aria neutre »). Le `title` porte
 * l'explication pour qui survole ; le mot « Bêta » se suffit pour qui lit.
 *
 * ⚠️ La beta-**ness** est un fait du CODE (constantes `TAB_BETA_FLAG`/`OPTION_BETA_FLAG`),
 * connue à la compilation — jamais dérivée de la valeur résolue (D11). Un onglet visible est
 * forcément ON : interroger le flag pour décider du badge serait une tautologie, et forcerait
 * le tronc à lire `beta_features` (ce que D3 interdit).
 */

const DEFAULT_TITLE = 'Fonctionnalité en test — son comportement peut encore changer'

/**
 * Microcopy d'accompagnement (AC8), rendue DANS le contenu d'une surface beta.
 *
 * Volontairement **pas un bandeau bloquant** ni une modale d'avertissement : la feature est
 * servie parce que l'exploitant l'a explicitement activée — la prévenance ne doit pas se
 * payer d'une friction. Elle invite au retour plutôt que d'excuser un défaut.
 *
 * Vit à côté du badge (même famille, mêmes mots, même ambre) : 3 call-sites, une source.
 */
export function BetaNotice({ className = '' }: { className?: string }) {
  return (
    <p
      className={`text-xs text-amber-700 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2 ${className}`}
    >
      Fonctionnalité en test — dites-nous ce qui coince.
    </p>
  )
}

/**
 * ⚠️ Fond AMBRE OPAQUE + texte ambre très foncé — délibéré, et c'est ce qui rend l'AC8 tenable.
 *
 * Le badge est le seul objet de cette story rendu sur DEUX surfaces opposées : l'admin est
 * SOMBRE (`text-gray-200` sur `modern-card`), la modale publique est CLAIRE (`bg-white/40`).
 * Un fond translucide (`bg-amber-500/15`) laisse la surface décider du contraste : le texte clair
 * qui va bien en admin tombe à ~1,4:1 sur la modale — le badge y devient invisible, soit
 * exactement l'inverse de ce que l'AC8 demande.
 *
 * L'opacité coupe cette dépendance : `amber-950` sur `amber-400` donne ~9:1 QUELLE QUE SOIT la
 * surface d'accueil. Une seule classe, une seule couleur, lisible des deux côtés — la lettre de
 * l'AC8 (« même couleur ») et son intention (« le badge voyage identique ») enfin d'accord.
 *
 * Ne pas « réaligner » sur l'ambre translucide de l'encart admin : cet encart, lui, ne vit que
 * sur fond sombre.
 */
export default function BetaBadge({ title = DEFAULT_TITLE, className = '' }: {
  title?: string
  className?: string
}) {
  return (
    <span
      className={`text-xs font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-amber-400 text-amber-950 whitespace-nowrap ${className}`}
      title={title}
    >
      Bêta
    </span>
  )
}
