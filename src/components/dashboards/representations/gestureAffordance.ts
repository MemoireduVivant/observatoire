// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-7 : **point de vérité unique de l'AFFORDANCE des gestes** de l'Empilement (`icicle`),
 * du Rayonnement (`sunburst`) et, depuis `backlog-especes-vue-derivee-du-filtre-2`, de la
 * Couronne (`radial`) : les valeurs de curseur et les textes qui annoncent le double-clic
 * (drill-down) et la molette (zoom).
 *
 * ⚠️ **Aucune capacité n'est livrée ici** : le double-clic existe depuis
 * `backlog-especes-repr-polish` (Commit 5), le pan/zoom depuis `prep-postEpic10-2`. Les deux
 * étaient **invisibles** — *« une fonctionnalité livrée, testée et invisible a une valeur de
 * zéro »*. Ce module ne code pas un geste, il le rend **annonçable**.
 *
 * ⚠️ **Depuis `backlog-especes-vue-derivee-du-filtre-1` (2026-09-29), le double-clic SÉLECTIONNE
 * ET EXPLORE** : il pose le filtre (fil principal, KPI, liste d'espèces) et la racine de la vue.
 * Ce n'est plus un re-root purement visuel, et les textes ci-dessous le disent.
 *
 * ⚠️ **Module de PRÉSENTATION, délibérément séparé de `partitionLayout.ts`.** Le prédicat de
 * forabilité (`isDrillableNode`) vit dans le layout PUR, qui *« ne connaît ni SVG, ni angle, ni
 * pixel »* : y poser un mot-clé CSS le sortirait de cette pureté. Ici on ne fait que TRADUIRE une
 * décision du layout en affordance visible.
 *
 * ⚠️ **Un seul fichier pour les quatre canaux** (curseur · tooltip · chip d'amorce · cluster de
 * zoom) — c'est la règle de D2 appliquée aux CHAÎNES : la même phrase est consommée par deux
 * wrappers, et deux littéraux jumeaux divergent au premier ajustement de libellé.
 */
import type { Geste } from '@/lib/responsive/geste'

/**
 * Curseur d'un nœud **FORABLE** (re-root au double-clic disponible ET câblé).
 *
 * ⏳ **Valeur d'ÉCRAN** au sens de la règle de processus de l'Epic 26 (*« pas de décision visuelle
 * sans capture »*, §7) : `zoom-in` évoque le zoom plus que la descente taxonomique, et D4 laisse
 * explicitement la porte ouverte à un autre traitement. **Les tests assertent la DIFFÉRENCE
 * forable ≠ non-forable, jamais ce mot-clé** — changer cette constante ne doit rien faire rougir.
 */
export const CURSOR_DRILLABLE = 'zoom-in'
/** Curseur d'un nœud cliquable (cross-filter) mais NON forable — feuille `famille`. Inchangé. */
export const CURSOR_CLICKABLE = 'pointer'
/** Curseur du bucket « Inconnu », ni filtrable ni forable (miroir strict de la table). Inchangé. */
export const CURSOR_INERT = 'default'

/**
 * Curseur d'un nœud, des trois états au sens d'AC-7a. Pur.
 *
 * ⚠️ **`drillable` inclut déjà le câblage (`!!onDrillNode`) côté appelant** : sans handler, un nœud
 * structurellement forable retombe sur `CURSOR_CLICKABLE`. Un curseur qui promettrait un drill
 * qu'aucun parent n'a branché serait un mensonge — c'est exactement le défaut que la story corrige,
 * pris à l'envers.
 */
export function cursorForNode(clickable: boolean, drillable: boolean): string {
  if (!clickable) return CURSOR_INERT
  return drillable ? CURSOR_DRILLABLE : CURSOR_CLICKABLE
}

/**
 * Ligne de geste du tooltip (canal 2), passée par les wrappers **uniquement** sur un nœud forable.
 * Sur une famille (feuille) ou sur le bucket « Inconnu », elle MENTIRAIT, le double-clic n'y
 * explore rien. Court, impératif, sans jargon. Reste vraie depuis que le double-clic sélectionne
 * aussi (`backlog-especes-vue-derivee-du-filtre-1`) : explorer un groupe, c'est désormais le
 * regarder de près ET le sélectionner, ce que le visiteur attend du mot.
 *
 * ⏳ Libellé à confirmer à la revue navigateur (AC-7j).
 */
export const GESTE_DRILL_TOOLTIP = 'Double-clic pour explorer'

/**
 * Variante de la ligne de geste pour un nœud dont le double clic ne montera PAS tout le sous-arbre
 * (Couronne seule : son budget de montage, `seraTronque`). Story
 * `backlog-especes-vue-derivee-du-filtre-2` (AC13) : la Couronne annonçait déjà la troncature avant
 * le clic (26-11, AC-R11) ; le geste a changé (il re-roote au lieu de déplier), la promesse reste.
 * Décidée par la MÊME fonction que celle qui monte la vue.
 *
 * ⏳ Libellé à rejuger au gate visuel.
 */
export const GESTE_DRILL_TRONQUE_TOOLTIP = 'Double-clic pour explorer, un rang à la fois (groupe trop vaste)'

/**
 * Texte du chip d'amorce one-shot (canal 3) — **les DEUX gestes en une phrase**, volet A (drill) et
 * volet B (zoom) réunis.
 *
 * ⚠️ **Fusion assumée d'ADR-26-10** : l'ADR décrivait un liseré de hint de zoom *distinct*, au
 * premier survol de chaque repr. Deux bulles one-shot sur la même vue sont déjà un embryon de tour
 * guidé — précisément ce que §8 Q2 interdit (*« borner dur : pas de tour guidé »*). Un seul
 * mécanisme porte donc les deux gestes.
 *
 * ⏳ Libellé à confirmer à la revue navigateur (AC-7j).
 */
export const GESTE_AMORCE_CHIP =
  "Double-clic sur un groupe pour l'explorer · molette pour zoomer, glisser pour déplacer"

/**
 * Clé `localStorage` du chip d'amorce.
 *
 * ⚠️ **DISTINCTE de `obs-repr-nudge-seen`** (`RepresentationSwitch.tsx`), qui est le nudge du
 * SÉLECTEUR de représentation — un autre objet, une autre question. Partager la clé ferait qu'un
 * visiteur ayant vu le nudge du menu ne verrait JAMAIS l'amorce des gestes, en silence.
 */
export const GESTE_AMORCE_STORAGE_KEY = 'obs-repr-gesture-hint-seen'

/**
 * Phrase de geste ajoutée à la `description` de registre des trois reprs à drill (canal 1 du
 * sélecteur, AC-7g) — **le canal ACCESSIBLE de l'affordance** : le SVG est `aria-hidden`, curseur et
 * tooltip sont muets pour l'AT. Son rendu appartient à 26-6 ; 26-7 n'écrit que le texte.
 *
 * ⚠️ **Constante, pas un littéral recopié dans `representationsRegistry.tsx`** (code-review 26-7).
 * Elle y était écrite **deux fois en dur**, dans une variante déjà divergente du chip — alors même
 * que l'en-tête de ce module explique que *« deux littéraux jumeaux divergent au premier ajustement
 * de libellé »*. La revue navigateur (AC-7j) est explicitement autorisée à changer ces textes : la
 * divergence n'était pas hypothétique, elle était programmée.
 */
export const GESTE_DRILL_DESCRIPTION =
  'Double-clic sur un groupe pour le sélectionner et l’explorer, molette pour zoomer.'

/**
 * Story 26-9 — variante **ZOOM SEUL** de la phrase ci-dessus, pour une repr zoomable **sans drill**
 * (la Mosaïque portée). Même canal (la `description` de registre), même rôle : le SVG est
 * `aria-hidden`, donc curseur, tooltip et cluster de zoom sont **muets pour l'AT** — cette phrase
 * est la seule annonce accessible du geste.
 *
 * ⛔ **Constante, jamais un littéral recopié dans `representationsRegistry.tsx`.** C'est la faute
 * exacte que la revue de 26-7 a corrigée sur `GESTE_DRILL_DESCRIPTION`, et l'en-tête de ce module
 * dit pourquoi : deux littéraux jumeaux divergent au premier ajustement de libellé.
 *
 * ⚠️ **Le test « les reprs SANS drill ne promettent pas le geste »** (`representationsRegistry.test.ts`)
 * reste vert **par construction** : il cherche `GESTE_DRILL_DESCRIPTION`, et cette constante-ci ne
 * mentionne aucun double-clic. C'est le point : la Mosaïque annonce ce qu'elle FAIT, rien de plus.
 */
export const GESTE_ZOOM_DESCRIPTION = 'Molette pour zoomer, glisser pour déplacer.'

/**
 * Story `backlog-smartphone-9` (P10-2, R-1) : **les variantes au DOIGT** des deux phrases
 * ci-dessus. La ligne « comment s'en servir » du menu Représentation suit le geste qui l'a
 * ouvert (`pointerType` relevé au `pointerdown`, `@/lib/responsive/geste`), jamais la largeur :
 * on ne parle pas de molette à qui n'en a pas.
 *
 * ⛔ Elles ne promettent que ce que l'iPhone a montré (F7, gate AC9 de la story). Le toucher
 * simple filtre (clic), le pincement et le glisser sont livrés (28-4.1, `usePanZoom`).
 * ⏳ **Le double toucher pour explorer n'est PAS établi sur iPhone** (`onDoubleClick` sur le
 * SVG) : si le gate le voit mort, retirer « touchez-le deux fois… » de la phrase et ouvrir un
 * item `deferred-work.md`, on corrige le texte, pas le geste.
 */
export const GESTE_DRILL_DESCRIPTION_DOIGT =
  'Touchez un groupe pour le sélectionner, touchez-le deux fois pour l’explorer. Pincez pour zoomer.'

/** Variante au doigt de `GESTE_ZOOM_DESCRIPTION` (la Mosaïque : zoom sans exploration). */
export const GESTE_ZOOM_DESCRIPTION_DOIGT = 'Pincez pour zoomer, glissez pour déplacer.'

/**
 * Le geste qu'une représentation annonce : `exploration` (re-root au double-clic, zoom compris)
 * ou `zoom` seul. Le registre DÉSIGNE l'une de ces clés (`gesteVue`), il ne recopie aucune phrase
 * (D9-4) ; `null` : pas de ligne « comment » (Tableau, Arbre, Galaxie).
 */
export type GesteVue = 'exploration' | 'zoom'

const PHRASES_GESTE_VUE: Readonly<Record<GesteVue, Readonly<Record<Geste, string>>>> = {
  exploration: { souris: GESTE_DRILL_DESCRIPTION, doigt: GESTE_DRILL_DESCRIPTION_DOIGT },
  zoom: { souris: GESTE_ZOOM_DESCRIPTION, doigt: GESTE_ZOOM_DESCRIPTION_DOIGT },
}

/**
 * La ligne « comment s'en servir » d'une représentation, pour un geste donné.
 * `geste === null` (ouverture au clavier, lecteur d'écran qui active sans `pointerdown`) : la
 * phrase souris, statu quo (D9-3). `null` quand la vue n'annonce aucun geste.
 */
export function phraseDeGeste(gesteVue: GesteVue | null, geste: Geste | null): string | null {
  if (!gesteVue) return null
  return PHRASES_GESTE_VUE[gesteVue][geste ?? 'souris']
}

/**
 * Durée (ms) avant auto-dismiss du chip d'amorce — alignée sur le nudge du sélecteur (23-3) : un
 * rappel visuel ne recouvre pas le dessin indéfiniment.
 */
export const GESTE_AMORCE_DISMISS_MS = 8000
