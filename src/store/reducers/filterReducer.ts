// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Réducteurs PURS partagés (Epic 15, story 15-6 — C-extract, AD2 corrigé 2026-06-09).
 *
 * Corps de logique EXTRAITS de `filtersSlice.ts` (toggle intelligent multi-sélection
 * + recompute `activeFilters`) et `statsSlice.ts` (face-à-face half/full + ordre de
 * clic). Ces slices DÉLÈGUENT désormais à ces fonctions ; la preuve de
 * non-régression territoire (CS4) est que `src/store/__tests__/useAppStore.test.ts`
 * reste INCHANGÉ et vert AVANT/APRÈS l'extraction.
 *
 * Pourquoi ici et pas dans `filterHelpers.ts` : ce dernier n'a JAMAIS été la source
 * des réducteurs (il ne porte que des helpers purs `isValueInFilter`/format). La
 * logique toggle était SOUDÉE au `set()` des slices. On la déplace SANS la changer.
 *
 * Pur, zéro I/O, zéro React, zéro dépendance au store : importable par le moteur
 * fiche (`src/lib/fiches/filterEngine.ts`), le store fiche (15-8) et les tests sans
 * jsdom. AD11 : la fiche instancie ces primitives avec ses PROPRES types
 * (`FicheFilterEvent`/`FicheFilterState`) — JAMAIS le `FilterEvent` territoire.
 */
import type { FilterState, FilterEvent } from '@/types'
import { isExcludableFilterKey } from '@/utils/filterHelpers'

/**
 * Clés de `FilterState` à multi-sélection (toggle qui empile en tableau). Les autres
 * clés sont des scalaires (toggle off / remplace). Liste extraite verbatim de
 * `filtersSlice.applyFilterEvent` — désormais source unique.
 */
export const MULTI_FILTERS: readonly string[] = [
  'selectedMois', 'selectedRedListCategory', 'selectedStatutReglementaire', 'selectedAnnee',
  'selectedRegne', 'selectedPhylum', 'selectedClasse', 'selectedOrdre', 'selectedFamille', 'selectedGroup2',
  'selectedDate', 'selectedEspece',
]

/**
 * Toggle intelligent d'une valeur multi-sélection (primitive partagée). Reproduit
 * EXACTEMENT la logique soudée dans `filtersSlice.applyFilterEvent` :
 *  - `value === null`       → reset (`null`)
 *  - aucune valeur courante → la valeur devient le scalaire
 *  - tableau courant        → ajoute/retire (retombe à scalaire si 1 restant, null si 0)
 *  - scalaire courant       → toggle off si identique, sinon promeut en tableau
 */
export function toggleMultiValue<T extends string | number>(
  current: T | T[] | null,
  value: T | null,
): T | T[] | null {
  if (value === null) return null
  if (!current) return value
  if (Array.isArray(current)) {
    const exists = current.some((v) => v === value)
    if (exists) {
      const filtered = current.filter((v) => v !== value)
      return filtered.length === 0 ? null : filtered.length === 1 ? filtered[0] : filtered
    }
    return [...current, value]
  }
  return current === value ? null : [current, value]
}

/** Toggle scalaire simple : même valeur → null, sinon remplace (toggle off / set). */
export function toggleScalarValue<T extends string | number>(
  current: T | null,
  value: T | null,
): T | null {
  return current === value ? null : value
}

/**
 * Mode de réduction d'un axe (story 17-1, A5). Propriété DÉCLARATIVE du réducteur
 * d'un axe (champ `mode` de `FilterDef`), JAMAIS dérivée d'un prop runtime ni du
 * type de fiche. `undefined`/absent ⇒ `'multi'` (rétrocompat, AC-9.5b).
 */
export type FilterMode = 'multi' | 'single'

/**
 * Chemin de dispatch `mode:'multi'` (story 17-1) — NOM mis sur le chemin multi
 * existant. S'appuie sur `toggleMultiValue` (toggle-add cumulatif), BYTE-IDENTIQUE
 * au comportement 15-6. On ne renomme PAS `toggleMultiValue` (importé par le moteur
 * fiche AD11 + `reduceFilterEvent`) : `reduceMulti` est la couche de dispatch
 * publique au-dessus, cible de `reduceByMode`.
 */
export function reduceMulti<T extends string | number>(
  current: T | T[] | null,
  value: T | null,
): T | T[] | null {
  return toggleMultiValue(current, value)
}

/**
 * Chemin de dispatch `mode:'single'` (story 17-1) — set EXCLUSIF (remplacement de
 * branche). Produit toujours la MÊME FORME que multi (un `T[]` à 1 élément, JAMAIS
 * un scalaire nu) pour que le sélecteur reste mode-agnostique (AC-9.4 : `['Sylvietta']`
 * filtré comme tout `string[]` via `isValueInFilter`). Défaut « tout » = `null`.
 *
 *  - `value === null`            → défaut (`null`)
 *  - re-clic de la valeur active → retour au défaut (`null`)
 *  - sinon                       → `[value]`
 *
 * Invariant anti-vide (PARTIEL ici — le property-test exhaustif AC-9.7.3 est 17-5) :
 * si `domain` est fourni, une `value ∉ domain` retombe au défaut (`null`) plutôt que
 * de produire un singleton hors-domaine `[value]` qui filtrerait tout (état
 * zéro-résultat inexpliqué). Sans `domain` : comportement scalaire + forme array.
 *
 * ⚠️ NON câblé en production en 17-1 (premier axe `single` = axe taxo supra de 17-5) ;
 * testé EN ISOLATION pour que `reduceByMode` soit genuinement `'multi'|'single'` et
 * non un stub mono-branche mort.
 */
export function reduceSingle<T extends string | number>(
  current: T | T[] | null,
  value: T | null,
  domain?: readonly T[],
): T[] | null {
  if (value === null) return null
  if (domain && !domain.includes(value)) return null
  const isActive = Array.isArray(current)
    ? current.length === 1 && current[0] === value
    : current === value
  return isActive ? null : [value]
}

/**
 * Dispatch PUR du réducteur d'un axe selon son `mode` déclaré (story 17-1, A5/A4).
 * `mode` est une DONNÉE (champ config), pas une branche de type → `reduceByMode` est
 * IDENTIQUE pour les deux moteurs (territoire/fiche, zéro `if(fiche)`). Route
 * `'single' → reduceSingle`, sinon (`'multi'` ou `undefined`) → `reduceMulti`. Le
 * défaut implicite `'multi'` garantit la rétrocompat (AC-9.5b) : un axe sans `mode`
 * déclaré se comporte exactement comme avant l'introduction du champ.
 */
export function reduceByMode<T extends string | number>(
  mode: FilterMode | undefined,
  current: T | T[] | null,
  value: T | null,
  domain?: readonly T[],
): T | T[] | null {
  return mode === 'single'
    ? reduceSingle(current, value, domain)
    : reduceMulti(current, value)
}

/**
 * Réducteur PUR de `applyFilterEvent` (corps extrait de `filtersSlice.ts`). Ne porte
 * PAS la garde `isViewLocked` (concern du store territoire) : la slice l'applique
 * avant de déléguer. Recalcule `activeFilters` à l'identique (filtres non null et non
 * exclus). MULTI_FILTERS → `toggleMultiValue`, sinon `toggleScalarValue`.
 */
export function reduceFilterEvent(
  state: { filters: FilterState },
  event: FilterEvent,
): { filters: FilterState } {
  const { filterKey, value } = event
  const currentValue = state.filters[filterKey] as string | number | (string | number)[] | null
  const newValue = MULTI_FILTERS.includes(filterKey)
    ? toggleMultiValue(currentValue as string | number | (string | number)[] | null, value)
    : toggleScalarValue(Array.isArray(currentValue) ? null : currentValue as string | number | null, value)

  const newFilters = { ...state.filters, [filterKey]: newValue }
  const activeFilters = Object.entries(newFilters)
    .filter(([key, val]) => val !== null && !isExcludableFilterKey(key))
    .map(([key]) => key)

  return { filters: { ...newFilters, activeFilters } }
}

/**
 * Insère une stat dans `statsOrder` en respectant la règle face-à-face half/full
 * (corps extrait de `statsSlice.ts`, partagé par `toggleStatVisibility` ET la branche
 * d'activation de `setStatVisibility` → une seule implémentation, zéro drift). Une
 * stat `half` activée alors qu'un half orphelin existe (count impair) s'insère juste
 * après le dernier half ; sinon elle est ajoutée en fin. `getWidth` découple la
 * primitive du registre concret (territoire `STATS_REGISTRY` ou fiche).
 */
export function insertStatIntoOrder<K extends string>(
  statsOrder: K[],
  statKey: K,
  getWidth: (key: K) => 'half' | 'full' | undefined,
): K[] {
  if (getWidth(statKey) === 'half') {
    const currentHalfCount = statsOrder.filter((k) => getWidth(k) === 'half').length
    if (currentHalfCount % 2 === 1) {
      let lastHalfIdx = -1
      for (let i = statsOrder.length - 1; i >= 0; i--) {
        if (getWidth(statsOrder[i]) === 'half') {
          lastHalfIdx = i
          break
        }
      }
      if (lastHalfIdx === -1) return [...statsOrder, statKey]
      const newOrder = [...statsOrder]
      newOrder.splice(lastHalfIdx + 1, 0, statKey)
      return newOrder
    }
  }
  return [...statsOrder, statKey]
}
