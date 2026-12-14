// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-13 (étape 0) — **montage des 4 SVG à un couple `(z, scale)` donné**, partagé par le
 * harnais de mesure S1…S5 (jetable) et par les tests d'acceptation AC-4…AC-7 (permanents).
 *
 * ⚠️ **Un seul montage pour les deux usages, exprès.** Si le harnais de mesure et les AC montaient
 * les composants différemment, les chiffres consignés dans la story ne décriraient pas ce que les
 * tests vérifient — et l'écart serait invisible.
 *
 * ⚠️ **`z` et `scale` sont DEUX contextes distincts, jamais dérivés l'un de l'autre par le
 * composant** : `scale` est le contre-scale de police (absolu), `z` le zoom relatif au fit. Le
 * montage les pose tous les deux, comme `PanZoomViewport` le fait en production.
 */
import React from 'react'
import { render } from '@testing-library/react'
import { vi } from 'vitest'
import TreemapChart from '../../TreemapChart'
import PartitionChart from '../../PartitionChart'
import SunburstChart from '../../SunburstChart'
import RadialTreeChart, { LABEL_RUN } from '../../RadialTreeChart'
import { PanZoomScaleContext, PanZoomZoomContext } from '@/components/dashboards/PanZoomViewport'
import { buildTreemap, type TreemapRect } from '@/lib/especes/treemapLayout'
import { buildPartition, type PartitionNode } from '@/lib/especes/partitionLayout'
import { buildRadialTree, type RadialDatum } from '@/lib/especes/radialTreeAdapter'
import { radialTreeLayout, type RadialTreeLayoutResult } from '@/lib/especes/radialTreeLayout'
import { CHAR_RATIO } from '@/lib/especes/labelFit'
// ⚠️ **Le SAT vient du module de PRODUCTION, il n'est pas réimplémenté ici.** Deux copies
// divergeraient en silence, et c'est la géométrie qui décide du rejet côté rendu. Ce qui reste
// indépendant — donc non tautologique — est `boitesTexteCouronne`, qui reconstruit les boîtes
// depuis les ATTRIBUTS RENDUS, sans rien savoir de ce que le composant a calculé.
export { seChevauchent } from '@/lib/especes/radialLabelCollision'
import { translateTaxonLabel } from '@/utils/formatters'
import { arbreVivantSynthetique } from './arbreVivantSynthetique'
import type { LabelStatsRepr, LabelStatsSnapshot, LabelStatsWindow } from '../../labelStatsProbe'

/** Cadre de l'écran du porteur, relevé en 26-8 (`1149 × 582` px de contenu). */
export const CADRE = { width: 1149, height: 582 }

/**
 * `fitScale` des représentations à cadre fixe. ⚠️ Constante de MESURE, pas un réglage produit :
 * l'en-tête de `labelFit.ts` relève que le fit de l'Empilement et du Rayonnement « vaut toujours
 * ≈ 0,94 », là où celui de l'Arbre dépend du cadre et des données. `scale = z × FIT_SCALE`.
 */
export const FIT_SCALE = 0.94

/** Squelette de repos de la Couronne : Règne → Classe (`RADIAL_DEPTH_LEVEL` par défaut, 26-11). */
export const RADIAL_BASE_LEVEL = 3

const RAMP = ['#2d5016', '#4a7c59', '#cd853f', '#8fbc8f', '#daa520', '#228b22', '#8b4513']
const MARGIN = { top: 10, right: 10, bottom: 10, left: 10 }

const ARBRE = arbreVivantSynthetique()

export const LAYOUTS = {
  treemap: buildTreemap(ARBRE.root, CADRE) as TreemapRect[],
  icicle: buildPartition(ARBRE.root) as PartitionNode[],
  sunburst: buildPartition(ARBRE.root) as PartitionNode[],
  radial: radialTreeLayout(
    buildRadialTree(ARBRE.root, { baseLevel: RADIAL_BASE_LEVEL, racine: null }),
    Math.max(Math.min(CADRE.width - 20, CADRE.height - 20) / 2 - LABEL_RUN, 0)
  ) as RadialTreeLayoutResult<RadialDatum>,
}


/** Rayon utile de la Couronne — même formule que le composant (marges déduites, `LABEL_RUN` réservé). */
const RAYON_COURONNE = Math.max(Math.min(CADRE.width - 20, CADRE.height - 20) / 2 - LABEL_RUN, 0)

/**
 * ⭐ Vue ZOOMÉE de la Couronne : indispensable à AC-5, qui serait sinon **vacu**.
 *
 * Mesuré : au repos, la Couronne ne monte que son squelette Règne→Classe (27 nœuds), tous
 * étiquetés avant comme après. Le risque asymétrique que D7 nomme — des labels posés sur des points
 * DISCRETS peuvent se chevaucher sans qu'aucun ne déborde de « sa » case — ne peut se matérialiser
 * que là où la densité angulaire monte. Un AC-5 qui ne testerait que la vue de repos serait vert
 * pour la mauvaise raison.
 *
 * ⚠️ **Reconstruite par `backlog-especes-vue-derivee-du-filtre-2`** : la vue « dépliée » de
 * l'option B (squelette + Insecta jusqu'aux ordres, 45 labels sur 46) n'existe plus. La Couronne se
 * re-roote : on prend donc la vue zoomée la plus DENSE de la fixture qui écrive encore ses noms,
 * mesurée le 2026-09-29 :
 *  - Insecta jusqu'aux ordres : 19 nœuds, 18 labels (trop peu, AC-5 serait vacu) ;
 *  - Insecta jusqu'aux familles : 502 nœuds, 12 labels (la garde géométrique masque presque tout :
 *    vert pour la pire raison, il n'y aurait rien à faire se chevaucher) ;
 *  - ⭐ **le règne jusqu'aux ordres : 77 nœuds, 76 labels écrits**, retenu.
 */
const RACINE_ZOOMEE =
  LAYOUTS.radial.nodes.find((n) => n.data.name === 'Animalia')?.data.id ?? 'Animalia'

export const LAYOUT_RADIAL_DEPLIE = radialTreeLayout(
  buildRadialTree(ARBRE.root, {
    baseLevel: RADIAL_BASE_LEVEL,
    racine: { path: RACINE_ZOOMEE, level: 4 },
  }),
  RAYON_COURONNE
) as RadialTreeLayoutResult<RadialDatum>

function Enveloppe({ z, scale, children }: { z: number | null; scale: number; children: React.ReactNode }) {
  return (
    <PanZoomScaleContext.Provider value={scale}>
      <PanZoomZoomContext.Provider value={z}>{children}</PanZoomZoomContext.Provider>
    </PanZoomScaleContext.Provider>
  )
}

export interface Montage {
  container: HTMLElement
  stats: LabelStatsSnapshot | undefined
  unmount: () => void
}

/**
 * Monte UNE surface au zoom relatif `z` (le `scale` absolu en découle par `FIT_SCALE`).
 *
 * ⚠️ La sonde publie dans un `useEffect` : `render` de Testing Library enveloppe déjà l'appel dans
 * `act()`, donc l'instantané est disponible au retour.
 */
export function monter(repr: LabelStatsRepr, z: number | null, deplie = false): Montage {
  const scale = (z ?? 1) * FIT_SCALE
  const w = window as Window & { __labelStats?: LabelStatsWindow }
  if (w.__labelStats) delete w.__labelStats[repr]

  const noop = vi.fn()
  const commun = { activeSelection: null, onFilterNode: noop, reducedMotion: true, ramp: RAMP }

  const arbreJsx =
    repr === 'treemap' ? (
      <TreemapChart nodes={LAYOUTS.treemap} width={CADRE.width} height={CADRE.height} {...commun} />
    ) : repr === 'icicle' ? (
      <PartitionChart nodes={LAYOUTS.icicle} width={CADRE.width} height={CADRE.height} {...commun} />
    ) : repr === 'sunburst' ? (
      <SunburstChart nodes={LAYOUTS.sunburst} width={CADRE.width} height={CADRE.height} {...commun} />
    ) : (
      <RadialTreeChart
        layout={deplie ? LAYOUT_RADIAL_DEPLIE : LAYOUTS.radial}
        width={CADRE.width}
        height={CADRE.height}
        margin={MARGIN}
        {...commun}
      />
    )

  const { container, unmount } = render(<Enveloppe z={z} scale={scale}>{arbreJsx}</Enveloppe>)
  return { container, stats: (window as typeof w).__labelStats?.[repr], unmount }
}

/**
 * Les `<text>` LIBELLÉS (ceux que lit le visiteur), dans l'ordre du DOM.
 *
 * ⚠️ Depuis `backlog-halo-labels-zoom-trois-moteurs` (D4), l'Arbre et la Couronne peignent chaque nom
 * DEUX fois : une passe de halos (`[data-passe="halo"]`, `fill="none"`, masquée à l'accessibilité),
 * puis une passe de textes. Compter tous les `<text>` compterait chaque nom en double et une
 * collision entre un nom et son propre halo n'en est pas une.
 */
export function textesLibelles(root: ParentNode): SVGTextElement[] {
  return Array.from(root.querySelectorAll('text')).filter((t) => !t.closest('[data-passe="halo"]'))
}

/** Textes effectivement rendus, dans l'ordre du DOM. */
export function textesRendus(container: HTMLElement): string[] {
  return textesLibelles(container).map((t) => t.textContent ?? '')
}

/**
 * Profondeurs DANS LA VUE, dans l'ordre DFS pré-ordre du layout — l'ordre dans lequel les 4 SVG
 * itèrent. C'est ce qui rend la relation de parenté lisible sans référence `parent` : en pré-ordre,
 * le parent d'un nœud est le dernier nœud vu à `depth - 1`.
 */
function profondeurs(repr: LabelStatsRepr): number[] {
  if (repr === 'treemap') return LAYOUTS.treemap.map((n) => n.depth)
  if (repr === 'radial') return LAYOUTS.radial.nodes.filter((n) => n.data.id).map((n) => n.depth)
  return LAYOUTS[repr].map((n) => n.depth)
}

/** Noms rendus attendus, dans l'ordre DFS — sert à apparier le DOM au layout. */
function nomsAttendus(repr: LabelStatsRepr): string[] {
  if (repr === 'treemap') return LAYOUTS.treemap.map((n) => translateTaxonLabel(n.name))
  if (repr === 'radial')
    return LAYOUTS.radial.nodes.filter((n) => n.data.id).map((n) => translateTaxonLabel(n.data.name))
  return LAYOUTS[repr].map((n) => translateTaxonLabel(n.name))
}

/**
 * Le texte RENDU correspond-il au nom ENTIER de ce nœud ?
 *
 * ⭐⭐ **Le rendu TRONQUE — l'égalité stricte gèle l'appariement, et l'oracle meurt en silence.**
 * `truncateToChars` rend `chars.slice(0, maxChars - 1) + '…'` : un label rendu est donc soit le nom
 * entier, soit un de ses PRÉFIXES suivi d'une ellipsis. Mesuré le 2026-07-30 sur la fixture : au fit,
 * la Mosaïque tronque **259 de ses 359** labels et le Rayonnement 9 sur 51. Une comparaison par
 * `===` bloquait donc le curseur de sous-séquence au premier tronqué, rendait `false` pour tout le
 * reste de l'arbre, et faisait retourner **0 quoi qu'il arrive** à `violationsParente` — l'AC-7,
 * seule garde de cohérence restante après le retrait du LOD, ne pouvait plus rougir sur la moitié
 * des surfaces. Trouvé en revue adverse (26-13).
 *
 * ⚠️ Comparaison par POINTS DE CODE (`[...s]`), comme `truncateToChars` : découper une chaîne à
 * l'unité UTF-16 couperait une paire de surrogats et ferait échouer l'appariement d'un nom accentué
 * hors BMP.
 */
function correspondAuNom(rendu: string, nomEntier: string): boolean {
  if (rendu === nomEntier) return true
  if (!rendu.endsWith('…')) return false
  const prefixe = [...rendu].slice(0, -1)
  return prefixe.length > 0 && [...nomEntier].slice(0, prefixe.length).join('') === prefixe.join('')
}

/**
 * Vecteur « ce nœud a-t-il rendu un `<text>` ? », dans l'ordre du layout.
 *
 * ⚠️ **Appariement par NOM et non par index de `<g>`** : le Rayonnement omet les arcs dégénérés
 * (`if (!d) return null`) et la Couronne rend ses labels dans un SECOND `map`, sans `data-node-key`
 * (délibérément — la clé est la sonde du test de parité, la dupliquer la dédoublerait). Un
 * appariement positionnel sur les `<g>` décalerait donc silencieusement.
 *
 * ⚠️ Le nom attendu est le nom ENTIER, le texte rendu peut être TRONQUÉ — cf. `correspondAuNom`.
 */
function labelsRendus(repr: LabelStatsRepr, container: HTMLElement): boolean[] {
  const rendus = textesRendus(container)
  const attendus = nomsAttendus(repr)
  const out: boolean[] = []
  let k = 0
  for (const nom of attendus) {
    const match = k < rendus.length && correspondAuNom(rendus[k], nom)
    out.push(match)
    if (match) k += 1
  }
  return out
}

/**
 * Combien de nœuds du layout l'oracle a-t-il réussi à apparier au DOM ?
 *
 * ⚠️ **Sert à prouver que l'oracle N'EST PAS GELÉ**, et rien d'autre. L'appariement par
 * sous-séquence s'arrête net dès qu'un texte ne correspond plus : ce compteur doit donc valoir le
 * nombre de `<text>` rendus. S'il s'en écarte, `violationsParente` ne mesure plus qu'un préfixe de
 * l'arbre — et rend `0` pour de mauvaises raisons. Cf. le test « l'oracle apparie jusqu'au DERNIER
 * label » (AC-7).
 */
export function nbLabelsApparies(repr: LabelStatsRepr, container: HTMLElement): number {
  return labelsRendus(repr, container).filter(Boolean).length
}

/**
 * AC-7 — compte les nœuds étiquetés dont le parent **monté** est muet.
 *
 * ⚠️ Un parent ABSENT du layout (racine omise, ou nœud de re-root) n'impose rien : la règle dit
 * « son parent, PRÉSENT à l'écran ». En pré-ordre, « absent » se lit `pile[d-1] === undefined`.
 */
export function violationsParente(repr: LabelStatsRepr, container: HTMLElement): number {
  const depths = profondeurs(repr)
  const ecrit = labelsRendus(repr, container)
  const pile: boolean[] = []
  let n = 0
  for (let i = 0; i < depths.length; i++) {
    const d = depths[i]
    const parent = pile[d - 1]
    if (ecrit[i] && parent === false) n += 1
    pile[d] = ecrit[i]
    pile.length = d + 1
  }
  return n
}

// ─────────────────────────────────────────────────────────────────────────────
// Géométrie des labels rendus — AC-4 (non-débordement) et AC-5 (non-chevauchement)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Largeur d'un texte rendu, en unités SVG.
 *
 * ⚠️ **Métrique DÉTERMINISTE `CHAR_RATIO`, jamais `measureText`** : jsdom ne mesure rien, un test
 * bâti sur `measureText` testerait jsdom et non le helper. C'est la raison même pour laquelle
 * `CHAR_RATIO` est exporté (26-8) — et c'est la même arithmétique que celle qui a décidé du rendu,
 * donc l'assertion porte sur ce que le composant a promis, pas sur une seconde approximation.
 */
export function largeurTexte(text: Element): number {
  const contenu = (text.textContent ?? '').normalize('NFC')
  let n = 0
  for (const _ of contenu) n += 1
  return n * Number(text.getAttribute('font-size')) * CHAR_RATIO
}

/** Épaisseur d'anneau (axe d'écriture du Rayonnement) par index de nœud, en unités SVG. */
export function epaisseurAnneau(i: number): number {
  const maxR = Math.max(Math.min(CADRE.width, CADRE.height) / 2 - 4, 0)
  const yMin = Math.min(...LAYOUTS.sunburst.map((n) => n.y0))
  const ySpan = 1 - yMin || 1
  const n = LAYOUTS.sunburst[i]
  return ((n.y1 - yMin) / ySpan) * maxR - ((n.y0 - yMin) / ySpan) * maxR
}

/** Rectangle ORIENTÉ, décrit par ses 4 coins en coordonnées écran. */
export type BoiteOrientee = ReadonlyArray<readonly [number, number]>

/**
 * Boîtes des labels de la Couronne, en coordonnées écran.
 *
 * Le composant pose `translate(x,y) rotate(deg)` puis `dx` signé et `textAnchor` : dans le repère
 * local, le texte court le long de l'axe X. On reconstruit donc la boîte localement, puis on la
 * ramène à l'écran par la même transformation — c'est l'unique façon d'obtenir des boîtes
 * comparables entre elles (`getBBox()` n'existe pas sous jsdom, et retournerait de toute façon la
 * boîte NON transformée).
 */
/**
 * Bloc local d'un libellé de la Couronne : abscisse d'origine, largeur, bords haut et bas, dans le
 * repère tourné du `<text>`. Une ligne : `dx` du `<text>`, police du `<text>`, centrée sur l'axe.
 *
 * Story `backlog-couronne-labels-3` : avec le rang, deux `<tspan>` portent la position (`x`, `y`
 * absolus, la ligne centrée sur son `y` par `dominant-baseline: central`) ; le bloc va du haut du
 * libellé au bas du rang, et sa largeur est celle de la plus longue des deux lignes.
 */
function blocLocal(t: Element): { x: number; largeur: number; haut: number; bas: number } {
  const [nom, rang] = Array.from(t.querySelectorAll(':scope > tspan'))
  const fontTexte = Number(t.getAttribute('font-size'))
  if (!rang?.hasAttribute('data-rang') || !rang.hasAttribute('y')) {
    const h = fontTexte
    return { x: Number(t.getAttribute('dx') ?? 0), largeur: largeurTexte(t), haut: -h / 2, bas: h / 2 }
  }
  const fontRang = Number(rang.getAttribute('font-size'))
  const n = (e: Element) => [...(e.textContent ?? '').normalize('NFC')].length
  return {
    x: Number(nom.getAttribute('x')),
    largeur: Math.max(n(nom) * fontTexte, n(rang) * fontRang) * CHAR_RATIO,
    haut: Number(nom.getAttribute('y')) - fontTexte / 2,
    bas: Number(rang.getAttribute('y')) + fontRang / 2,
  }
}

export function boitesTexteCouronne(container: HTMLElement): BoiteOrientee[] {
  return textesLibelles(container).map((t) => {
    // ⚠️ **Nombres en notation SCIENTIFIQUE acceptés** (`e-14`) : un label posé pile à 0° ou 180°
    // porte un bruit flottant (`2.41e-14`). Sans l'exposant, la regex échouait EN BLOC, la boîte
    // retombait à l'origine et « chevauchait » ses voisins : faux positif mesuré le 2026-09-29 sur
    // la vue zoomée (`backlog-especes-vue-derivee-du-filtre-2`), latent jusque-là faute de nœud
    // tombé sur ces angles exacts.
    const nombre = '([-+\\d.eE]+)'
    const m = new RegExp(`translate\\(${nombre},${nombre}\\)\\s*rotate\\(${nombre}\\)`).exec(t.getAttribute('transform') ?? '')
    const [tx, ty, deg] = m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [0, 0, 0]
    const { x: dx, largeur: w, haut, bas } = blocLocal(t)
    const ancre = t.getAttribute('text-anchor')
    const x0 = ancre === 'end' ? dx - w : ancre === 'middle' ? dx - w / 2 : dx
    const rad = (deg * Math.PI) / 180
    const cos = Math.cos(rad)
    const sin = Math.sin(rad)
    const coins: Array<readonly [number, number]> = [
      [x0, haut],
      [x0 + w, haut],
      [x0 + w, bas],
      [x0, bas],
    ]
    return coins.map(([x, y]) => [tx + x * cos - y * sin, ty + x * sin + y * cos] as const)
  })
}

/**
 * Chemins (`RadialDatum.id`) des labels EFFECTIVEMENT rendus par la Couronne, dans l'ordre du DOM.
 * Apparie par nom, l'ordre de rendu suivant celui du layout (les labels de la Couronne ne portent
 * pas de `data-node-key` — la clé est réservée à la sonde du test de parité).
 *
 * ⚠️ **Le retour est ALIGNÉ SUR `textes`, une entrée par `<text>`, `''` quand l'appariement échoue.**
 * Le consommateur (AC-5) indexe `chemins[i]` en parallèle des boîtes, dont le nombre est celui des
 * `<text>` : une sortie compactée aux seuls appariés décalerait les chemins d'un label sur l'autre
 * — on exempterait des paires sans lien et on rejetterait des paires apparentées — puis lèverait un
 * `TypeError` sur `undefined.startsWith` dès que le décalage dépasse la fin. `''` est sûr : la
 * relation d'ascendance se lit par préfixe, et un chemin vide n'est apparenté à personne. Trouvé en
 * revue adverse (26-13) — latent aujourd'hui (la Couronne ne tronque aucun de ses
 * labels sur la fixture), armé au premier nom plus long.
 *
 * ⚠️ Tolère la TRONCATURE du rendu, même motif que `labelsRendus` — cf. `correspondAuNom`.
 */
export function cheminsRendus(deplie: boolean, textes: string[]): string[] {
  // Racine de la vue exclue (`depth === 0`) : `Vivant` au repos, le taxon centré en vue zoomée,
  // jamais étiqueté ni l'un ni l'autre (C3 de `backlog-especes-vue-derivee-du-filtre-2`).
  const candidats = (deplie ? LAYOUT_RADIAL_DEPLIE : LAYOUTS.radial).nodes.filter((n) => n.data.id && n.depth !== 0)
  const out: string[] = new Array(textes.length).fill('')
  let k = 0
  for (const n of candidats) {
    if (k < textes.length && correspondAuNom(textes[k], translateTaxonLabel(n.data.name))) {
      out[k] = n.data.id
      k += 1
    }
  }
  return out
}
