// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Pastille informative générique (story prep-postepic17-9) — SOURCE UNIQUE du style
 * « pilule d'état » partagé entre la fiche et le territoire.
 *
 * Extraite à l'identique de la pastille « {année} : année partielle » de `ZoneDashboards`
 * (bordure + texte `--color-accent`, `h-6`, `rounded-full`, `text-xs`, icône lucide
 * 12 px, libellé masqué < sm). Réutilisée par :
 *   - territoire : « {année} : année partielle » (chart temporel incluant l'année en cours) ;
 *   - fiche : « Lecture seule » sur les charts re-dérivés MAIS non cliquables (listes rouges /
 *     réglementaire) — lève le doute « bug ? » du clic mort (décision UX du 2026-06-18).
 *
 * PURE (props-in, zéro état, zéro store). NE PAS re-dessiner ce style ailleurs : importer
 * ce composant (parité par composant partagé, pas par recopie).
 */

import type { LucideIcon } from 'lucide-react'

export interface InfoPillProps {
  /** Icône lucide (rendue à 12 px, `aria-hidden`). */
  icon: LucideIcon
  /** Libellé visible (masqué sous `sm`, comme la pastille territoire). */
  label: string
  /** `title` natif (tooltip survol) — défaut = `label`. */
  title?: string
  /** `aria-label` (lecteur d'écran) — défaut = `label` (porte la sémantique même libellé masqué < sm). */
  ariaLabel?: string
}

export default function InfoPill({ icon: Icon, label, title, ariaLabel }: InfoPillProps) {
  return (
    <span
      className="inline-flex items-center justify-center gap-1 h-6 text-xs font-medium rounded-full px-2 whitespace-nowrap cursor-default"
      style={{ color: 'var(--color-accent-ink-site)', border: '1px solid var(--color-accent-ink-site)' }}
      title={title ?? label}
      aria-label={ariaLabel ?? label}
    >
      <Icon size={12} aria-hidden="true" />
      <span className="hidden sm:inline">{label}</span>
    </span>
  )
}
