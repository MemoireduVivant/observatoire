// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useRouter } from 'next/navigation'
// Story BAS-1bis — porte des NAVIGATIONS IMPÉRATIVES (le décor du prospect doit survivre
// au clic). Hors instance de démonstration, `usePreviewHref()` est l'identité.
import { usePreviewHref } from '@/components/PreviewProvider'
import { Share2 } from 'lucide-react'
import FilterBar from '@/components/FilterBar'
import StatsToggle from '@/components/StatsToggle'
import type { DispositifSections } from '@/lib/layoutMonde'
import type { SegmentLayout } from '@/lib/charts/composerAffichage'
import { SHARING_COMPARISON_ENABLED as SHARING_ENABLED } from '@/lib/featureFlags'

interface Props {
  type: string
  codeBase: string
  hasVisibleFilters: boolean
  /** Le dispositif de sections du monde `territoire` (story `backlog-sommaire-11a`), pour les trois chipsets. */
  dispositif: DispositifSections
  /** La sortie unique de la page (`segmentsDeLaSurface`, story `backlog-sommaire-12`, AC15) : une valeur, trois chipsets. */
  segments: readonly SegmentLayout<string>[]
  onOpenShareModal: () => void
}

/**
 * Header desktop + mobile pour la page comparaison territoires.
 * Extrait de TerritoireComparisonClient.tsx (R3-bis Phase E).
 */
export default function ComparisonHeader({ type, codeBase, hasVisibleFilters, dispositif, segments, onOpenShareModal }: Props) {
  const router = useRouter()
  const avecPreviewHref = usePreviewHref()
  const handleBack = () => router.push(avecPreviewHref(`/territoire/${type}/${codeBase}`))

  const navCard = (mode: 'desktop' | 'mobile') => (
    <div className={`modern-card shadow-xl flex${mode === 'desktop' ? ' shrink-0' : ''}`}>
      <button
        onClick={handleBack}
        className={
          mode === 'desktop'
            ? 'flex-1 p-3 text-center min-w-[80px] lg:min-w-[120px] hover:bg-white/10 transition-colors rounded-lg flex flex-col items-center justify-center'
            : 'flex-1 text-center p-4 hover:bg-white/10 transition-colors rounded-lg flex items-center justify-center gap-3'
        }
      >
        <div className={mode === 'desktop' ? 'text-2xl lg:text-3xl font-bold text-gradient mb-1' : 'text-2xl font-bold text-gradient'}>←</div>
        <div className={mode === 'desktop' ? 'nav-button-label' : 'nav-button-label text-lg'}>Retour</div>
      </button>
      {SHARING_ENABLED && (
        <button
          onClick={onOpenShareModal}
          className="flex-1 p-3 text-center hover:bg-white/10 transition-colors rounded-lg flex flex-col items-center justify-center"
        >
          <Share2 className="w-5 h-5 text-gradient mx-auto mb-1" />
          <div className="nav-button-label">Partager</div>
        </button>
      )}
    </div>
  )

  return (
    <div className="mb-6 fade-in-up">
      {/* Desktop */}
      {hasVisibleFilters ? (
        <>
          <div className="hidden lg:flex lg:items-stretch gap-4 mb-6">
            {navCard('desktop')}
            <FilterBar noBottomMargin={true} className="flex-1" />
          </div>
          <div className="hidden lg:block mb-6"><StatsToggle dispositif={dispositif} segments={segments} noBottomMargin={true} /></div>
        </>
      ) : (
        <div className="hidden lg:flex lg:items-stretch gap-4 mb-6">
          {navCard('desktop')}
          <StatsToggle dispositif={dispositif} segments={segments} noBottomMargin={true} />
        </div>
      )}

      {/* Mobile */}
      <div className="lg:hidden space-y-4 mb-6">
        {navCard('mobile')}
        {hasVisibleFilters && <FilterBar noBottomMargin={true} />}
        <StatsToggle dispositif={dispositif} segments={segments} noBottomMargin={true} />
      </div>
    </div>
  )
}
