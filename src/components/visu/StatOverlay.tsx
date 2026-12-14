// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

/**
 * LE CALQUE D'UNE STAT (story backlog-smartphone-8, AC1, P7-1 à P7-4).
 *
 * Ce qui s'ouvre depuis une stat s'ouvre DANS la stat : Infos, Vue tableau, menu d'actions et
 * filtres de l'entonnoir partagent ce panneau `absolute inset-0`, posé dans la zone de son hôte
 * (`StatCalqueHote`). Il ne pousse rien, défile à l'intérieur (`overscroll-contain` : le geste
 * ne se chaîne pas à la page) et garde son en-tête fixe, titre du panneau à gauche, X rond de
 * 44 px à droite (le X de `EnteteFeuille`, D8-6).
 *
 * Dialogue NON MODAL (P7-4) : `role="dialog"` SANS `aria-modal`, aucun voile, aucun
 * `FocusLock`. Le reste de la page reste vivant et atteignable ; c'est voulu, et c'est ce qui
 * permet au toucher d'une autre stat de fermer ce calque ET d'agir (docs/accessibility.md).
 *
 * Exclu du PNG (`EXPORT_EXCLUDE_ATTR`, AC8) : un export lancé depuis le calque Actions ne le
 * peint pas.
 *
 * Focus : à l'ouverture, le conteneur (contenu à lire) ou le premier contrôle du corps (menu,
 * filtres) ; à la fermeture, le déclencheur s'il existe encore ET si le focus était dans le
 * calque ou perdu. Un calque fermé par le toucher d'une autre stat ne vole pas le focus que ce
 * toucher vient de donner.
 */
// fermeture-feuille-exempt: le calque ne se ferme pas seul, son hôte pose le watcher (useStatCalque, RepresentationCalque), backlog-smartphone-15
import React, { useId, useLayoutEffect, useRef, useState } from 'react'
import { BoutonFermerFeuille } from '@/components/ui/EnteteFeuille'
import { EXPORT_EXCLUDE_ATTR } from '@/utils/exportCaptureFilter'

/** Écart entre le bas du déclencheur et le haut du calque, quand le calque se pose dessous. */
const ECART_SOUS_DECLENCHEUR_PX = 8
/** Hauteur minimale de calque à préserver ; en deçà, le calque reprend toute la zone. */
const HAUTEUR_UTILE_MIN_PX = 120

const CONTROLE_FOCALISABLE =
  'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'

/** `:focus-visible`, avec repli sur « a le focus » où le sélecteur n'est pas reconnu. */
function focusVisible(el: HTMLElement): boolean {
  try {
    return el.matches(':focus-visible')
  } catch {
    return true
  }
}

export interface StatOverlayProps {
  /** Nom du panneau, titre visible (« Infos », « Vue tableau », « Actions », « Filtres »), D8-5. */
  panneau: string
  /** Titre de la stat : complète le nom accessible, « {panneau} : {titre} » (D8-5). */
  titreStat?: string
  /** Nom accessible du X : ce qu'il ferme (« Fermer les infos »). */
  etiquetteFermer: string
  onFermer: () => void
  declencheur: HTMLElement | null
  /**
   * `conteneur` pour un contenu à lire ; `premier-controle` pour un menu ou une liste d'actions,
   * appliqué seulement à une ouverture au clavier (sinon le conteneur, sans anneau parasite).
   */
  focusInitial?: 'conteneur' | 'premier-controle'
  id?: string
  children: React.ReactNode
}

export default function StatOverlay({
  panneau,
  titreStat,
  etiquetteFermer,
  onFermer,
  declencheur,
  focusInitial = 'conteneur',
  id,
  children,
}: StatOverlayProps) {
  const racine = useRef<HTMLDivElement>(null)
  const corps = useRef<HTMLDivElement>(null)
  const idTitre = useId()
  const idSuffixe = useId()
  // Lu au démontage : la valeur du rendu courant, pas celle du premier.
  const declencheurRef = useRef(declencheur)
  declencheurRef.current = declencheur
  const [haut, setHaut] = useState<number | null>(null)
  // ⚠️ Lu UNE fois, au premier rendu, avant tout effet. Le StrictMode de développement monte,
  // démonte puis remonte l'effet de focus : le démontage simulé rend le focus au déclencheur, et
  // un second calcul y lirait une ouverture au clavier (vu à la revue du 2026-10-07).
  const [ouvertAuClavier] = useState(() =>
    !!declencheur && typeof document !== 'undefined' && declencheur === document.activeElement && focusVisible(declencheur),
  )

  // `useLayoutEffect` : son nettoyage s'exécute AVANT que le nœud ne quitte le DOM, donc
  // `racine.contains(activeElement)` y dit encore vrai quand le focus était dans le calque.
  useLayoutEffect(() => {
    const el = racine.current
    if (!el) return
    // Le premier contrôle ne prend le focus que si le calque a été ouvert AU CLAVIER (le
    // déclencheur porte le focus visible). Ouvert au doigt ou à la souris, le focus va au
    // conteneur : un anneau bleu sur la première croix, sous le doigt qui vient de toucher
    // ailleurs, se lit comme une sélection (vu à la revue du 2026-10-07).
    const premier = focusInitial === 'premier-controle' && ouvertAuClavier
      ? corps.current?.querySelector<HTMLElement>(CONTROLE_FOCALISABLE)
      : null
    ;(premier ?? el).focus({ preventScroll: true })
    return () => {
      const actif = document.activeElement
      const perdu = !actif || actif === document.body || el.contains(actif)
      const d = declencheurRef.current
      if (perdu && d && d.isConnected) d.focus({ preventScroll: true })
    }
    // Montage seul : changer de contenu remonte un autre calque (P7-1).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Quand le déclencheur vit DANS la zone (bandeau KPI, carte KPI, section LR, table, liste :
  // l'entonnoir y est posé dans le coin), un calque `inset-0` le recouvrirait : impossible de
  // le re-toucher pour fermer (P7-4), et l'en-tête de la stat disparaîtrait. Le calque se pose
  // alors SOUS lui. Mesuré à l'ouverture, une fois ; sans place utile, il reprend toute la zone.
  useLayoutEffect(() => {
    const el = racine.current
    const zone = el?.parentElement
    const d = declencheurRef.current
    if (!el || !zone || !d || !zone.contains(d)) return
    const top = d.getBoundingClientRect().bottom - zone.getBoundingClientRect().top + ECART_SOUS_DECLENCHEUR_PX
    if (top > 0 && zone.clientHeight - top >= HAUTEUR_UTILE_MIN_PX) setHaut(top)
  }, [])

  return (
    <div
      ref={racine}
      id={id}
      role="dialog"
      aria-labelledby={titreStat ? `${idTitre} ${idSuffixe}` : idTitre}
      tabIndex={-1}
      {...{ [EXPORT_EXCLUDE_ATTR]: '' }}
      data-stat-overlay=""
      style={haut !== null ? { top: haut } : undefined}
      className="absolute inset-0 z-30 flex flex-col overflow-hidden rounded-lg border border-black/10 bg-white/95 shadow-lg backdrop-blur-xl focus:outline-none"
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-black/10 py-1 pl-4 pr-1">
        <h4 id={idTitre} className="min-w-0 truncate text-base font-bold">
          <span className="text-gradient">{panneau}</span>
        </h4>
        {/* Suffixe du nom accessible (D8-5), hors du titre visible : `aria-labelledby` à deux
            identifiants joint les deux textes par une espace, dans tous les moteurs. Deux `span`
            dans le même titre se collent au calcul du nom (« Infos: … »). */}
        {titreStat && <span id={idSuffixe} hidden>{`: ${titreStat}`}</span>}
        <BoutonFermerFeuille etiquette={etiquetteFermer} onClick={onFermer} />
      </div>
      <div ref={corps} className="min-h-0 flex-1 overflow-auto overscroll-contain">
        {children}
      </div>
    </div>
  )
}
