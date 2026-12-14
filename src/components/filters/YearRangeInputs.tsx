// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Inputs « Depuis/Jusque l'année » — primitive PRÉSENTATIONNELLE pure (story 18-20).
 *
 * Couche `src/components/filters/` : DUMB (props + callbacks), ZÉRO import de store/action.
 * Chaque barre câble son propre store (`FilterBar` → singleton territoire ; `FicheFiltres`
 * → factory fiche) puis injecte ici des callbacks. La frontière anti-couplage Epic 15
 * (AD1/CS4) est honorée par construction : aucun store ne traverse ce fichier.
 *
 * ⚠️ FIDÉLITÉ PIXEL (18-20, arbitrage 2026-06-20) — les deux barres ont DÉJÀ divergé avant
 * cette extraction (territoire : pas de label, `w-40`, placeholders texte ; fiche : labels
 * visibles, `w-32`, placeholders = bornes réelles, `inputMode`). Cette story est un refactor
 * PUR « zéro changement visuel » : le composant REPRODUIT chaque markup à l'identique via des
 * props, il N'UNIFIE PAS. L'unification visuelle (labels, largeurs, `&nbsp;:`) est portée par
 * la story 18-21. Tant que 18-21 n'a pas statué, NE PAS « corriger » la divergence ici.
 *
 * Le parse/clamp (`parseInt`, clamp `min ≤ max`) reste chez le consommateur (il vit avec le
 * store) : ce composant ne fait que rendre + remonter la SAISIE BRUTE (`rawValue: string`),
 * exactement comme avant (les handlers existants reçoivent toujours `e.target.value`).
 */

import React from 'react'

export type YearBorne = 'depuis' | 'jusque'

export interface YearRangeInputsProps {
  /** Borne basse courante (null = borne ouverte → input vide). */
  depuis: number | null
  /** Borne haute courante (null = borne ouverte → input vide). */
  jusque: number | null
  /** Remonte la saisie BRUTE (le parse/clamp vit chez le consommateur, avec son store). */
  onChange: (borne: YearBorne, rawValue: string) => void
  /** Placeholders par borne. Territoire : texte (« Depuis l'année ») ; fiche : bornes réelles (`String(anMin)`). */
  placeholders: { depuis: string; jusque: string }
  /** Attribut HTML `min` (territoire : `'1900'` ; fiche : `anMin`). */
  min: number | string
  /** Attribut HTML `max` (territoire : `'2030'` ; fiche : `anMax`). */
  max: number | string
  /**
   * Forme FICHE (markup actuel non encore unifié) : labels `<label>` visibles + ids + `inputMode`.
   * Absent/`false` ⇒ forme TERRITOIRE (wrapper `contents`, inputs nus sans label).
   */
  withLabels?: boolean
  /** Libellés visibles (forme `withLabels`). */
  labels?: { depuis: string; jusque: string }
  /** ids des inputs pour l'association `htmlFor` (forme `withLabels`). */
  ids?: { depuis: string; jusque: string }
  /** `inputmode` HTML (fiche : `'numeric'`) — appliqué dans LES DEUX formes. */
  inputMode?: 'numeric'
  /** Largeur Tailwind de chaque input — divergence NON unifiée (territoire `w-40`, fiche `w-32`). */
  widthClass?: string
  /**
   * Forme SANS label (territoire / fiche 18-39) : `aria-label` par borne — NOM ACCESSIBLE de
   * substitution quand le label visuel disparaît (AC2, story 18-39). Absent ⇒ pas d'attribut
   * (territoire historique, snapshot byte-identique préservé).
   */
  ariaLabels?: { depuis: string; jusque: string }
  /**
   * Forme SANS label : classe du WRAPPER des deux inputs. Défaut `'contents'` (territoire :
   * chaque input devient enfant direct du `flex-wrap` parent — wrap libre, historique préservé).
   * La fiche (18-39) passe `'flex gap-3'` pour garder la paire « Depuis / Jusque » SOLIDAIRE :
   * un seul item flex, jamais scindé de part et d'autre d'une cassure de ligne (AC5).
   */
  groupClassName?: string
  /**
   * COMMIT AU BLUR (bug 18-62) — forme SANS label uniquement. Quand `true`, chaque input
   * bufferise la saisie BRUTE en local et ne remonte `onChange` (→ dispatch store) QU'au
   * blur / Enter, jamais par frappe. Indispensable côté FICHE : son réducteur swap-e
   * `min ≤ max` (DR9) ; câblé en dispatch par-frappe, une saisie partielle (« 2 » mi-chemin
   * de « 2005 ») passe sous `min` et le swap déverse la valeur en cours dans la borne sœur.
   * Absent/`false` ⇒ dispatch LIVE par frappe (territoire historique, INCHANGÉ).
   */
  commitOnBlur?: boolean
}

/**
 * Input d'une borne — forme SANS label avec buffer local (commit au blur, bug 18-62).
 * Rendu uniquement quand `commitOnBlur` : la saisie vit en `raw` (string) et n'est commit-ée
 * (`onCommit`) qu'au blur / Enter. Resync sur tout changement EXTERNE de `value` (reset,
 * retrait pastille, swap appliqué par le réducteur au commit de l'autre borne).
 */
function BufferedYearInput({
  borne,
  value,
  onCommit,
  inputMode,
  ariaLabel,
  placeholder,
  min,
  max,
  className,
}: {
  borne: YearBorne
  value: number | null
  onCommit: (borne: YearBorne, rawValue: string) => void
  inputMode?: 'numeric'
  ariaLabel?: string
  placeholder: string
  min: number | string
  max: number | string
  className: string
}) {
  const [raw, setRaw] = React.useState<string>(value == null ? '' : String(value))
  React.useEffect(() => {
    setRaw(value == null ? '' : String(value))
  }, [value])
  const commit = () => onCommit(borne, raw)
  return (
    <input
      type="number"
      inputMode={inputMode}
      aria-label={ariaLabel}
      placeholder={placeholder}
      value={raw}
      onChange={(e) => setRaw(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit()
      }}
      className={className}
      min={min}
      max={max}
    />
  )
}

export default function YearRangeInputs({
  depuis,
  jusque,
  onChange,
  placeholders,
  min,
  max,
  withLabels = false,
  labels,
  ids,
  inputMode,
  widthClass = 'w-40',
  ariaLabels,
  groupClassName = 'contents',
  commitOnBlur = false,
}: YearRangeInputsProps) {
  const inputClassName = `rounded-xl border border-field-border/50 px-3 py-2 text-sm font-medium ${widthClass} shrink-0 input-search-bg input-commune`

  // Forme FICHE : labels visibles + ids + inputMode (recopie stricte du markup `FicheFiltres`).
  if (withLabels) {
    const borneValue = (borne: YearBorne) => (borne === 'depuis' ? depuis : jusque)
    return (
      <div className="flex gap-3">
        {(['depuis', 'jusque'] as const).map((borne) => (
          <div key={borne} className="flex flex-col gap-1">
            <label
              htmlFor={ids?.[borne]}
              className="text-xs font-semibold uppercase tracking-wide text-gray-400"
            >
              {labels?.[borne]}
            </label>
            <input
              id={ids?.[borne]}
              type="number"
              inputMode={inputMode}
              placeholder={placeholders[borne]}
              value={borneValue(borne) ?? ''}
              onChange={(e) => onChange(borne, e.target.value)}
              min={min}
              max={max}
              className={inputClassName}
            />
          </div>
        ))}
      </div>
    )
  }

  // Forme SANS label — territoire (`groupClassName='contents'`, inputs nus, `aria-label` absent :
  // markup `FilterBar` historique, snapshot byte-identique) OU fiche 18-39 (`groupClassName='flex
  // gap-3'` → paire solidaire AC5 ; `aria-label` substitut du label visuel supprimé AC2 ;
  // placeholders TEXTE « Depuis/Jusque l'année » AC3 ; `inputMode='numeric'`).
  // Forme FICHE (18-62) : buffer local + commit au blur (anti-corruption swap DR9 par frappe).
  if (commitOnBlur) {
    return (
      <div className={groupClassName}>
        <BufferedYearInput
          borne="depuis"
          value={depuis}
          onCommit={onChange}
          inputMode={inputMode}
          ariaLabel={ariaLabels?.depuis}
          placeholder={placeholders.depuis}
          min={min}
          max={max}
          className={inputClassName}
        />
        <BufferedYearInput
          borne="jusque"
          value={jusque}
          onCommit={onChange}
          inputMode={inputMode}
          ariaLabel={ariaLabels?.jusque}
          placeholder={placeholders.jusque}
          min={min}
          max={max}
          className={inputClassName}
        />
      </div>
    )
  }

  // Forme TERRITOIRE — dispatch LIVE par frappe (markup historique, snapshot byte-identique).
  return (
    <div className={groupClassName}>
      <input
        type="number"
        inputMode={inputMode}
        aria-label={ariaLabels?.depuis}
        placeholder={placeholders.depuis}
        value={depuis ?? ''}
        onChange={(e) => onChange('depuis', e.target.value)}
        className={inputClassName}
        min={min}
        max={max}
      />
      <input
        type="number"
        inputMode={inputMode}
        aria-label={ariaLabels?.jusque}
        placeholder={placeholders.jusque}
        value={jusque ?? ''}
        onChange={(e) => onChange('jusque', e.target.value)}
        className={inputClassName}
        min={min}
        max={max}
      />
    </div>
  )
}
