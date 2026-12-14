// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * LE BANDEAU DE L'ÉTIQUETTE TACTILE (story backlog-smartphone-10, T3, P3-4).
 *
 * Au doigt, le premier toucher d'un graphique ouvre cette étiquette : l'infobulle du graphique
 * (pastille de la couleur de l'élément comprise), le bouton « Filtrer sur … » / « Ajouter … au
 * filtre » qui rejoue le clic souris, ou, sur une valeur déjà filtrée, la mention « Déjà filtré »
 * et « Voir les filtres ».
 *
 * - **Monté une fois** dans `src/app/layout.tsx`, rendu par **portail dans `document.body`** :
 *   `.modern-card` (`backdrop-filter`) et la zone graphe territoire (`will-change: transform`)
 *   font containing block d'un `fixed` posé dans la carte (le défaut qui avait rétréci le
 *   panneau de 28-3.3 à 342 px).
 * - **Fixé en bas d'écran**, jamais de défilement automatique ; il **reste ouvert au défilement**.
 *   Seule exception (P3-4c) : si le toucher tombe dans la bande qu'il couvrirait, il se pose EN
 *   HAUT de l'écran. Choisi plutôt qu'un léger défilement : la page ne bouge jamais sous le doigt
 *   (AN4), et le bandeau reste lisible sans effet de bord sur le reste de l'écran.
 * - **Non modal** (`role="dialog"` sans `aria-modal`, même famille que le calque de stat) : pas de
 *   déplacement du focus au toucher ; une région `aria-live` annonce libellé et valeur.
 * - Sorties : re-toucher l'élément (P3-2, géré par le store), toucher ailleurs (seuil de 8 px : un
 *   défilement ne ferme rien), ×, Échap, changement de route.
 * - **Publie un fait neutre** (story backlog-visites-11-telephone-bandeau, D11-2) : sa position sur
 *   `<html>` tant qu'il est ouvert (`ATTR_ETIQUETTE_OUVERTE`), et un marqueur sur le bouton qui
 *   rejoue le geste (`ATTR_ACTION_ETIQUETTE`). ⛔ Il n'importe rien de ceux qui les lisent (la
 *   feuille d'une visite guidée s'y replie en languette).
 */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { usePathname } from 'next/navigation'
import { Check, X } from 'lucide-react'
import ChartTooltipContent from '@/components/ui/ChartTooltipContent'
import { useEtiquetteTactileStore } from '@/store/etiquetteTactileStore'
import {
  ATTR_ACTION_ETIQUETTE,
  ATTR_ETIQUETTE_OUVERTE,
  SELECTEUR_RACINE_ETIQUETTE,
  VAR_HAUTEUR_BANDEAU,
} from '@/lib/responsive/etiquetteTactile'
import { SEUIL_DEFILEMENT_PX } from '@/components/visu/fermetureCalque'
import { CIBLE_TACTILE_ISOLEE } from '@/lib/responsive/touchTargets'
import { EXPORT_EXCLUDE_ATTR } from '@/utils/exportCaptureFilter'
import { formatNumberFull } from '@/utils/formatters'

/** Marqueur du bandeau (toucher dans le bandeau : rien ne se ferme). */
export const ATTR_BANDEAU_ETIQUETTE = 'data-bandeau-etiquette'

/**
 * Variable CSS de la hauteur que le bandeau occupe en bas d'écran (0 quand il est fermé ou en
 * haut). Le Toaster s'y appuie pour rester AU-DESSUS du bandeau, jamais dessous (AN3). Déclarée
 * dans le module pur, que ses lecteurs importent sans ce composant.
 */
export { VAR_HAUTEUR_BANDEAU }

/**
 * Les deux ancrages, chacun avec sa zone sûre iOS (barre d'accueil en bas, encoche en haut).
 * Une ligne chacun : la garde `zonesSures.28-1-6.test.ts` les lit ligne par ligne.
 */
const POSITION_BAS = 'bottom-0 pb-[env(safe-area-inset-bottom)]'
const POSITION_HAUT = 'top-0 pt-[env(safe-area-inset-top)]'

/** Respiration entre le point touché et le bord du bandeau avant de le basculer en haut (P3-4c). */
const MARGE_TOUCHER_PX = 16

/** Rien à écouter : seul compte l'écart entre l'instantané serveur et l'instantané client. */
const abonnementNul = () => () => {}

export default function BandeauEtiquette() {
  const ouverte = useEtiquetteTactileStore((s) => s.ouverte)
  const fermer = useEtiquetteTactileStore((s) => s.fermer)
  const pathname = usePathname()
  const boite = useRef<HTMLDivElement | null>(null)
  const [enHaut, setEnHaut] = useState(false)
  // `false` au rendu serveur ET au rendu d'hydratation, `true` ensuite (voir le rendu, plus bas).
  const monte = useSyncExternalStore(abonnementNul, () => true, () => false)
  const estOuverte = ouverte !== null

  // Changement de route : l'élément touché n'existe plus.
  useEffect(() => {
    fermer()
  }, [pathname, fermer])

  // Échap, en CAPTURE sur `window` : passe avant l'écouteur du plein écran (posé sur `document`)
  // et le prive de la touche. Échap ferme d'abord le bandeau, et lui seul (AC6).
  useEffect(() => {
    if (!estOuverte) return
    const surTouche = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopImmediatePropagation()
      fermer()
    }
    window.addEventListener('keydown', surTouche, true)
    return () => window.removeEventListener('keydown', surTouche, true)
  }, [estOuverte, fermer])

  // Toucher ailleurs (AC5). Ignorés : le bandeau lui-même, et les racines de graphique à
  // étiquette (leur clic décide : autre élément ⇒ déplacement, même élément ⇒ fermeture, fond ⇒
  // fermeture). Un déplacement de plus de 8 px est un défilement : rien ne se ferme.
  useEffect(() => {
    if (!estOuverte) return
    let depart: { id: number; x: number; y: number } | null = null
    const surDown = (e: PointerEvent) => {
      if (depart) return // multitouch : le premier doigt reste la référence
      const cible = e.target instanceof Element ? e.target : null
      if (cible?.closest(`[${ATTR_BANDEAU_ETIQUETTE}], ${SELECTEUR_RACINE_ETIQUETTE}`)) return
      depart = { id: e.pointerId, x: e.clientX, y: e.clientY }
    }
    const surUp = (e: PointerEvent) => {
      if (!depart || e.pointerId !== depart.id) return
      const deplacement = Math.hypot(e.clientX - depart.x, e.clientY - depart.y)
      depart = null
      if (deplacement <= SEUIL_DEFILEMENT_PX) fermer()
    }
    const surCancel = () => { depart = null }
    document.addEventListener('pointerdown', surDown, true)
    document.addEventListener('pointerup', surUp, true)
    document.addEventListener('pointercancel', surCancel, true)
    return () => {
      document.removeEventListener('pointerdown', surDown, true)
      document.removeEventListener('pointerup', surUp, true)
      document.removeEventListener('pointercancel', surCancel, true)
    }
  }, [estOuverte, fermer])

  // P3-4c : mesuré AVANT peinture (layout effect) pour ne jamais montrer le bandeau sur le doigt.
  // La hauteur occupée en bas est publiée pour le Toaster ; la position, pour qui veut s'écarter
  // (`ATTR_ETIQUETTE_OUVERTE`, story backlog-visites-11-telephone-bandeau, D11-2).
  useLayoutEffect(() => {
    const racine = document.documentElement
    if (!ouverte || !boite.current) {
      setEnHaut(false)
      racine.style.removeProperty(VAR_HAUTEUR_BANDEAU)
      racine.removeAttribute(ATTR_ETIQUETTE_OUVERTE)
      return
    }
    const hauteur = boite.current.getBoundingClientRect().height
    const y = ouverte.ancre?.y
    const haut = y != null && y > window.innerHeight - hauteur - MARGE_TOUCHER_PX
    setEnHaut(haut)
    if (haut) racine.style.removeProperty(VAR_HAUTEUR_BANDEAU)
    else racine.style.setProperty(VAR_HAUTEUR_BANDEAU, `${Math.ceil(hauteur)}px`)
    racine.setAttribute(ATTR_ETIQUETTE_OUVERTE, haut ? 'haut' : 'bas')
  }, [ouverte])

  // Démonté ouvert : aucun fait ne survit au bandeau.
  useEffect(
    () => () => {
      document.documentElement.style.removeProperty(VAR_HAUTEUR_BANDEAU)
      document.documentElement.removeAttribute(ATTR_ETIQUETTE_OUVERTE)
    },
    [],
  )

  // ⛔ Jamais `typeof document` ici : le serveur rendrait `null` et l'hydratation le portail, et ce
  // composant vit dans le layout RACINE. L'écart faisait échouer l'hydratation de toutes les pages
  // (React #418) et React reconstruisait tout côté client. Le portail attend la fin de l'hydratation.
  if (!monte) return null

  const c = ouverte?.contenu
  const annonce = c
    ? `${c.label} : ${typeof c.value === 'number' ? formatNumberFull(c.value) : c.value} ${c.unit}`
    : ''

  return createPortal(
    <>
      <div className="sr-only" aria-live="polite">{annonce}</div>
      {ouverte && c && (
        <div
          {...{ [ATTR_BANDEAU_ETIQUETTE]: '', [EXPORT_EXCLUDE_ATTR]: '' }}
          // Le plein écran d'un graphique piège le focus (`FocusLock`) : sans cette exemption,
          // un toucher sur nos boutons y renverrait le focus.
          data-no-focus-lock=""
          data-position={enHaut ? 'haut' : 'bas'}
          // ⛔ `z-10000` : au-dessus du plein écran (`ChartFullscreenDialog`, `z-9999`), où le
          // graphique peut aussi ouvrir une étiquette (AC7). Le Toaster (`z-9999`) ne passe pas
          // dessous : il remonte de la hauteur publiée (`VAR_HAUTEUR_BANDEAU`).
          // `pointer-events-none` sur la bande pleine largeur : seules ses gouttières laissent
          // passer le toucher vers la page, la carte elle-même le reçoit.
          className={`fixed inset-x-0 z-10000 px-4 pointer-events-none ${enHaut ? POSITION_HAUT : POSITION_BAS}`}
        >
          <div
            ref={boite}
            role="dialog"
            aria-label={`Étiquette : ${c.label}`}
            // Plafonnée à 30 rem (480 px) : à 390, la largeur moins les gouttières (358 px) ; sur
            // iPad, une carte lisible plutôt qu'une ligne de 1000 px.
            className={`pointer-events-auto relative mx-auto max-w-120 bg-white shadow-2xl border border-gray-200 ${
              enHaut ? 'rounded-b-xl border-t-0' : 'rounded-t-xl border-b-0'
            }`}
          >
            {/* L'infobulle telle quelle, débarrassée de sa coque : le bandeau en est la carte. */}
            <div className="pr-12 [&>div]:min-w-0 [&>div]:bg-transparent [&>div]:shadow-none [&>div]:backdrop-blur-none [&>div]:border-0! [&>div]:pb-2">
              <ChartTooltipContent {...c} />
            </div>
            <div className="flex flex-wrap items-center gap-2 px-4 pb-4">
              {ouverte.action ? (
                <button
                  type="button"
                  {...{ [ATTR_ACTION_ETIQUETTE]: '' }}
                  onClick={() => {
                    const { run } = ouverte.action!
                    fermer()
                    run()
                  }}
                  className="min-h-11 rounded-full px-4 text-sm font-medium text-(--color-on-primary) focus-visible:outline-2 focus-visible:outline-offset-2"
                  style={{ background: 'var(--color-primary)' }}
                >
                  {ouverte.action.label}
                </button>
              ) : ouverte.lecture ? null : (
                <>
                  <span className="inline-flex items-center gap-1 text-sm font-medium text-gray-700">
                    <Check size={16} aria-hidden="true" />
                    Déjà filtré
                  </span>
                  {ouverte.voirFiltres && (
                    <button
                      type="button"
                      onClick={() => {
                        const voir = ouverte.voirFiltres!
                        fermer()
                        voir()
                      }}
                      className="min-h-11 rounded-full border px-4 text-sm font-medium text-(--color-primary-ink-site) focus-visible:outline-2 focus-visible:outline-offset-2"
                      style={{ borderColor: 'var(--color-primary)' }}
                    >
                      Voir les filtres
                    </button>
                  )}
                </>
              )}
            </div>
            <button
              type="button"
              onClick={fermer}
              aria-label={`Fermer l'étiquette ${c.label}`}
              className={`absolute top-1 right-1 ${CIBLE_TACTILE_ISOLEE} inline-flex items-center justify-center rounded-full text-gray-500 focus-visible:outline-2 focus-visible:outline-offset-1`}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </>,
    document.body,
  )
}
