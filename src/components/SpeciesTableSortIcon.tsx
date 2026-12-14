// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useId } from 'react'
import type { SpeciesTableRow } from '../hooks/useFilteredSpecies'

interface SortIconProps {
  field: keyof SpeciesTableRow
  sortField: keyof SpeciesTableRow
  sortDirection: 'asc' | 'desc'
}

/**
 * Icône de tri de `SpeciesTable`, **purement décorative** (story 28-3.6, AC4).
 *
 * ⛔ Les deux branches portent `aria-hidden="true"` : la sémantique du tri est portée par
 * l'`aria-sort` du `<th>` qui l'héberge, jamais par cette icône
 * (`docs/accessibility.md` §5.3). Deux annonces pour un seul fait, c'est une de trop.
 */
export default function SpeciesTableSortIcon({ field, sortField, sortDirection }: SortIconProps) {
  const id = useId()
  const inactiveId = `sort-inactive-${id}`
  const activeId = `sort-active-${id}`
  const isActive = sortField === field

  if (!isActive) {
    return (
      <div
        aria-hidden="true"
        className="inline-flex items-center justify-center w-6 h-6 rounded transition-all duration-300"
        style={{
          background: 'linear-gradient(135deg, color-mix(in srgb, var(--color-primary) 15%, transparent), color-mix(in srgb, var(--color-accent) 15%, transparent))',
          backdropFilter: 'blur(5px)',
          border: '1px solid color-mix(in srgb, var(--color-primary) 25%, transparent)'
        }}
      >
        <svg width="22" height="22" viewBox="0 0 22 22" fill="none">
          <defs>
            <linearGradient id={inactiveId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="var(--color-primary)" stopOpacity="0.6" />
              <stop offset="100%" stopColor="var(--color-accent)" stopOpacity="0.6" />
            </linearGradient>
          </defs>
          <path d="M11 3L7 7h8L11 3z" fill={`url(#${inactiveId})`} />
          <path d="M11 19L7 15h8l-4 4z" fill={`url(#${inactiveId})`} />
        </svg>
      </div>
    )
  }

  return (
    <div
      aria-hidden="true"
      className="bg-gradient-primary inline-flex items-center justify-center w-6 h-6 rounded transition-all duration-300 shadow-md"
      style={{
        backdropFilter: 'blur(10px)',
        border: '1px solid rgba(255, 255, 255, 0.3)',
        opacity: 0.9
      }}
    >
      <svg width="22" height="22" viewBox="0 0 22 22" fill="none">
        <defs>
          <linearGradient id={activeId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="100%" stopColor="#f0f0f0" />
          </linearGradient>
        </defs>
        {sortDirection === 'asc' ? (
          <path d="M11 3L7 7h8L11 3z" fill={`url(#${activeId})`} />
        ) : (
          <path d="M11 19L7 15h8l-4 4z" fill={`url(#${activeId})`} />
        )}
      </svg>
    </div>
  )
}
