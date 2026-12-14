// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React from 'react'
import { ListFilter, Globe } from 'lucide-react'
import type { ShareMode } from '@/components/share/shareWorld'

/**
 * Segmented « Ce lien ouvrira : » — 2 positions (§4bis, AC8).
 *
 * Brique PURE : les libellés sont INJECTÉS (`labels`), jamais écrits ici. C'est la contrepartie
 * de la dette D7 côté UI — un segmented qui connaîtrait le mot « Territoire » re-fabriquerait le
 * couplage textuel que 14-3 vient de purger. La source des libellés est `world.scopeLabels`.
 *
 * UNE SEULE PASTILLE REMPLIE à tout instant, en `--color-accent` : l'état actif ressort du rail
 * encastré. Ce qui distingue les DEUX options entre elles est le label + l'icône, jamais la teinte
 * (une seule est remplie). ⚠️ REVIREMENT AC8 (story 14-3, §4bis) — assumé le 2026-07-19 par la
 * story 14-10 : la pastille active passe de `--color-primary` à `--color-accent`. Décision produit :
 * NE PAS re-basculer vers primary. Le risque « bi-teinte » (le proscrit
 * d'origine : `filtered` accent + `full` primary lus comme deux natures) reste écarté puisqu'une
 * SEULE pastille est remplie ; le rôle « périmètre choisi » se lit comme un ÉTAT logé dans un rail
 * creusé (`bg-white/50 shadow-inner`), distinct par la FORME et le POIDS du CTA plein « Copier ».
 *
 * a11y : `radiogroup`/`radio`/`aria-checked` (docs/accessibility.md) — c'est un choix exclusif,
 * pas deux boutons indépendants.
 */

/**
 * Une option du segmenté GÉNÉRIQUE (story `backlog-fiche-espece-perimetre-sous-especes`, D6) :
 * valeur, libellé et icône INJECTÉS : la brique ne connaît ni « lien » ni « espèce ».
 */
export interface OptionSegmentee<V extends string> {
  value: V
  label: string
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean | 'true' | 'false' }>
  disabled?: boolean
}

export interface SegmentedChoixProps<V extends string> {
  options: ReadonlyArray<OptionSegmentee<V>>
  value: V
  onChange: (v: V) => void
  /** Étiquette du groupe pour les lecteurs d'écran (obligatoire : un radiogroup sans nom est muet). */
  ariaLabel: string
  /**
   * Sous 1024 px, les positions s'empilent en pleine largeur (story `backlog-sensibilite-11`, D11-5 :
   * un libellé long n'est jamais tronqué). Dans le bandeau latéral aussi, à toutes les largeurs
   * (story `backlog-bandeau-8`, D8-7) : la requête du conteneur nommé `bandeau` (le défileur de
   * `MiseEnPageLaterale`, à partir de 1024 px) remet en colonne ce que `lg:` met en rangée ; à
   * spécificité égale, Tailwind écrit les variantes `@max-*` après les points de rupture, elles
   * gagnent. Même `radiogroup`, mêmes `radio`, même texte. Le nom `bandeau` est un contrat de page,
   * comme `data-bandeau-lateral`. Absent ⇒ le rail d'origine, DOM inchangé.
   */
  empilerSousLg?: boolean
}

const PILL =
  'flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all ' +
  'focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-(--color-primary-light) focus-visible:ring-offset-1'

function pillClass(active: boolean, disabled: boolean): string {
  if (disabled) return `${PILL} text-gray-300 cursor-not-allowed`
  return active
    ? `${PILL} bg-(--color-accent) text-(--color-on-accent) shadow-sm`
    : `${PILL} text-(--color-primary-800) hover:bg-white/70`
}

/**
 * Segmenté GÉNÉRIQUE à N positions : même rail, même pastille active, même a11y
 * (`radiogroup`/`radio`/`aria-checked`) que le « Ce lien ouvrira : » d'origine, dont il est la
 * généralisation. ⚠️ `ScopeSegmented` ci-dessous en est un cas particulier et DOIT rendre le même DOM
 * qu'avant la généralisation (verrou : `scopeSegmented.domIdentique.test.tsx`).
 */
export function SegmentedChoix<V extends string>({ options, value, onChange, ariaLabel, empilerSousLg = false }: SegmentedChoixProps<V>) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={
        empilerSousLg
          ? 'flex flex-col w-full gap-1 p-1 rounded-2xl bg-white/50 backdrop-blur-sm shadow-inner lg:inline-flex lg:flex-row lg:items-center lg:w-auto lg:rounded-full ' +
            '@max-md/bandeau:flex @max-md/bandeau:flex-col @max-md/bandeau:items-stretch @max-md/bandeau:w-full @max-md/bandeau:rounded-2xl'
          : 'inline-flex items-center gap-1 p-1 rounded-full bg-white/50 backdrop-blur-sm shadow-inner'
      }
    >
      {options.map((o) => {
        const Icone = o.icon
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            disabled={o.disabled}
            onClick={() => !o.disabled && onChange(o.value)}
            className={`${pillClass(value === o.value, !!o.disabled)}${empilerSousLg ? ' justify-center text-center lg:justify-start @max-md/bandeau:justify-center' : ''}`}
          >
            <Icone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

export interface ScopeSegmentedProps {
  labels: { filtered: string; full: string }
  value: ShareMode
  onChange: (m: ShareMode) => void
  /** Aucun filtre actif ⇒ « vue filtrée » n'a pas de sens (§4ter — pas de faux choix). */
  filteredDisabled?: boolean
  /** Étiquette du groupe pour les lecteurs d'écran. */
  ariaLabel?: string
}

export default function ScopeSegmented({
  labels,
  value,
  onChange,
  filteredDisabled,
  ariaLabel = 'Périmètre du lien',
}: ScopeSegmentedProps) {
  return (
    <SegmentedChoix<ShareMode>
      ariaLabel={ariaLabel}
      value={value}
      onChange={onChange}
      options={[
        // ⚠️ `disabled` n'est posé que sur « vue filtrée » : l'attribut `disabled` du DOM d'origine
        // n'existait que sur ce bouton (le second n'en portait aucun).
        { value: 'filtered', label: labels.filtered, icon: ListFilter, disabled: filteredDisabled },
        { value: 'full', label: labels.full, icon: Globe },
      ]}
    />
  )
}
