// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Fallback "Données limitées" — remplace les graphiques pour les espèces avec
 * moins de 5 observations (UX §6.3).
 *
 * Story 8-6 AC8. Rendu à la place de KPI + phéno + top territoires (et de la
 * carte Story 8-7) quand `useFicheEspeceData.donneesLimitees === true`.
 *
 * Un graphique sur 2 observations donne un faux signal saisonnier — préférer
 * la liste tabulaire explicite pour un naturaliste consultant une espèce rare.
 */

import React from 'react'
import { AlertCircle } from 'lucide-react'
import { formatMonthLong } from '@/utils/formatters'
import type { EspeceObservationItem } from '@/types/fiche-espece'
import { nomAffichableValeur } from '@/lib/nomsFr/nomAffichableTaxon'

export interface DonneesLimiteesProps {
  nomScientifique: string
  /**
   * Grain `espece` : le nom français de l'espèce (`nomFrancaisEspece`), quand elle en a un. La
   * phrase s'ouvre alors sur « Citron (*Gonepteryx rhamni*) » ; sans lui, le binôme seul, en italique.
   */
  nomFrancais?: string | null
  nbObs: number
  observations: EspeceObservationItem[]
  /**
   * Grain de la fiche (Story 9-9, AC3). `'taxon'` adapte le texte au grain
   * descendance (« Aucune espèce de la famille … n'a été observée… ») et masque
   * la liste d'observations (aucune route d'obs côté taxon supra).
   */
  grain?: 'espece' | 'taxon'
  /** Libellé du rang (« famille », « classe »…) pour le texte grain taxon. */
  libelleRang?: string
  /**
   * La carte d'occurrence est-elle rendue À CÔTÉ de ce fallback ? (story 18-1).
   * Quand `true`, l'énumération des stats masquées NE liste PLUS « distribution
   * spatiale » — sinon le texte contredirait la carte affichée juste au-dessus.
   * Défaut `false` (grain taxon + appels historiques inchangés : la carte reste masquée).
   */
  carteAffichee?: boolean
}

function formatDate(obs: EspeceObservationItem): string {
  if (obs.date) {
    const [an, mois, jour] = obs.date.split('-')
    if (an && mois && jour) {
      const m = parseInt(mois, 10)
      if (Number.isInteger(m) && m >= 1 && m <= 12) {
        return `${parseInt(jour, 10)} ${formatMonthLong(m).toLowerCase()} ${an}`
      }
    }
    return obs.date
  }
  if (obs.an !== null) {
    const m = obs.mois && obs.mois >= 1 && obs.mois <= 12
      ? ` ${formatMonthLong(obs.mois).toLowerCase()}`
      : ''
    const j = obs.jour ? `${obs.jour}` : ''
    return [j, m, obs.an].filter(Boolean).join(' ').trim()
  }
  return 'Date inconnue'
}

export default function DonneesLimitees({
  nomScientifique,
  nomFrancais,
  nbObs,
  observations,
  grain = 'espece',
  libelleRang,
  carteAffichee = false,
}: DonneesLimiteesProps) {
  const isTaxon = grain === 'taxon'
  // Liste d'observations masquée au grain taxon (aucune route d'obs supra) — UX §7.3.
  const showObservations = !isTaxon
  // Accord article + contraction : "du règne", "de l'ordre", "de la famille"…
  function prefixeDeRang(libelle: string): string {
    const l = libelle.toLowerCase()
    if (/^[aeiouéèêëàâïîùûœ]/i.test(l)) return `de l'${l} `
    if (l === 'règne') return `du ${l} `
    return `de la ${l} `
  }
  const prefixeRang = libelleRang ? prefixeDeRang(libelleRang) : null
  // Série `backlog-noms-fr` (D-N1, D-N10) : au grain taxon, le `lb_nom` se lit par son nom français,
  // en romain (« de la classe des Oiseaux ») ; sans nom français, le latin, en romain aussi (rang
  // supra) : « de la famille Succineidae ». Le grain espèce garde son binôme en italique.
  const nomTaxon = isTaxon ? nomAffichableValeur(nomScientifique) : null
  const complementTaxon = nomTaxon
    ? nomTaxon.secondaire !== null
      ? `${prefixeRang ?? ''}des ${nomTaxon.principal}`
      : `${prefixeRang ?? (/^[aeiouyéèêëàâïîùûœ]/i.test(nomTaxon.principal) ? "d'" : 'de ')}${nomTaxon.principal}`
    : ''
  // Grain espèce (backlog-noms-fr-4) : le nom français d'abord, le binôme en second, en italique.
  const nomFr = isTaxon ? null : nomFrancais?.trim() || null
  const sujetEspece = nomFr ? <>{nomFr} (<em>{nomScientifique}</em>)</> : <em>{nomScientifique}</em>

  return (
    <section
      data-section-key="donnees-limitees"
      className="modern-card p-6"
      aria-label="Section Données limitées"
    >
      <h2 className="text-lg font-semibold flex items-center gap-2 mb-3">
        <AlertCircle size={20} color="var(--color-accent-ink-site)" aria-hidden="true" />
        <span className="text-gradient">Données limitées</span>
      </h2>

      <p className="text-sm text-gray-700 mb-4">
        {isTaxon ? (
          nbObs === 0 ? (
            <>
              Aucune espèce {complementTaxon} n&apos;a été observée
              dans cette base de données.
            </>
          ) : (
            <>
              Les espèces {complementTaxon} ne totalisent que {nbObs}{' '}
              observation{nbObs > 1 ? 's' : ''} dans cette base de données.
            </>
          )
        ) : nbObs === 0 ? (
          <>
            {sujetEspece} n&apos;a aucune observation enregistrée dans cette base de données.
          </>
        ) : (
          <>
            {sujetEspece} ne dispose que de {nbObs} observation{nbObs > 1 ? 's' : ''}{' '}
            dans cette base de données.
          </>
        )}{' '}
        Les statistiques détaillées ({carteAffichee
          ? 'phénologie, classement par territoire'
          : 'phénologie, distribution spatiale, classement par territoire'}) ne sont pas
        affichées car peu significatives sur un si petit échantillon.
      </p>

      {showObservations && (
        <>
          <h3 className="text-sm font-semibold text-gray-900 mb-2">
            Détails des observations disponibles
          </h3>

          {observations.length === 0 ? (
            <p className="text-sm text-gray-500 italic">
              Aucune observation à afficher.
            </p>
          ) : (
            <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 text-left text-xs uppercase tracking-wide text-gray-500">
                <th scope="col" className="py-2 pr-4 font-semibold">Date</th>
                <th scope="col" className="py-2 pr-4 font-semibold">Observateur</th>
              </tr>
            </thead>
            <tbody>
              {observations.slice(0, 5).map((obs) => (
                <tr key={obs.rang} className="border-b border-gray-100 last:border-0">
                  <td className="py-2 pr-4 text-gray-900">{formatDate(obs)}</td>
                  <td className="py-2 pr-4 text-gray-600">{obs.observateur}</td>
                </tr>
              ))}
            </tbody>
          </table>
            </div>
          )}
        </>
      )}
    </section>
  )
}
