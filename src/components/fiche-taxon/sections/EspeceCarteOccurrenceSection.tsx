// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Section « Carte d'occurrence » de la fiche ESPÈCE — extraite de `FicheCrossFilterBinding`
 * (story 18-1) pour être rendue à DEUX endroits SANS duplication de markup :
 *   1. la famille analytique cross-filtrée (visu `fiche.map`, rendu nominal) ;
 *   2. le fallback `<DonneesLimitees>` sous le seuil (crochet `lowVolumeReadable`, story 18-1) —
 *      pour une espèce rare, les quelques points de la carte sont l'info la plus précieuse.
 *
 * Markup (section `data-section-key="carte"` + `aria-label="Section Carte d'occurrence"` +
 * titre) STRICTEMENT identique à l'ancien inline — verrouillé par les E2E carte/données limitées.
 * La carte réagit aux filtres mois+année via `useFicheMaillesData` dans `<EspeceMap>` ; sous le
 * seuil (non filtré) elle reçoit `filters` vides → comportement stateless (AC-CARTE.10).
 *
 * `'use client'`.
 */

import type { ReactNode } from 'react'
import { MapPin } from 'lucide-react'
import EspeceMapClientLoader from './EspeceMapClientLoader'
import MontageAuDefilement from './MontageAuDefilement'
import PlaceholderCarte from './PlaceholderCarte'
import { DashboardErrorBoundary } from '@/components/ErrorBoundary'
import type { FicheFilterState } from '@/lib/fiches/types'
import { StatCalqueHote, ZoneCalque } from '@/components/visu/StatCalqueHote'
import { TitreBloc } from '@/contexts/NiveauTitreContext'

export interface EspeceCarteOccurrenceSectionProps {
  cdRef: number
  nomVern: string | null
  lbNom: string
  nbObs: number
  nbCommunes: number
  urlMap?: 'points' | 'mailles'
  /** Filtres actifs issus du store fiche (story 17-6). Vides ⇒ carte stateless. */
  filters: FicheFilterState
  /**
   * Chip « filtres actifs » optionnel rendu à DROITE du titre (story 18-15). Injecté UNIQUEMENT
   * au site cross-filtré (`FicheCrossFilterBinding`, dans le `<FicheStoreProvider>`) ; ABSENT au
   * site fallback `<DonneesLimitees>` (hors contexte store → un chip y throwerait). Pur prop : la
   * section reste agnostique du store, le wrapper décide d'exposer ou non le badge.
   */
  headerBadge?: ReactNode
}

export default function EspeceCarteOccurrenceSection({
  cdRef,
  nomVern,
  lbNom,
  nbObs,
  nbCommunes,
  urlMap,
  filters,
  headerBadge,
}: EspeceCarteOccurrenceSectionProps) {
  return (
    // Story backlog-smartphone-8 (AC7) : HÔTE du calque de son entonnoir ; la zone est la carte,
    // jamais le titre (`ZoneCalque`).
    // Story backlog-smartphone-13 (F1, D4) : `data-cadre-stat`, la variante « stat sans cadre » de
    // la story 12, la même : sous 640 px le titre est à 8 px du bord, et la carte, qui porte
    // `data-bord-ecran` (`propsBoiteCarte()`), va jusqu'au bord de l'écran.
    <StatCalqueHote
      as="section"
      zoneSeparee
      data-section-key="carte"
      data-tour="fiche.carte"
      className="modern-card p-6"
      data-cadre-stat
      aria-label="Section Carte d'occurrence"
    >
      <div className="flex items-center justify-between gap-2 mb-4">
        <TitreBloc className="text-lg font-semibold flex items-center gap-2" style={{ color: 'var(--color-primary-ink-site)' }}>
          <MapPin size={20} color="var(--color-accent-ink-site)" aria-hidden="true" />
          <span className="text-gradient">Carte d&apos;occurrence</span>
        </TitreBloc>
        {headerBadge}
      </div>
      <ZoneCalque>
      <MontageAuDefilement placeholder={<PlaceholderCarte />}>
        <DashboardErrorBoundary statKey="ficheEspece.map">
          <EspeceMapClientLoader
            cdRef={cdRef}
            nomVern={nomVern}
            lbNom={lbNom}
            nbObs={nbObs}
            nbCommunes={nbCommunes}
            urlMap={urlMap}
            filters={filters}
          />
        </DashboardErrorBoundary>
      </MontageAuDefilement>
      </ZoneCalque>
    </StatCalqueHote>
  )
}
