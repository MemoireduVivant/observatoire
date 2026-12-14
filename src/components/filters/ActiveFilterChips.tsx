// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Rangée de chips de filtres ACTIFS — primitive PRÉSENTATIONNELLE pure (story 18-21).
 *
 * Couche `src/components/filters/` : DUMB (props + callbacks), ZÉRO import de store/action
 * (garde-fou `storeAgnostic.test.ts`). Source UNIQUE du rendu des pastilles actives, partagée
 * fiche↔territoire : forme du chip (`chipColorAt` en fond, terme gras + valeur), ponctuation
 * ESPACE INSÉCABLE `&nbsp;:` (AC3, le territoire converge vers la fiche), croix de retrait a11y
 * (`aria-label` requis, `<X aria-hidden>`).
 *
 * ⚠️ UNE LIGNE MAX, jamais de retour à la ligne : un chip est une pastille, pas un paragraphe.
 * Une valeur longue (« Disparue au niveau régional ») cassait la rangée sur deux lignes et faisait
 * enfler le panneau de filtres. La valeur TRONQUE donc (`truncate` + `overflow-hidden` sur le chip —
 * sans ce dernier le `truncate` de l'enfant ne mord pas), la croix est `shrink-0`, et le texte
 * intégral reste atteignable au survol (`title`) comme au lecteur d'écran (`ariaLabel` de la croix).
 * Idiome IDENTIQUE à la vue figée de `FilterBar` (chips read-only, `isLocked`) : ne pas les diverger.
 *
 * Le mapping store→`chips[]` vit dans CHAQUE barre (territoire mappe taxo×6/LR/réglo/mois/année ;
 * fiche lieu/mois/année/LR/réglo/taxo tel que laissé par 18-18) — ce composant ne connaît ni
 * « mois » ni « LR » : il rend un VM neutre et câble `onRemove`/`×`.
 */

import React from 'react'
import { ChevronDown, ChevronUp, X } from 'lucide-react'

export interface FilterChip {
  /** Clé React stable (clé de filtre territoire, ou `axe:valeur` fiche). */
  key: string
  /** Terme en gras (« Mois », « Territoire », « Depuis l'année »…). Le composant ajoute « &nbsp;: ».
   *  Vide ⇒ la valeur est rendue seule, en gras (pastille qui se lit d'elle-même). */
  label: string
  /** Valeur affichée (« Mars, Juin », « Antrain », « 2015 »…). */
  value: string
  /** Fond CSS du chip (rampe positionnelle `chipColorAt`, calculée par chaque barre). */
  color: string
  /** Retrait du filtre (re-toggle store fiche / `removeFilter` territoire selon la barre). */
  onRemove: () => void
  /** Nom accessible de la croix (« Retirer le filtre <axe> <valeur> »). */
  ariaLabel: string
  /**
   * Pilule qui déplie ou replie un groupe condensé (lieux de l'accueil Espèce au-delà de trois,
   * story `backlog-filtres-especes-9`, AC4). Rend un chevron à `aria-expanded` avant la croix.
   * Absent ⇒ markup inchangé.
   */
  deplier?: { ouvert: boolean; libelle: string; onToggle: () => void }
}

export interface ActiveFilterChipsProps {
  chips: FilterChip[]
  /** Classe du conteneur (défaut `flex flex-wrap gap-2 flex-1`, commun aux deux barres). */
  className?: string
}

export default function ActiveFilterChips({
  chips,
  className = 'flex flex-wrap gap-2 flex-1',
}: ActiveFilterChipsProps) {
  if (chips.length === 0) return null
  return (
    <div className={className}>
      {chips.map((chip) => (
        <div
          key={chip.key}
          className="inline-flex items-center gap-1 backdrop-blur-sm border border-white/30 rounded-lg px-2 py-1 text-xs text-white max-w-[280px] overflow-hidden"
          style={{ background: chip.color, opacity: 0.9 }}
        >
          {/* Terme vide ⇒ la valeur se lit seule (« Avec ses sous-espèces », story
              `backlog-fiche-espece-perimetre-sous-especes`) : jamais un « &nbsp;: » orphelin. */}
          {chip.label ? <span className="font-medium shrink-0">{chip.label}&nbsp;:</span> : null}
          <span className={chip.label ? 'opacity-90 truncate min-w-0 flex-1' : 'font-medium truncate min-w-0 flex-1'} title={chip.value}>{chip.value}</span>
          {chip.deplier ? (
            <button
              type="button"
              onClick={chip.deplier.onToggle}
              aria-expanded={chip.deplier.ouvert}
              aria-label={chip.deplier.libelle}
              title={chip.deplier.libelle}
              className="ml-1 shrink-0 rounded survol-voile text-white/80 hover:text-white transition-colors"
            >
              {chip.deplier.ouvert ? <ChevronUp size={12} aria-hidden="true" /> : <ChevronDown size={12} aria-hidden="true" />}
            </button>
          ) : null}
          <button
            type="button"
            onClick={chip.onRemove}
            aria-label={chip.ariaLabel}
            className="ml-1 shrink-0 rounded survol-voile text-white/80 hover:text-white transition-colors"
          >
            <X size={12} aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  )
}
