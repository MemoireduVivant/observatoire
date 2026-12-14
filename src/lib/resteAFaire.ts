// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le « Reste à faire » de l'Accueil de l'admin (story backlog-admin-15, AC9 à AC11) : ce qui
 * manque à l'observatoire, une phrase qui commence par un verbe et la page qui le règle.
 *
 * ⛔ **Les valeurs STOCKÉES, jamais la configuration fusionnée.** `getAdminConfig()` remplace un
 * logo absent par celui du produit et une source absente par « GeoNature » : lue après la fusion,
 * une instance vierge n'aurait plus rien à faire. La page serveur passe donc les lignes de la base.
 *
 * ⛔ **Seules les clés publiques sont lues** (`estClePubliqueAdmin`, le filtre des valeurs de
 * `GET /api/admin/config`, jamais une seconde liste) : l'Accueil s'ouvre aux anonymes du bac à
 * sable, et aucun item ne doit trahir le mot de passe, l'accès protégé ni la mesure d'audience.
 *
 * Fonction pure, côté serveur (elle importe le prédicat de `adminConfig`, qui tire `pg`).
 */
import { estClePubliqueAdmin } from './adminConfig'
import { GENERIC_PRODUCT_NAME } from './productIdentity'
import { nbTypesTerritoireProposes, typesTerritoireStatuQuo } from './typesTerritoire'
import type { AppMode } from './appModeCore'
import type { HrefAdmin } from '@/components/admin/adminNav'

export interface ItemResteAFaire {
  /** Commence par un verbe (règle 1 du guide de rédaction de l'admin). */
  phrase: string
  /** Une page du menu, ou une carte de cette page par son ancre. */
  href: HrefAdmin | `${HrefAdmin}#${string}`
}

export interface ContexteResteAFaire {
  /** Le mode RÉEL (`getAppMode()`) : un monde non publié ne donne rien à faire (AC11). */
  mode: AppMode
  /**
   * Le nombre de types de territoire proposés, compté par la page sur la liste résolue (types de la
   * base compris, story `backlog-territoires-5`). Absent : compté sur la ligne stockée seule.
   */
  nbTypesTerritoire?: number
}

/** Une chaîne qui dit quelque chose : ni absente, ni vide, ni blanche. */
function renseigne(v: unknown): v is string {
  return typeof v === 'string' && v.trim() !== ''
}

/**
 * @param config les valeurs STOCKÉES en base, par clé (une clé absente n'a pas de ligne). Les clés
 *   non publiques qu'il porterait ne sont jamais lues.
 */
export function resteAFaire(config: Readonly<Record<string, unknown>>, contexte: ContexteResteAFaire): ItemResteAFaire[] {
  const lire = (cle: string): unknown => (estClePubliqueAdmin(cle) ? config[cle] : undefined)
  const champ = (cle: string, nom: string): unknown => {
    const valeur = lire(cle)
    return valeur !== null && typeof valeur === 'object' ? (valeur as Record<string, unknown>)[nom] : undefined
  }

  const items: ItemResteAFaire[] = []

  if (!renseigne(champ('logo', 'data'))) {
    items.push({ phrase: 'Ajouter votre logo', href: '/admin/identite' })
  }

  const titre = champ('seo', 'title')
  if (!renseigne(titre) || titre.trim() === GENERIC_PRODUCT_NAME) {
    items.push({ phrase: 'Donner un titre à votre observatoire', href: '/admin/identite' })
  }

  // Les exports écrivent `data_provider || 'GeoNature'` : une source vide cite le défaut, comme une
  // source absente. Le lien mène à la carte « Crédits et citation » (story backlog-admin-16), dont
  // l'ancre est posée dans `IdentitePageClient.tsx`.
  if (!renseigne(champ('seo', 'data_provider'))) {
    items.push({ phrase: 'Vérifier la source citée dans vos exports', href: '/admin/identite#credits-et-citation' })
  }

  // AC11 : en mode Espèces seul, le groupe Territoires n'est pas au menu, on n'y renvoie pas.
  if (contexte.mode !== 'espece') {
    // territories-config-exempt: repli d'un appel sans compte résolu ; la page passe `nbTypesTerritoire`
    const stocke = lire('territories_config')
    const nb = contexte.nbTypesTerritoire ?? (Array.isArray(stocke) ? nbTypesTerritoireProposes(typesTerritoireStatuQuo(stocke)) : null)
    if (nb === 0) {
      items.push({ phrase: 'Proposer au moins un type de territoire', href: '/admin/territoires' })
    }
  }

  return items
}
