// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * `LrCategoryBadge` — pastille Liste Rouge affichée sur les cards du catalogue
 * `/especes` (`CardEspece` — items de la liste de la zone 5).
 *
 * Story prep-postepic10-1-a11y-especes (AC3 — badge LR reporté en 10-6, soldé ici).
 *
 * ⚠️ Palette SOURCE UNIQUE : `IUCN_OFFICIAL` du module pivot `src/lib/iucnColors.ts`
 * (créé en PREP-2). Aucune valeur hex n'est définie ici (critère « grep hex UICN →
 * 1 seul fichier »). Le texte est rendu accessible (≥ 4.5:1) via `getContrastTextColor`
 * — `text-white` systématique tombait sous 2:1 sur les fonds UICN clairs (jaunes/
 * vert-jaune VU/NT), même pattern que `LrBadge` de `ListePatrimoniale`.
 *
 * Règle d'affichage (UX §5.3) : badge rendu seulement pour une catégorie LR
 * **évaluée/menacée** (CR/EN/VU/NT/LC/DD). Pas de badge si la catégorie est
 * `null`/absente (espèce non évaluée, ou colonne LR absente de la VM = fallback
 * gracieux), ni pour `NA`/`NE` (« Non applicable »/« Non évalué », UX §5.3).
 *
 * Non interactif (simple `<span>`) — **et il le reste** : depuis la story
 * `backlog-statuts-s5`, c'est `PiluleStatutCarte` qui l'enveloppe d'un lien vers le
 * bloc statuts de la fiche. La séparation est délibérée : ce composant peint une
 * catégorie, l'autre décide d'une navigation. Les fondre obligerait tout futur
 * consommateur d'une pastille LR à en faire une porte.
 *
 * ⚠️ **Sur `CardEspece`, la pastille NE PROMEUT PLUS la card** (elle le faisait jusqu'à
 * S5, via `pointer-events-none` qui laissait le clic retomber sur l'overlay de
 * sélection). C'est le lien qui la porte désormais qui réactive `pointer-events-auto`,
 * en SIBLING de l'overlay — jamais imbriqué, sinon `nested-interactive` renaît.
 */
import React from 'react'
import { IUCN_OFFICIAL, IUCN_OFFICIAL_FALLBACK } from '@/lib/iucnColors'
import { getContrastTextColor } from '@/utils/colors'
import { getIucnCategoryLabel } from '@/lib/especeStatuts'

/** Catégories portées par une pastille mais sans valeur informative (UX §5.3). */
const HIDDEN_CATEGORIES = new Set(['NA', 'NE'])

/**
 * Ce code donne-t-il une pastille ? **Un seul prédicat, deux consommateurs** (story
 * `backlog-statuts-s5`) : ce composant, et `PiluleStatutCarte` qui décide s'il y a une porte à
 * ouvrir. Le recopier ferait rendre à l'un un lien vide que l'autre ne peint pas — un contrôle
 * focusable de 44 px, invisible, au milieu d'une liste virtualisée. Muet à l'œil, pas au clavier.
 */
export function estCategorieAffichable(code?: string | null): boolean {
  if (!code) return false
  // ⚠️ **`trim()` obligatoire — trois voisins le font déjà, et leur désaccord serait MUET.**
  // `classifyStatuts` admet une ligne dont `code_statut` vaut `' VU '` (il ne `trim` que pour
  // tester le vide) et **reporte le code brut** ; `piluleLrFromBdcRows` la compte ; `estCodeEvalue`
  // (`statutsRepartition.ts`) la tient pour évaluée. Sans `trim` ici, ce prédicat était le seul à
  // dire non : sur un tenant dont `v_bdc_status.code_statut` porte des espaces parasites, la fiche
  // affichait la ligne et la card ne rendait NI pastille NI lien — la divergence card ↔ fiche
  // qu'INV-007 existe pour interdire, réintroduite par le prédicat érigé en frontière unique.
  const upper = code.trim().toUpperCase()
  return !HIDDEN_CATEGORIES.has(upper) && upper in IUCN_OFFICIAL
}

export interface LrCategoryBadgeProps {
  /** Code UICN (`CR`/`EN`/`VU`/`NT`/`LC`/`DD`…) ou `null`/absent (pas de badge). */
  code?: string | null
  /** Classes additionnelles (positionnement par la card hôte). */
  className?: string
  /**
   * Infobulle. `null` = **aucun attribut `title`** (story `backlog-statuts-s5`).
   *
   * ⚠️ **Obligatoire quand la pastille est enveloppée d'un contrôle qui porte déjà un `title`**
   * (`PiluleStatutCarte`) : deux `title` imbriqués donnent DEUX infobulles concurrentes sur le
   * même geste — celle de l'enfant gagne au survol de la pastille, alors que c'est la plus
   * pauvre des deux (elle ignore la portée et le nombre de statuts). Le survol dirait donc moins
   * que le clavier, ce qui est exactement l'inversion qu'AC4 interdit.
   */
  titre?: string | null
}

export function LrCategoryBadge({ code, className, titre }: LrCategoryBadgeProps) {
  if (!estCategorieAffichable(code)) return null
  // Même normalisation que le prédicat, sans quoi `' VU '` passerait le test puis serait peint
  // avec la couleur de repli et affiché avec ses espaces.
  const upper = (code as string).trim().toUpperCase()

  const bg = IUCN_OFFICIAL[upper] ?? IUCN_OFFICIAL_FALLBACK
  return (
    <span
      className={`inline-flex items-center shrink-0 px-1.5 py-0.5 rounded-full text-xs font-bold leading-none${className ? ` ${className}` : ''}`}
      style={{ backgroundColor: bg, color: getContrastTextColor(bg) }}
      // `undefined` (défaut) ⇒ l'infobulle historique ; `null` ⇒ AUCUN attribut (l'hôte en
      // porte une meilleure). `?? undefined` et non `|| undefined` : une chaîne vide serait
      // un choix légitime de l'appelant, pas une absence.
      title={titre === null ? undefined : (titre ?? `Liste rouge : ${getIucnCategoryLabel(upper)}`)}
    >
      {upper}
    </span>
  )
}

export default LrCategoryBadge
