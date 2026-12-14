// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * La carte plein écran d'une visite, story `backlog-visites-2-cartes` (D2-1 à D2-6, D2-8).
 *
 * Une seule carte, deux variantes : `chapitre` ouvre une visite (qui est le personnage, ce qu'on va savoir
 * faire, combien de temps), `recompense` la ferme (quoi faire ensuite). Rendue par NOTRE composant,
 * jamais par driver.js, qui ne sait ni piéger le focus ni porter des liens (D2-2) : l'orchestrateur
 * masque la bulle avant de la monter.
 *
 * Accessibilité : une carte plein écran EST une modale (`docs/accessibility.md` §3) : `role="dialog"`,
 * `aria-modal`, nommée par son titre, `<FocusLock returnFocus>`, Échap vaut « Quitter », focus initial
 * sur le bouton principal (un seul `data-autofocus`).
 *
 * ⚠️ Mise en page : voile en grille centrée, jamais une colonne plein écran (ce serait une feuille,
 * qui exige `EnteteFeuille`, garde `enteteFeuilleCablage.test.ts`). Sur `petit`, la carte prend la
 * largeur, pas la hauteur.
 *
 * ⛔ Aucun `data-tour` ici : la carte n'est jamais une cible de visite.
 */
import { useEffect, useId } from 'react'
import { createPortal } from 'react-dom'
import FocusLock from 'react-focus-lock'
import { boutonsDeCarte, boutonsRendus, indexBoutonPrincipal } from '@/lib/visites/cartes'
import type { ActionCarte, EtapeCarte } from '@/lib/visites/types'

export type { ActionCarte }

export interface PropsCarteVisite {
  carte: EtapeCarte
  /** `prefers-reduced-motion` : la carte apparaît sans fondu (D1-14). */
  mouvementReduit: boolean
  /** Un bouton d'action, Échap (`quitter`), ou un lien du même onglet (`continuer`). */
  onAction: (action: ActionCarte) => void
  /** Le visiteur a une vue de départ : la carte de fin propose d'y revenir (story 4, D4-2). */
  vueDeDepart?: boolean
  /** L'instance déclare la liaison `recommencer` : la carte de fin propose de remettre le poste à zéro (D4-5). */
  recommencer?: boolean
}

const BOUTON =
  'inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-4 text-sm font-medium ' +
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]'
const PRINCIPAL = `${BOUTON} bg-[var(--color-primary)] text-[var(--color-on-primary)] hover:opacity-90`
const SECONDAIRE = `${BOUTON} text-[var(--color-primary-ink-site)] hover:bg-gray-100`

/**
 * Rendre le focus seulement à un élément encore là, jamais à une garde du piège (story
 * `backlog-visites-4-etat-visiteur`, mesuré en E2E). Après « J'ai vu », le bouton focalisé
 * disparaît avec la bulle ; au double montage de StrictMode, le piège désactivé rendait le focus au
 * point de restauration de ce bouton, une garde, qui le renvoyait au DERNIER bouton de la carte :
 * « Explorer librement l’observatoire » n'était plus le défaut. jsdom ne le reproduit pas, l'E2E
 * `e2e/visites/etat-visiteur.spec.ts` si.
 */
const rendreFocus = (el: Element) => el.isConnected && !el.hasAttribute('data-focus-guard')

export default function CarteVisite({
  carte,
  mouvementReduit,
  onAction,
  vueDeDepart = false,
  recommencer = false,
}: PropsCarteVisite) {
  const idTitre = useId()
  const idCorps = useId()
  const boutons = boutonsRendus(boutonsDeCarte(carte, { vueDeDepart, recommencer }))
  const principal = indexBoutonPrincipal(boutons)

  // Échap vaut « Quitter ». Un Échap déjà pris par un autre calque, ou une saisie IME, n'est pas pour nous.
  useEffect(() => {
    const surTouche = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.isComposing) return
      e.preventDefault()
      onAction('quitter')
    }
    document.addEventListener('keydown', surTouche)
    return () => document.removeEventListener('keydown', surTouche)
  }, [onAction])

  return createPortal(
    <FocusLock returnFocus={rendreFocus}>
      <div className="fixed inset-0 z-10001 grid place-items-center overflow-y-auto bg-black/50 p-4">
        <div
          role="dialog"
          aria-modal="true"
          /* La carte de la visite n'est jamais une modale de la page qui cacherait une cible (cible.ts). */
          data-visite-carte=""
          aria-labelledby={idTitre}
          aria-describedby={idCorps}
          data-variante={carte.variante}
          className={
            'w-full max-w-md rounded-2xl border-t-4 bg-white p-6 text-gray-800 shadow-2xl ' +
            (carte.variante === 'chapitre' ? 'border-[var(--color-primary)]' : 'border-[var(--color-accent)]') +
            (mouvementReduit ? '' : ' fade-in-scale')
          }
        >
          {carte.surtitre && (
            <p className="text-xs font-semibold tracking-wide text-[var(--color-primary-ink-site)] uppercase">
              {carte.surtitre}
            </p>
          )}
          <h2 id={idTitre} className="mt-1 text-xl font-bold text-gray-900">
            {carte.titre}
          </h2>
          <p id={idCorps} className="mt-3 text-base leading-relaxed">
            {carte.corps}
          </p>
          {carte.duree && <p className="mt-3 text-sm text-gray-600">{carte.duree}</p>}
          {carte.avertissement && <p className="mt-1 text-xs text-gray-500">{carte.avertissement}</p>}
          {carte.pourVotreStructure && (
            // D2-5 : un autre registre, adressé au visiteur réel : filet, plus petit, encre d'accent.
            <p className="mt-4 border-t border-[var(--color-accent)] pt-3 text-sm text-[var(--color-accent-ink-site)]">
              {carte.pourVotreStructure}
            </p>
          )}
          <div className="mt-6 flex flex-wrap items-center justify-end gap-2">
            {boutons.map((b, i) => {
              const classe = i === principal ? PRINCIPAL : SECONDAIRE
              const autofocus = i === principal ? true : undefined
              if ('action' in b) {
                return (
                  <button
                    key={`${i}-${b.libelle}`}
                    type="button"
                    data-autofocus={autofocus}
                    onClick={() => onAction(b.action)}
                    className={classe}
                  >
                    {b.libelle}
                  </button>
                )
              }
              if (b.nouvelOnglet) {
                return (
                  <a
                    key={`${i}-${b.libelle}`}
                    href={b.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-autofocus={autofocus}
                    className={classe}
                  >
                    {b.libelle}
                  </a>
                )
              }
              // Le visiteur quitte la page par ce lien : la visite avance (et se termine si c'est la fin).
              return (
                // preview-lien-exempt: lien sortant vers une autre instance, aucun preview à porter
                <a
                  key={`${i}-${b.libelle}`}
                  href={b.href}
                  rel="noopener"
                  data-autofocus={autofocus}
                  onClick={() => onAction('continuer')}
                  className={classe}
                >
                  {b.libelle}
                </a>
              )
            })}
          </div>
        </div>
      </div>
    </FocusLock>,
    document.body,
  )
}
