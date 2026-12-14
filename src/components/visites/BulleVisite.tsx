// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * Le corps d'une bulle de visite, story `backlog-visites-1-moteur` (D1-12, D1-15, D1-16), au style
 * de l'infobulle des taxons depuis la story `backlog-visites-8-habillage` (D8-4) : le compteur
 * « Étape 4 sur 12 » est passé dans le surtitre, posé par l'adaptateur (`renduDriver.ts`).
 *
 * Monté par l'adaptateur de rendu dans la bulle (racine React à part, démontée à chaque changement
 * d'étape). « Passer » et « Quitter » sont TOUJOURS là : un visiteur ne reste jamais bloqué parce
 * qu'il ne trouve pas la cible.
 *
 * Accessibilité : la bulle est un calque NON modal (`docs/accessibility.md` §3 bis) : le conteneur
 * reçoit le focus à chaque étape, rien ne piège le focus hors de lui et de la cible.
 */
import { useEffect, useRef } from 'react'
import type { BulleVisite, RappelsRendu } from '@/lib/visites/rendu'
import { LIBELLE_RECOMMENCER } from '@/lib/visites/constantes'

/**
 * Les boutons du pied, au cran atténué de l'infobulle (story `backlog-visites-8-habillage`, D8-4,
 * D8-5) : 44 px de zone tactile, compacts seulement au large ET à la souris (une tablette de stand
 * en paysage garde ses 44 px). ⚠️ Sans marge horizontale : chaque bouton pose la sienne, deux
 * utilitaires `px-*` dans la même liste se départageraient par l'ordre de la feuille.
 */
const BOUTON =
  'min-h-11 min-w-11 lg:pointer-fine:min-h-8 lg:pointer-fine:min-w-0 rounded-md text-sm lg:text-xs font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]'
const BOUTON_DISCRET = `${BOUTON} px-2`
/** Le geste demandé par l'étape (« J'ai vu », bouton qui navigue) : le seul bouton plein. */
const BOUTON_PRINCIPAL = `${BOUTON} px-3 bg-[var(--color-primary)] text-[var(--color-on-primary)]`

/** Le libellé court du geste du stand ; son nom accessible reste la phrase entière (D4-5, D8-4). */
const LIBELLE_VISITEUR_SUIVANT = 'Visiteur suivant'

export function BulleVisiteContenu({
  bulle,
  rappels,
  prendreFocus = true,
}: {
  bulle: BulleVisite
  rappels: RappelsRendu
  /** Faux pour un réaffichage de la même étape : le focus du visiteur n'est pas repris. */
  prendreFocus?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const conteneur = ref.current?.closest<HTMLElement>('[role="dialog"]')
    if (!conteneur) return
    conteneur.tabIndex = -1
    if (prendreFocus) conteneur.focus({ preventScroll: true })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bulle.etapeId])

  // L'en-tête (fil d'Ariane et compteur, question) et la consigne sont posés par l'adaptateur,
  // avant ce corps : ici, le rappel, le contenu de l'étape, puis le pied, un seul conteneur.
  return (
    <div ref={ref} className="flex flex-col gap-2">
      {bulle.rappel && <p className="text-sm text-gray-600">{bulle.rappel}</p>}
      {bulle.contenu && <div className="text-sm">{bulle.contenu()}</div>}
      <div
        data-visite-pied=""
        className="mt-1 flex flex-wrap items-center gap-x-1 gap-y-1 border-t border-gray-900/10 pt-2 text-gray-600"
      >
        {rappels.recommencer && (
          // Un geste du stand, pas du visiteur (D4-5) : discret, en tête du pied.
          <button
            type="button"
            onClick={rappels.recommencer}
            aria-label={LIBELLE_RECOMMENCER}
            className={`${BOUTON_DISCRET} underline underline-offset-2 hover:text-gray-900`}
          >
            {LIBELLE_VISITEUR_SUIVANT}
          </button>
        )}
        <button type="button" onClick={rappels.quitter} className={`${BOUTON_DISCRET} hover:text-gray-900`}>
          Quitter
        </button>
        <span className="ml-auto flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={rappels.passer}
            data-relance={bulle.relance ? 'oui' : undefined}
            className={
              bulle.relance
                ? `${BOUTON} px-3 bg-[var(--color-accent)] text-[var(--color-on-accent)] ring-2 ring-[var(--color-accent)] ring-offset-2`
                : `${BOUTON_DISCRET} text-[var(--color-primary-ink-site)] hover:text-gray-900`
            }
          >
            Passer
          </button>
          {bulle.bouton && rappels.bouton && (
            // Le geste demandé par l'étape (D6-4) : bouton principal, comme « J'ai vu ».
            <button type="button" onClick={rappels.bouton} className={BOUTON_PRINCIPAL}>
              {bulle.bouton}
            </button>
          )}
          {bulle.boutonJaiVu && (
            <button type="button" onClick={rappels.jaiVu} className={BOUTON_PRINCIPAL}>
              J’ai vu
            </button>
          )}
        </span>
      </div>
    </div>
  )
}
