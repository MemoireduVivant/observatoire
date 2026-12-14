// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

'use client'

import React, { useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { RadialDatum } from '@/lib/especes/radialTreeAdapter'
import type { RadialTreeLayoutResult } from '@/lib/especes/radialTreeLayout'
import type { SupraCoord } from './types'
import { colorForNode, CLASSE_LEVEL } from '@/lib/especes/partitionLayout'
import { REGLAGES_ARBRE_DEFAUT, type ReglagesArbre } from '@/lib/especes/reglagesArbre'
import { LABEL_GAP, radialLabelPlacement, linkRadialPath } from '@/lib/especes/radialTreeLayout'
import { appliquerParente, fitRadialLabel } from '@/lib/especes/labelFit'
import { largeurTexteSvg, rejeterCollisions } from '@/lib/especes/radialLabelCollision'
import { estForableCouronne, seraTronque } from '@/lib/especes/radialTreeExpansion'
import { tweenRadial, type TweenNode } from '@/lib/especes/radialTreeTween'
import { translateTaxonLabel } from '@/utils/formatters'
import { libelleNoeudTaxo } from '@/lib/especes/libelleTaxon'
import { titreCentre } from '@/lib/especes/radialChaines'
import { fitRangDessous, hauteurDeuxLignes, rangAEcrire } from '@/lib/especes/rangVisible'
import LibelleEtRang, { type RangDecide } from './LibelleEtRang'
import { DIMMED_OPACITY, ETEINT_COULEUR, ETEINT_LABEL, ETEINT_OPACITY, LABEL_HALO, LABEL_HALO_OPACITY, PAGE_BACKGROUND, cibleLabelStrokeWidth, couleurLibelleHalo, couleurPeinte, haloStrokeWidth, largeurTraitEcran } from '@/lib/especes/segmentPaint'
import { attributsNoeud, etatNoeud } from '@/lib/especes/arbreFiltre'
import { PanZoomScaleContext, PanZoomZoomContext } from '@/components/dashboards/PanZoomViewport'
import { createLabelStatsAccu, noteLabel, useLabelStatsProbe } from './labelStatsProbe'
import { cursorForNode } from './gestureAffordance'

/**
 * Story 26-11 (T5, ADR-26-15 C) — couche de RENDU SVG privée de la **Couronne** (`?repr=radial`).
 * **NON enregistrée** dans le registre : elle reçoit des props internes (un layout déjà calculé +
 * de la géométrie), PAS `RepresentationProps` — c'est `RadialTreeRepresentation` (contract-native)
 * qui l'enveloppe et traduit store ↔ contrat. Même découpage que `SunburstChart` /
 * `SunburstRepresentation`, qui est le modèle explicite de cette story (D8).
 *
 * ⛔ **JSX SVG PUR — `d3.create()`, `.selectAll()`, `.data().join()` et le couple `useRef` +
 * `useEffect` de peinture sont INTERDITS** (AC-R5, prouvé par grep). React 19 possède le DOM. Un SVG
 * peint impérativement n'est **assertable par aucun test Testing Library** — il n'émettrait ni
 * `data-node-key` ni `data-active`, donc la Couronne ne pourrait pas entrer dans le test
 * paramétrique de contrat — et il **doublerait** au premier `StrictMode`. Le notebook Observable
 * fournit les MATHS (`radialTreeLayout.ts`) ; le rendu, lui, vient d'ici.
 *
 * a11y (INV-C) : `aria-hidden="true"`, **aucun focusable** dessous. Le backbone est la TABLE, montée
 * inconditionnellement par le host — la Couronne est une FAÇADE visuelle.
 */

/** Rayon (px SVG) du point d'un nœud, par rang. Le tronc est plus gros : il porte la structure. */
const NODE_RADIUS_BY_LEVEL = [3.5, 3.5, 3, 2.75, 2.25, 1.75, 1.5]

/**
 * Opacité des liens. ⏳ **Valeur d'écran** (ADR-26-17) : *« 913 liens à pleine opacité font une
 * bouillie là où ils convergent »*. À rejuger à la revue navigateur d'AC-R10.
 */
const LINK_OPACITY = 0.55
/**
 * Épaisseur (px ÉCRAN) des liens. ⚠️ Le « fil d'Ariane doré » (liens des ancêtres du nœud ouvert,
 * en accent) a disparu avec l'option B (`backlog-especes-vue-derivee-du-filtre-2`) : en vue zoomée
 * les ancêtres de la racine ne sont plus dessinés, il n'y a plus de chemin à tracer.
 */
const LINK_WIDTH = 1

// ⭐ **Story 26-5 (AC11-D4 + AC-A11Y-3) — `DIMMED_OPACITY` valait `0.4` ICI et `0.5` dans les trois
// autres SVG maison : la même page estompait à deux intensités selon la représentation, et aucun
// test ne le voyait. La Couronne s'ALIGNE désormais sur la source unique de
// `@/lib/especes/segmentPaint` (importée ci-dessus), et le motif de l'alignement est MESURÉ, pas
// esthétique : `LABEL_NEUTRAL` est posé sur le FOND DE PAGE, donc sous cross-filter c'est le TEXTE
// lui-même qui est estompé — à 0,4 il tombait à **2,47 : 1**, SOUS le seuil WCAG AA texte large
// (3:1) ; à 0,5 il atteint **3,26 : 1**. La divergence était un arbitrage défendable (estomper des
// traits fins n'est pas estomper des aplats) ; c'est le contraste qui l'a tranchée, pas un goût
// d'uniformité. Couleurs composées et marge exacte : en-tête de `segmentPaint.ts` + les mesures de
// `src/lib/especes/__tests__/contrasteLabels.test.ts` (§AC-A11Y-3), source unique des chiffres.
// ⛔ Ne pas réintroduire de littéral local : le garde-fou est `contrasteLabels.test.ts` +
// `pariteSeptRepresentations.test.tsx`, qui lisent la couleur EFFECTIVEMENT peinte au DOM.
// ⚠️ Depuis `backlog-arbre-couleurs-1` (D1-5), `DIMMED_OPACITY` est une valeur de PRÉ-MÉLANGE : les
// cercles sont peints opaques, et un libellé estompé suit `couleurLibelleHalo`, qui le sert plein
// dès que le mélange vers le halo passerait sous le seuil de lisibilité (à 0,5, toujours).

/** Durée (ms) de la transition au changement de vue (re-root, vidage). ⏳ Valeur d'écran. */
const TWEEN_MS = 420


/**
 * Longueur (px SVG) le long de laquelle un label de FRANGE peut courir, radialement.
 *
 * ⚠️ **Exporté depuis 26-13** (il était privé) — c'est l'axe d'écriture de la Couronne, donc la
 * borne contre laquelle AC-4 mesure le non-débordement. Ce n'est pas un réglage partagé, c'est la
 * géométrie de CE composant ; `RadialTreeRepresentation` le lit pour son cadrage.
 *
 * ⚠️ Story `backlog-couronne-labels-4` (D4-2) : à la position de base, la course d'un nom de frange
 * est `min(LABEL_RUN, place au cadre)` (`courseFrangeBase`), et le rayon laisse cette place au cadre
 * (`cadrageCouronne.ts`). Ce n'est plus la marge qui l'empêche de sortir du viewport.
 *
 * ⚠️ Story `backlog-couronne-labels-2` (D2-4) : ce n'est plus la course de TOUS les libellés. Un
 * libellé intérieur court entre son anneau et le suivant (`pasAnneau − 2 × LABEL_GAP`) : à 84 px, un
 * parent posé sur l'angle de son enfant du milieu traversait l'anneau suivant (pas ≈ 65 px) et se
 * superposait au nom de l'enfant. Rien ne vit au-delà de la frange : elle garde `LABEL_RUN`.
 */
export const LABEL_RUN = 84

/**
 * Story `backlog-couronne-labels-2` (D2-1, D2-2) — **taille ÉCRAN imposée par rôle**, contre-scalée
 * comme toute police de la Couronne. Le rôle se lit sur la VUE DESSINÉE, jamais sur le rang :
 *  · `titre` : le centre-taxon (titre horizontal de la story 1) ;
 *  · `interieur` : nœud dessiné qui a au moins un enfant dessiné ;
 *  · `frange` : nœud dessiné sans enfant dessiné (`isLeaf` du layout).
 *
 * ⭐ Tous les noms d'un rôle ont la même taille, à tout zoom : un nom qui ne tient pas est abrégé
 * (« … »), puis déplié par le zoom ; il n'est jamais écrit plus petit que son voisin
 * (`fitRadialLabel`, politique à taille imposée). Un nom rétréci se lisait comme moins important.
 *
 * ⛔ **Constantes du composant, pas un réglage tenant**, et la frange ne descend jamais sous 11 px.
 * ⏳ Valeurs de départ, réglées sur capture au gate visuel. La graisse ne dépend pas du
 * rôle (600 jusqu'au phylum, 500 au-delà, `LABEL_BOLD_MAX_LEVEL`).
 */
export const COURONNE_POLICE_ECRAN = { titre: 16, interieur: 12, frange: 11 } as const

/**
 * Repli de couleur de texte — n'est plus atteint que si `colorForNode` rendait une valeur vide.
 * Conservé comme filet, plus comme régime nominal.
 */
const LABEL_NEUTRAL = '#1a1a1a'

/**
 * ⭐ **TOUS les labels sont colorés — ADR-26-17 est RÉVOQUÉ pour la Couronne** (décision du porteur,
 * revue navigateur 26-11bis). L'ADR disait *« colorer 161 labels volerait la vedette »* ; c'était
 * l'argument du **Rayonnement**, où la couleur remplit des aires et où un label coloré concurrence
 * son propre secteur. Dans la Couronne — *« des nœuds discrets dans du vide »* — la couleur est
 * rare, portée par des traits d'1 px : un label coloré ne concurrence rien, il **rattache**. Il dit
 * à quelle branche le mot appartient, ce que la silhouette peine à montrer quand deux branches
 * passent l'une près de l'autre. L'ADR reste juste pour les 4 reprs à pavage, qui ne changent pas.
 *
 * ⭐⭐ **La teinte est celle de l'ANCÊTRE DE RANG CLASSE, pas celle du nœud lui-même** — et ce n'est
 * pas un détail d'implémentation. `fillForNode` ajoute `palier × BRANCH_L_STEP` à la clarté selon le
 * rang, ce qui fait de chaque branche un dégradé qui s'éclaircit du centre vers la frange : peindre
 * chaque label à SA clarté donnerait un continuum délavé où deux familles d'une même classe se
 * ressemblent sans que la ressemblance signifie quoi que ce soit. En ancrant au rang CLASSE, le
 * label porte un code **catégoriel net** — *« je suis un Insecte »*, pas *« je suis à 62 % du
 * rayon »*. Le dégradé est une information de position ; le texte n'a pas à la porter, les liens la
 * portent déjà.
 *
 * ⚠️ **C'est AUSSI ce qui borne le contraste**, et il faut le savoir avant de « simplifier » : avec
 * l'ancrage, la clarté reste dans la bande des classes (`[0,38 ; 0,64]`, normalisée par
 * `fillForNode` ⇒ indépendante de la rampe tenant) ; sans lui, un label de famille monte à `0,86` et
 * vient buter sur le plafond `LINK_L_MAX`. Garde-fou : `contrasteLabels.test.ts` §AC-A11Y-4 (pire
 * cas mesuré **6,66:1**, médiane **10,31:1**, + un balayage sur rampe tenant pathologiquement
 * claire).
 *
 * ⚠️ Le TRONC (`classeIndex < 0` : Règne, Phylum) garde **sa propre** teinte de rang : il n'a pas de
 * classe ancêtre à emprunter, et `TRUNK_L_BY_LEVEL` lui donne déjà des clartés distinctes par rang —
 * c'est ce qui empêche `Cordés` et `Arthropodes` de lire comme un seul objet (ADR-26-20/R2).
 *
 * ⚠️ Story `backlog-arbre-couleurs-2` (D2-3) : l'ancrage se fait au niveau de l'ANCRE, pas de la
 * classe. Sous `Squamata` (ancre de rang ordre, sans classe dans TaxRef), `level: CLASSE_LEVEL`
 * donnerait un palier sous le remplissage de l'ancre elle-même ; `niveauAncre` absent ⇒ la classe,
 * le rendu d'avant.
 *
 * Story `backlog-arbre-couleurs-3` (AC6) : en mode lignée, le libellé suit la POSITION de rampe de
 * l'enfant d'ancre dont il descend (`d.lignee`, recopié par le spread), toujours au palier de
 * l'ancre : la teinte suit la branche, la clarté reste bornée comme ci-dessus.
 */
function teinteLabel(d: RadialDatum, ramp: string[], reglages: ReglagesArbre): string {
  return d.classeIndex < 0
    ? colorForNode(d, ramp, 'link', reglages)
    : colorForNode({ ...d, level: d.niveauAncre ?? CLASSE_LEVEL }, ramp, 'link', reglages)
}

/** Rang au-delà duquel le label perd sa graisse de titre (le tronc reste en 600, le reste en 500). */
const LABEL_BOLD_MAX_LEVEL = 2

/**
 * Story `backlog-couronne-labels-1` (T4) : taille ÉCRAN du surtitre du titre central, rapportée à la
 * taille de rôle `titre` (story `backlog-couronne-labels-2`).
 */
const SURTITRE_FONT_SCREEN = COURONNE_POLICE_ECRAN.titre * 0.7
/** Interligne du bloc titre, en tailles de police. */
const TITRE_INTERLIGNE = 1.2
/** Blanc (px écran) entre le point central et la première ligne du bloc. */
const TITRE_ECART_POINT = 4

export interface RadialTreeChartProps {
  layout: RadialTreeLayoutResult<RadialDatum>
  /**
   * Story `backlog-couronne-labels-4` (D4-2, D4-4) : course (px SVG) de chaque libellé de FRANGE à
   * la position de base, par `id` : `min(LABEL_RUN, place au cadre)` (`cadrageCouronne.ts`). Lue
   * tant que `scale ≤ 1` ; au-delà, le cadre est une fenêtre et la course redevient
   * `LABEL_RUN × scale`. Absente : `LABEL_RUN`, le comportement d'avant la story.
   */
  courseFrangeBase?: ReadonlyMap<string, number>
  width: number
  height: number
  /** Marges résolues (`ESPECES_RADIAL_MARGINS` + `resolveMargin`) — ⛔ jamais de `margin` en dur. */
  margin: { top: number; right: number; bottom: number; left: number }
  /** Sélection cross-filter courante (IN). */
  activeSelection: SupraCoord | null
  /** Clic sur un nœud → filtre TOGGLE. Bucket « Inconnu » et rangs non supra non cliquables. */
  onFilterNode: (coord: SupraCoord | null) => void
  /** Survol → le wrapper émet le contract `onHover` + positionne le tooltip overlay. */
  onHoverNode?: (node: RadialDatum | null, clientX: number, clientY: number) => void
  /**
   * DOUBLE-clic sur un nœud FORABLE (`estForableCouronne`) → le wrapper sélectionne ET re-roote
   * (story `backlog-especes-vue-derivee-du-filtre-2`). Le simple clic reste le FILTRE (parité).
   */
  onDrillNode?: (node: RadialDatum) => void
  /** Gate d'animation — `usePrefersReducedMotion()`. */
  reducedMotion: boolean
  /** Rampe tenant (`useChartRamp()`) passée à `colorForNode`. */
  ramp: string[]
  /** Story `backlog-arbre-couleurs-3` : réglages de couleur de l'arbre (`useReglagesArbre`), 4ᵉ argument de
   *  `colorForNode`. Absent : le défaut, une couleur par grand groupe. */
  reglages?: ReglagesArbre
}

function RadialTreeChart({
  layout,
  courseFrangeBase,
  width,
  height,
  margin,
  activeSelection,
  onFilterNode,
  onHoverNode,
  onDrillNode,
  reducedMotion,
  ramp,
  reglages = REGLAGES_ARBRE_DEFAUT,
}: RadialTreeChartProps) {
  // Scale ABSOLU du viewport — contre-scale de police (le texte garde une taille ÉCRAN constante
  // sous le `transform: scale()` du `PanZoomViewport`). Même usage que `SunburstChart`.
  const scale = useContext(PanZoomScaleContext)
  // ⭐ Story 26-13 — **`z` n'a plus aucun consommateur de rendu ici** : la révélation par rang a été
  // retirée. Il n'est plus lu que par la sonde de comptage, morte en production.
  //
  // ⚠️⚠️ **La Couronne est la surface au risque ASYMÉTRIQUE (D7).** Sur les reprs à pavage, les
  // carreaux PAVENT le plan : ne pas déborder de sa case IMPLIQUE ne pas chevaucher son voisin. Ici
  // les labels sont posés sur des points DISCRETS dans du vide — l'implication est fausse, et
  // `labelAllowedAtDepth` y jouait un rôle qu'il ne jouait nulle part ailleurs : anti-collision par
  // proxy. La garde qui reste (`fitRadialLabel` sur l'arc au plus proche voisin de même profondeur)
  // borne UNE boîte ; elle ne dit rien du chevauchement ENTRE boîtes. Mesuré non-chevauchant par
  // AC-5, sur la vue de repos ET sur une vue zoomée ; si cela régressait un jour, la réponse
  // est une anti-collision RÉELLE (rejet du label dont la boîte intersecte une boîte déjà posée,
  // balayage par longueur décroissante) — ⛔ jamais le retour d'un gate de rang.
  const z = useContext(PanZoomZoomContext)

  /**
   * Story 26-11 (T9 / AC-R14) : **transition au changement de vue, interpolée en ANGLES.** Depuis
   * `backlog-especes-vue-derivee-du-filtre-2`, le changement de vue est un re-root (double clic,
   * fil principal, vidage) et non plus un dépliage : l'identité par chemin complet est ce qui laisse
   * les nœuds communs aux deux vues glisser au lieu de disparaître.
   *
   * ⚠️ **Ce n'est pas du polish** : `computeFitWhole` recalcule le cadrage à chaque changement de
   * vue, donc sans transition le viewport SAUTE au clic et l'interaction est cassée.
   *
   * Le temps vit ici, la règle vit dans le noyau pur (`radialTreeTween.ts`) — c'est ce qui permet de
   * tester « par le plus court arc » et « les nouveaux nœuds naissent sur leur parent » sans DOM.
   * ⛔ Gaté par `reducedMotion` : on rend alors la cible directement, sans une seule frame animée
   * (risque vestibulaire — 900 nœuds qui glissent ensemble).
   */
  const [t, setT] = useState(1)
  const precedentRef = useRef<TweenNode[]>([])
  const cibleRef = useRef<TweenNode[]>([])
  const cible = useMemo(
    () => layout.nodes.map((n) => ({ id: n.data.id, angle: n.angle, radius: n.radius })),
    [layout]
  )

  /**
   * ⭐⭐ **Signature de VUE — ce qui déclenche (ou non) une transition** (code-review 26-11).
   *
   * `cible` change dès que le LAYOUT change, or le layout dérive du **rayon**, donc de la taille du
   * conteneur. Faire dépendre l'effet de `cible` rejouait donc les 420 ms de glissement à **chaque
   * cran d'un redimensionnement** : pendant un drag de fenêtre (ou l'ouverture du panneau de
   * filtres), des dizaines de ticks `ResizeObserver` relançaient chacun une transition depuis une
   * géométrie périmée — les 913 nœuds traînaient visiblement derrière leur cadre.
   *
   * On ne tweene que ce qu'AC-R14 vise : un changement de **vue**. Un re-root change les ids montés
   * et/ou les angles ; un redimensionnement ne change **que** le rayon. La signature ne retient donc
   * que les ids et les angles — le rayon en est délibérément absent, et c'est ce qui la rend
   * insensible à l'échelle.
   */
  const signatureVue = useMemo(
    () => cible.map((n) => `${n.id}@${n.angle.toFixed(4)}`).join('|'),
    [cible]
  )

  useEffect(() => {
    if (reducedMotion) {
      precedentRef.current = cible
      cibleRef.current = cible
      setT(1)
      return
    }
    // Le point de DÉPART est l'état affiché à l'instant du changement, pas la dernière cible : un
    // second clic pendant l'animation doit repartir d'où l'on en est, sinon le dessin saute en arrière.
    precedentRef.current = tweenRadial(precedentRef.current, cibleRef.current, t)
    cibleRef.current = cible
    if (precedentRef.current.length === 0) {
      setT(1)
      return
    }
    setT(0)
    let raf = 0
    const debut = performance.now()
    const pas = (now: number) => {
      const avance = Math.min((now - debut) / TWEEN_MS, 1)
      setT(avance)
      if (avance < 1) raf = requestAnimationFrame(pas)
    }
    raf = requestAnimationFrame(pas)
    return () => cancelAnimationFrame(raf)
    // ⚠️ `t` volontairement HORS des dépendances : il est lu pour figer le point de départ, et l'y
    // inscrire relancerait l'effet à chaque frame (boucle infinie).
    // ⚠️ `cible` aussi : c'est `signatureVue` qui décide s'il y a transition (cf. ci-dessus), et la
    // valeur fraîche de `cible` est lue dans le corps. L'y remettre ré-annulerait l'immunité au
    // redimensionnement. Résidu connu et borné : après un resize SANS changement de vue, la
    // prochaine transition part des rayons d'avant le resize — un réajustement d'échelle de 420 ms
    // au premier re-root qui suit, sans traînée ni saut de cadre.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signatureVue, reducedMotion])

  // Positions AFFICHÉES : la cible en régime permanent, l'interpolation pendant la transition.
  const anime = useMemo(() => {
    if (t >= 1) return null
    const m = new Map<string, TweenNode>()
    for (const n of tweenRadial(precedentRef.current, cible, t)) m.set(n.id, n)
    return m
  }, [cible, t])

  const { nodes: nodesBruts, links: linksBruts, pasAnneau } = layout
  const nodes = useMemo(() => {
    if (!anime) return nodesBruts
    return nodesBruts.map((n) => {
      const a = anime.get(n.data.id)
      if (!a) return n
      // Projection cartésienne recalculée DEPUIS l'angle interpolé — jamais l'inverse (AC-R14).
      return { ...n, angle: a.angle, radius: a.radius, x: a.radius * Math.sin(a.angle), y: -a.radius * Math.cos(a.angle) }
    })
  }, [nodesBruts, anime])

  // ⚠️ Les LIENS doivent suivre les nœuds pendant la transition, sinon le dessin se DÉCHIRE : les
  // points glissent le long de leur couronne pendant que les branches restent accrochées à leurs
  // anciennes positions. Le chemin est donc re-tracé depuis les angles interpolés — avec la même
  // fonction hand-rollée qu'en régime permanent, pour qu'aucune géométrie ne diverge.
  const links = useMemo(() => {
    if (!anime) return linksBruts
    return linksBruts.map((l) => {
      const s = anime.get(l.source.data.id)
      const c = anime.get(l.target.data.id)
      if (!s || !c) return l
      return { ...l, path: linkRadialPath(s.angle, s.radius, c.angle, c.radius) }
    })
  }, [linksBruts, anime])

  // Couleurs pré-calculées, keyées par identité de nœud — `colorForNode` coûte O(|ramp|) + une
  // recherche binaire de gamut PAR APPEL ; à 913 nœuds × 2 rôles × chaque survol, ce serait le
  // poste dominant. Même filet anti-jank que `SunburstChart` (`fills`).
  //
  // ⚠️⚠️ **Dépendance sur `nodesBruts`, JAMAIS sur `nodes`** (code-review 26-11). `nodes` change
  // d'identité à CHAQUE frame de la transition de vue (il porte les positions interpolées) : la
  // mémo se serait invalidée ~25 fois en 420 ms, soit 913 × 2 `colorForNode` par frame — dont le rôle
  // `'node'` fait une recherche binaire de gamut OkLCh. Le filet anti-jank aurait produit exactement
  // le jank qu'il prétend éviter, et seulement pendant l'animation, là où c'est le plus coûteux. Une
  // couleur ne dépend que de `level`/`classeIndex`/`siblingIndex` — jamais d'une position.
  const couleurs = useMemo(() => {
    const m = new Map<string, { node: string; link: string }>()
    for (const n of nodesBruts) {
      m.set(n.data.id, {
        node: colorForNode(n.data, ramp, 'node', reglages),
        link: colorForNode(n.data, ramp, 'link', reglages),
      })
    }
    return m
  }, [nodesBruts, ramp, reglages])

  /**
   * ⭐ Story 26-13 — **pré-passage de décision, miroir des trois autres SVG**, indexé par `id` (et
   * non par position) : la Couronne rend ses labels dans un SECOND `map`, après celui des nœuds.
   *
   * ⚠️ **La racine du DESSIN est exclue des candidats RADIAUX, et c'est structurel.** C'est `Vivant`
   * (jamais écrit) en vue multi-règne, sinon un taxon : la racine zoomée, ou, sur une instance
   * mono-règne, le premier taxon qui se ramifie (repli des chaînes, `radialChaines.ts`). Un nœud au
   * rayon 0 n'a pas d'angle : `radialLabelPlacement` ne sait pas l'écrire le long d'un rayon (C3).
   * Depuis `backlog-couronne-labels-1` (D1-3), un centre-taxon est écrit À L'HORIZONTALE par le
   * titre central (`titreCentre`), HORS de ce pré-passage. L'y inclure poserait `pile[0] = false`
   * dans `appliquerParente`, ce qui masquerait TOUS ses enfants : un écran sans un mot, en silence.
   * Le critère est donc la profondeur DANS LA VUE (`depth === 0`), plus `!d.id`.
   *
   * ⭐ **Le mot doit TENIR, sinon on ne l'écrit pas** — correctif issu de la revue navigateur
   * d'AC-R10. `d3.tree()` répartit l'angle par nombre de feuilles : les classes des branches pauvres
   * en espèces (Champignons, Plantes sur une base réelle) sont séparées de quelques dixièmes de degré, et
   * la Couronne empilait leurs noms en une colonne illisible au centre du dessin. On mesure donc la
   * place réelle avec `fitRadialLabel`, à la taille de RÔLE (story `backlog-couronne-labels-2`) :
   *  · `length` = la course radiale du rôle : `LABEL_RUN` en frange (bornée par la place au cadre à
   *    la position de base, `courseFrangeBase`), l'espace jusqu'à l'anneau suivant
   *    (`pasAnneau − 2 × LABEL_GAP`) pour un nœud intérieur. Bornée ainsi, la boîte d'un
   *    parent ne peut plus atteindre celle de son enfant colinéaire : le recouvrement ancêtre et
   *    descendant est géométriquement impossible ;
   *  · `cross`  = l'arc entre le nœud et son plus proche voisin de même profondeur.
   * Le tout en px ÉCRAN au zoom courant : un zoom avant allonge la course et déplie les abréviations.
   *
   * Story `backlog-couronne-labels-3` (D3-2, D3-3) : dans une fratrie mixte (`fratrieMixte`, posé
   * après repli), le rang s'écrit en seconde ligne, avec les mêmes axes que le libellé. Il est décidé
   * AVANT l'anti-collision : la boîte posée est celle du bloc à deux lignes qui sera peint.
   */
  const labels = useMemo(() => {
    const candidats = nodesBruts.filter((n) => n.data.id && n.depth !== 0)
    const courseInterieure = Math.max((Number.isFinite(pasAnneau) ? pasAnneau : 0) - 2 * LABEL_GAP, 0)
    // Story `backlog-couronne-labels-4` (D4-4) : à la position de base (`scale ≤ 1`), un libellé de
    // frange court au plus jusqu'au cadre ; zoomé, le cadre est une fenêtre, la course est entière.
    const aLaBase = scale <= 1 + 1e-9
    const courseFrange = (id: string) =>
      aLaBase ? Math.min(LABEL_RUN, courseFrangeBase?.get(id) ?? LABEL_RUN) : LABEL_RUN
    const course = (n: (typeof candidats)[number]) => (n.isLeaf ? courseFrange(n.data.id!) : courseInterieure) * scale
    const fits = candidats.map((n) =>
      // AC1/AC2 — source unique du libellé ; le bucket dit quel RANG manque.
      fitRadialLabel(
        libelleNoeudTaxo(n.data.name, n.data.coord?.rang ?? null, n.data.isUnknown),
        COURONNE_POLICE_ECRAN[n.isLeaf ? 'frange' : 'interieur'],
        course(n),
        n.angleGap * n.radius * scale
      )
    )
    // Pas de place : rang omis, l'infobulle et le Tableau le portent.
    const rangs = candidats.map((n, k): RangDecide | null => {
      const d = n.data
      const texte = d.coord ? rangAEcrire({ fratrieMixte: d.fratrieMixte, isUnknown: d.isUnknown, coord: d.coord }) : null
      if (!texte || !fits[k].visible) return null
      const fit = fitRangDessous({ longueur: course(n), epaisseur: n.angleGap * n.radius * scale }, fits[k].fontScreen, texte)
      return fit && { ...fit, texte }
    })

    // ── 2. Anti-collision RÉELLE (AC-5, D7) — propre à la Couronne, cf. `radialLabelCollision.ts`.
    // Les boîtes sont construites avec la géométrie EFFECTIVEMENT rendue plus bas (flip compris) :
    // toute divergence entre les deux ferait rejeter des labels qui ne se touchent pas, ou en
    // laisser passer qui se recouvrent.
    const boites = candidats.map((n, k) => {
      if (!fits[k].visible) return null
      // ⛔ `radialLabelPlacement` rend des attributs FINAUX (contre-rotation comprise) : la boîte
      // se construit avec EXACTEMENT ce que le `<text>` peindra plus bas, sans recomposition. Toute
      // divergence entre les deux ferait rejeter des labels qui ne se touchent pas — ou en laisser
      // passer qui se recouvrent.
      const p = radialLabelPlacement(n.angle, n.radius)
      const fontSvg = fits[k].fontScreen / scale
      const largeurNom = largeurTexteSvg(fits[k].text, fontSvg)
      const rang = rangs[k]
      return {
        x: n.x,
        y: n.y,
        rotateDeg: p.rotateDeg,
        dx: p.dx,
        anchor: p.anchor,
        // D3-3 : avec le rang, la boîte est celle du bloc, centré sur le rayon du nœud (`yBloc`).
        largeur: rang ? Math.max(largeurNom, largeurTexteSvg(rang.texte, rang.fontScreen / scale)) : largeurNom,
        hauteur: rang ? hauteurDeuxLignes(fits[k].fontScreen, rang) / scale : fontSvg,
        depth: n.depth,
        cheminId: n.data.id,
      }
    })

    // ── 3. Anti-collision et parenté, itérées JUSQU'AU POINT FIXE (AC-5 + AC-7).
    //
    // ⭐⭐ **Pourquoi une boucle et pas deux passes.** La parenté s'applique APRÈS la collision — un
    // parent rejeté pour collision doit entraîner ses enfants, sinon on rétablit le « nom sans
    // repère » que la parenté existe pour empêcher. Mais en une seule passe, un label que la parenté
    // va tuer a DÉJÀ pris sa place dans le glouton et en a évincé un autre : sa boîte reste posée
    // alors que son texte ne sera jamais peint. Résultat mesuré en revue adverse (26-13) : **deux
    // labels perdus au lieu d'un**, et un trou visuel là où le second tenait parfaitement — l'exact
    // contraire de ce que l'ordre de priorité `(profondeur ↑, largeur ↓)` cherchait à obtenir.
    //
    // On rejoue donc le glouton sans les boîtes FANTÔMES, jusqu'à ce que le jeu se stabilise.
    // ⚠️ **La terminaison est structurelle, pas empirique** : le masque ne fait que perdre des
    // candidats (jamais en regagner), donc la boucle s'arrête en au plus `candidats.length` tours —
    // en pratique deux (le second ne fait que constater). Ne pas la réécrire en `while (true)` sans
    // ce raisonnement : c'est lui, la borne.
    const depths = candidats.map((n) => n.depth)
    let masque = boites
    let ecrits: boolean[] = []
    for (;;) {
      ecrits = appliquerParente(depths, rejeterCollisions(masque))
      const suivant = masque.map((b, k) => (ecrits[k] ? b : null))
      if (suivant.every((b, k) => (b === null) === (masque[k] === null))) break
      masque = suivant
    }

    const parId = new Map<string, { fit: (typeof fits)[number]; rang: RangDecide | null; ecrit: boolean }>()
    candidats.forEach((n, k) => parId.set(n.data.id!, { fit: fits[k], rang: rangs[k], ecrit: ecrits[k] }))
    return parId
    // ⚠️⚠️ **Dépendance sur `nodesBruts`, JAMAIS sur `nodes`** — même piège que la mémo `couleurs`
    // ci-dessus, et il mord plus fort ici. `nodes` porte les positions INTERPOLÉES : il change
    // d'identité à chaque frame de la transition de vue, ce qui rejouerait tout le glouton
    // ~25 fois en 420 ms sur des positions transitoires. Le jeu de labels retenu se mettrait à
    // clignoter pendant l'animation — un nom pris puis rendu selon que sa boîte croise ou non une
    // voisine EN MOUVEMENT. Le verdict d'étiquetage se prend sur la vue CIBLE, une fois ; la
    // position, elle, reste interpolée au rendu (le `<text>` lit `nodes`, la décision lit cette
    // mémo par `id`). ⛔ Ne pas « corriger » en repassant à `nodes` pour « suivre l'animation » :
    // c'est précisément ce qu'il ne faut pas suivre.
    // `pasAnneau` change avec la profondeur de la VUE : il est relu à chaque layout.
  }, [nodesBruts, pasAnneau, scale, courseFrangeBase])

  // Story `backlog-couronne-labels-1` (D1-3) : le titre HORIZONTAL du centre, hors du pré-passage
  // de collision (le centre n'est pas un candidat radial, `pile[0]` y masquerait tout l'écran).
  // Décidé sur la vue CIBLE (`nodesBruts`), comme les verdicts d'étiquetage.
  const titre = useMemo(() => titreCentre(nodesBruts.find((n) => n.depth === 0)?.data ?? null), [nodesBruts])

  // Story 26-13 (S0) — sonde de comptage, morte en production. Voir `labelStatsProbe.ts`.
  const stats = createLabelStatsAccu()
  useLabelStatsProbe('radial', z, scale, stats)

  const hasSelection = !!activeSelection
  const innerW = Math.max(width - margin.left - margin.right, 0)
  const innerH = Math.max(height - margin.top - margin.bottom, 0)

  if (!nodes.length || innerW <= 0 || innerH <= 0) {
    return <svg width={Math.max(width, 0)} height={Math.max(height, 0)} aria-hidden="true" focusable="false" />
  }

  // Centre de la couronne = centre de la boîte INTÉRIEURE (marges déduites) — sinon les labels
  // longs d'un côté décentreraient visuellement le dessin.
  const cx = margin.left + innerW / 2
  const cy = margin.top + innerH / 2

  // Story `backlog-couronne-labels-1` : un nœud dessiné est actif si la sélection le désigne, LUI ou
  // un maillon que le repli lui a fait absorber (`chaine`). Sans le second terme, une sélection posée
  // ailleurs (Tableau, URL, autre représentation) sur un maillon replié n'allumait aucun nœud, et
  // l'estompage éteignait tout le dessin. Sous la garde du repli, maillon et nœud dessiné couvrent les
  // mêmes espèces : l'allumer dit la vérité.
  const designe = (c: SupraCoord | null | undefined) =>
    !!activeSelection && c?.rang === activeSelection.rang && c?.lbNom === activeSelection.lbNom
  const estActif = (n: RadialDatum) => designe(n.coord) || !!n.chaine?.some((m) => designe(m.coord))

  /**
   * ⭐⭐ **Interactions PARTAGÉES entre le point d'un nœud et son NOM** (26-11quater). Le label
   * devient une cible au même titre que le point : clic = filtre TOGGLE, double-clic = re-root,
   * survol = infobulle. Rigoureusement les mêmes gestes, produits par la même fonction — deux
   * copies divergeraient (un `onDoubleClick` oublié sur le texte serait invisible à l'œil et muet
   * au compilateur).
   *
   * ⭐ **Pourquoi la Couronne et elle seule.** Les 4 reprs à pavage neutralisent leurs labels
   * (`pointerEvents="none"`), à raison : leur nom est posé SUR sa case, déjà cliquable, et le
   * laisser réactif lui ferait voler les événements du `<rect>` qu'il recouvre. Ici la géométrie
   * est l'inverse — *« des nœuds discrets dans du vide »* : le point mesure 1,5 à 3,5 px
   * (`NODE_RADIUS_BY_LEVEL`) et le nom est posé À CÔTÉ, dans le vide. Viser une famille demandait
   * une précision au pixel. Même règle (« la cible est ce que l'œil désigne »), géométrie
   * différente.
   *
   * ⚠️ **La surface du halo fait partie de la cible, et c'est un bénéfice, pas un effet de bord** :
   * c'est ce qui rend un nom de famille en petite police réellement pointable. Depuis les deux passes
   * (story `backlog-halo-labels-zoom-trois-moteurs`, D4), le halo est peint par un AUTRE `<text>`,
   * placé sous tous les textes et neutralisé (`pointerEvents="none"`). La cible reste le texte de la
   * seconde passe, qui porte un contour TRANSPARENT de 4 px d'écran (`cibleLabelStrokeWidth`, la
   * largeur de la cible d'avant les deux passes, jamais moins que le halo) : `pointer-events`
   * vaut `visiblePainted` par défaut, et un `stroke` transparent est une peinture au sens de la
   * spec : la zone atteignable épouse donc toujours le texte ÉPAISSI.
   *
   * ⚠️ Le drag du viewport n'est pas gêné : `PanZoomViewport` filtre déjà le clic post-drag par son
   * `onClickCapture` — même chemin que pour les points, rien de spécifique ici.
   */
  const interactions = (d: RadialDatum, depth: number) => {
    const actif = estActif(d)
    // Story `backlog-filtres-especes-10` (AC6) : un nœud éteint par les filtres n'est ni filtrable
    // ni forable ; le survol reste (l'infobulle dit « 0 sur 61 »).
    const cliquable = !d.isUnknown && d.coord !== null && etatNoeud(d) === 'actif'
    // ⚠️ Le câblage fait partie de la forabilité (`cursorForNode`) : sans handler, un curseur qui
    // promettrait un double clic serait un mensonge.
    const forable = cliquable && !!onDrillNode && estForableCouronne(d, depth === 0)
    return {
      cursor: cursorForNode(cliquable, forable),
      handlers: {
        // Story `backlog-especes-vue-derivee-du-filtre-2` (AC2) : MIROIR de la garde de
        // `PartitionChart` / `SunburstChart` : le second `click` d'un double clic (`detail === 2`)
        // n'est plus un toggle, il retirait le filtre que le premier venait de poser. `detail` 0
        // (clavier, `fireEvent`) et 1 passent : le simple clic reste instantané.
        onClick: cliquable
          ? (e: React.MouseEvent<SVGElement>) => {
              if (e.detail > 1) return
              onFilterNode(actif ? null : d.coord)
            }
          : undefined,
        // Double-clic = SÉLECTIONNER ET EXPLORER : un même geste, une même signification, sur les
        // trois représentations navigables.
        onDoubleClick: forable ? () => onDrillNode!(d) : undefined,
        onMouseEnter: (e: React.MouseEvent<SVGElement>) => onHoverNode?.(d, e.clientX, e.clientY),
        onMouseMove: (e: React.MouseEvent<SVGElement>) => onHoverNode?.(d, e.clientX, e.clientY),
        onMouseLeave: (e: React.MouseEvent<SVGElement>) => onHoverNode?.(null, e.clientX, e.clientY),
      },
    }
  }

  // Labels ÉCRITS, placés UNE fois, lus par les deux passes de peinture (halos, puis textes), voir
  // le bloc LABELS du rendu. Décidés dans le pré-passage `labels` : ici on ne fait que placer.
  const labelsEcrits = nodes.flatMap((n) => {
    const d = n.data
    // La racine du dessin : jamais un libellé radial (C3, cf. le pré-passage) ; un centre-taxon a
    // son titre horizontal (`lignesTitre`).
    if (!d.id || n.depth === 0) return []
    const decision = labels.get(d.id)
    // ⚠️ **La grandeur notée est l'axe CONTRAIGNANT, pas l'axe d'écriture** — divergence
    // assumée avec les trois autres surfaces, et c'est un fait de géométrie : sur la Couronne
    // l'axe d'écriture est une constante par rôle et par vue (`LABEL_RUN` en frange, le pas
    // d'anneau à l'intérieur), donc son histogramme serait dégénéré.
    // Ce qui décide ici est l'arc entre voisins : c'est l'axe perpendiculaire qui s'effondre
    // (une épaisseur sous `taille de rôle / HEIGHT_FILL` masque le nom).
    noteLabel(stats, n.depth, n.isLeaf, n.angleGap * n.radius * scale, !!decision?.ecrit)
    if (!decision?.ecrit) return []
    const { fit, rang } = decision
    const p = radialLabelPlacement(n.angle, n.radius)
    return [
      {
        d,
        fit,
        depth: n.depth,
        // Story `backlog-couronne-labels-3` (D3-2) : le contenu du `<text>`, lu par les deux passes.
        // Avec le rang, les deux `<tspan>` portent la position (`x` absolu, dans le repère tourné :
        // c'est le `dx` du libellé seul) ; `yBloc` recentre le bloc, dont les deux polices diffèrent,
        // sur le rayon du nœud, là où sa boîte de collision est posée.
        contenu: {
          texte: fit.text,
          rang,
          x: p.dx,
          y: rang ? (fit.fontScreen - rang.fontScreen) / 4 / scale : 0,
          scale,
        },
        // Ce qui est COMMUN aux deux passes, écrit une seule fois : le halo ne peut pas se
        // décaler de sa lettre.
        commun: {
          transform: `translate(${n.x},${n.y}) rotate(${p.rotateDeg})`,
          // ⛔ `dx` et `textAnchor` sortent TELS QUELS du noyau pur : le composant ne re-décide
          // rien, et surtout il ne « compense » PAS la contre-rotation de 180° — elle est déjà
          // dans `p.rotateDeg`, et le décalage est déjà exprimé dans le repère tourné. C'est
          // cette compensation en double qui retournait tout l'hémisphère gauche.
          // Avec le rang, ils passent sur les `<tspan>` (`contenu`) : posés aussi sur le `<text>`,
          // ils s'ajouteraient au premier caractère.
          ...(rang ? {} : { dx: p.dx, dy: '0.31em' }),
          textAnchor: p.anchor,
          // Police à taille ÉCRAN constante : on contre-scale (cf. `SunburstChart`).
          fontSize: fit.fontScreen / scale,
          // 400 → 500 sur les rangs profonds (revue navigateur 26-11bis) : épaissir les fûts
          // apporte plus de lisibilité sur fond bruité qu'un halo plus large, et sans le coût
          // de bouchage des contre-formes. Le tronc garde sa graisse de titre.
          fontWeight: d.level <= LABEL_BOLD_MAX_LEVEL ? 600 : 500,
        },
      },
    ]
  })

  // Story `backlog-couronne-labels-1` (D1-3) : le titre du centre, écrit à l'HORIZONTALE sous le
  // point central (qui reste visible et cliquable), surtitre au-dessus du titre. Placé une fois, lu
  // par les deux passes de peinture, comme les libellés radiaux. Police à taille ÉCRAN constante.
  const centre = titre ? nodes.find((n) => n.depth === 0) : undefined
  const lignesTitre: Array<{ texte: string; fontScreen: number; surtitre: boolean; y: number }> = []
  if (centre && titre) {
    const rayonPoint = NODE_RADIUS_BY_LEVEL[Math.min(centre.data.level, NODE_RADIUS_BY_LEVEL.length - 1)]
    let y = centre.y + rayonPoint + TITRE_ECART_POINT / scale
    const poser = (texte: string, fontScreen: number, surtitre: boolean) => {
      const hauteur = (fontScreen * TITRE_INTERLIGNE) / scale
      lignesTitre.push({ texte, fontScreen, surtitre, y: y + hauteur / 2 })
      y += hauteur
    }
    titre.surtitre.forEach((s) => poser(s, SURTITRE_FONT_SCREEN, true))
    poser(titre.titre, COURONNE_POLICE_ECRAN.titre, false)
  }
  const couleurTitre = centre
    ? couleurLibelleHalo(
        etatNoeud(centre.data) === 'eteint' ? ETEINT_LABEL : teinteLabel(centre.data, ramp, reglages) || LABEL_NEUTRAL,
        hasSelection && !estActif(centre.data),
      )
    : LABEL_NEUTRAL
  const attributsLigne = (l: (typeof lignesTitre)[number]) => ({
    x: centre!.x,
    y: l.y,
    dy: '0.35em',
    textAnchor: 'middle' as const,
    fontSize: l.fontScreen / scale,
    fontWeight: l.surtitre ? 500 : 600,
    ...(l.surtitre ? { fontVariant: 'small-caps' } : {}),
  })

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
      focusable="false"
      /**
       * ⭐⭐ **`overflow: visible` — le SVG NE CLIPPE PAS ses propres labels** (revue navigateur
       * 26-11ter). Défaut du bug : sur une branche dépliée, les noms de familles étaient tranchés
       * net **au milieu de l'écran**, sur une horizontale qui n'était le bord d'aucun cadre.
       *
       * Les labels de frange sont posés au rayon de leur nœud puis courent vers l'EXTÉRIEUR du
       * disque (`LABEL_GAP` + jusqu'à `LABEL_RUN`) : ils sortent de la boîte `width × height` **par
       * construction**, et un `<svg>` la clippe par défaut. Ce n'est donc pas réparable par la
       * marge — `ESPECES_RADIAL_MARGINS` vaut 10 px depuis 26-11bis, et l'augmenter annulerait le
       * « collé aux bords » tranché devant l'écran.
       *
       * ⚠️ **Ce qui rendait la coupe VISIBLE est l'overscroll du pan** : `DEFAULT_OVERSCROLL_RATIO
       * = 0,25` autorise `ty` jusqu'à +25 % de la hauteur du viewport, donc le bord du SVG **entre
       * dans le champ** et se met à trancher le dessin. Sans overscroll il coïnciderait toujours
       * avec le bord de la fenêtre, et le rognage serait indiscernable d'un « pane pour aller le
       * chercher ». C'est l'interaction des deux qui fait le défaut, et elle n'apparaît sur aucun
       * test qui ne les monte pas ensemble.
       *
       * ⛔ **Le clip légitime reste celui du VIEWPORT** (`PanZoomViewport`, `overflow-hidden`) :
       * c'est la fenêtre de pan/zoom, elle doit couper, et rien ne fuit hors du cadre. Celui du
       * `<svg>` était une SECONDE coupe, plus petite et arbitraire. ⚠️ Ne pas le « rétablir pour
       * la propreté » : garde-fou `RadialTreeChart.clip.test.tsx`, dont le premier cas mesure
       * qu'il y a bien des labels dehors à couper.
       *
       * ⭐ Depuis `backlog-couronne-labels-4`, **le clip du viewport ne coupe plus rien à la
       * position de base** : le rayon laisse aux noms de frange leur place au cadre
       * (`cadrageCouronne.ts`). Il ne coupe qu'après un pan ou un zoom du visiteur, où le cadre
       * est une fenêtre. Le débord hors de la boîte du `<svg>` reste, lui, possible dès qu'on
       * pane (overscroll) : `overflow="visible"` garde tout son objet.
       */
      overflow="visible"
      style={{ display: 'block', overflow: 'visible' }}
    >
      <g transform={`translate(${cx},${cy})`}>
        {/* ── LIENS ── Rendus EN PREMIER : ils passent sous les nœuds et sous les labels. Ils
            portent la teinte parce que ce sont eux qui ont de la LONGUEUR, donc de la matière
            colorée (ADR-26-17) ; la couleur est prise sur la CIBLE, ce qui fait de chaque branche
            un dégradé qui s'éclaircit du centre vers la frange. */}
        <g fill="none">
          {links.map((l) => {
            // ⭐⭐ **On ne relie que ce que l'on DESSINE** (rapport porteur, revue navigateur). La
            // racine synthétique `Vivant` n'est pas un taxon : le rendu des nœuds l'écarte déjà
            // (`if (!d.id) return null` plus bas). Peindre malgré tout les liens qui en PARTENT
            // laissait des traits accrochés à un point qui n'existe pas — au centre EXACT du
            // dessin, puisque `d3.tree()` place `depth = 0` au rayon 0.
            //
            // ⚠️ **Ce n'est pas une curiosité du mono-règne, seulement son cas le plus criant** :
            // sur une instance dont le périmètre ne retient qu'Animalia, c'est un unique segment
            // qui part de rien. À plusieurs règnes les mêmes traits convergent en ÉTOILE vers ce
            // même vide, et on y lit un moyeu là où aucun taxon ne se tient. Corrigé pour tous les
            // tenants, pas seulement pour celui qui l'a vu. ⛔ Ne pas conditionner au nombre de
            // règnes : la règle est « une extrémité invisible ⇒ pas de trait », pas un seuil.
            // Garde-fou : `RadialTreeChart.lienRacine.test.tsx` (les deux configurations).
            // ⚠️ En vue ZOOMÉE la racine est un taxon, DESSINÉ au centre (C3) : ses liens sont
            // tracés, la règle est respectée puisque l'extrémité est visible.
            if (!l.source.data.id) return null
            // Story `backlog-filtres-especes-10` : le lien vers un nœud éteint perd sa teinte.
            const lienEteint = etatNoeud(l.target.data) === 'eteint'
            return (
              <path
                key={`lk:${l.target.data.id}`}
                d={l.path}
                stroke={lienEteint ? ETEINT_COULEUR : couleurs.get(l.target.data.id)!.link}
                strokeOpacity={lienEteint ? LINK_OPACITY * ETEINT_OPACITY : LINK_OPACITY}
                // Poids du trait en espace ÉCRAN : sous le `scale()` du viewport, un trait scalé
                // remonterait à pleine puissance en même temps que tout le reste et la convergence
                // centrale redeviendrait une bouillie au zoom. Même discipline que les 4 reprs à
                // pavage. ⛔ Exprimé en unités UTILISATEUR (`largeurTraitEcran`), JAMAIS par
                // `vector-effect: non-scaling-stroke`, faux dans les trois moteurs sous le `scale()`
                // CSS du viewport (story `backlog-halo-labels-zoom-trois-moteurs`, D2).
                strokeWidth={largeurTraitEcran(LINK_WIDTH, scale)}
                strokeLinecap="round"
              />
            )
          })}
        </g>

        {/* ── NŒUDS ── Points DISCRETS dans du vide : c'est ce qui distingue la Couronne du
            Rayonnement (surface pleine vs vide structuré). Pleine saturation — ce sont des accents
            ponctuels qui doivent trancher sur leur propre lien. */}
        {nodes.map((n) => {
          const d = n.data
          if (!d.id) return null // racine synthétique `Vivant` : jamais rendue (ce n'est pas un taxon)
          const actif = estActif(d)
          // Story `backlog-filtres-especes-10` (AC1, mode griser) : gris neutre, atténué, désactivé.
          const eteint = etatNoeud(d) === 'eteint'
          const r = NODE_RADIUS_BY_LEVEL[Math.min(d.level, NODE_RADIUS_BY_LEVEL.length - 1)]
          const inter = interactions(d, n.depth)
          return (
            <g
              key={d.id}
              data-node-key={d.coord ? `${d.coord.rang}:${d.name}` : undefined}
              data-active={actif ? 'true' : undefined}
              {...attributsNoeud(d)}
              {...inter.handlers}
              style={{ cursor: inter.cursor }}
            >
              <circle
                cx={n.x}
                cy={n.y}
                r={r}
                // D1-1/D1-5 : couleur OPAQUE, pré-mélangée sur le fond de page (une couche).
                fill={couleurPeinte(
                  eteint ? ETEINT_COULEUR : couleurs.get(d.id)!.node,
                  eteint ? ETEINT_OPACITY : hasSelection && !actif ? DIMMED_OPACITY : 1,
                  PAGE_BACKGROUND,
                )}
                // AC-R11 — affordance AVANT le clic : un nœud dont la descendance n'est pas montée
                // porte un anneau plus épais. Le nœud actif porte l'accent (rôle d'ÉTAT).
                // AC-R11 — affordance AVANT le clic, en DEUX crans : un anneau signale « il y a
                // quelque chose dessous », un anneau ÉPAIS signale « et ça ne tiendra pas en une
                // fois ». Le nœud actif l'emporte (rôle d'ÉTAT, `--color-accent`).
                stroke={actif ? 'var(--color-accent)' : d.hasHiddenChildren ? (eteint ? ETEINT_COULEUR : couleurs.get(d.id)!.link) : 'none'}
                // Anneau en px ÉCRAN, exprimé en unités utilisateur (D2) : le rayon, lui, grossit avec
                // le zoom comme tout le dessin.
                strokeWidth={largeurTraitEcran(
                  actif
                    ? 2.5
                    : !d.hasHiddenChildren
                      ? 0
                      : seraTronque(d.subtreeSize)
                        ? 2.5
                        : 1.25,
                  scale
                )}
                style={{
                  // ⛔ Pas de `stroke-width` ici : l'anneau dépend du `scale` (`largeurTraitEcran`),
                  // une transition repartirait à chaque palier de zoom, en retard sur le transform.
                  transition: reducedMotion ? 'none' : 'fill 150ms ease',
                }}
              />
            </g>
          )
        })}

        {/* ── LABELS ── Rendus EN DERNIER (au-dessus des liens). Un nom s'écrit si et seulement s'il
            tient dans sa place mesurée, à la taille de son rôle (`fitRadialLabel`), et que son
            parent monté l'est aussi.

            ⭐⭐ **Deux passes : tous les halos, PUIS tous les textes** (story
            `backlog-halo-labels-zoom-trois-moteurs`, D4). Label après label, le halo du nom N+1
            recouvrait les lettres du nom N dès que deux noms se touchaient, mesuré en pixels dans
            les trois moteurs. Le placement est calculé UNE fois (`labelsEcrits`) et lu par les deux. */}
        {/* Passe 1 : les HALOS seuls, sous tous les textes, hors de toute cible. */}
        <g data-passe="halo" aria-hidden="true" pointerEvents="none">
          {labelsEcrits.map(({ d, fit, contenu, commun }) => (
            <text
              key={`lh:${d.id}`}
              {...commun}
              fill="none"
              stroke={LABEL_HALO}
              // Halo en unités UTILISATEUR, proportionnel à la police écran (D1, D5). ⛔ Jamais
              // `vector-effect: non-scaling-stroke` (spike P1 : faux dans les trois moteurs).
              strokeWidth={haloStrokeWidth(scale, fit.fontScreen)}
              strokeOpacity={LABEL_HALO_OPACITY}
              // `round` : le `miter` par défaut fait des éperons sur les angles des glyphes (D3).
              strokeLinejoin="round"
              strokeLinecap="round"
              style={{ userSelect: 'none' }}
            >
              <LibelleEtRang {...contenu} />
            </text>
          ))}
          {lignesTitre.length > 0 && (
            <g data-titre-centre="">
              {lignesTitre.map((l, i) => (
                <text
                  key={`th:${i}`}
                  {...attributsLigne(l)}
                  fill="none"
                  stroke={LABEL_HALO}
                  strokeWidth={haloStrokeWidth(scale, l.fontScreen)}
                  strokeOpacity={LABEL_HALO_OPACITY}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  style={{ userSelect: 'none' }}
                >
                  {l.texte}
                </text>
              ))}
            </g>
          )}
        </g>
        {/* Passe 2 : les TEXTES, par-dessus tous les halos. Ce sont EUX les cibles. */}
        <g data-passe="texte">
          {labelsEcrits.map(({ d, contenu, depth, commun }) => {
            const inter = interactions(d, depth)
            return (
              <text
                key={`lb:${d.id}`}
                // ⚠️ **Aucun `data-node-key` ici** — cette clé est la sonde du test paramétrique
                // de contrat (`querySelector`) et du garde-fou de parité (qui itère sur
                // `g[data-node-key]` et COMPTE). La poser une 2ᵉ fois pour le même nœud les
                // dédoublerait en silence. L'interactivité n'a besoin que de handlers.
                {...inter.handlers}
                {...commun}
                // D1-5 : la teinte posée sur le halo blanc, pré-mélangée seulement si elle garde le
                // seuil de lisibilité ; plus aucune opacité de texte.
                fill={couleurLibelleHalo(
                  etatNoeud(d) === 'eteint' ? ETEINT_LABEL : teinteLabel(d, ramp, reglages) || LABEL_NEUTRAL,
                  hasSelection && !estActif(d),
                )}
                // Contour TRANSPARENT : il ne peint rien, mais il est une peinture au sens de
                // `visiblePainted` : la cible garde la surface du texte ÉPAISSI (voir
                // `interactions`). Largeur CONSTANTE de 4 px d'écran, celle de la cible d'avant les
                // deux passes, et non celle du halo peint (2 px sous 10 px de police) : voir
                // `cibleLabelStrokeWidth`.
                stroke="transparent"
                strokeWidth={cibleLabelStrokeWidth(scale)}
                strokeLinejoin="round"
                // ⛔ **`pointerEvents="none"` ABSENT ici, et conservé dans les 4 reprs à pavage.**
                // Le défaut `visiblePainted` fait épouser la cible au texte + sa surface de halo.
                // Le poser rendrait les noms de familles à nouveau impointables sans que rien ne
                // casse visiblement — garde-fou : `RadialTreeChart.labelCible.test.tsx`.
                style={{ userSelect: 'none', cursor: inter.cursor }}
              >
                <LibelleEtRang {...contenu} />
              </text>
            )
          })}
          {/* Le titre central n'ajoute AUCUN geste (D1-6) : le point central, dessous, reste la cible. */}
          {lignesTitre.length > 0 && (
            <g data-titre-centre="" pointerEvents="none">
              {lignesTitre.map((l, i) => (
                <text key={`tt:${i}`} {...attributsLigne(l)} fill={couleurTitre} style={{ userSelect: 'none' }}>
                  {l.texte}
                </text>
              ))}
            </g>
          )}
        </g>
      </g>
    </svg>
  )
}

// `React.memo` — le wrapper porte l'état tooltip (`useOverlayTooltip`), qui se met à jour à CHAQUE
// `mousemove`. Sans mémo, ce composant se re-rendrait par pixel de survol et re-calculerait 913
// placements de label + 912 chemins de Bézier. Mêmes précautions que `SunburstChart` : toutes les
// props passées par le wrapper sont référentiellement stables pendant le survol.
export default React.memo(RadialTreeChart)
