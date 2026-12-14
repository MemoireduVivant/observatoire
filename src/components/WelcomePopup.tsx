// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useCallback, useEffect, useRef, useState } from 'react'
import FocusLock from 'react-focus-lock'
import { X } from 'lucide-react'
import type { EditorialPopupContent } from '@/lib/editorialPopups'

/**
 * Pop'up d'accueil éditoriale — composant PARTAGÉ (story 12-5, T3).
 *
 * Extrait du JSX inline de `HomePageClient.tsx` (pattern a11y déjà conforme :
 * `role="dialog"` + `aria-modal` + `aria-labelledby/aria-label` + `<FocusLock>` +
 * Escape) pour être réutilisé sur la home `/especes` SANS dupliquer le JSX (A-10).
 *
 * Le contenu à afficher est résolu par `popupForSurface(editorial, surface)` côté
 * appelant (territoire / espèce). Le composant gère seul son affichage initial
 * (mémorisation par contenu via `sessionStorage`), la fermeture et le contrat
 * modale. `onVisibilityChange` permet à l'hôte (home territoire) de bloquer le
 * `fitBounds` de la carte pendant l'affichage.
 *
 * Préfixe `sessionStorage` PAR SURFACE : la home territoire conserve EXACTEMENT
 * `welcome_popup_shown_` (rétrocompat INV-E — une pop'up déjà fermée reste fermée)
 * ; la home espèces utilise un préfixe distinct (les deux pop'ups sont mémorisées
 * indépendamment ; aucun des deux préfixes n'est préfixe de l'autre → pas de purge
 * croisée).
 */

const WELCOME_POPUP_TITLE_ID = 'welcome-popup-title'

/** Préfixe sessionStorage de la pop'up territoire — INCHANGÉ (rétrocompat). */
export const TERRITOIRE_POPUP_STORAGE_PREFIX = 'welcome_popup_shown_'
/** Préfixe sessionStorage de la pop'up espèces (namespace distinct). */
export const ESPECE_POPUP_STORAGE_PREFIX = 'welcome_popup_espece_shown_'

/** Hash stable du contenu (32-bit) — clé sessionStorage par contenu de pop'up. */
function hashContent(str: string): string {
  let h = 0
  for (let i = 0; i < str.length; i++) {
    h = (Math.imul(31, h) + str.charCodeAt(i)) | 0
  }
  return (h >>> 0).toString(36)
}

interface WelcomePopupProps {
  /** Contenu résolu (titre/texte/image) ou `null` si aucune pop'up pour la surface. */
  popup: EditorialPopupContent | null
  /** Préfixe sessionStorage — défaut = territoire (rétrocompat). */
  storagePrefix?: string
  /** Notifie l'hôte des transitions d'affichage (ex. blocage fitBounds carte). */
  onVisibilityChange?: (visible: boolean) => void
}

export default function WelcomePopup({
  popup,
  storagePrefix = TERRITOIRE_POPUP_STORAGE_PREFIX,
  onVisibilityChange,
}: WelcomePopupProps) {
  const [show, setShow] = useState(false)

  const content = popup?.content ?? ''
  const image = popup?.image
  const title = popup?.title

  // Callback dans une ref : appelée sans figer les effets (deps stables).
  const onVisRef = useRef(onVisibilityChange)
  useEffect(() => {
    onVisRef.current = onVisibilityChange
  }, [onVisibilityChange])

  // Affichage initial : seulement si du contenu et pas déjà fermé cette session.
  useEffect(() => {
    if (!content && !image) return
    const key = storagePrefix + hashContent(content + (image ?? ''))
    try {
      if (!sessionStorage.getItem(key)) {
        setShow(true)
        onVisRef.current?.(true)
      }
    } catch {
      // sessionStorage indisponible (quota / navigation privée) : afficher par défaut.
      setShow(true)
      onVisRef.current?.(true)
    }
  }, [content, image, storagePrefix])

  const handleClose = useCallback(() => {
    const key = storagePrefix + hashContent(content + (image ?? ''))
    try {
      // Purge les anciennes clés du MÊME préfixe (évite le remplissage illimité de
      // sessionStorage quand l'admin édite fréquemment le contenu).
      for (let i = sessionStorage.length - 1; i >= 0; i--) {
        const k = sessionStorage.key(i)
        if (k && k.startsWith(storagePrefix) && k !== key) {
          sessionStorage.removeItem(k)
        }
      }
      sessionStorage.setItem(key, '1')
    } catch {
      // quota exceeded / storage indisponible — la pop'up se réaffichera au prochain load.
    }
    setShow(false)
    onVisRef.current?.(false)
  }, [content, image, storagePrefix])

  // Escape ferme la pop'up (contrat WCAG 2.1.2 — modale sortable au clavier).
  useEffect(() => {
    if (!show) return
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handleClose()
    }
    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [show, handleClose])

  if (!show) return null

  // `tabIndex={-1}` + `data-autofocus` ancrent le focus initial sur le DIALOGUE. Sans l'ancre,
  // react-focus-lock retombe sur le premier tabbable — ici « Fermer » est le SEUL tabbable, il
  // le recevait donc à chaque ouverture et s'affichait cerclé de l'anneau de l'agent
  // utilisateur, comme s'il était déjà sélectionné. Le raisonnement complet (où poser l'ancre,
  // et pourquoi elle se déplace au lieu de s'ajouter) vit dans docs/accessibility.md §3.
  return (
    <FocusLock returnFocus>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={title?.trim() ? WELCOME_POPUP_TITLE_ID : undefined}
        aria-label={title?.trim() ? undefined : "Message d'accueil"}
        tabIndex={-1}
        data-autofocus
        // `focus:outline-none` est borné à CE conteneur, non interactif et `fixed inset-0` :
        // sans lui, l'anneau UA cernerait tout le viewport. Sur un bouton il casserait 2.4.7.
        // Le voile défile ; la carte se centre par ses marges automatiques, qui tombent à zéro
        // quand elle dépasse l'écran. Un centrage par le voile en rognerait le haut (l'image).
        className="fixed inset-0 z-50 flex overflow-y-auto overscroll-contain p-4 bg-white/20 backdrop-blur-md focus:outline-none"
      >
        <div className="sidebar-overlay-solid m-auto overflow-hidden rounded-2xl max-w-lg w-full shadow-2xl">
          {image && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={image} alt="" className="w-full aspect-video object-cover" />
          )}
          <div className="p-6 space-y-4">
            {title?.trim() && (
              <h2 id={WELCOME_POPUP_TITLE_ID} className="text-xl font-bold text-gradient">
                {title}
              </h2>
            )}
            {/* content est rendu comme texte React — pas de dangerouslySetInnerHTML */}
            {content && (
              <p className="text-sm text-gray-700 whitespace-pre-wrap leading-relaxed">{content}</p>
            )}
            <div className="flex justify-end">
              <button
                onClick={handleClose}
                // `focus-visible:` (et non `focus:`) : l'anneau ne paraît qu'au focus CLAVIER
                // (WCAG 2.4.7), thématisé sur l'accent plutôt que laissé à l'agent utilisateur.
                className="flex items-center gap-2 px-4 py-2 rounded-lg transition-opacity hover:opacity-80 text-(--color-on-accent) text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
                style={{ background: 'var(--color-accent)' }}
              >
                <X className="w-4 h-4" />
                Fermer
              </button>
            </div>
          </div>
        </div>
      </div>
    </FocusLock>
  )
}
