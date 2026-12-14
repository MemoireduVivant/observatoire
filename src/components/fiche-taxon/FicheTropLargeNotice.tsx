// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Message éditorial du cas dégradé `tooLarge` (Epic 15, story 15-10b — D5 / AC2bis ;
 * cascade 15-5 AC7 → 15-9 AC4bis).
 *
 * Les taxons supra TRÈS larges (règne *Animalia*, classe *Aves* sur une base réelle) dépassent
 * le seuil ~100k lignes agrégées par construction (spike 15-0 : Seq Scan incompressible,
 * valeur dominante) → la route `/territoires` renvoie `{ rows: [], tooLarge: true, count }`.
 * Le cross-filtering territorial ET temporel est alors INDISPONIBLE : la fiche n'affiche
 * **jamais** un graphe blanc ni une troncature silencieuse, mais ce message HONNÊTE +
 * conserve les charts globaux (vérité-terrain `/stats`, non interactifs) et les blocs
 * éditoriaux. C'est un **état nominal attendu**, pas un bug.
 *
 * Copy au registre du *recensement* (glissement sémantique supra, D4) — composant
 * supra-only par nature (un règne/une classe), donc grain figé `'supra'`. Pur prop-driven,
 * aucun store.
 */

import React from 'react'
import { Layers } from 'lucide-react'
import { FICHE_GRAIN_COPY } from '@/lib/fiches/ficheGrainCopy'

export interface FicheTropLargeNoticeProps {
  /** Nombre de lignes agrégées (affiché si connu) — vient de `derived.count` (15-9). */
  count?: number | null
  /**
   * Action optionnelle rendue SOUS le texte (story opt-in #3) — typiquement le bouton
   * « Activer les filtres sur ce taxon ». Absent ⇒ bandeau purement informatif (parité 18-42).
   */
  action?: React.ReactNode
}

export default function FicheTropLargeNotice({ count, action }: FicheTropLargeNoticeProps) {
  const { recensementNom } = FICHE_GRAIN_COPY.supra
  const countLabel =
    typeof count === 'number' && count > 0
      ? ` (${count.toLocaleString('fr-FR')} combinaisons territoire × période)`
      : ''
  return (
    <section
      data-section-key="taxon-trop-large"
      data-testid="fiche-trop-large"
      className="modern-card p-6 flex items-start gap-3"
      role="status"
      aria-live="polite"
    >
      <Layers size={22} aria-hidden="true" style={{ color: 'var(--color-accent-ink-site)' }} className="shrink-0 mt-0.5" />
      <div>
        <h2 className="text-base font-semibold" style={{ color: 'var(--color-primary-ink-site)' }}>
          Taxon trop large pour le filtrage interactif
        </h2>
        <p className="text-sm text-gray-600 mt-1">
          Le {recensementNom} de ce groupe dépasse le seuil exploitable pour le filtrage
          territorial et temporel{countLabel}. Les statistiques globales restent affichées
          ci-dessous, mais le croisement par lieu ou par mois est désactivé sur cette fiche.
        </p>
        {action}
      </div>
    </section>
  )
}
