// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * `StatInfoBox` — cadre info (Méthode + Intérêt, axes optionnels) d'une représentation, *world-agnostic*
 * (Epic 19, story 19-16). EXTRAIT des 2 call-sites territoire `ZoneDashboards` (box chart [l.351-384] +
 * box carte [l.181-202]) en composant PUR de présentation, réutilisé tel quel par la FICHE (slot overlay
 * de `FichePromotedChartCard`, 19-7/19-8) ⇒ « improve-once-benefit-both » : une seule source de style,
 * zéro composant `FicheStatInfo*` dupliqué.
 *
 * Présentation PURE (garde #1) : AUCUN accès store, AUCUN resolver. Le `world` est résolu EN AMONT par
 * le call-site (territoire = `'territoire'`, fiche = `'fiche'`, via le resolver world-aware 19-15) qui
 * fournit le `StatInfo` déjà fusionné (ou `null`). `info === null` ⇒ rien rendu (pas de box vide, AC7) :
 * le bouton « i » est lui-même masqué en amont (contrat resolver 19-15 : `null` ⇔ pas de texte).
 *
 * Overlay plein-cadre `absolute inset-0` : il RECOUVRE la zone graphe (d'où le toggle au clic, décision
 * D1) — le parent doit être `position: relative` (territoire `chartRef` / fiche slot `relative` 19-7).
 * Clic n'importe où sur la box ⇒ `onClose` (la croix ⓧ est décorative, le clic remonte au conteneur).
 */

import { X } from 'lucide-react'
import type { StatInfo } from '@/lib/statsRegistry'
import { CIBLE_TACTILE_ISOLEE } from '@/lib/responsive/touchTargets'

export interface StatInfoBoxProps {
  /** Texte d'info déjà résolu (méthode/intérêt/axes) — `null` ⇒ rien rendu (pas de box vide, AC7). */
  info: StatInfo | null
  /** Titre affiché en tête de la box (territoire `displayTitle`/`stat.title`, fiche `ficheVisuLabel`). */
  title: string
  /** Ferme la box (toggle au clic, D1). Câblé sur le clic du conteneur ET la croix décorative. */
  onClose: () => void
  /**
   * Libellé du bloc méthode. Défaut « Méthode de calcul » (box chart territoire, canonique AC2).
   * Le call-site CARTE territoire passe « Méthode » pour préserver son libellé historique
   * (refactor STRICTEMENT neutre, AC3) — seule divergence pré-existante entre les 2 call-sites.
   */
  methodLabel?: string
  /**
   * Story backlog-smartphone-8 : `boite` (défaut) : le panneau d'ordinateur, inchangé (P7-2).
   * `calque` : le seul contenu (axes, méthode, intérêt), sans titre, sans croix, sans
   * positionnement ni fermeture au clic (F2) : `StatOverlay` porte l'en-tête et la sortie.
   */
  variante?: 'boite' | 'calque'
}

export default function StatInfoBox({ info, title, onClose, methodLabel = 'Méthode de calcul', variante = 'boite' }: StatInfoBoxProps) {
  if (!info) return null
  const corps = <StatInfoCorps info={info} methodLabel={methodLabel} />
  if (variante === 'calque') return <div className="flex flex-col gap-4 p-4">{corps}</div>
  return (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events -- confort de souris : au clavier, la croix « Fermer » ferme la boîte
    <div
      className="absolute inset-0 z-10 backdrop-blur-xl rounded-lg p-6 flex flex-col gap-4 overflow-y-auto cursor-pointer fade-in-scale border border-white/30"
      style={{ background: 'rgba(255, 255, 255, 0.85)' }}
      onClick={onClose}
    >
      <div className="flex items-center justify-between">
        <h4 className="text-lg font-semibold" style={{ color: 'var(--color-primary-ink-site)' }}>{title}</h4>
        <button
          type="button"
          aria-label="Fermer"
          onClick={onClose}
          className={`p-1 rounded-full hover:bg-black/10 transition-colors text-gray-400 hover:text-gray-600 inline-flex items-center justify-center ${CIBLE_TACTILE_ISOLEE}`}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>
      {corps}
    </div>
  )
}

/** Le contenu, écrit une fois : rendu par la boîte d'ordinateur et par le calque (T3). */
function StatInfoCorps({ info, methodLabel }: { info: StatInfo; methodLabel: string }) {
  return (
    <>
      {info.axes && (
        <div className="space-y-1">
          <div className="flex items-start gap-2 text-sm text-gray-700">
            <span className="font-medium min-w-[70px]" style={{ color: 'var(--color-accent-ink-site)' }}>Abscisse</span>
            <span>{info.axes.x}</span>
          </div>
          <div className="flex items-start gap-2 text-sm text-gray-700">
            <span className="font-medium min-w-[70px]" style={{ color: 'var(--color-accent-ink-site)' }}>Ordonnée</span>
            <span>{info.axes.y}</span>
          </div>
        </div>
      )}
      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--color-accent-ink-site)' }}>{methodLabel}</p>
        <p className="text-sm leading-relaxed text-gray-600">{info.method}</p>
      </div>
      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--color-accent-ink-site)' }}>Intérêt</p>
        <p className="text-sm leading-relaxed text-gray-600">{info.insight}</p>
      </div>
    </>
  )
}
