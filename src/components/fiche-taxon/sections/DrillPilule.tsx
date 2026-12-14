// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Pilule de drill MONO-CRAN + jauge de profondeur (Epic 18, story 18-64 — ADR-18D-04/-06/-10).
 *
 * UN SEUL bouton « ← {labelParent} » : un clic remonte EXACTEMENT un cran (`onBack`). JAMAIS
 * une pile de N pilules cliquables — la remontée multi-niveaux se fait un cran à la fois, le
 * franchissement au-dessus du taxon de la fiche restant le rôle exclusif du fil d'Ariane
 * (ADR-18D-02, garanti en amont par `useFicheDrillBack`/`popTaxoChain`, jamais ici).
 *
 * Composant graphique PUR (props-in / event-out) : il ne lit aucun store et ne dérive aucun
 * niveau — il REND ce que le binding (via `useFicheDrillBack`) lui passe. C'est le binding /
 * `FichePromotedChartCard` qui le monte, jamais la présentation pure du graphe (invariant A.14 #1).
 *
 * Identité visuelle « exploration locale » (ADR-18D-10) reprise de la pilule TERRITOIRE
 * (`ZoneDashboards`, `var(--color-accent)`) : distincte du vert primaire `--color-primary`.
 * Le fil d'Ariane reste visuellement ÉTRANGER (ne partage jamais cette identité).
 *
 * Jauge de profondeur (Q3, tranché ici) : `depth` points `●` (décoratifs, `aria-hidden`) ; la
 * profondeur est aussi portée TEXTUELLEMENT dans l'`aria-label` du bouton (accessibilité).
 */
import React from 'react'

export interface DrillPiluleProps {
  /** Libellé après « ← » : le niveau où le clic ramène (jamais celui qu'on quitte). */
  labelParent: string
  /** Profondeur de drill (≥ 1) — pilote la jauge de points. */
  depth: number
  /** Remontée d'un cran (le binding y câble `useFicheDrillBack.popOneLevel`). */
  onBack: () => void
}

export default function DrillPilule({ labelParent, depth, onBack }: DrillPiluleProps) {
  return (
    <button
      type="button"
      onClick={onBack}
      data-testid="fiche-drill-pilule"
      aria-label={`Remonter d’un niveau de drill, vers ${labelParent} (profondeur ${depth})`}
      className="inline-flex items-center gap-1.5 h-6 text-xs font-medium rounded-full px-2 whitespace-nowrap"
      style={{ color: 'var(--color-accent-ink-site)', border: '1px solid var(--color-accent-ink-site)' }}
    >
      <span aria-hidden="true">← {labelParent}</span>
      {/* Jauge de profondeur (Q3) — points décoratifs ; la sémantique vit dans l'aria-label. */}
      <span
        aria-hidden="true"
        data-testid="fiche-drill-depth"
        className="tracking-tighter leading-none opacity-80"
      >
        {'●'.repeat(Math.max(1, depth))}
      </span>
    </button>
  )
}
