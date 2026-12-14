// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useContext, useEffect, useRef } from 'react'
import { PanZoomZoomContext } from '@/components/dashboards/PanZoomViewport'

/**
 * Story 26-7 (volet B, canal 4, AC-7e) — **cluster « ×1,4 · recadrer »** de l'Empilement et du
 * Rayonnement. ADR-26-10 : *« Plus un indicateur de niveau (“×1,4”) et un bouton retour-cadre —
 * sinon on se perd. »*
 *
 * ⚠️ **Zéro chrome à l'état de repos** : au fit (`z === 1`), ce composant ne rend **RIEN**. Il
 * n'apparaît que quand la vue n'est plus au cadre. Une barre d'outils permanente sur une vue
 * d'exploration est du bruit ; ici le chrome est la CONSÉQUENCE d'un geste, pas son invitation.
 *
 * ⚠️ **« recadrer » recadre la VUE, il ne remonte PAS d'un niveau.** `reset()` restaure le
 * fit-whole ; il ne touche jamais la racine de la vue. Le retour de NIVEAU est le fil d'Ariane
 * PRINCIPAL de la page sur l'Empilement, le Rayonnement et la Couronne (plus aucun fil secondaire
 * depuis `backlog-especes-vue-derivee-du-filtre-1` et `-2`, M7), et le bouton Précédent du
 * navigateur (`-2`, C5). Jamais ce bouton,
 * c'est pourquoi le libellé est « recadrer » et surtout pas « Retour » (la minuscule, elle, vient
 * de la story `backlog-pilule-zoom-encre-et-parite-zoomables` — cf. le JSX du bouton).
 *
 * ⛔ **`PanZoomViewport.tsx` et `usePanZoom.ts` ne sont PAS modifiés** (D9/D11) : tout ce dont ce
 * volet a besoin était déjà publié — `controlsRef.reset()` et le zoom relatif `PanZoomZoomContext`.
 * Le volet B **branche une API existante**, il n'en écrit pas une.
 */

/**
 * Tolérance autour du fit. Le zoom relatif publié est **quantifié au pas 0,05** (`quantizeScale`),
 * donc au fit il vaut `1` au bit près et le premier cran de molette l'en écarte d'au moins un pas.
 *
 * ⚠️ **Alignée sur la MOITIÉ du pas de quantification (0,025), pas sur une valeur libre**
 * (code-review 26-7). `quantizeScale` fait `Math.round(x / 0.05) * 0.05` : ses sorties portent du
 * bruit flottant (`0.9500000000000001`). Un epsilon plus fin que le demi-pas ne protège de rien de
 * plus et laisse passer des valeurs qui s'AFFICHENT comme le cadre — c'est le demi-pas qui est la
 * frontière exacte entre « au cadre » et « premier cran ».
 */
const AT_FIT_EPSILON = 0.025

/**
 * **Sonde du zoom relatif** — rend `null`, ne sert qu'à faire SORTIR `PanZoomZoomContext` du
 * `PanZoomViewport` vers le wrapper, qui en a besoin pour un chrome rendu **hors** du viewport.
 *
 * ⭐ **Pourquoi une sonde et pas `onScaleChange`, contrairement à la lettre de D9.** D9 propose de
 * « mémoriser le premier scale reçu après un changement de `resetKey` » comme fit. **Mesuré : c'est
 * faux.** Le premier `onScaleChange` est émis AVANT que le viewport ne soit mesuré, donc avec
 * `minScale` (0,15) et non le fit (~0,94) — le cluster serait alors visible **en permanence, dès
 * l'atterrissage**, soit l'inverse exact d'AC-7e (« invisible au repos »). Et l'échec serait MUET :
 * rien ne casse, un chrome s'affiche simplement toujours.
 *
 * `PanZoomZoomContext` publie déjà `z = scale / fitScale` quantifié (story 26-8) : c'est **la**
 * grandeur cherchée — « à quel point l'utilisateur a-t-il zoomé par rapport au cadre » — et c'est
 * aussi celle que l'ADR veut AFFICHER (« ×1,4 » se lit relativement au cadre, pas dans l'unité
 * interne du transform). Aucune arithmétique de fit n'est donc dupliquée hors de `usePanZoom`.
 *
 * ⚠️ Rendu à `null` ⇒ le `transform` du viewport ne l'affecte pas ; le chrome, lui, est rendu par
 * le wrapper HORS du viewport.
 */
export function PanZoomZoomProbe({ onZoom }: { onZoom: (zoom: number | null) => void }) {
  const zoom = useContext(PanZoomZoomContext)
  // ⚠️ **Le callback passe par une ref, il n'est PAS une dépendance** (code-review 26-7). Les deux
  // call-sites actuels passent un `setState` (identité stable), mais rien dans la signature ne
  // l'impose : un futur appelant avec une lambda inline ferait re-rendre le parent → nouvelle
  // lambda → effet → boucle de rendu infinie. La sonde ne doit réagir qu'au ZOOM.
  const onZoomRef = useRef(onZoom)
  onZoomRef.current = onZoom
  useEffect(() => {
    onZoomRef.current(zoom)
  }, [zoom])
  return null
}

/**
 * Classe d'encre du `×N` — **définie dans `globals.css`, nommée ici** pour que le composant et son
 * test parlent du même objet (une chaîne recopiée dans le test ne prouverait que sa propre copie).
 *
 * ⛔ **Ce n'est PAS `.text-gradient`, et la distinction est le cœur de D7.** `.text-gradient` est une
 * classe de TITRES : elle impose `font-family: Sora` **et** `font-weight: 700`. La demande du
 * porteur (« ces écritures en couleur de la rampe comme les titres ») est une demande de COULEUR ;
 * la réutiliser telle quelle changerait la fonte d'un micro-chrome à 11,5 px — et une fonte qui
 * change peut faire perdre les chiffres tabulaires **en silence**, donc faire trembler la largeur de
 * la pilule à chaque cran de molette.
 */
export const ZOOM_INK_GRADIENT_CLASS = 'repr-zoom-ink-gradient'

export interface RepresentationZoomClusterProps {
  /** Zoom RELATIF au cadre (`1` = tout le dessin tient). `null` = viewport non mesuré ⇒ rien. */
  zoom: number | null
  /** Retour au cadre — branché sur `controlsRef.current.reset()` du `PanZoomViewport`. */
  onReset: () => void
  /**
   * `false` ⇒ la pilule rend `recadrer` **seul**, sans `×N` (story
   * `backlog-pilule-zoom-encre-et-parite-zoomables`, D3). Défaut `true` : les quatre reprs dont le
   * zoom relatif est fidèle au geste n'ont rien à déclarer.
   *
   * ⚠️ **N'est PAS un réglage de goût** : c'est l'aveu qu'une repr ne peut pas garantir son chiffre.
   * Aujourd'hui l'Arbre seul — son `contentHeight` dépend du zoom (LOD), donc `fitScale`, donc le
   * dénominateur de `z`, saute au milieu d'un geste continu. Le porteur a tranché : *le coût est un
   * `×N` manquant sur une repr, pas un chiffre faux sur cinq.* La valeur est lue au catalogue
   * (`hasZoomIndicator`), jamais écrite en littéral au call-site.
   *
   * ⚠️ **Le gate d'APPARITION, lui, reste le zoom** — même sans chiffre. Conséquence assumée sur
   * l'Arbre : si le saut de LOD ramène `z` à ±0,025 de 1 en pleine exploration, la pilule
   * disparaît le temps d'un palier. C'est le prix de ne toucher AUCUNE ligne de `usePanZoom.ts`
   * (hors périmètre explicite) ; la pilule revient au cran de molette suivant, et l'état d'avant
   * cette story était « aucune pilule du tout ».
   */
  showLevel?: boolean
}

/**
 * « ×1,4 » — virgule décimale FR, décimales inutiles omises (« ×2 », pas « ×2,00 »).
 *
 * ⚠️ **La précision suit le PAS DE QUANTIFICATION (0,05), pas une décimale arbitraire**
 * (code-review 26-7). À une seule décimale, `0,95` — une valeur que le gate laisse passer, puisqu'on
 * n'est justement PAS au cadre — s'arrondissait en `« ×1 »` : l'indicateur affirmait « au cadre »
 * juste à côté d'un bouton « recadrer » actif, l'inverse exact du contrat d'AC-7e. Deux décimales
 * représentent exactement le pas, et le nettoyage des zéros de fin garde `« ×1,4 »` et `« ×2 »`
 * lisibles comme l'ADR les écrit. Le `toFixed` absorbe au passage le bruit flottant de
 * `quantizeScale` (`0.9500000000000001`).
 */
function formatZoom(zoom: number): string {
  const texte = zoom.toFixed(2).replace(/0+$/, '').replace(/\.$/, '')
  return `×${texte.replace('.', ',')}`
}

export default function RepresentationZoomCluster({
  zoom,
  onReset,
  showLevel = true,
}: RepresentationZoomClusterProps) {
  // Pas de mesure, valeur non finie, ou vue au cadre → aucun chrome (AC-7e).
  // ⚠️ `Number.isFinite` n'est pas défensif pour rien : `Math.abs(NaN - 1) < ε` vaut `false`, donc un
  // `NaN` (division par un `fitScale` nul sur un viewport de hauteur 0) FRANCHISSAIT le gate et
  // s'affichait « ×NaN » à l'écran.
  if (zoom === null || !Number.isFinite(zoom) || Math.abs(zoom - 1) < AT_FIT_EPSILON) return null

  return (
    <div
      // Rappel VISUEL sous le wrapper `aria-hidden` du host : le pan/zoom n'a pas d'équivalent
      // clavier et n'en demande pas (état de VUE, pas état filtrable — `docs/accessibility.md` §5.7).
      aria-hidden="true"
      data-testid="repr-zoom-cluster"
      className="modern-card modern-card-solid repr-zoom-cluster"
      style={{
        position: 'absolute',
        bottom: 8,
        right: 8,
        zIndex: 25,
        padding: '3px 7px',
        borderRadius: 8,
        fontSize: 12,
        lineHeight: 1.3,
        display: 'flex',
        alignItems: 'center',
        gap: 7,
        // ⚠️ **Transparent au pointeur, sauf le bouton** (code-review 26-7). Ce cluster est un
        // SIBLING du `PanZoomViewport`, pas un descendant : le listener `wheel` non passif vit sur
        // le viewport seul (`usePanZoom`), donc une molette au-dessus du cluster ne l'atteignait
        // pas — elle SCROLLAIT LA PAGE, précisément à l'endroit où l'on pose le curseur quand on
        // zoome. Même cause pour le survol et le clic de cross-filter des nœuds situés dessous.
        // Le chip d'amorce résout ça par un `pointerEvents:'none'` global ; ici le bouton doit
        // rester cliquable, d'où la réactivation ciblée juste en dessous.
        pointerEvents: 'none',
      }}
    >
      {showLevel && (
        <span
          data-testid="repr-zoom-level"
          className={ZOOM_INK_GRADIENT_CLASS}
          // ⚠️ `tabular-nums` SURVIT à l'encre : sans lui, `×1,4` → `×2` fait sauter la largeur de la
          // pilule à chaque cran, sous le curseur de qui est en train de zoomer.
          style={{ fontVariantNumeric: 'tabular-nums' }}
        >
          {formatZoom(zoom)}
        </span>
      )}
      <button
        type="button"
        onClick={onReset}
        // ⚠️ **`tabIndex={-1}` OBLIGATOIRE** — ce bouton vit sous `aria-hidden="true"` (host) : sans
        // lui, il serait focusable dans une zone masquée de l'AT, soit une violation WCAG 4.1.2.
        // Même remède que `TreeRepresentation.tsx` (précédent nommé) et que le fil d'Ariane, dont
        // 26-7 corrige le même défaut. Souris seulement, ASSUMÉ et documenté (§5.7).
        tabIndex={-1}
        style={{
          // ⚠️ **Piège n°1 de D7 : ce `background:'none'` INLINE gagne sur toute classe** (style
          // inline > classe, sauf `!important`). Il est inoffensif tant que le bouton est en aplat —
          // mais quiconque lui posera un jour `ZOOM_INK_GRADIENT_CLASS` sans le retirer obtiendra un
          // `-webkit-text-fill-color: transparent` SANS fond à révéler, c'est-à-dire un **bouton
          // invisible**. Noté ici pour que le piège ne se referme pas deux fois.
          background: 'none',
          border: 'none',
          padding: 0,
          margin: 0,
          cursor: 'pointer',
          // Aplat `--color-accent` — traitement DIFFÉRENT du `×N` (dégradé) exprès : le dégradé sur
          // la mesure, l'aplat sur l'action. Arbitrage du porteur, 2026-07-29.
          color: 'var(--color-accent-ink-site)',
          font: 'inherit',
          // ⚠️ **Le soulignement RESTE, et sa couleur est POSÉE.** Il reste parce que la couleur
          // seule ne doit jamais porter seule l'affordance, et parce que `--color-accent` est
          // injecté PAR TENANT — son contraste n'est garanti sur aucune instance. Sa couleur est
          // posée parce que `text-decoration-color` vaut `currentColor` par défaut, jamais
          // `-webkit-text-fill-color` : le jour où ce texte passerait en dégradé, le trait resterait
          // peint dans une autre couleur (piège n°2 de D7).
          textDecoration: 'underline',
          textDecorationColor: 'var(--color-accent-ink-site)',
          textUnderlineOffset: 2,
          // Seul îlot cliquable du cluster (cf. `pointerEvents:'none'` du conteneur).
          pointerEvents: 'auto',
        }}
      >
        {/* ⚠️ **Minuscule INTENTIONNELLE, et c'est la CHAÎNE qui la porte** (AC1/D6) : la pilule se
            lit comme une phrase — « ×3,3 — recadrer » — pas comme deux objets. ⛔ Ne pas « corriger »
            en `Recadrer`, et surtout ne pas obtenir la casse par `textTransform: 'lowercase'` : elle
            deviendrait invisible au contrat. Verrouillée par un `toBe` exact. */}
        recadrer
      </button>
    </div>
  )
}
