// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useEffect, useRef, useState } from 'react'
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion'
import {
  GESTE_AMORCE_CHIP,
  GESTE_AMORCE_DISMISS_MS,
  GESTE_AMORCE_STORAGE_KEY,
} from './gestureAffordance'

/**
 * Story 26-7 (canal 3, AC-7d) — **chip d'amorce ONE-SHOT** des gestes d'exploration, PARTAGÉ par
 * l'Empilement, le Rayonnement et, depuis `backlog-especes-vue-derivee-du-filtre-2`, la Couronne
 * (improve-once-benefit-both).
 * Une phrase, au premier atterrissage, portant les DEUX gestes : double-clic (drill) et molette
 * (zoom). Puis plus jamais.
 *
 * ⚠️ **Le pattern est recopié du nudge du sélecteur** (`RepresentationSwitch.tsx`), avec ses
 * **trois leçons de code-review 23-3 déjà payées** — ne pas les redécouvrir :
 *  1. **Le flag `localStorage` s'écrit À L'AFFICHAGE, pas au geste.** Sinon un visiteur qui ne
 *     double-clique jamais revoit le chip à CHAQUE visite : « unique » devient mensonger.
 *  2. **L'écriture immédiate désamorce la double instance desktop/mobile.** Deux `Zone4Arbre` sont
 *     montées simultanément sur `/especes` (layout par visibilité CSS, `deferred-work.md` l.1820) :
 *     sans elle, le chip s'afficherait **deux fois**.
 *  3. **`try/catch` obligatoire** : `localStorage` indisponible (mode privé strict) ⇒ pas de chip,
 *     **jamais de crash**.
 *
 * ⚠️ **AUCUN focusable, par construction — et ce n'est pas un oubli.** Ce chip vit sous le wrapper
 * `aria-hidden="true"` du host : un `<button>` « fermer » y serait focusable sous `aria-hidden`,
 * soit exactement la violation WCAG 4.1.2 que cette même story corrige sur le fil d'Ariane (D7). Il
 * se ferme donc **tout seul** (auto-dismiss) **et** au premier drill (`suppressed`).
 *
 * ⚠️ **Rendu HORS du `PanZoomViewport`** (dans le `RepresentationFrame`) : à l'intérieur, il serait
 * pané et zoomé avec le dessin. Position **bas-gauche**, le cluster de zoom occupant le bas-droite.
 * (Le haut-gauche portait le fil d'Ariane secondaire, retiré de l'Empilement et du Rayonnement par
 * `backlog-especes-vue-derivee-du-filtre-1`, puis de la Couronne par `-2`, M7.)
 */
export interface RepresentationGestureHintProps {
  /**
   * Vue rootée (`racineVue !== null`, racine de la PAGE depuis
   * `backlog-especes-vue-derivee-du-filtre-1`) ⇒ chip masqué : le visiteur vient de FAIRE le geste,
   * l'annoncer n'a plus de sens. Masque aussi le chip en cours d'affichage (le flag, lui, est déjà
   * posé).
   */
  suppressed?: boolean
}

export default function RepresentationGestureHint({ suppressed = false }: RepresentationGestureHintProps) {
  const reducedMotion = usePrefersReducedMotion()
  const [visible, setVisible] = useState(false)
  /**
   * ⚠️ **Le one-shot est gardé par une ref, PAS par le seul flag `localStorage`** (code-review 26-7).
   * Le flag dit *« ce visiteur a déjà vu le chip »* ; il ne dit **pas** *« cette instance-ci l'a déjà
   * affiché »* — et c'est la seconde question qui décide d'un ré-affichage. Séquence qui les
   * distingue : chip affiché → drill (`suppressed` passe à `true`, l'effet se rejoue et son cleanup
   * annule le timer) → retour à la vue globale par le fil d'Ariane principal ou le vidage du filtre
   * (`suppressed` repasse à `false`). L'effet relit
   * alors un flag **déjà posé** et sort : sans cette ref, `visible` valait encore `true`, le chip se
   * réaffichait **et plus aucun timer ne pouvait le fermer** (aucun bouton — D6). Une fois montré,
   * montré pour de bon.
   */
  const dejaMontre = useRef(false)

  useEffect(() => {
    if (suppressed) {
      // Le drill masque le chip DÉFINITIVEMENT — pas seulement le temps de la vue drillée.
      setVisible(false)
      return
    }
    if (!dejaMontre.current) {
      try {
        if (window.localStorage.getItem(GESTE_AMORCE_STORAGE_KEY)) return
      } catch {
        // localStorage illisible (mode privé strict) → pas de chip, jamais de crash.
        return
      }
      // ⚠️ **L'affichage est décidé AVANT l'écriture du flag, et l'écriture a son propre `try`.**
      // Safari en navigation privée et un quota plein laissent `getItem` réussir puis font throw
      // `setItem` (`QuotaExceededError`) : écrire d'abord faisait avaler l'affichage par le `catch`,
      // et le chip n'apparaissait JAMAIS, même à la première visite. Le pire cas devient « le chip
      // sera revu à la prochaine visite », jamais « le chip n'existe pas ».
      dejaMontre.current = true
      setVisible(true)
      try {
        window.localStorage.setItem(GESTE_AMORCE_STORAGE_KEY, '1')
      } catch {
        // Flag non persistable : le one-shot tient pour cette session (ref), pas au-delà.
      }
    } else if (!visible) {
      // Déjà montré ET déjà refermé : rien à réarmer.
      return
    }
    // ⚠️ **Le timer est (ré)armé à CHAQUE passage où le chip est vivant, pas seulement au premier.**
    // Sous StrictMode (défaut Next en dev), React invoque l'effet deux fois : la passe 1 arme le
    // timer, le cleanup l'annule, et la passe 2 sortait par le retour anticipé — le chip restait
    // alors affiché indéfiniment en dev. Le réarmement rend l'auto-dismiss indifférent au nombre
    // d'invocations. Aucune boucle : `visible` ne change que deux fois (ouverture, fermeture).
    const timer = window.setTimeout(() => setVisible(false), GESTE_AMORCE_DISMISS_MS)
    return () => window.clearTimeout(timer)
  }, [suppressed, visible])

  if (!visible || suppressed) return null

  return (
    <div
      // Rappel VISUEL uniquement : le canal accessible du geste est la ligne « à quoi ça sert » du
      // sélecteur (`RepresentationSwitch`, story 26-6), dans un vrai `role="dialog"`. Le SVG et son
      // wrapper restent `aria-hidden` — ne pas les ouvrir pour « rendre le chip accessible ».
      aria-hidden="true"
      data-testid="repr-gesture-hint"
      className={`modern-card modern-card-solid repr-gesture-hint ${reducedMotion ? '' : 'fade-in-opacity'}`}
      style={{
        position: 'absolute',
        bottom: 8,
        left: 8,
        zIndex: 25,
        padding: '4px 9px',
        borderRadius: 8,
        fontSize: 12,
        lineHeight: 1.35,
        // ⚠️ **La réserve de 140 px à droite n'est pas cosmétique : c'est ce qui rend le
        // non-recouvrement VRAI PAR CONSTRUCTION.** Le cluster de zoom occupe le coin bas-DROITE du
        // même cadre (~100 px + 8 px de marge) ; ce chip occupe le bas-GAUCHE. Avec le
        // `calc(100% - 16px)` du fil d'Ariane, une phrase de deux gestes passait sous le cluster dès
        // que le cadre se resserre — et l'échec aurait été purement visuel, donc invisible aux tests.
        // On le borne ici plutôt que de le constater à l'écran : la capture ne couvre qu'une largeur,
        // la borne les couvre toutes. Le texte se replie sur deux lignes, le cadre a `minHeight 320`.
        maxWidth: 'calc(100% - 140px)',
        pointerEvents: 'none',
      }}
    >
      {GESTE_AMORCE_CHIP}
    </div>
  )
}
