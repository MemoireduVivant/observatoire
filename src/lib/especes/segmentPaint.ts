// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-5 (AC11-D4) — **constantes de PEINTURE partagées** des représentations de l'arbre du
 * vivant : l'estompage sous cross-filter, la gouttière entre carreaux, et le fond sur lequel tout
 * cela est composé. Module PUR : aucun React, aucun SVG, aucun pixel de projection.
 *
 * ⭐ **Pourquoi un module NEUF et pas `segmentStroke.ts` élargi** — le choix est tranché, et voici
 * son motif. `segmentStroke.ts` parle du **TRAIT** entre deux segments : sa largeur, son
 * assombrissement, son fondu. C'est une convention de *bordure*, et elle ne concerne explicitement
 * **pas la Couronne** (elle dessine des traits et des points, pas des aires — cf. `RadialTreeChart`).
 * Or `DIMMED_OPACITY` est justement la constante que la Couronne **doit** partager. La faire vivre
 * dans un module dont le nom dit « contour de segment » obligerait la seule repr sans segment à
 * l'importer de là : un nom qui ment se paie au premier lecteur pressé. Deux modules, deux
 * questions : `segmentStroke` = *quel trait ?*, `segmentPaint` = *quelle matière, sur quel fond ?*
 *
 * ⛔ **Aucune de ces valeurs ne doit être réinscrite en littéral dans un composant.** C'est la faute
 * exacte qu'ADR-26-05 désigne, et elle s'était déjà produite : au moment d'écrire ce module,
 * `DIMMED_OPACITY` existait en **quatre copies** (`PartitionChart`, `SunburstChart`, `TreemapChart`,
 * `RadialTreeChart`) — **dont une divergente** — et aucun test ne rougissait. Le seul test proche
 * (`opacites.size > 1`) vérifiait qu'il *existe* deux opacités, jamais **laquelle**.
 */
import { compositeOver, contrastRatio, getContrastTextColor } from '@/utils/colors'
import { SEUIL_LISIBILITE } from '@/lib/themeResolve'

/**
 * **Opacité des segments NON actifs quand une sélection cross-filter est posée — source UNIQUE des
 * quatre représentations SVG maison** (Empilement, Rayonnement, Mosaïque, Couronne).
 *
 * ⭐ **La Couronne valait `0.4` et s'ALIGNE ici — la raison est MESURÉE, pas esthétique.** La
 * divergence était un arbitrage défendable (elle estompe des traits fins et des points, pas des
 * aplats : un même 0,5 ne rend pas la même chose). Ce qui l'a tranchée est le contraste, pas
 * l'uniformité : ses labels sont du texte `#1a1a1a` posé **sur le fond de page**, et à `0.4` ce
 * texte est composé en `#9c9d9e`, soit **2,47 : 1** contre `#f3f4f6` — **sous** le seuil WCAG AA
 * texte large (3:1). À `0.5` il est composé en `#878788`, soit **3,26 : 1** : conforme. L'alignement
 * est donc le correctif d'AC-A11Y-3, et l'uniformité n'en est que la conséquence heureuse.
 *
 * ⛔ **Ne pas descendre sous `0.46`** sans re-mesurer : c'est là que `#1a1a1a` sur `#f3f4f6` repasse
 * sous 3:1 (0,45 → 2,83 : 1). Le garde-fou est `contrasteLabels.test.ts`, pas ce commentaire.
 *
 * ⭐ **Depuis `backlog-arbre-couleurs-1`, c'est une valeur de PRÉ-MÉLANGE, plus une opacité posée
 * dans le DOM** : `couleurPeinte(fill, DIMMED_OPACITY, fondSous)` rend la couleur opaque que le
 * navigateur composait, et aucun segment ne porte plus de `fill-opacity`.
 */
export const DIMMED_OPACITY = 0.5

/**
 * Story `backlog-filtres-especes-10` (AC1, mode griser) — **peinture d'un nœud ÉTEINT par les
 * filtres de l'accueil**, source UNIQUE des représentations.
 *
 * ⚠️ **Distincte de `DIMMED_OPACITY`, et c'est voulu.** L'estompage dit « ce n'est pas le nœud que
 * vous avez choisi » : il garde la teinte, le nœud reste cliquable. L'extinction dit « vos filtres
 * l'ont écarté » : la teinte disparaît (gris neutre), le clic ne fait rien. Deux sens, deux
 * matières ; les confondre ferait lire un nœud éteint comme un frère cliquable.
 *
 * ⚠️ **Valeurs proposées, à arbitrer au gate visuel (AC7).** Le libellé d'un nœud éteint n'est pas
 * soumis au seuil de contraste (WCAG 1.4.3 exempte le texte d'un composant inactif), mais il reste
 * LISIBLE : `ETEINT_LABEL` (#6b7280) sur `PAGE_BACKGROUND` vaut ~4,4 : 1.
 */
export const ETEINT_COULEUR = '#9ca3af'
export const ETEINT_OPACITY = 0.35
export const ETEINT_LABEL = '#6b7280'

/**
 * **Opacité du LABEL posé sur un segment estompé** — source UNIQUE des trois représentations à
 * pavage (Empilement, Rayonnement, Mosaïque). ⛔ **Distincte de `DIMMED_OPACITY`, et ce n'est pas
 * une coquetterie : les confondre était le défaut.**
 *
 * ⚠️ **Ce que la première version d'AC-A11Y-2 avait manqué.** Un label de segment estompé est peint
 * DEUX fois : le segment l'est à `DIMMED_OPACITY` par-dessus le fond, et le texte l'est **à son
 * tour** à sa propre `fill-opacity` par-dessus ce résultat. `contrastTextColorOver` ne modélise que
 * le PREMIER compositing — choisir la bonne couleur de texte pour la teinte composée est
 * nécessaire, mais **ne suffit pas** si le texte est ensuite délavé à 0,5 vers cette même teinte.
 * Mesure sur les 1 302 combinaisons de la cardinalité d'une base réelle, contraste du texte RÉELLEMENT à
 * l'écran contre le segment RÉELLEMENT à l'écran :
 *
 * ```
 * label à 0,5 (= DIMMED_OPACITY) : 1218 / 1302 sous 3:1   pire 2,16 : 1   ⛔
 * label à 0,7                    :    0 / 1302 sous 3:1   pire 3,01 : 1   (marge nulle)
 * label à 0,8  ← RETENU          :    0 / 1302 sous 3:1   pire 3,52 : 1
 * label à 1,0                    :    0 / 1302 sous 3:1   pire 4,54 : 1
 * ```
 *
 * ⭐ **Pourquoi 0,8 et non 1.** L'estompage doit rester lisible *comme* estompage — c'est
 * l'affordance du cross-filter, et à `1` le label d'un carreau inactif deviendrait le texte le plus
 * contrasté de la page (4,54 contre 4,20 au pire pour un carreau ACTIF : la hiérarchie visuelle
 * s'inverserait). `0,8` conserve le retrait tout en gardant ~17 % de marge au-dessus du plancher.
 * ⛔ **Ne pas descendre à 0,7** : la marge y est nulle (3,01), une retouche de rampe la casserait.
 *
 * Garde-fou : `contrasteLabels.test.ts` §« à l'écran », qui compose les DEUX passes.
 *
 * ⭐ **Depuis `backlog-arbre-couleurs-1`, c'est un facteur de PRÉ-MÉLANGE, PLAFONNÉ** : le texte
 * n'est plus délavé par `fill-opacity`, `couleurLibelle` le mélange vers la couleur peinte du
 * segment, et seulement si le résultat tient `SEUIL_LISIBILITE` ; sinon le texte plein. Les mesures
 * ci-dessus supposaient un segment posé seul sur la page : la Mosaïque empile ses tuiles, et c'est
 * contre la pile que le libellé se juge désormais.
 */
export const DIMMED_LABEL_OPACITY = 0.8

/**
 * **Gouttière (px ÉCRAN) entre deux carreaux voisins** — source UNIQUE des deux représentations à
 * pavage rectangulaire (Empilement, Mosaïque). Elle vivait en double sous les noms `PARTITION_PAD`
 * et `TREEMAP_PAD`, à la même valeur, sans aucun test pour le garantir.
 *
 * ⛔ Ce n'est **pas** un `paddingInner` de layout : l'espacement se fait à la PROJECTION, en px
 * écran. Un padding en unités de layout donnerait une gouttière anisotrope et ferait diverger les
 * deux reprs. Le Rayonnement (arcs) et la Couronne (traits) n'en ont pas l'usage.
 */
export const SEGMENT_PAD = 1

/**
 * **Fond de page réel** — `body { background: #f3f4f6 }` dans `src/styles/globals.css`, sous une
 * `.modern-card` translucide. C'est le `fondSous` de `couleurPeinte` pour les segments posés
 * directement sur la page (Empilement, Rayonnement, cercles de la Couronne, carreaux de premier rang
 * de la Mosaïque) : la surface sur laquelle un segment estompé est *effectivement* composé.
 *
 * ⚠️ **Il n'y a qu'UN fond, parce qu'il n'y a PAS de thème sombre dans ce dépôt** — vérifié trois
 * fois indépendamment (0 variante Tailwind `dark:` active, aucun `prefers-color-scheme`, aucun
 * `ThemeProvider`, aucune dépendance `next-themes`). Arbitrage porteur du 2026-07-28 : la clause
 * « et sombre » est **retirée** des AC de l'Epic 26, elle n'est pas différée. ⛔ Ne pas ajouter ici
 * une seconde constante « fond sombre » en prévision : elle serait invérifiable, donc cochable à
 * tort. Le jour où un thème sombre existe, c'est une story, pas une constante.
 *
 * ⚠️ Valeur **dupliquée** de `globals.css` par nécessité (une variable CSS n'est pas lisible depuis
 * un module pur, et le calcul de contraste doit rester testable hors navigateur). La copie est
 * verrouillée par un test qui relit `globals.css` — voir `contrasteLabels.test.ts`.
 */
export const PAGE_BACKGROUND = '#f3f4f6'

/**
 * Story `backlog-arbre-couleurs-1` (D1-1), **la couleur PEINTE d'un segment, opaque** : `fill` vu à
 * `opacite` par-dessus `fondSous`, c'est-à-dire exactement ce que le navigateur composait quand le
 * segment portait `fill-opacity`. Le composant peint cette couleur-là, sans opacité, et le libellé
 * la lit : le contraste mesuré est enfin celui de l'écran.
 *
 * `fondSous` est la surface RÉELLEMENT sous le segment : la couleur déjà peinte du parent dans la
 * Mosaïque (qui empile ses tuiles, parents d'abord), `PAGE_BACKGROUND` ailleurs (une couche).
 * Entrées attendues en `#rrggbb` ou `#rgb` : `hexToRgb` retombe sur le noir pour le reste.
 */
export function couleurPeinte(fill: string, opacite: number, fondSous: string): string {
  return compositeOver(fill, fondSous, opacite)
}

/**
 * Story `backlog-arbre-couleurs-1` (D1-3, D1-8), **couleur du libellé posé sur une couleur
 * PEINTE**. Plein : le meilleur de `#ffffff` et `#1a1a1a`. Estompé : ce texte pré-mélangé vers
 * `peinte` à `DIMMED_LABEL_OPACITY`, **seulement si** le résultat garde `SEUIL_LISIBILITE` ; sinon
 * le texte plein. La hiérarchie (un inactif moins appuyé qu'un actif) est gardée quand elle ne coûte
 * pas la lisibilité, abandonnée sinon : aucun libellé n'est jamais moins lisible que ce que sa
 * couleur permet, plafonné à 4,5 (le plancher de `getContrastTextColor` est ≈ 4,18:1).
 */
export function couleurLibelle(peinte: string, estompe: boolean): string {
  const plein = getContrastTextColor(peinte)
  if (!estompe) return plein
  const melange = compositeOver(plein, peinte, DIMMED_LABEL_OPACITY)
  return contrastRatio(melange, peinte) >= SEUIL_LISIBILITE ? melange : plein
}

/**
 * Story `backlog-arbre-couleurs-1` (D1-5), **libellé de la Couronne, posé sur le halo blanc**. La
 * teinte est donnée (rôle `'link'`, `ETEINT_LABEL` ou neutre) ; estompée, elle est pré-mélangée vers
 * `LABEL_HALO` à `DIMMED_OPACITY` sous le même plancher que `couleurLibelle`.
 *
 * ⚠️ **Fait mesuré** : mélangé à 0,5 vers `#ffffff`, chaque canal vaut au moins 128, donc aucun
 * pré-mélange n'atteint 4,5:1 (le noir pur plafonne à 3,95:1). À la valeur actuelle de
 * `DIMMED_OPACITY`, un libellé estompé de la Couronne est donc toujours servi plein ; la règle reste
 * écrite pour qu'un réglage futur de l'opacité la retrouve sans réécriture.
 */
export function couleurLibelleHalo(teinte: string, estompe: boolean): string {
  const pleine = compositeOver(teinte, LABEL_HALO, 1)
  if (!estompe) return pleine
  const melange = compositeOver(teinte, LABEL_HALO, DIMMED_OPACITY)
  return contrastRatio(melange, LABEL_HALO) >= SEUIL_LISIBILITE ? melange : pleine
}

/* ───────────────────────────────────────────────────────────────────────────────
 * HALO DE LABEL — partagé Couronne (`radial`) + Arbre (`tree`).
 *
 * ⭐ **Déplacé ICI depuis `RadialTreeChart.tsx` le 2026-07-29** (revue navigateur, 2ᵉ passe :
 * *« appliquer la couleur, la taille et le contour blanc des labels travaillés pour la Couronne »*
 * à l'Arbre). Les trois constantes étaient privées de la Couronne ; les recopier dans l'Arbre aurait
 * reproduit **exactement** la faute qu'ADR-26-05 désigne et que l'en-tête de ce module raconte —
 * `DIMMED_OPACITY` avait déjà vécu en quatre copies dont une divergente, sans qu'aucun test rougisse.
 *
 * ⚠️ La documentation ci-dessous est celle d'origine, DÉPLACÉE et non réécrite : elle porte des
 * arbitrages datés (`3 → 4`, `0,85 → 1`) tranchés devant l'écran en 26-11bis. Les valeurs n'ont pas
 * bougé au déménagement.
 * ─────────────────────────────────────────────────────────────────────────────── */
/**
 * ⭐ **Halo de label : BLANC PUR, NON THÉMÉ — et c'est une FONCTION, pas une décoration**
 * (ADR-26-17). Il détache le texte des liens qui passent dessous ; sans lui, un nom posé sur une
 * convergence de traits devient illisible.
 *
 * ⚠️ **Il ne dérive SURTOUT PAS de `--color-accent`.** L'accent est une entrée **tenant non
 * contrainte** (`admin_config['theme'].accent_color`) : aucune validation de contraste ne s'y
 * applique. Un halo qui en dériverait serait **non testable par principe** — on ne peut pas prouver
 * la lisibilité d'un texte cerné d'une couleur qu'un tenant choisira demain. La constante est donc
 * littérale, et un test d'INDÉPENDANCE (5 valeurs d'accent très différentes ⇒ 5 rendus identiques)
 * empêche qu'elle redevienne thémée par inadvertance.
 */
export const LABEL_HALO = '#ffffff'
/**
 * **PLAFOND de la largeur d'écran du halo, en px** (story `backlog-halo-labels-zoom-trois-moteurs`,
 * D5). Ce n'est plus LA largeur du halo : c'est sa borne haute, la largeur réelle étant
 * proportionnelle à la police écran (`haloEcranPx`).
 *
 * ⭐ **3 → 4 (revue navigateur 26-11bis).** Le halo, peint SOUS la lettre (hier par
 * `paintOrder="stroke"`, depuis D4 par la passe de halos placée sous la passe de textes), déborde de
 * la MOITIÉ de sa largeur de chaque côté du glyphe : 3 ⇒ 1,5 px visible, 4 ⇒ 2 px. **Plafond dur ~5** —
 * au-delà, deux choses cassent en même temps sur du texte à `MIN_FONT_SCREEN = 7` : les contre-formes
 * se bouchent (les boucles du `e`, `a`, `o` font 2–3 px), et les liens d'1 px qui passent sous les
 * labels sont effacés par les halos — or *le lien est la donnée*.
 *
 * ⛔ **Ne se pose JAMAIS brut dans un `strokeWidth`.** C'est une largeur d'ÉCRAN ; posée telle quelle
 * sous le `scale()` du viewport, elle vaut `4 × scale` px à l'écran, 32 px à ×8. Passage obligé :
 * `haloStrokeWidth`. Garde : `haloTraitEcranCablage.test.ts` (AC7), qui interdit la constante hors de
 * ce module.
 */
export const LABEL_HALO_WIDTH = 4
/**
 * **Plancher de la largeur d'écran du halo, en px** (D5). Sous 2 px (1 px de débord de chaque côté),
 * le halo ne détache plus le texte des liens qui passent dessous : c'est sa fonction (ADR-26-17).
 *
 * ⏳ **Valeur de départ proposée, À TRANCHER DEVANT L'ÉCRAN**
 * (AC9), comme `3 → 4` l'a été en 26-11bis.
 */
export const LABEL_HALO_WIDTH_MIN = 2
/**
 * **Ratio halo / police écran** (D5) : `0,2 × police`, soit 3 px pour la police maximale de 15 px et
 * le plancher de 2 px pour toute police sous 10 px.
 *
 * ⭐ **Pourquoi proportionnel.** Un halo à largeur CONSTANTE face à une police qui descend à 7 px (et
 * jusqu'à 2,95 px au plancher `DEFAULT_MIN_SCALE` de l'Arbre) noyait les lettres EN RÉGIME STABLE
 * (défaut D-D, dette « Le halo peut noyer les lettres » de `deferred-work.md`, absorbée ici) : à
 * 2,95 px de police, 4 px de halo opaque, c'est une plaque.
 *
 * ⏳ **À trancher devant l'écran** (AC9), avec `LABEL_HALO_WIDTH_MIN`.
 */
export const LABEL_HALO_RATIO = 0.2

/**
 * **Largeur d'ÉCRAN d'un trait, exprimée en unités UTILISATEUR** sous le `scale()` du viewport :
 * `px / scale`. Le moteur multiplie ensuite par `scale`, et le trait mesure `px` à l'écran.
 *
 * ⛔⛔ **Remplace `vector-effect: non-scaling-stroke`, qui est FAUX dans les trois moteurs sous le
 * `transform: scale()` CSS d'un ancêtre HTML** : c'est la cause des « plaques blanches » de la
 * capture du porteur (2026-09-25). Mesuré en pixels par le spike P1
 * (`scripts/spike_halo_non_scaling_stroke.cjs`) : **Firefox** ignore le transform CSS de l'ancêtre
 * (le trait grossit toujours avec le zoom) ; **WebKit** calcule juste au premier paint puis FIGE la
 * largeur au premier changement d'échelle ; **Chromium** la fige au début de la transition CSS et ne
 * la corrige qu'au prochain repaint du `<text>` : « parfois après quelques secondes, parfois jamais ».
 * La largeur en unités utilisateur est la seule variante juste partout, et c'est déjà la discipline
 * de la police (`fontSize = f(scale)`). Garde : `haloTraitEcranCablage.test.ts` (AC5).
 *
 * `scale` est celui de `PanZoomScaleContext` (QUANTIFIÉ au pas de 0,05) : c'est la valeur que lit la
 * police, et le trait doit lire la même, sinon les deux divergent entre deux paliers. Pendant la
 * transition de 120 ms, trait et police grossissent ENSEMBLE puis atterrissent justes ensemble.
 *
 * `scale` non fini ou ≤ 0 ⇒ `px` tel quel (même repli que `especeTreeLabelFontSize`) : jamais de
 * `NaN` ni d'`Infinity` dans un attribut. Hors viewport (export PNG), le contexte vaut 1.
 */
export function largeurTraitEcran(px: number, scale: number): number {
  if (!Number.isFinite(scale) || scale <= 0) return px
  return px / scale
}

/**
 * **Largeur d'ÉCRAN du halo pour une police écran donnée**, en px (D5) :
 * `clamp(LABEL_HALO_WIDTH_MIN, LABEL_HALO_RATIO × police, LABEL_HALO_WIDTH)`. Police invalide ⇒
 * plancher.
 */
export function haloEcranPx(policeEcranPx: number): number {
  if (!Number.isFinite(policeEcranPx) || policeEcranPx <= 0) return LABEL_HALO_WIDTH_MIN
  return Math.min(LABEL_HALO_WIDTH, Math.max(LABEL_HALO_WIDTH_MIN, LABEL_HALO_RATIO * policeEcranPx))
}

/**
 * **Le `strokeWidth` d'un halo de label, passage OBLIGÉ** (D1, AC7) : la largeur d'écran de D5,
 * exprimée en unités utilisateur au `scale` courant.
 *
 * `policeEcranPx` = la taille À L'ÉCRAN de la police du label (`fontSize × scale`), calculée au
 * MÊME `scale` : c'est ce qui fait grossir halo et texte ensemble pendant la transition.
 */
export function haloStrokeWidth(scale: number, policeEcranPx: number): number {
  return largeurTraitEcran(haloEcranPx(policeEcranPx), scale)
}

/**
 * **Le `strokeWidth` du contour TRANSPARENT qui porte la cible d'un label** (Couronne, D4 de
 * `backlog-halo-labels-zoom-trois-moteurs`) : `LABEL_HALO_WIDTH` px d'écran, CONSTANT, et non la
 * largeur du halo peint. Avant les deux passes, la cible était le `<text>` du halo lui-même, à 4 px
 * pour toute police ; D5 ramène le halo PEINT à 2 px sous 10 px de police, et lier la cible à lui
 * aurait divisé par deux la marge pointable des noms de famille en police 7, ceux-là mêmes que cette
 * marge existe pour rendre pointables (revue de code, 2026-09-29). La cible garde sa surface (D4).
 */
export function cibleLabelStrokeWidth(scale: number): number {
  return largeurTraitEcran(LABEL_HALO_WIDTH, scale)
}
/**
 * ⭐ **0,85 → 1 (revue navigateur 26-11bis).** Un halo semi-transparent laisse remonter le trait
 * coloré qui passe sous le texte — c'est ce voile, plus que l'épaisseur, qui « salissait » la
 * lecture. Le geste devient indispensable depuis que le TEXTE LUI-MÊME est coloré : un label vert
 * cerné d'un blanc translucide posé sur un lien vert n'a plus de séparation figure/fond du tout.
 */
export const LABEL_HALO_OPACITY = 1
