// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Bloc « Observations » de la fiche espèce (story `backlog-fiche-espece-perimetre-sous-especes`, D6).
 * Remplace `SousEspecesObservees` : plus de phrase, plus de communes.
 *
 *   Observations
 *   [ Espèce seule | Avec ses sous-espèces ]      ← le CHOIX, comme un filtre (D1/D2)
 *   (Bergeronnette printanière Motacilla flava · 13 442 obs.) (Bergeronnette flavéole … · 672 obs.) …
 *
 * ⛔ Le choix agit sur TOUTE la fiche (il vit dans le store de fiche, axe `perimetreEspece`) : chiffres
 * clés, courbes, phénologie, calendrier, carte, seuil « données limitées ». Ce bloc n'en est que le
 * contrôle et la légende.
 *
 * Rendu par l'explorable SEULEMENT sur une espèce qui a au moins une sous-espèce observée sur le
 * territoire entier (identité) : la présence ne dépend d'aucun filtre, le bloc ne clignote jamais.
 * Non masquable (hors registre, hors chipset).
 *
 * Les chiffres des pastilles suivent tous les filtres par la source de comptage de Comptage 3
 * (`pastillesPerimetreEspece`) : sans lieu, observations distinctes ; avec lieu, somme de la zone
 * unique (flux re-demandé au serveur pour ce lieu). En mode groupe, somme des pastilles = KPI (D7).
 */
import React from 'react'
import { Binoculars, GitBranch, Leaf } from 'lucide-react'
import { SegmentedChoix } from '@/components/share/ui/ScopeSegmented'
import { PastillesSousEspeces } from './PastillesSousEspeces'
import { useFicheFilters } from '@/hooks/useFicheFilters'
import { useFluxSousEspecesLieu } from '@/hooks/useFicheSousEspecesFlux'
import { pastillesPerimetreEspece } from '@/lib/fiches/selectors'
import {
  groupeSousEspecesActif,
  libellePerimetreEspece,
  LIBELLE_ESPECE_SEULE,
  type PerimetreEspece,
} from '@/lib/fiches/perimetreEspece'
import type { ObservationFiltrableRow } from '@/lib/fiches/observationsFiltrablesQuery'
import type { LieuSelection } from '@/lib/fiches/geoFilterParams'
import { TitreBloc } from '@/contexts/NiveauTitreContext'

export interface BlocObservationsPerimetreProps {
  cdRef: number
  /** Fiche courante (le `?from=` des liens vers les sous-espèces). */
  fromHref: string | null
  nbSousEspeces: number
  /** Flux sans lieu, territoire entier (`undefined` = en cours, `null` = indisponible). */
  fluxReference: ObservationFiltrableRow[] | null | undefined
  /** Lieu(x) posé(s), résolu(s) (`resolveStatsLieu`) ; `null` sans lieu. */
  lieu: LieuSelection | null
  /** Le groupe est demandé et pas encore arrivé (la fiche montre encore l'espèce seule). */
  rafraichissement: boolean
  /** Le dernier chargement du groupe a échoué (le choix est revenu à « Espèce seule »). */
  erreur: boolean
}

export function BlocObservationsPerimetre({
  cdRef,
  fromHref,
  nbSousEspeces,
  fluxReference,
  lieu,
  rafraichissement,
  erreur,
}: BlocObservationsPerimetreProps) {
  const { filters, applyFilterEvent } = useFicheFilters()
  const mesure = useFluxSousEspecesLieu(cdRef, true, lieu)
  const choix: PerimetreEspece = groupeSousEspecesActif(filters) ? 'avec_sous_especes' : 'seule'
  const currentYear = new Date().getFullYear()

  // Pastilles calculables ssi la référence est là, et, sous un lieu, la mesure de ce lieu aussi.
  const pastilles = React.useMemo(() => {
    if (!Array.isArray(fluxReference)) return null
    if (lieu && !Array.isArray(mesure)) return null
    return pastillesPerimetreEspece(String(cdRef), fluxReference, lieu ? (mesure as ObservationFiltrableRow[]) : null, filters, currentYear)
  }, [cdRef, fluxReference, lieu, mesure, filters, currentYear])

  return (
    <section
      className="modern-card p-4 sm:p-6"
      aria-label="Section Observations"
      data-bloc="observations-perimetre"
    >
      <TitreBloc className="text-lg font-semibold flex items-center gap-2 mb-3" style={{ color: 'var(--color-primary-ink-site)' }}>
        <Binoculars size={20} color="var(--color-accent-ink-site)" aria-hidden="true" />
        <span className="text-gradient">Observations</span>
      </TitreBloc>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <SegmentedChoix<PerimetreEspece>
          ariaLabel="Périmètre de la fiche"
          value={choix}
          onChange={(value) => applyFilterEvent({ axis: 'perimetreEspece', value, source: 'fiche.observations.perimetre' })}
          options={[
            { value: 'seule', label: LIBELLE_ESPECE_SEULE, icon: Leaf },
            { value: 'avec_sous_especes', label: libellePerimetreEspece(nbSousEspeces), icon: GitBranch },
          ]}
        />
        {/* Le chargement du groupe : la fiche montre encore l'espèce seule, et le dit. */}
        <span role="status" aria-live="polite" className="text-xs text-gray-500">
          {rafraichissement ? 'Mise à jour des chiffres…' : ''}
        </span>
      </div>
      {erreur && (
        <p role="alert" className="text-xs text-red-600 mb-2">
          Les observations des sous-espèces n’ont pas pu être chargées : la fiche reste sur l’espèce seule.
        </p>
      )}
      {pastilles ? (
        <PastillesSousEspeces
          pastilles={pastilles}
          fromHref={fromHref}
          attenuerSousEspeces={choix === 'seule'}
        />
      ) : fluxReference === null ? null : (
        <div className="flex flex-wrap gap-1.5 animate-pulse" aria-hidden="true">
          {Array.from({ length: Math.min(nbSousEspeces + 1, 4) }, (_, i) => (
            <span key={i} className="h-6 w-40 rounded-full bg-gray-200/60" />
          ))}
        </div>
      )}
    </section>
  )
}

export default BlocObservationsPerimetre
