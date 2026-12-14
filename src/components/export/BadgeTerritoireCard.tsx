// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Badge territoire — composant React/CSS.
 * Reproduit le style dashboard (fond dégradé 2 couleurs + carte glass) avec icônes Lucide.
 * Utilisé pour l'aperçu en direct dans l'Étage 3 de l'onglet Partager (`partager/AutresFacons`).
 */

import React, { useEffect, useState } from 'react'
import { Leaf, Eye } from 'lucide-react'

const FILTER_SUMMARY_MAX_CHARS = 50

function formatNumber(n: number): string {
  return n.toLocaleString('fr-FR')
}

function truncate(s: string, max: number): string {
  if (s.length <= max) return s
  return s.slice(0, Math.max(0, max - 1)).trimEnd() + '…'
}

interface BadgeTerritoireCardProps {
  nomZone: string
  typeLabel: string
  nbEspeces: number
  totalObs: number
  siteLabel: string
  filterSummary?: string
}

export default function BadgeTerritoireCard({
  nomZone,
  typeLabel,
  nbEspeces,
  totalObs,
  siteLabel,
  filterSummary,
}: BadgeTerritoireCardProps) {
  // Lire les couleurs de thème depuis les CSS vars injectées par layout.tsx
  const [bgStart, setBgStart] = useState('#a76528')
  const [bgEnd, setBgEnd] = useState('#4a7c59')
  const [accent, setAccent] = useState('#a76528')
  const [icon, setIcon] = useState('#a76528')

  useEffect(() => {
    const root = getComputedStyle(document.documentElement)
    const s = root.getPropertyValue('--color-bg-gradient-start').trim()
    const e = root.getPropertyValue('--color-bg-gradient-end').trim()
    const a = root.getPropertyValue('--color-accent').trim()
    const ic = root.getPropertyValue('--color-icon').trim()
    if (s) setBgStart(s)
    if (e) setBgEnd(e)
    if (a) setAccent(a)
    if (ic) setIcon(ic)
  }, [])

  const backgroundImage = `radial-gradient(circle at 0% 0%, ${bgStart}72 0%, transparent 62%), radial-gradient(circle at 100% 100%, ${bgEnd}72 0%, transparent 68%)`
  const truncatedFilterSummary = filterSummary ? truncate(filterSummary, FILTER_SUMMARY_MAX_CHARS) : ''
  const isFiltered = Boolean(filterSummary)

  return (
    <div
      style={{
        width: 300,
        height: 120,
        backgroundColor: '#f3f4f6',
        backgroundImage,
        borderRadius: 12,
        padding: 8,
        display: 'flex',
        boxSizing: 'border-box',
        fontFamily: 'Inter, system-ui, sans-serif',
        flexShrink: 0,
      }}
    >
      {/* Carte glass */}
      <div
        style={{
          flex: 1,
          backgroundColor: 'rgba(255,255,255,0.82)',
          borderRadius: 8,
          padding: '10px 14px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
        }}
      >
        {/* En-tête : type + pastille Filtré + nom */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
            <span
              style={{
                fontSize: 9,
                color: accent,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                fontWeight: 700,
                lineHeight: 1.2,
              }}
            >
              {typeLabel}
            </span>
            {isFiltered && (
              <span
                style={{
                  fontSize: 8,
                  color: '#ffffff',
                  backgroundColor: accent,
                  borderRadius: 999,
                  padding: '1px 6px',
                  letterSpacing: '0.04em',
                  textTransform: 'uppercase',
                  fontWeight: 700,
                  lineHeight: 1.4,
                  whiteSpace: 'nowrap',
                }}
              >
                Filtré
              </span>
            )}
          </div>
          <span
            style={{
              fontSize: 16,
              fontWeight: 700,
              color: '#1f2937',
              lineHeight: 1.2,
              overflow: 'hidden',
              whiteSpace: 'nowrap',
              textOverflow: 'ellipsis',
              maxWidth: 268,
            }}
          >
            {nomZone}
          </span>
        </div>

        {/* Séparateur */}
        <div style={{ height: 1, backgroundColor: 'rgba(31,41,55,0.10)' }} />

        {/* Stats */}
        <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <Leaf size={13} color={icon} strokeWidth={2} />
            <span style={{ fontSize: 12, color: '#374151', fontWeight: 600 }}>
              {formatNumber(nbEspeces)} espèce{nbEspeces !== 1 ? 's' : ''}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <Eye size={13} color={icon} strokeWidth={2} />
            <span style={{ fontSize: 12, color: '#374151', fontWeight: 600 }}>
              {formatNumber(totalObs)} obs.
            </span>
          </div>
        </div>

        {/* Ligne résumé filtres (uniquement si filtré) */}
        {isFiltered && (
          <span
            style={{
              fontSize: 9,
              color: '#4b5563',
              lineHeight: 1.2,
              overflow: 'hidden',
              whiteSpace: 'nowrap',
              textOverflow: 'ellipsis',
              maxWidth: 268,
              fontStyle: 'italic',
            }}
          >
            {truncatedFilterSummary}
          </span>
        )}

        {/* Pied de page — titre observatoire admin */}
        <span
          style={{
            fontSize: 8,
            color: '#6b7280',
            letterSpacing: '0.03em',
            overflow: 'hidden',
            whiteSpace: 'nowrap',
            textOverflow: 'ellipsis',
            maxWidth: 268,
          }}
        >
          {siteLabel}
        </span>
      </div>
    </div>
  )
}

// ─── Snippet HTML auto-contenu ────────────────────────────────────────────────

const LEAF_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/></svg>`
const EYE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></svg>`

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * Génère le snippet HTML auto-contenu du badge (inline styles + SVG).
 * Utilisé pour le code d'intégration sur un site tiers.
 */
export function generateBadgeSnippet({
  nomZone,
  typeLabel,
  nbEspeces,
  totalObs,
  bgStart,
  bgEnd,
  accent,
  icon,
  href,
  siteLabel,
  filterSummary,
}: {
  nomZone: string
  typeLabel: string
  nbEspeces: number
  totalObs: number
  bgStart: string
  bgEnd: string
  accent: string
  icon: string
  href: string
  siteLabel: string
  filterSummary?: string
}): string {
  const fmt = (n: number) => n.toLocaleString('fr-FR')
  const esp = `${fmt(nbEspeces)} espèce${nbEspeces !== 1 ? 's' : ''}`
  const obs = `${fmt(totalObs)} obs.`

  // hex → hex + '72' pour ~45% opacité en CSS hex8
  const blob1 = bgStart.startsWith('#') ? bgStart + '70' : bgStart
  const blob2 = bgEnd.startsWith('#') ? bgEnd + '70' : bgEnd
  const bg = `radial-gradient(circle at 0% 0%,${blob1} 0%,transparent 62%),radial-gradient(circle at 100% 100%,${blob2} 0%,transparent 68%)`

  const isFiltered = Boolean(filterSummary)
  const filterTrunc = filterSummary ? truncate(filterSummary, FILTER_SUMMARY_MAX_CHARS) : ''
  const filteredPill = isFiltered
    ? `<span style="font-size:8px;color:#fff;background:${accent};border-radius:999px;padding:1px 6px;letter-spacing:.04em;text-transform:uppercase;font-weight:700;line-height:1.4;white-space:nowrap;">Filtré</span>`
    : ''
  const filterLine = isFiltered
    ? `<div style="font-size:9px;color:#4b5563;line-height:1.2;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;max-width:268px;font-style:italic;">${escapeHtml(filterTrunc)}</div>`
    : ''

  return `<a href="${href}" target="_blank" rel="noopener" style="display:inline-block;text-decoration:none;">
  <div style="width:300px;height:120px;background-color:#f3f4f6;background-image:${bg};border-radius:12px;padding:8px;display:flex;box-sizing:border-box;font-family:system-ui,-apple-system,sans-serif;">
    <div style="flex:1;background-color:rgba(255,255,255,0.82);border-radius:8px;padding:10px 14px;display:flex;flex-direction:column;justify-content:space-between;">
      <div>
        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
          <div style="font-size:9px;color:${accent};letter-spacing:.06em;text-transform:uppercase;font-weight:700;line-height:1.2;">${escapeHtml(typeLabel)}</div>
          ${filteredPill}
        </div>
        <div style="font-size:16px;font-weight:700;color:#1f2937;line-height:1.2;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;max-width:268px;">${escapeHtml(nomZone)}</div>
      </div>
      <div style="height:1px;background:rgba(31,41,55,.1);"></div>
      <div style="display:flex;gap:14px;align-items:center;color:${icon};">
        <div style="display:flex;align-items:center;gap:5px;">${LEAF_SVG}<span style="font-size:12px;color:#374151;font-weight:600;">${esp}</span></div>
        <div style="display:flex;align-items:center;gap:5px;">${EYE_SVG}<span style="font-size:12px;color:#374151;font-weight:600;">${obs}</span></div>
      </div>
      ${filterLine}
      <div style="font-size:8px;color:#6b7280;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;max-width:268px;">${escapeHtml(siteLabel)}</div>
    </div>
  </div>
</a>`
}
