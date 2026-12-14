// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { Inbox, RotateCcw } from 'lucide-react'
import { useIsComparisonMode } from '../contexts/ComparisonScaleContext'
import { useAppStore } from '../store/useAppStore'
import { useSignalerEtatVide } from '../contexts/EtatVideChartContext'

interface NoDataAnimationProps {
  message: string
  size?: 'small' | 'medium' | 'large'
  /**
   * Story backlog-comparaison-colonne-vide-message (B2) — la CAUSE du vide.
   *
   * `'territoire'` = le message décrit une absence dont la portée est le territoire. Le
   * suffixe est alors résolu ICI, jamais écrit en dur par l'appelant : « pour ce
   * territoire » quand le vide est bien territorial, « pour ce filtre » quand c'est le
   * filtre courant qui a vidé la colonne.
   *
   * ⚠️ Mesuré en navigateur (Amiens × Saint-Quentin-en-Tourmont, filtre « Spatule
   * blanche ») : 13 cartes d'une colonne vidée par le filtre annonçaient « … pour ce
   * territoire » pendant que le territoire portait 45 592 observations. Le vide était
   * lisible, mais il désignait le mauvais coupable — et le lecteur en conclut « il n'y a
   * rien ici », pas « mon filtre est trop étroit ». Échec parfaitement silencieux : aucune
   * erreur, aucun test rouge, une phrase fausse.
   *
   * Absent = message rendu tel quel (les sites qui ne revendiquent aucune portée).
   */
  portee?: 'territoire'
  /**
   * Story backlog-cleanup-a11y-residuel AC5 — affiche un bouton « Réinitialiser
   * les filtres » sous le message quand le caller sait que l'absence de données
   * peut venir d'un filtrage trop restrictif. Le bouton ne s'affiche qu'à la
   * double condition `showResetFiltersCTA=true` ET au moins un filtre actif
   * dans le store (régression-safety pour les sites où l'absence de donnée
   * vient de la BD plutôt que du filtre).
   */
  showResetFiltersCTA?: boolean
}

export default function NoDataAnimation({
  message,
  size = 'medium',
  showResetFiltersCTA = false,
  portee,
}: NoDataAnimationProps) {
  // Story 28-2.4 (D4) — ce composant EST un état vide : il le signale au
  // `MobileScrollContainer` qui l'enveloppe, pour que celui-ci retire son `min-width`
  // (sinon le message ci-dessous se centre sur 700 px dans une boîte de 310, donc hors
  // écran). Inerte partout ailleurs : hors Provider, le hook ne fait rien.
  useSignalerEtatVide()

  const activeFilters = useAppStore((s) => s.filters.activeFilters)
  const clearFilters = useAppStore((s) => s.clearFilters)

  // B2 — ⚠️ Le prédicat est le MODE COMPARAISON, jamais `activeFilters.length > 0` seul.
  // Les composants de présentation qui rendent cet état vide sont PARTAGÉS avec les fiches
  // taxon (cf. `src/lib/fiches/ficheChartAdapters.ts`), et les fiches ont leur PROPRE store
  // de filtres. Ici on lit le store TERRITOIRE : sur une fiche, un test portant sur les
  // seuls `activeFilters` ferait dire « pour ce filtre » et offrirait un bouton de reset
  // câblés sur des filtres qui ne sont pas ceux de la page — un bouton qui ne répare rien.
  // Une fiche n'est jamais montée dans un `ComparisonScaleProvider` ; la comparaison, si.
  const enComparaison = useIsComparisonMode()
  const videCauseParLeFiltre = enComparaison && activeFilters.length > 0

  const sizeClasses = {
    small: 'w-16 h-16',
    medium: 'w-24 h-24',
    large: 'w-32 h-32'
  }

  // Le suffixe de portée est résolu ici et NULLE PART AILLEURS : c'est ce qui garantit
  // qu'aucun appelant ne puisse réécrire « pour ce territoire » en dur et rejouer le
  // mensonge. Sans `portee`, le message passe intact (non-régression des autres sites).
  const messageAffiche = portee === 'territoire'
    ? `${message} ${videCauseParLeFiltre ? 'pour ce filtre' : 'pour ce territoire'}`
    : message

  const showCTA = (showResetFiltersCTA || videCauseParLeFiltre) && activeFilters.length > 0

  return (
    // `data-etat-vide` : repère stable de l'état vide, lu par les tests de bout en bout.
    <div className="h-full flex items-center justify-center text-gray-500" data-etat-vide="">
      <div className="text-center">
        <div className={`${sizeClasses[size]} mx-auto mb-2`}>
          {/* Icône fixe : aucun mouvement, donc rien à régler sur « Réduire les animations ». */}
          <Inbox className="w-full h-full text-gray-300" strokeWidth={1.25} aria-hidden="true" />
        </div>
        <p style={{ color: '#9b9b9b' }}>{messageAffiche}</p>
        {showCTA && (
          <button
            type="button"
            onClick={() => clearFilters()}
            className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium text-(--color-on-accent) transition-opacity hover:opacity-90"
            style={{ backgroundColor: 'var(--color-accent)' }}
          >
            <RotateCcw size={12} aria-hidden="true" />
            Réinitialiser les filtres
          </button>
        )}
      </div>
    </div>
  )
}
