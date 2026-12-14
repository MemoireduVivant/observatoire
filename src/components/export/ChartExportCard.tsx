// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * `ChartExportCard` — wrapper d'export PNG canonique PARTAGÉ (Epic 19, story 19-10, ADR-19-11).
 * Header (titre + sujet + filtres + période) → Chart → Footer (source). Utilisé par TOUTES les
 * pipelines PNG des DEUX mondes (territoire individuel/batch/ZIP + fiche espèce/taxon) — source
 * unique « improve-once-benefit-both ».
 *
 * MÉTA-DRIVEN (AC5-7) : ses anciennes props territoire-shaped (`chartKey`/`territoireNom`/
 * `territoireType`/`filtersSnapshot`/`periodeDebut`/`periodeFin`/`orgName`) sont REMPLACÉES par un
 * seul `meta: ChartExportCardMeta` (plat, fourni par `host.getExportCardMeta()`). Le composant
 * ignore de quel monde la donnée provient — AUCUN import `STATS_REGISTRY`, AUCUN `nom_zone`/type en
 * dur. `subjectLine` est le SEUL point de variation de contenu, écrit par le host et affiché tel
 * quel (story `backlog-export-png-2`, D1) — une DONNÉE, jamais une branche de code.
 *
 * Styles export-safe INCHANGÉS (parité capture) : inline, fond `#ffffff`, fontFamily web-safe,
 * largeur fixe. Le PDF n'utilise PAS ce composant (layout react-pdf natif).
 */

import React from 'react'
import type { ChartExportCardMeta } from '@/lib/chart-actions/chartActionsHost'
import { formatDateDDMMYYYY } from '@/utils/formatters'

export interface ChartExportCardProps {
  /** Méta d'export PLATE (titre/sujet/filtres/période/footer) — `host.getExportCardMeta(chartId)`. */
  meta: ChartExportCardMeta
  children?: React.ReactNode
  /** Largeur fixe pour cohérence cross-graphique. */
  width?: number
}

const DEFAULT_WIDTH = 1200

export default function ChartExportCard({
  meta,
  children,
  width = DEFAULT_WIDTH,
}: ChartExportCardProps) {
  const dateExport = formatDateDDMMYYYY(new Date())

  return (
    <div
      data-export-card={meta.title}
      style={{
        width: `${width}px`,
        background: '#ffffff',
        fontFamily: 'Arial, Helvetica, sans-serif',
        color: '#1f2937',
        boxSizing: 'border-box',
      }}
    >
      <header
        style={{
          padding: '20px 24px 14px 24px',
          borderBottom: '1px solid #e5e7eb',
        }}
      >
        <div
          style={{
            fontSize: '22px',
            fontWeight: 700,
            color: '#111827',
            lineHeight: 1.25,
          }}
        >
          {meta.title}
        </div>
        {meta.subjectLine && (
          <div
            data-export-subject
            style={{
              marginTop: '4px',
              fontSize: '13px',
              fontWeight: 600,
              color: '#374151',
              lineHeight: 1.3,
            }}
          >
            {meta.subjectLine}
          </div>
        )}
        {meta.filtersSummary && (
          <div
            data-export-filters
            style={{
              marginTop: '8px',
              fontSize: '12px',
              color: '#4b5563',
              lineHeight: 1.4,
            }}
          >
            <span style={{ fontWeight: 600 }}>Filtres actifs : </span>
            {meta.filtersSummary}
          </div>
        )}
        {meta.periodSummary && (
          <div
            data-export-periode
            style={{
              marginTop: '6px',
              fontSize: '12px',
              color: '#6b7280',
            }}
          >
            Période : {meta.periodSummary}
          </div>
        )}
      </header>

      <div
        data-export-chart-slot
        style={{
          padding: '16px 24px',
          background: '#ffffff',
        }}
      >
        {children}
      </div>

      <footer
        style={{
          padding: '12px 24px',
          borderTop: '1px solid #e5e7eb',
          fontSize: '11px',
          color: '#4b5563',
          textAlign: 'center',
        }}
      >
        {/* Story `backlog-export-png-2` (D4) : point médian, plus de tiret cadratin. */}
        {meta.footerLabel} · Exporté le {dateExport}
        {/* Crédit de la carte (story backlog-carte-credits-3, AC5) : le « i » MapLibre est exclu de
            la capture, c'est cette ligne qui porte la mention, lisible, sous l'image. */}
        {meta.creditCarte && (
          <div data-export-credit-carte style={{ marginTop: '4px', fontSize: '11px', color: '#374151' }}>
            {meta.creditCarte}
          </div>
        )}
        {/* Story backlog-sensibilite-7 (AC8) : la mention de l'écran, au caractère près. */}
        {meta.mentionDiffusion && (
          <div data-export-mention-diffusion style={{ marginTop: '4px', fontSize: '11px', color: '#374151' }}>
            {meta.mentionDiffusion}
          </div>
        )}
      </footer>
    </div>
  )
}
