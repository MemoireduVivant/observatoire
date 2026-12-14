// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useLayoutEffect, useRef, useState } from 'react'
import { insecabiliser, tronquerAuMot } from '@/lib/titreAuMot'

// TitreEtroit — le `<h1>` de l'en-tête étroit des accueils (story
// `backlog-mobile-1-accueils-deux-cadres`, D5, AC6).
//
// Deux lignes au plus, et jamais d'ellipse au milieu d'un mot : la coupure est faite par
// `tronquerAuMot` (pure, `src/lib/titreAuMot.ts`), avec une mesure injectée ici. Le titre
// ENTIER reste dans le `<h1>` pour les technologies d'assistance (`sr-only`) ; le texte coupé
// est `aria-hidden`. D1 d'`AxeBanner` tenu : le `<h1>` porte toujours le titre du tenant.
//
// ⛔ La mesure porte sur une BOÎTE (`ResizeObserver` sur le bloc titre), jamais sur l'écran :
// aucun `matchMedia`, aucun hook de seuil (garde G10 de `gabaritsCablage.test.ts`). Elle se fait
// dans un nœud jumeau invisible, à la même largeur et à la même typographie : le texte affiché
// n'est jamais réécrit hors de React.
//
// ⚠️ `line-clamp-2` reste sur le texte affiché, en FILET : il ne joue qu'avant l'hydratation
// (rendu serveur du titre entier) et pour un mot unique plus large que la boîte, cas où aucune
// coupure entre deux mots n'existe. Après mesure, le texte affiché tient déjà en deux lignes.

/** Classes typographiques PARTAGÉES par le texte affiché et son jumeau de mesure. */
const TYPO = 'block text-base sm:text-lg font-bold leading-[1.2] break-words'

export default function TitreEtroit({ title }: { title: string }) {
  const boiteRef = useRef<HTMLSpanElement>(null)
  const mesureRef = useRef<HTMLSpanElement>(null)
  const [affiche, setAffiche] = useState(() => insecabiliser(title))

  useLayoutEffect(() => {
    const boite = boiteRef.current
    const mesure = mesureRef.current
    if (!boite || !mesure) return
    const calculer = () => {
      // Hauteur d'UNE ligne, mesurée dans la typographie courante (elle change à 640) ;
      // le demi-pixel absorbe les arrondis sous-pixel du navigateur.
      mesure.textContent = 'M'
      const uneLigne = mesure.getBoundingClientRect().height
      if (uneLigne === 0) {
        // Pas de mise en page (jsdom, branche masquée) : rien à mesurer, titre entier.
        setAffiche(insecabiliser(title))
        return
      }
      const plafond = uneLigne * 2 + 0.5
      const tient = (texte: string) => {
        mesure.textContent = texte
        return mesure.getBoundingClientRect().height <= plafond
      }
      setAffiche(tronquerAuMot(title, tient))
    }
    calculer()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(calculer)
    ro.observe(boite)
    return () => ro.disconnect()
  }, [title])

  return (
    <h1 className="min-w-0 flex-1 text-center">
      <span className="sr-only">{title}</span>
      <span ref={boiteRef} aria-hidden="true" className="relative block">
        <span className={`${TYPO} text-gradient line-clamp-2`}>{affiche}</span>
        <span
          ref={mesureRef}
          className={`${TYPO} invisible absolute inset-x-0 top-0 pointer-events-none`}
        />
      </span>
    </h1>
  )
}
