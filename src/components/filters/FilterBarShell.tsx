// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Chrome de la barre « Filtres » — primitives PRÉSENTATIONNELLES pures (story 18-20).
 *
 * Couche `src/components/filters/` : DUMB (props + callbacks), ZÉRO import de store/action.
 * L'état `collapsed` est CONTROLLED (câblé par chaque consommateur — singleton territoire,
 * factory fiche) : aucun `useState` de collapse ici, sinon double source de vérité.
 *
 * ⚠️ Pourquoi DEUX exports plutôt qu'un `FilterBarShell` god-component :
 * les deux barres ont des LAYOUTS de header incompatibles — territoire est une rangée
 * `justify-between` (header à gauche, dropdowns à droite) avec la rampe de chips RENDUE HORS
 * du collapse ; la fiche est un cadre EMPILÉ (header puis collapse global). Un seul composant
 * ne peut pas reproduire les deux byte-à-byte sans un `variant` de structure (le smell qu'on
 * refuse). On extrait donc :
 *   - `FilterBarHeaderCluster` : l'ATOME header (icône + titre + chevron collapse) consommé
 *     PAR LES DEUX, chacun le composant dans SON layout (territoire dans sa rangée, fiche
 *     dans `FilterBarShell`). C'est la source unique réelle du chrome de header.
 *   - `FilterBarShell` : le cadre EMPILÉ (carte `.modern-card` + cluster + région collapsible)
 *     consommé côté FICHE (`FicheCadreCollapsible` délègue ici). Le territoire garde sa rangée
 *     bespoke (divergence de layout non unifiée → 18-21) mais réutilise le MÊME cluster.
 *
 * Fidélité pixel (18-20) : chaque micro-divergence (présence de `type`/`aria-hidden`, texte
 * d'`aria-label`, classe du conteneur) est reproduite via props — refactor PUR, zéro pixel bougé.
 */

import React, { type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'

export interface FilterBarHeaderClusterProps {
  /** Titre affiché (« Filtres »). */
  title: string
  /**
   * Icône de tête — fournie par le consommateur pour reproduire sa forme exacte (territoire :
   * `<Search />` sans `aria-hidden` ; fiche : `<Search aria-hidden="true" />`).
   */
  icon: ReactNode
  /** État replié (controlled). `aria-expanded` = `!collapsed`. */
  collapsed: boolean
  onToggleCollapse: () => void
  /** `aria-controls` du bouton chevron → id de la région collapsible pilotée. */
  collapsibleId: string
  /** Libellés `aria-label` du chevron par sens (territoire « … les filtres » ; fiche « … filtres »). */
  collapseLabels: { collapse: string; expand: string }
  /** Classe du conteneur (territoire `flex items-center gap-2 shrink-0` ; fiche `flex items-center gap-2`). */
  className?: string
  /** `type` du bouton chevron. Omis ⇒ pas d'attribut (forme territoire). */
  collapseButtonType?: 'button' | 'submit'
}

/** Atome header partagé : icône + titre `text-gradient` + bouton chevron collapse a11y. */
export function FilterBarHeaderCluster({
  title,
  icon,
  collapsed,
  onToggleCollapse,
  collapsibleId,
  collapseLabels,
  className = 'flex items-center gap-2',
  collapseButtonType,
}: FilterBarHeaderClusterProps) {
  return (
    <div className={className}>
      {icon}
      <span className="text-xl font-bold text-gradient">{title}</span>
      <button
        {...(collapseButtonType ? { type: collapseButtonType } : {})}
        onClick={onToggleCollapse}
        className="shrink-0 flex items-center justify-center w-6 h-6 rounded-md border border-field-border/50 input-search-bg"
        aria-expanded={!collapsed}
        aria-controls={collapsibleId}
        aria-label={collapsed ? collapseLabels.expand : collapseLabels.collapse}
      >
        <ChevronDown
          size={14}
          color="var(--color-accent-ink-site)"
          strokeWidth={2.5}
          className={`transition-transform duration-200 ${collapsed ? '' : 'rotate-180'}`}
          aria-hidden="true"
        />
      </button>
    </div>
  )
}

export interface FilterBarShellProps
  extends Omit<FilterBarHeaderClusterProps, 'className'> {
  /** Classe additionnelle de la carte `.modern-card`. */
  className?: string
  testId?: string
  /** Classe du cluster header (défaut fiche `flex items-center gap-2`). */
  headerClassName?: string
  /** Classe de la région collapsible (défaut fiche `mt-4`). */
  bodyClassName?: string
  /** Contenu de la région collapsible (monté seulement quand ouvert). */
  children: ReactNode
}

/**
 * Cadre EMPILÉ `.modern-card` titré + collapsible (forme FICHE). Carte + `FilterBarHeaderCluster`
 * + région collapsible reliée par `aria-controls`/id. Côté territoire on N'UTILISE PAS ce Shell
 * (layout en rangée), seulement le cluster.
 */
export function FilterBarShell({
  title,
  icon,
  collapsed,
  onToggleCollapse,
  collapsibleId,
  collapseLabels,
  collapseButtonType,
  className = '',
  testId,
  headerClassName,
  bodyClassName = 'mt-4',
  children,
}: FilterBarShellProps) {
  return (
    <div
      className={`modern-card z-filters shadow-xl fade-in-up ${className}`.trim()}
      data-testid={testId}
    >
      <FilterBarHeaderCluster
        title={title}
        icon={icon}
        collapsed={collapsed}
        onToggleCollapse={onToggleCollapse}
        collapsibleId={collapsibleId}
        collapseLabels={collapseLabels}
        className={headerClassName}
        collapseButtonType={collapseButtonType}
      />
      <div id={collapsibleId} hidden={collapsed} className={bodyClassName}>
        {!collapsed && children}
      </div>
    </div>
  )
}
