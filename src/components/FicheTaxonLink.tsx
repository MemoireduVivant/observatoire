// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React from 'react'
import LienInterne from '@/components/LienInterne'
import { FileText, ChevronRight } from 'lucide-react'
import { especeFicheHref } from '@/lib/ficheRoutes'
import { CIBLE_TACTILE_ISOLEE } from '@/lib/responsive/touchTargets'
import type { AncreVisite } from '@/lib/visites/types'

export type FicheTaxonLinkVariant = 'icon' | 'row-action' | 'inline' | 'card-fiche' | 'legend'

export interface FicheTaxonLinkProps {
  cdRef: number | string
  ariaLabel: string
  variant?: FicheTaxonLinkVariant
  // `null` accepté en plus de `undefined` : les call-sites (SpeciesTable, ListePatrimoniale)
  // exposent `fromHref?: string | null` côté props et l'`encodeURIComponent` est gardé
  // par la falsy-check ci-dessous (null/undefined/'' → pas de query `?from=`).
  fromHref?: string | null
  stopPropagation?: boolean
  /**
   * Variante `card-fiche` uniquement : card promue (`bg-gradient-primary`).
   * `true` → icône blanche sur boîte `bg-white/20` ; `false` → icône gradient
   * (accent→primary) sur boîte `bg-gray-100`. Miroir de `FicheZoneIcon` (Sidebar).
   */
  selected?: boolean
  className?: string
  /**
   * Variante `legend` uniquement (story 18-24) : contenu textuel du lien (nom de
   * l'espèce — vern gras + binôme italique, ou binôme seul), composé par le
   * call-site. Les variantes iconiques n'utilisent pas `children`.
   */
  children?: React.ReactNode
  /**
   * Filtres hérités de l'accueil Espèce (story `backlog-filtres-especes-11-heritage-fiche`), tels que
   * les produit `heritageDepuisAccueil`. Absent ⇒ href d'avant la story.
   */
  heritage?: URLSearchParams | null
  /** Ancre de visite guidée (story `backlog-visites-3-ancres`, D3-2), posée sur le lien. */
  dataTour?: AncreVisite
  /** Sa clé, quand l'ancre est répétée (`cd_ref`). */
  dataTourCle?: string
}

export function FicheTaxonLink({
  cdRef,
  ariaLabel,
  variant = 'icon',
  fromHref,
  stopPropagation = true,
  selected = false,
  className,
  children,
  heritage,
  dataTour,
  dataTourCle,
}: FicheTaxonLinkProps) {
  // Story 10-6 (AC1/AC2) : l'href de fiche est produit par le helper de route, jamais
  // concaténé ici. `especeFicheHref` fait déjà le `String(cdRef)`, l'encodage du
  // `?from=` et la garde falsy — la copie locale en refaisait sa propre version.
  const href = especeFicheHref(cdRef, fromHref, null, heritage)
  const handleClick = (e: React.MouseEvent) => { if (stopPropagation) e.stopPropagation() }
  const ancre = { 'data-tour': dataTour, 'data-tour-cle': dataTourCle }

  // Variante `legend` (story 18-24) — texte cliquable de la légende du carrousel
  // d'espèces filles : rend `children` (le nom composé par le call-site) + un
  // chevron `aria-hidden`, en `--color-primary` avec soulignement au hover. Garde
  // l'href canonique `/espece/[cd_ref]` centralisé (contrat verrouillé E2E), sans
  // `<Link>` brut hors-contrat.
  if (variant === 'legend') {
    return (
      <LienInterne
        href={href}
        aria-label={ariaLabel}
        onClick={handleClick}
        {...ancre}
        data-variant="legend"
        className={`group inline-flex items-center gap-1 text-(--color-primary-ink-site) hover:underline focus-visible:outline-2 focus-visible:outline-offset-2${className ? ` ${className}` : ''}`}
      >
        {children}
        <ChevronRight size={14} aria-hidden="true" className="shrink-0 opacity-70" />
      </LienInterne>
    )
  }

  // Variante `card-fiche` — réplique exacte de `FicheZoneIcon` de la card zone
  // territoire (Sidebar.tsx) : SVG document 24×24, stroke gradient accent→primary
  // (non sélectionné) ou blanc (sélectionné), boîte `p-1.5 rounded-lg`.
  if (variant === 'card-fiche') {
    const gradientId = `gradient-espece-fiche-${String(cdRef)}`
    const stroke = selected ? '#ffffff' : `url(#${gradientId})`
    return (
      <LienInterne
        href={href}
        aria-label={ariaLabel}
        onClick={handleClick}
        {...ancre}
        data-variant="card-fiche"
        title="Ouvrir la fiche espèce"
        className={`shrink-0 inline-flex items-center justify-center p-1.5 rounded-lg transition-all duration-300 hover:drop-shadow-lg ${
          selected ? 'bg-white/20 hover:bg-white/30' : 'bg-gray-100 hover:bg-gray-200'
        }${className ? ` ${className}` : ''}`}
      >
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" strokeWidth="2" aria-hidden="true">
          {!selected && (
            <defs>
              <linearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="var(--color-accent)" />
                <stop offset="100%" stopColor="var(--color-primary)" />
              </linearGradient>
            </defs>
          )}
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" stroke={stroke} />
          <path d="M14,2 L14,8 L20,8" stroke={stroke} />
          <path d="M16,13 L8,13 M16,17 L8,17 M10,9 L8,9" stroke={stroke} strokeWidth="1.5" opacity="0.9" />
        </svg>
      </LienInterne>
    )
  }

  if (variant === 'inline') {
    return (
      <LienInterne
        href={href}
        aria-label={ariaLabel}
        onClick={handleClick}
        {...ancre}
        className={`inline-flex items-center justify-center ml-2 ${CIBLE_TACTILE_ISOLEE}${className ? ` ${className}` : ''}`}
      >
        <FileText size={14} aria-hidden="true" />
      </LienInterne>
    )
  }

  return (
    <LienInterne
      href={href}
      aria-label={ariaLabel}
      onClick={handleClick}
      {...ancre}
      data-variant={variant === 'row-action' ? 'row-action' : undefined}
      className={`inline-flex items-center justify-center ${CIBLE_TACTILE_ISOLEE} rounded-lg text-(--color-primary-ink-site) hover:bg-(--color-primary)/10 transition-colors${className ? ` ${className}` : ''}`}
    >
      <FileText size={16} aria-hidden="true" />
    </LienInterne>
  )
}
