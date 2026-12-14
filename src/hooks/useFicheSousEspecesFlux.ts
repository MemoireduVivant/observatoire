// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Flux `cd_ref × an × mois` d'une espèce ET de ses sous-espèces (story
 * `backlog-fiche-espece-perimetre-sous-especes`, D4/D6) : ce que lit le bloc « Observations ».
 *
 *  - `reference` : flux SANS lieu, territoire entier. Porte tous les taxons du groupe et leurs noms ;
 *    source des pastilles sans lieu et, en mode groupe, de la matière distincte de la fiche (D7).
 *    Chargé UNE fois par fiche, et seulement si l'espèce a des sous-espèces (`disponible`) : une
 *    fiche sans sous-espèce n'émet aucune requête de plus (AC3).
 *  - `mesure` : le même flux restreint au(x) LIEU(X) posé(s) (somme de zone unique, exacte ; sous
 *    plusieurs lieux, somme des zones, story `backlog-filtres-especes-8`). `null` sans lieu.
 *
 * ⚠️ Trois états par flux, qui ne se confondent pas : `undefined` = en cours (ou pas encore demandé),
 * `null` = indisponible (VM absente, échec : le bloc se tait plutôt que d'afficher « 0 obs. »
 * partout), tableau = mesure (`[]` compris : une zone sans observation du groupe).
 */
import { useEffect, useState } from 'react'
import { loadEspeceObsDistinctes } from '@/utils/csvLoader'
import type { ObservationFiltrableRow } from '@/lib/fiches/observationsFiltrablesQuery'
import type { LieuSelection } from '@/lib/fiches/geoFilterParams'

type Flux = ObservationFiltrableRow[] | null | undefined

function useFlux(cdRef: number | null, actif: boolean, lieu: LieuSelection | null): Flux {
  const [etat, setEtat] = useState<{ cle: string; flux: ObservationFiltrableRow[] | null } | null>(null)
  const cle = actif && cdRef !== null ? `${cdRef}|${lieu ? `${lieu.type}:${lieu.codes.join(',')}` : ''}` : null

  useEffect(() => {
    if (cle === null || cdRef === null) return
    const controller = new AbortController()
    loadEspeceObsDistinctes(cdRef, lieu, controller.signal)
      .then((flux) => {
        if (!controller.signal.aborted) setEtat({ cle, flux })
      })
      .catch((err) => {
        if (controller.signal.aborted || (err as { name?: string } | null)?.name === 'AbortError') return
        // Bloc facultatif : un échec le fait taire, il ne casse pas la fiche.
        console.error('Erreur chargement flux des sous-espèces:', err)
        setEtat({ cle, flux: null })
      })
    return () => controller.abort()
    // `lieu` est porté par `cle` (sa représentation stable) : un nouvel objet de même valeur ne relance rien.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cle, cdRef])

  if (cle === null) return null
  return etat?.cle === cle ? etat.flux : undefined
}

export interface FluxSousEspeces {
  /** Flux sans lieu, territoire entier (`undefined` = en cours, `null` = indisponible). */
  reference: Flux
  /** Flux sous le lieu posé ; `null` sans lieu (la référence fait foi). */
  mesure: Flux
}

/** Flux de référence seul (monté une fois par fiche, au-dessus de l'explorable). */
export function useFluxSousEspecesReference(cdRef: number | null, disponible: boolean): Flux {
  return useFlux(cdRef, disponible, null)
}

/** Flux mesuré sous le lieu posé (monté par le bloc). `null` sans lieu. */
export function useFluxSousEspecesLieu(
  cdRef: number | null,
  disponible: boolean,
  lieu: LieuSelection | null,
): Flux {
  const flux = useFlux(cdRef, disponible && lieu !== null, lieu)
  return lieu === null ? null : flux
}
