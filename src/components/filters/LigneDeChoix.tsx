// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * LA LIGNE D'UN FILTRE dans une feuille plein écran : « Famille : Toutes › » (story
 * backlog-smartphone-4, D3, D5, D10). La toucher ouvre l'écran de choix (`EcranDeChoix`), écran
 * suivant de la même feuille.
 *
 * ## La règle, pour le prochain développeur
 *
 * Dans une feuille plein écran, un filtre est une ligne qui ouvre un écran de choix ; jamais une
 * liste qui flotte ou qui se déroule sous un clavier. C'est LA FEUILLE qui le décide (elle pose
 * `FeuilleEcranSuivant`, et `useEcranSuivant()` n'est pas `null`), pas le composant : ⛔ aucun
 * `useGabarit` ici ni chez les appelants.
 *
 * ## Le clavier s'ouvre dans le geste, ou pas du tout (D5)
 *
 * iOS n'ouvre le clavier que pour un `focus()` exécuté DANS le gestionnaire d'un geste. Le
 * gestionnaire monte donc l'écran de façon synchrone (`flushSync`), puis focalise le champ avant
 * de rendre la main. ⛔ Ni `setTimeout`, ni `useEffect`, ni `await`, ni `requestAnimationFrame`
 * entre le toucher et le `focus()` : c'est la forme naturelle du code React, et elle n'ouvre pas
 * le clavier sur iPhone (contre-exemple : `SpeciesAutocomplete.tsx`, story 5).
 *
 * La ligne se focalise elle-même au toucher : Safari iOS ne focalise pas un bouton touché, et
 * l'écran suivant rend le focus, au retour, à l'élément actif à son ouverture (D6).
 *
 * ⛔ Couche sans store (`storeAgnostic.test.ts`) : la source arrive par props, et la requête tapée
 * est un état de l'appelant.
 */

import React, { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { ChevronRight } from 'lucide-react'
import EcranDeChoix from './EcranDeChoix'
import type { SourceChoix } from '@/lib/filters/ecranDeChoix'
import type { AncreVisite } from '@/lib/visites/types'

export interface LigneDeChoixProps {
  /** Nom du filtre (« Famille ») : préfixe de la ligne et titre de l'écran. */
  titre: string
  /**
   * Titre de l'écran quand la ligne vit sous une légende qui la qualifie déjà (« Catégories »
   * sous « Liste rouge » ⇒ écran « Catégories de la Liste rouge nationale ») : l'écran, lui, est
   * seul à l'écran et doit se nommer entièrement. Défaut : `titre`.
   */
  titreEcran?: string
  /** Valeur résumée (`resumeLigne(...).valeur`, D10) : « Toutes », « Canidés + 1 ». */
  valeur: string
  source: SourceChoix
  /** Un champ de recherche dans l'écran (D4, `avecRecherche`). */
  recherche: boolean
  /** Invite et nom accessible du champ de recherche. */
  invite?: string
  /** Pied des écrans multiples (D7) : voir `EcranDeChoixProps.compteEspeces`. */
  compteEspeces?: string | null
  /** Contenu au-dessus de la liste ; reçoit l'action « revenir au menu ». */
  avant?: (revenir: () => void) => React.ReactNode
  /**
   * Appelé dans le geste, AVANT le montage de l'écran (même `flushSync`) : une source qui ne
   * charge qu'écran ouvert (choroplèthe, champ unifié, backlog-smartphone-5) s'active ici.
   */
  onOuvrir?: () => void
  /** Appelé à chaque sortie de l'écran (Retour, Escape, choix simple). */
  onFermer?: () => void
  /** Voir `EcranDeChoixProps.messageVide`. */
  messageVide?: React.ReactNode
  testId?: string
  /** Ancre de visite guidée relayée par `CustomSelect` (story `backlog-visites-3-ancres`). */
  dataTour?: AncreVisite
}

export default function LigneDeChoix({
  titre,
  titreEcran,
  valeur,
  source,
  recherche,
  invite,
  compteEspeces,
  avant,
  onOuvrir,
  onFermer,
  messageVide,
  testId,
  dataTour,
}: LigneDeChoixProps) {
  const [ouvert, setOuvert] = useState(false)
  const champRef = useRef<HTMLInputElement>(null)

  const ouvrir = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.focus({ preventScroll: true })
    flushSync(() => {
      onOuvrir?.()
      setOuvert(true)
    })
    // ⛔ Rien d'asynchrone avant cette ligne (D5).
    if (recherche) champRef.current?.focus({ preventScroll: true })
  }

  const revenir = () => {
    setOuvert(false)
    source.setRequete('')
    onFermer?.()
  }

  return (
    <>
      <button
        type="button"
        onClick={ouvrir}
        data-testid={testId}
        data-tour={dataTour}
        className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-field-border/50 bg-white/70 px-3 text-left text-sm transition-colors hover:bg-amber-50/70 focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <span className="min-w-0 flex-1 truncate">
          {titre} : <span className="font-semibold">{valeur}</span>
        </span>
        <ChevronRight size={18} aria-hidden="true" className="shrink-0 opacity-60" />
      </button>
      {ouvert && (
        <EcranDeChoix
          titre={titreEcran ?? titre}
          source={source}
          recherche={recherche}
          champRef={champRef}
          invite={invite}
          onRetour={revenir}
          compteEspeces={compteEspeces}
          avant={avant?.(revenir)}
          messageVide={messageVide}
        />
      )}
    </>
  )
}
