// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Étiquette « 840 obs. signalées dans une maille 5 km » d'une ligne de la liste des espèces
 * (stories `backlog-sensibilite-7`, AC2, puis `backlog-diffusion-etiquette-compte`). Un bouton bascule
 * (patron « toggletip ») : le texte de l'étiquette EST son nom accessible (lu par un lecteur
 * d'écran, jamais un `title` seul).
 *
 * Ouverture selon le GESTE, lu au `pointerdown` (R-1, `src/lib/responsive/geste.ts`), jamais la
 * largeur :
 *   - souris : au survol de l'étiquette ou de sa bulle, fermée à la sortie ; le clic n'épingle rien ;
 *   - doigt : au toucher, refermée par un second toucher ou quand le focus part ;
 *   - clavier : Entrée ou Espace basculent, Échap ou la perte de focus ferment.
 * Échap ferme aussi une bulle ouverte au survol, sans le focus (WCAG 1.4.13, contenu au survol
 * qu'on peut faire disparaître) ; la bulle elle-même se survole sans se fermer (même racine).
 *
 * La bulle est peinte avec la couleur d'accentuation du tenant et son texte (réglage admin « Texte
 * sur la couleur d'accentuation », `--color-on-accent`) : aucune couleur en dur.
 *
 * ⚠️ La ligne du tableau filtre au clic : chaque geste sur l'étiquette s'arrête ici
 * (`stopPropagation`), sans quoi ouvrir l'infobulle sélectionnerait l'espèce.
 */
import { useEffect, useId, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react'
import type { EtiquetteDiffusionLigne } from '@/lib/sensibilite/dilution'
import { infobulleEtiquetteDiffusion, libelleEtiquetteDiffusion } from '@/lib/sensibilite/textesDiffusion'
import { gesteDe, useDernierGeste } from '@/lib/responsive/geste'

export function EtiquetteDiffusion({ etiquette, inverse = false }: { etiquette: EtiquetteDiffusionLigne; inverse?: boolean }) {
  const [survol, setSurvol] = useState(false)
  const [epinglee, setEpinglee] = useState(false)
  const geste = useDernierGeste()
  const id = useId()
  const ouverte = survol || epinglee

  const fermer = () => {
    setSurvol(false)
    setEpinglee(false)
  }

  // Échap sans le focus : une bulle ouverte au survol doit pouvoir disparaître sans bouger la souris.
  useEffect(() => {
    if (!ouverte) return
    const surTouche = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setSurvol(false)
      setEpinglee(false)
    }
    document.addEventListener('keydown', surTouche)
    return () => document.removeEventListener('keydown', surTouche)
  }, [ouverte])

  const basculer = (e: MouseEvent) => {
    e.stopPropagation()
    // Souris : le survol a déjà ouvert la bulle, le clic ne l'épingle pas. Doigt ou clavier
    // (`null` : aucun pointeur avant le clic) : bascule.
    if (geste.consommer() === 'souris') return
    setEpinglee((o) => !o)
  }
  const clavier = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      fermer()
    } else if (e.key === 'Enter' || e.key === ' ') {
      // Le bouton natif déclenche déjà `onClick` ; la ligne, elle, ne doit pas recevoir la touche.
      e.stopPropagation()
    }
  }
  const entrer = (e: PointerEvent) => {
    if (gesteDe(e.pointerType) === 'souris') setSurvol(true)
  }
  const sortir = (e: PointerEvent) => {
    if (gesteDe(e.pointerType) === 'souris') setSurvol(false)
  }

  return (
    <span
      className="relative inline-block mt-1"
      data-testid="etiquette-diffusion"
      onPointerEnter={entrer}
      onPointerLeave={sortir}
    >
      <button
        type="button"
        onPointerDown={geste.onPointerDown}
        onClick={basculer}
        onKeyDown={clavier}
        onBlur={() => setEpinglee(false)}
        aria-expanded={ouverte}
        aria-describedby={ouverte ? id : undefined}
        className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium not-italic whitespace-nowrap border cursor-help ${
          inverse
            ? 'border-(--color-on-accent)/60 text-(--color-on-accent)'
            : 'border-gray-400 text-gray-700 bg-white/60'
        }`}
      >
        {libelleEtiquetteDiffusion(etiquette.nbSignalees, etiquette.grains)}
      </button>
      {ouverte && (
        // `pt-1` plutôt qu'une marge : la souris passe de l'étiquette à la bulle sans quitter la racine.
        <span id={id} role="tooltip" className="absolute left-0 top-full z-20 pt-1 w-64 max-w-[80vw]">
          <span
            data-bulle
            className="block rounded-lg bg-(--color-accent) px-3 py-2 text-xs font-normal not-italic text-(--color-on-accent) shadow-lg ring-1 ring-black/10 whitespace-normal"
          >
            {infobulleEtiquetteDiffusion(etiquette.grains, etiquette)}
          </span>
        </span>
      )}
    </span>
  )
}
