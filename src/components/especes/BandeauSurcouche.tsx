// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Story `backlog-filtres-especes-7-surcouche-observations` : **l'état de la surcouche, dit en
 * clair** au-dessus de la liste de l'accueil Espèce.
 *
 *  - calcul en cours (AC7) : l'écran garde l'état précédent, atténué ; ce bandeau dit pourquoi ;
 *  - échec (AC8) : le filtre d'années, de mois ou de lieux est NON APPLIQUÉ, et les chiffres
 *    montrés couvrent toutes les périodes et tous les lieux. Jamais un silence qui laisserait
 *    lire le catalogue comme filtré ;
 *  - plusieurs lieux (AC2, Q3 option A) : la mention des sommes de zones.
 *
 * Rien sans filtre d'observation : rendu identique à avant la story.
 */
import { MENTION_SOMME_LIEUX } from '@/lib/especes/surcoucheObservations'
import type { MotifEchecSurcouche, UseCatalogueObservationsState } from '@/hooks/useSurcoucheObservations'

const RAISON_ECHEC: Record<MotifEchecSurcouche, string> = {
  indisponible: 'les données de cette instance ne le permettent pas encore',
  delai: 'le calcul a pris trop de temps',
  reseau: 'le serveur n’a pas répondu',
}

type Props = Pick<UseCatalogueObservationsState, 'surcouche' | 'sommeLieux' | 'comptesFiltres'>

export default function BandeauSurcouche({ surcouche, sommeLieux, comptesFiltres }: Props) {
  if (surcouche.statut === 'erreur') {
    return (
      <p role="alert" data-surcouche="erreur" className="mb-2 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1.5 text-xs text-amber-900">
        Le filtre de période ou de lieu n’a pas pu être appliqué ({RAISON_ECHEC[surcouche.motif]}). Les chiffres
        affichés couvrent toutes les périodes et tous les lieux.
      </p>
    )
  }
  return (
    <>
      {/* Région vivante TOUJOURS rendue sous filtre : une région qui apparaît avec son texte n'est
          pas annoncée par tous les lecteurs d'écran. */}
      {surcouche.statut !== 'inactif' && (
        <p role="status" data-surcouche="statut" className={`text-xs text-gray-600 ${surcouche.statut === 'chargement' ? 'mb-1' : ''}`}>
          {surcouche.statut === 'chargement' ? 'Calcul des comptes pour la période et les lieux choisis…' : ''}
        </p>
      )}
      {comptesFiltres && sommeLieux && (
        <p data-surcouche="somme-lieux" className="mb-2 text-xs text-gray-600">
          {MENTION_SOMME_LIEUX}
        </p>
      )}
    </>
  )
}
