// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * La LIGNE d'un champ à suggestions de l'accueil Espèce, dans une feuille plein écran (story
 * backlog-smartphone-4, T4). Elle remplace `ChampRangSuggestions` quand le contenant est une
 * feuille (`useEcranSuivant()` non `null`) : rangs, réglementaire au-delà de 12 valeurs, lieux.
 *
 * Même source, même moteur, même écriture que le champ : les options dérivées par l'appelant,
 * filtrées par `filtrerSuggestionsRang` (latin et français, sans accents, plafond
 * `MAX_SUGGESTIONS_RANG` et « … et N autres »), et `onToggle` inchangé. Seule la requête tapée est
 * à elle, en état local : ⛔ jamais dans le store.
 */
import React, { useMemo, useState } from 'react'
import LigneDeChoix from '@/components/filters/LigneDeChoix'
import { resumeLigne, type SourceChoix } from '@/lib/filters/ecranDeChoix'
import { filtrerSuggestionsRang } from '@/lib/especes/suggestionsRang'
import { aliasTrouve } from '@/lib/nomsFr/nomAffichableTaxon'
import type { OptionMenu } from '@/lib/especes/catalogueDerivation'

// noms-fr-exempt: les options arrivent nommées par `optionsMenusPartage` (`optionsValeursFiltre`,
// latin en `detail`, série `backlog-noms-fr`) ; cette ligne les dispose, elle ne nomme rien.

export interface LigneSuggestionsEspecesProps {
  /** Nom du filtre (« Famille ») : ligne et titre de l'écran. */
  titre: string
  /** Invite et nom du champ de recherche (« Toutes les familles », nom du champ d'avant). */
  invite: string
  /** Résumé sans valeur (D10, « Toutes »). */
  vide: string
  options: readonly OptionMenu[]
  selection: readonly string[]
  /** Libellé d'une valeur posée absente des options (arbre, adresse). */
  libelleHorsOptions: (valeur: string) => string
  onToggle: (valeur: string) => void
  /** `false` : pas de compte d'espèces par option (lieux, comme le champ d'avant). */
  avecComptes?: boolean
  chargement?: boolean
  compteEspeces?: string | null
  avant?: (revenir: () => void) => React.ReactNode
}

export default function LigneSuggestionsEspeces({
  titre,
  invite,
  vide,
  options,
  selection,
  libelleHorsOptions,
  onToggle,
  avecComptes = true,
  chargement = false,
  compteEspeces,
  avant,
}: LigneSuggestionsEspecesProps) {
  const [requete, setRequete] = useState('')
  const { visibles, total } = useMemo(() => filtrerSuggestionsRang(options, requete), [options, requete])

  const source: SourceChoix = {
    requete,
    setRequete,
    // Série `backlog-noms-fr` (D-N11) : le latin en seconde ligne, en romain (rang supra, D-N10).
    options: visibles.map((o) => {
      // L'alias que la saisie a trouvé s'ajoute à la seconde ligne (« aussi : Lépidoptères »).
      const aussi = aliasTrouve(o.alias, requete, [o.label, o.value])
      const detail = [o.detail, aussi && `aussi : ${aussi}`].filter(Boolean).join(' · ')
      return {
        value: o.value,
        label: o.label,
        ...(detail ? { detail, detailRomain: true } : {}),
        ...(avecComptes ? { compte: o.nbEspeces } : {}),
      }
    }),
    chargement,
    valeurs: selection,
    onChoisir: onToggle,
    multiple: true,
    reste: total - visibles.length,
  }
  const libelleDe = (v: string) => options.find((o) => o.value === v)?.label ?? libelleHorsOptions(v)

  return (
    <LigneDeChoix
      titre={titre}
      valeur={resumeLigne(titre, selection, libelleDe, vide).valeur}
      source={source}
      recherche
      invite={invite}
      compteEspeces={compteEspeces}
      avant={avant}
    />
  )
}
