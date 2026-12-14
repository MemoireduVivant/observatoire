// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Peau partagée des champs « typeahead » de filtre — primitives PRÉSENTATIONNELLES (story 18-39).
 *
 * Couche `src/components/filters/` : DUMB (props + callbacks), ZÉRO domaine — n'importe NI store,
 * NI route `/api/*`, NI `taxonStatsQueries` ; uniquement `string` + callbacks (décision D, 18-39).
 * Garde-fous : `storeAgnostic.test.ts` (store) + `TypeaheadShell.test.tsx` (route/queries/montage
 * sans provider).
 *
 * Pourquoi des ATOMES plutôt qu'un god-component (décision « parité légère », 18-39) : les deux
 * call-sites ont des CHARPENTES de déclencheur incompatibles —
 *   - `TerritoireTypeahead` : input inline `role=combobox` + popover inline groupé par type,
 *     mono-sélection (sortie = `applyFilterEvent` sur le store fiche) ;
 *   - `SpeciesAutocomplete` : bouton déclencheur + dropdown en portail (recherche interne,
 *     cases à cocher multi, pied de chips ; sortie = `onToggle` sur le store territoire).
 * Les FUSIONNER imposerait un `variant` de structure (le smell qu'on refuse) et casserait l'une
 * des deux suites de tests. On partage donc la PEAU commune — le champ loupe (`TypeaheadSearchInput`),
 * le seuil 2 caractères (`TYPEAHEAD_MIN_CHARS`) et le message d'invite (`TypeaheadHint`) — pour
 * que le chrome, le gating et le hint ne puissent plus diverger ; chaque call-site garde son
 * déclencheur, son résolveur et son action (décision D + AC7).
 */

import React from 'react'
import { Search, X } from 'lucide-react'
import { CIBLE_TACTILE_ETENDUE_ABSOLUE } from '@/lib/responsive/touchTargets'

/** Seuil de déclenchement du popover (partagé fiche↔territoire — AC7). */
export const TYPEAHEAD_MIN_CHARS = 2

/** Message d'invite sous le seuil (partagé fiche↔territoire — AC7). */
export const TYPEAHEAD_HINT = 'Saisir au moins 2 caractères pour voir les suggestions'

/** Invite « N caractères » — rendue dans le popover tant que `query.length < TYPEAHEAD_MIN_CHARS`. */
export function TypeaheadHint() {
  return (
    <p className="px-4 py-3 text-xs text-gray-400 text-center">{TYPEAHEAD_HINT}</p>
  )
}

export interface TypeaheadSearchInputProps
  extends React.InputHTMLAttributes<HTMLInputElement> {
  /** Bouton effacer (×) à droite — rendu SSI fourni. Selon le call-site : efface la SÉLECTION
   *  (territoire) ou la SAISIE (espèce). Sémantique au consommateur, peau partagée ici. */
  onClear?: () => void
  /** `aria-label` du bouton effacer (nom accessible). */
  clearLabel?: string
  /** Ref forwardée à l'`<input>` (focus programmatique côté consommateur). */
  inputRef?: React.Ref<HTMLInputElement>
  /** Classe du conteneur `relative` (défaut `'relative'`). */
  containerClassName?: string
}

/**
 * Champ « loupe » partagé : icône `Search` + `<input>` au chrome unifié (`input-search-bg
 * input-commune`, bord ambre, `rounded-xl`) + bouton effacer optionnel. Tous les attributs
 * `<input>` (`role`, `aria-*`, `onKeyDown`, `onFocus`, `id`, `placeholder`, `value`…) sont
 * forwardés tels quels → le consommateur branche l'a11y combobox + le clavier (les index
 * d'option sont du domaine, ils restent chez lui). C'est l'« input loupe + a11y combobox »
 * de l'AC6, sans aucune connaissance du domaine.
 */
export default function TypeaheadSearchInput({
  onClear,
  clearLabel,
  inputRef,
  containerClassName = 'relative',
  className,
  ...inputProps
}: TypeaheadSearchInputProps) {
  return (
    <div className={containerClassName}>
      <Search
        size={15}
        aria-hidden="true"
        className="absolute left-2.5 top-1/2 -translate-y-1/2 opacity-50"
        style={{ color: 'var(--color-accent-ink-site)' }}
      />
      <input
        ref={inputRef}
        autoComplete="off"
        {...inputProps}
        className={`w-full rounded-xl border border-field-border/50 py-2 pl-8 ${
          onClear ? 'pr-9' : 'pr-3'
        } text-sm font-medium input-search-bg input-commune ${className ?? ''}`.trim()}
      />
      {onClear && (
        <button
          type="button"
          onClick={onClear}
          aria-label={clearLabel}
          className={`absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded-full hover:bg-black/10 transition-colors inline-flex items-center justify-center ${CIBLE_TACTILE_ETENDUE_ABSOLUE}`}
          style={{ color: 'var(--color-accent-ink-site)' }}
        >
          <X size={14} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
