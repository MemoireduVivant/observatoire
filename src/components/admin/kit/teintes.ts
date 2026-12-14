// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Teintes du kit d'interface de l'admin, écrites UNE seule fois.
 *
 * Story backlog-admin-11 : le texte et l'aide lisent les jetons produit `--admin-*` de
 * `globals.css`, fixes, jamais dérivés du thème du tenant (garde `adminJetonsSemantiques.test.ts`).
 * Décision du 2026-10-20 (spec `spec-admin-controles-couleur-accent`) : l'état des
 * interrupteurs, lui, suit la marque, par ses ENCRES. Aucun composant du kit n'écrit de classe ou
 * de couleur de teinte en dur.
 *
 * Les classes sont des littéraux complets (Tailwind ne génère jamais une classe construite par
 * template).
 */
import type { CSSProperties } from 'react'

/** Icône d'un titre de page ou de carte. */
export const STYLE_ICONE: CSSProperties = { color: 'var(--color-accent-ink)' }

/** Texte secondaire : phrase de description, date de modification. */
export const TEINTE_SECONDAIRE = 'text-(--admin-text-muted)'

/** Libellé d'un interrupteur. */
export const TEINTE_LIBELLE = 'text-(--admin-text)'

/** Aide sous le libellé d'un interrupteur. */
export const TEINTE_AIDE = 'text-(--admin-text-muted)'

/**
 * Piste d'un interrupteur activé : l'ENCRE d'accent du tenant, jamais l'accent brut (un accent pâle
 * rendrait l'état illisible ; l'encre est foncée jusqu'à 4,5:1 sur `#f7f7f6` par `inkFor`). Elle vaut
 * l'accent brut dès qu'il est assez foncé. `AdminToggle` et `SortableToggleList` lisent ce style.
 *
 * ⚠️ La variable est lue DIRECTEMENT, sans alias déclaré sur `:root` : un alias
 * (`--x: var(--color-accent-ink)`) serait calculé à la racine et ignorerait les encres du brouillon
 * que la vignette d'`ApercuCouleurs` pose en style en ligne sur son conteneur.
 */
export const STYLE_INTERRUPTEUR_ACTIF: CSSProperties = { background: 'var(--color-accent-ink)' }

/**
 * Piste d'un interrupteur « Visible par défaut » allumé (`SortableToggleList`) : l'encre du
 * PRIMAIRE, pour que les deux colonnes de la liste n'aient pas la même couleur. Limite assumée : un
 * tenant qui règle accent = primaire les confond (l'œil de la pastille porte encore le sens), aucune
 * couleur de repli n'est calculée.
 */
export const STYLE_INTERRUPTEUR_DEFAUT: CSSProperties = { background: 'var(--color-primary-ink)' }

/** Piste d'un interrupteur désactivé. */
export const TEINTE_INTERRUPTEUR_INACTIF = 'bg-white/20'
