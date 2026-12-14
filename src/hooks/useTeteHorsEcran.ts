// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import { useEffect, useState } from 'react'

/**
 * `true` quand le cadre de tête `[data-tete-fiche]` (la tête unique des trois pages de détail,
 * `FicheTete`) est entièrement sorti de l'écran (D7 de `backlog-mobile-4`).
 *
 * Deux lecteurs : le bouton Sommaire flottant (`SectionTOC`), qui ne paraît qu'une fois la tête
 * sortie, et la barre du menu de la page (`MenuPage`, story backlog-bandeau-3, AC4), qui n'y
 * rappelle le type et le nom qu'à ce moment-là. Extrait de `SectionTOC` sans changement.
 *
 * Un seul `IntersectionObserver`, `threshold: 0`, et seulement si le cadre existe. Sans cadre ou
 * sans `IntersectionObserver` : `true` d'emblée (repli visible). `revision` relance la recherche
 * du cadre quand la composition de la page change.
 *
 * ⛔ Jamais `display: contents` sur le porteur de `[data-tete-fiche]` : sans boîte, il ne croise
 * jamais l'écran (voir la docstring de `FicheTete`).
 */
export function useTeteHorsEcran(revision?: unknown): boolean {
  const [horsEcran, setHorsEcran] = useState(false)
  useEffect(() => {
    const tete = document.querySelector('[data-tete-fiche]')
    if (!tete || typeof IntersectionObserver === 'undefined') {
      setHorsEcran(true)
      return
    }
    const observateur = new IntersectionObserver(
      (entrees) => {
        const derniere = entrees[entrees.length - 1]
        if (derniere) setHorsEcran(!derniere.isIntersecting)
      },
      { threshold: 0 },
    )
    observateur.observe(tete)
    return () => observateur.disconnect()
  }, [revision])
  return horsEcran
}
