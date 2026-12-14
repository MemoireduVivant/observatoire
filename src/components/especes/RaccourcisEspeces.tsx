// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Story `backlog-filtres-especes-12-raccourcis-admin` : **la rangée de raccourcis de l'accueil
 * Espèce**, en tête des champs du panneau Filtres depuis `backlog-filtres-especes-13` (elle était
 * au-dessus de la liste, qu'elle encombrait). Une pastille par raccourci que l'admin active et dont la
 * définition trouve des espèces (AC1, AC4) ; aucune : la rangée n'existe pas.
 *
 * Un clic POSE le filtre, un second le retire (AC2) :
 *  - « En ce moment » pose le mois courant dans le filtre de mois (`selectedObservationEspeces`),
 *    pilule de mois comprise, et la surcouche part ;
 *  - les autres posent leur filtre nommé (`selectedRaccourcisEspeces`), dont la pilule du panneau
 *    Filtres énonce la définition.
 * Les filtres posés à la main ne sont jamais touchés : chaque geste ne bascule que sa propre valeur.
 *
 * ⛔ État : le store, jamais un `useState`. L'adresse le reflète (story 1), la fiche hérite du mois
 * et jamais du raccourci (AC5).
 */
import { useMemo } from 'react'
import { useAppStore } from '@/store/useAppStore'
import type { EspeceCatalogue } from '@/types/espece-catalogue'
import type { ArbreFilterKey } from '@/lib/filterConfig'
import { basculerMois } from '@/lib/especes/filtresObservationAccueil'
import {
  LIBELLE_RACCOURCI,
  basculerRaccourciFiltre,
  maintenantDepuis,
  raccourciActif,
  raccourcisActives,
  raccourcisProposes,
  seuilsRaccourcis,
  titrePastilleRaccourci,
} from '@/lib/especes/raccourcisAccueil'
import { PARAMETRES_RACCOURCIS_DEFAUT, type ParametresRaccourcis } from '@/lib/especes/raccourcisParametres'

interface RaccourcisEspecesProps {
  /** Le catalogue ENTIER (après le périmètre de règnes) : la présence d'un raccourci n'en dépend que de lui. */
  catalogue: readonly EspeceCatalogue[]
  arbreFilterKeys?: readonly ArbreFilterKey[]
  parametres?: ParametresRaccourcis
}

export default function RaccourcisEspeces({
  catalogue,
  arbreFilterKeys,
  parametres = PARAMETRES_RACCOURCIS_DEFAUT,
}: RaccourcisEspecesProps) {
  const filtre = useAppStore((s) => s.filters.selectedRaccourcisEspeces)
  const obs = useAppStore((s) => s.filters.selectedObservationEspeces)
  const setFilter = useAppStore((s) => s.setFilter)

  // L'instant du montage : une session qui franchit minuit garde le mois de son arrivée, comme
  // l'adresse qu'elle a écrite.
  const maintenant = useMemo(() => maintenantDepuis(new Date()), [])
  const seuils = useMemo(() => seuilsRaccourcis(maintenant, parametres), [maintenant, parametres])
  const proposes = useMemo(
    () => raccourcisProposes(catalogue, raccourcisActives(arbreFilterKeys), seuils),
    [catalogue, arbreFilterKeys, seuils]
  )

  if (proposes.length === 0) return null

  return (
    <div role="group" aria-label="Raccourcis" data-testid="raccourcis-especes" className="flex flex-wrap gap-1.5">
      {proposes.map((r) => {
        const actif = raccourciActif(r, filtre, obs?.mois, maintenant)
        return (
          <button
            key={r}
            type="button"
            aria-pressed={actif}
            title={titrePastilleRaccourci(r, seuils, maintenant)}
            onClick={() =>
              r === 'en_ce_moment'
                ? setFilter('selectedObservationEspeces', basculerMois(obs, maintenant.mois))
                : setFilter('selectedRaccourcisEspeces', basculerRaccourciFiltre(filtre, r, seuils))
            }
            className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-(--color-primary) ${
              actif
                ? 'bg-(--color-accent) border-(--color-accent) text-(--color-on-accent)'
                : 'bg-white/70 border-field-border/60 text-gray-800 hover:bg-amber-50/70'
            }`}
          >
            {LIBELLE_RACCOURCI[r]}
          </button>
        )
      })}
    </div>
  )
}
