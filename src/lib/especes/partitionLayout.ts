// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Epic 23 (story 23-5) — 1ʳᵉ `d3.partition` du projet : PIPELINE PUR, projection-agnostique,
 * golden-testable. **Sans `'use client'`, sans React, sans SVG, sans `pool`, AUCUNE notion
 * d'angle/pixel/canvas** (cadrage §P2 : « le socle ne connaît ni SVG, ni angle, ni pixel »).
 * C'est cette pureté qui de-risque le couplage ET rend le SUNBURST (23-suivant) à moindre coût :
 * il rebranchera une projection POLAIRE sur ces mêmes `[0,1]²`, sans retoucher le layout.
 *
 * Seul import externe : `d3-hierarchy` (déjà dep, utilisé par `treeReposition.ts`). `partition`
 * vient du MÊME paquet que `hierarchy` → **aucune dépendance npm ajoutée**. `d3-shape` est
 * **INTERDIT** (P2, INV multi-tenant) : un icicle rectangulaire n'a pas d'arcs — chaque dep
 * transitive est payée par TOUTES les instances même sans la repr.
 *
 * Trois exports purs (+ le golden `partitionLayout.test.ts`) :
 *  - `buildPartition` : `d3.hierarchy().sum().sort().partition().size([1,1])` aplati en liste
 *    ORDONNÉE déterministe (pré-ordre DFS sur les enfants triés) → `PartitionNode[]` en `[0,1]²` ;
 *  - `nodeCoordOf`     : (name, level) → `SupraCoord | null` (jamais `species` : les feuilles sont
 *    des FAMILLES, pas des espèces — invariant de type de l'icicle) ;
 *  - `colorForNode`    : la couleur d'une CLASSE (ancêtre `level === 3`) est un **ÉCHANTILLON de
 *    la rampe tenant** (`sampleRamp(frac(i·φ))`, le générateur de l'Arbre) ; le RANG ne fait
 *    qu'**éclaircir** — story 26-1 / **ADR-26-22**.
 *    Addendum `backlog-arbre-couleurs-2` (2026-10-26) : **la couleur suit l'ANCRE, pas la classe** ;
 *    une ancre sans classe (Squamata, que TaxRef laisse sans classe) est indexée APRÈS les classes
 *    (`buildAncres`). Aucun nœud fabriqué ; ADR-26-22 intact, l'ancre reçoit un échantillon de la rampe.
 *    ⚠️ Ne consomme ni `generateCategoricalColors` (échantillonnage golden-ratio CONTINU : des
 *    mid-points, le camaïeu d'origine) ni HSL (pas de modèle de luminance ⇒ une séparation
 *    NOMINALE qu'on a livrée verte et vue rejeter) ;
 *  - `isActive`        : `node.coord == activeSelection` (highlight cross-filter).
 *
 * Métrique : `value` = richesse spécifique = `COUNT(DISTINCT cd_ref_sp)` (ADR-20-04, INV-F), déjà
 * agrégée par `computeAggregates` — l'aire icicle est ∝ à cette valeur SANS divergence avec la
 * table (additivité §D-1 : un `cd_ref_sp` vit dans une seule famille). JAMAIS `nb_obs`.
 */
import { hierarchy, partition, type HierarchyRectangularNode } from 'd3-hierarchy'
import type { SupraCoord } from '@/components/dashboards/representations/types'
// ⚠️ `UNKNOWN_BUCKET` n'est plus importé ici : ce module lit le drapeau `isUnknown` ÉMIS par
// `buildTaxoTree`, il ne compare plus au jeton (D3). Le ré-importer serait le premier pas du
// retour en arrière.
import { LEVEL_TO_RANG, valeurPropre, type TaxonDatum } from './buildTaxoTree'
import { hexToRgb, sampleRamp, darkenHex } from '@/utils/colors'
import { rgbToOklch, oklchToHex, clampChromaToGamut, maxChromaInGamut } from '@/utils/oklch'
import { SEGMENT_STROKE_DARKEN } from './segmentStroke'
import { fratrieMixte } from './rangVisible'
import { CRAN_LIGNEE, REGLAGES_ARBRE_DEFAUT, type ReglagesArbre } from './reglagesArbre'

/**
 * Niveau taxonomique d'une CLASSE dans la hiérarchie (`0=Vivant … 3=Classe … 5=Famille`, cf.
 * `LEVEL_TO_RANG`). Dimension de coloration (story backlog-especes-repr-polish, Commit 2) : colorier
 * par CLASSE (Aves/Insecta/Mammalia…) au lieu de PHYLUM. Arthropoda ≈ 90 % des espèces → un seul
 * phylum couvrait la quasi-totalité de l'écran d'une teinte ; la CLASSE est la catégorie mentale du
 * visiteur (« oiseau/insecte/mammifère », pas « Chordata ») et éclate la couleur là où elle porte du sens.
 */
/**
 * ⭐ **EXPORTÉ depuis la revue navigateur 26-11bis** (il était privé) : la Couronne peint désormais
 * ses labels avec la teinte de leur **ancêtre de rang CLASSE** et non celle de leur propre nœud
 * (`colorForNode({ ...d, level: CLASSE_LEVEL }, ramp, 'link')`). Le rang d'ancrage doit être LU au
 * point de verrouillage, jamais recopié en littéral `3` dans un composant : `fillForNode` calcule
 * `palier = node.level − CLASSE_LEVEL`, donc les deux valeurs doivent bouger ensemble ou la teinte
 * d'ancrage dériverait d'un cran, en silence.
 */
export const CLASSE_LEVEL = 3

/**
 * Story 26-1 / **ADR-26-22** — **la couleur d'une classe EST un échantillon de la rampe tenant.**
 *
 * ⭐ **4ᵉ modèle de cette story, et les trois précédents partageaient le même défaut, invisible
 * jusqu'à ce qu'on le mesure : ils FIGEAIENT LA CLARTÉ.** Depuis ADR-26-01 la clarté était
 * « réservée au rang », donc les 26 classes vivaient toutes à une seule et même valeur de `L`. Or
 * la rampe d'un tenant mesuré étale ses sept stops de `L 0,391` (`#2d5016`) à `L 0,752` (`#daa520`) : **la
 * clarté est l'axe de variété principal de la charte**. La figer revenait à retirer à la marque ce
 * qui la rend reconnaissable — et on l'a fait trois fois de suite.
 *
 * Le constat qui a tranché : de toutes les représentations de `/especes`, **la seule que le
 * porteur ait jamais approuvée est l'ARBRE** — c'est-à-dire la seule que cette story n'avait
 * jamais touchée. Mesure comparée de sa palette contre celle qu'on venait de livrer :
 *
 * | | Arbre (approuvé) | 3ᵉ modèle (rejeté) |
 * |---|---|---|
 * | clarté | **0,391 → 0,750** | 0,470 → 0,470 |
 * | chroma | 0,070 → 0,159 | 0,050 → 0,134 |
 * | arc de teinte | 81° | 96° |
 * | `ΔE` mini | **0,0261** | 0,0097 |
 *
 * Teinte et chroma étaient déjà les bonnes. La clarté figée expliquait à elle seule et le rejet,
 * et le fait que la construction « optimisée » séparait **2,7× moins bien** que celle qu'elle
 * prétendait remplacer.
 *
 * **Le modèle retenu : on ne SYNTHÉTISE plus une palette, on ÉCHANTILLONNE la rampe.**
 * `t = frac(classeIndex × φ)` puis interpolation entre deux stops adjacents — soit exactement
 * `generateCategoricalColors`, le générateur de l'Arbre. Toute couleur produite est littéralement
 * un mélange de deux stops voisins de la charte : « des couleurs de la rampe ou des dérivées de
 * celles-ci » cesse d'être un AC à vérifier pour devenir une propriété de CONSTRUCTION.
 *
 * ⭐ **Et c'est O(1) par nœud.** `generateCategoricalColors(n, ramp)[i]` ne dépend PAS de `n` — la
 * position est `(i·φ) % 1`, le tableau n'est qu'un contenant ⇒ `sampleRamp(frac(i·φ), ramp)` rend
 * la même couleur au byte près sans connaître le nombre de classes. Équivalence vérifiée sur
 * `n ∈ {8, 16, 26, 40}`.
 *
 * ⛔ **Ne pas « optimiser » en re-synthétisant une palette dans un espace perceptuel.** C'est
 * exactement ce qu'ont fait les trois passages rejetés. Toute construction qui n'échantillonne pas
 * la rampe finit par produire des couleurs que la charte ne contient pas.
 */
const PHI = 0.618033988749895

/**
 * Story `backlog-arbre-couleurs-3` (D3-3) : position de rampe d'une ancre, `frac((index + tirage)·φ)`.
 * `tirage = 0` ⇒ `(index + 0) · φ`, soit l'expression d'avant la story à l'octet (D3-2). Le tronc
 * n'en dépend pas (il ne consomme aucune position).
 */
export function positionAncre(index: number, tirage: number): number {
  return ((index + tirage) * PHI) % 1
}

/**
 * Replie une position dans `[0, 1]` par RÉFLEXION aux bornes : la rampe n'est pas cyclique, `1,07`
 * donne `0,93`, jamais `0,07` (qui sauterait à l'autre bout de la charte). Idempotente sur `[0, 1]`.
 */
export function refleter(t: number): number {
  const m = ((t % 2) + 2) % 2
  return m > 1 ? 2 - m : m
}

/**
 * Story `backlog-arbre-couleurs-3` (D3-5) : demi-largeur de l'éventail de chaque ancre, indexée par
 * `classeIndex` : `min(cran / 2, distanceMin / 2)`, où `distanceMin` sépare l'ancre de la plus proche
 * des AUTRES ancres (toutes : classes et ancres sans classe, `N + M`, tirage compris). Aucun enfant ne
 * tombe ainsi plus près d'une autre ancre que de la sienne (AC7 : inégalité triangulaire, et la
 * réflexion rapproche un enfant de son ancre, jamais ne l'en éloigne).
 *
 * Calculée UNE fois par arbre par les constructeurs (`champsLignee`), jamais par nœud : O(nbAncres²),
 * soit ~1 400 opérations pour les 37 ancres d'une base réelle.
 */
export function demiLargeurs(nbAncres: number, tirage: number, cran: number): number[] {
  const positions = Array.from({ length: nbAncres }, (_, i) => positionAncre(i, tirage))
  return positions.map((t, i) => {
    let distanceMin = Infinity
    positions.forEach((autre, k) => {
      if (k !== i) distanceMin = Math.min(distanceMin, Math.abs(autre - t))
    })
    return Math.min(cran / 2, distanceMin / 2)
  })
}

/**
 * Story `backlog-arbre-couleurs-3` (D3-4) : position de rampe d'un enfant direct d'ancre. `j` est son
 * rang dans la fratrie COMPLÈTE (ordre d'insertion) ; `frac((j + 1)·φ)` répartit les frères de part
 * et d'autre de l'ancre sans jamais se répéter, comme `frac(i·φ)` répartit les ancres.
 */
export function positionEnfant(tAncre: number, j: number, demiLargeur: number): number {
  return refleter(tAncre + demiLargeur * (2 * (((j + 1) * PHI) % 1) - 1))
}

/**
 * Bande de clarté des CLASSES, et pas d'éclaircissement par rang.
 *
 * ⚠️ **La clarté porte désormais DEUX choses, et c'est le renversement d'ADR-26-22** : la position
 * relative de la classe dans l'amplitude de clarté de la charte **plus** son rang taxonomique. Les
 * trois modèles précédents ne lui donnaient que le rang, ce qui aplatissait la palette. Le prix :
 * les strates ne sont plus parfaitement disjointes — la famille d'une classe sombre peut atteindre
 * la clarté de la classe d'une branche claire. **Assumé** : c'est ce qui rend la charte
 * reconnaissable, et la profondeur reste lisible DANS une branche, là où le lecteur la lit.
 *
 * ⚠️ **`CLASSE_L_SPAN` est une RECOMPRESSION, pas l'amplitude de la charte.** La rampe étale ses
 * clartés sur ~0,36 ; on les replace dans 0,26 pour réserver `2 × BRANCH_L_STEP` au-dessus. Sans
 * cette réserve, une classe déjà claire — `Insecta`, sauge pâle, **78 % de la surface** sur une
 * base réelle — verrait son ordre et sa famille buter sur le plafond : `ΔL` mesuré **0,012**, soit un
 * dégradé de masse invisible sur les trois quarts du dessin. Avec la réserve : `ΔL = 0,11` partout.
 */
const CLASSE_L_MIN = 0.38
const CLASSE_L_SPAN = 0.26
const BRANCH_L_STEP = 0.11
const BRANCH_L_LEVELS = 3

/**
 * **TRONC** — bande de clarté DÉDIÉE et DISJOINTE de celle des classes, par rang (`0` = racine
 * `Vivant`, `1` = règne, `2` = phylum). Chroma quasi nulle : le tronc est **structuré sans être
 * coloré**, et ne consomme **aucune** teinte — le budget reste entier pour les classes.
 *
 * ⚠️ **Correction d'une COLLISION D'ENCODAGE, pas une demande esthétique** (ADR-26-20, R2). La
 * règle « aucune teinte gratuite » d'ADR-26-01 était juste, mais sa PORTÉE était trop large :
 * écrite pour la relation VERTICALE (un parent ne s'approprie pas la couleur d'une de ses
 * branches), elle a peint `Cordés` et `Arthropodes` — deux **frères adjacents de même rang** — à
 * l'identique. Deux valeurs différentes, un seul signal : un lecteur qui voit une bande continue
 * lit UN objet.
 *
 * ⛔ **Teinte moyenne des enfants : REFUSÉE et à ne pas re-proposer.** Une moyenne circulaire de
 * teintes bien réparties tend vers un gris INSTABLE — filtrer une classe changerait la couleur du
 * phylum. Une couleur qui bouge selon le filtre n'est plus une identité, c'est un artefact.
 */
const TRUNK_L_BY_LEVEL = [0.20, 0.24, 0.30]
/**
 * Micro-décalage alterné entre **frères de même rang**, sur la parité de `siblingIndex` : ±0,035,
 * soit `ΔL = 0,07` entre deux frères adjacents (~1,5× le JND OkLab — visible sans crier).
 *
 * ⚠️ **Sur l'index d'INSERTION, jamais sur l'ordre trié par volume** : `buildPartition` trie la
 * fratrie par richesse décroissante, donc un filtre qui change les volumes permuterait les frères
 * — et leur clarté sauterait. Même discipline que `classeIndex`, pour la même raison.
 */
const TRUNK_SIBLING_OFFSET = 0.03
/**
 * Story `backlog-arbre-couleurs-6` (D6-5) : sous une ancre épinglée, la lignée ne déplace plus de
 * position de rampe (la couleur vient de l'admin), elle alterne la clarté des enfants d'ancre par la
 * parité de `j`, ± cette valeur, en plus du palier. ⏳ Valeur d'écran, à confirmer au gate visuel.
 */
const EPINGLE_LIGNEE_OFFSET = 2 * TRUNK_SIBLING_OFFSET
/** Bornes dures de la bande de tronc — garantissent le **fossé** avec la bande des classes. */
const TRUNK_L_MIN = 0.17
const TRUNK_L_MAX = 0.33
/**
 * Chroma du tronc, en **fraction de la chroma de marque** — présente, mais sous le seuil de
 * « couleur » : le tronc porte la teinte du tenant sans jamais devenir une branche.
 *
 ⚠️ **Une fraction du PLAFOND de matière, et non les `C ≈ 0,02` d'ADR-26-20 — mesure à l'appui.**
 * À la clarté du tronc (0,26–0,41), `C = 0,02` ne se distingue pas d'un charbon neutre : `#272e24`
 * à `L 0,29`. Le rendu correspondant remplaçait la « barre morte » verte par une barre morte
 * NOIRE sur ~40 % du dessin — le même défaut repeint. À `0,38 × C_hi`, le même palier donne un
 * vert forêt profond, cousin direct de `#2d5016` (la marque, `L 0,391 · C 0,095`). L'ADR écrivait
 * « gris-vert **tenant** » : à `C = 0,02`, la part « tenant » est invisible.
 * ⛔ Toujours **zéro teinte consommée** : le tronc utilise la teinte d'ancrage, pas un cran de la
 * roue — le budget des classes reste entier.
 */
const TRUNK_C_RATIO = 0.55

/**
 * Story 26-11 (ADR-26-17) — **rôles de couleur**. Un rôle ne change JAMAIS la teinte : il ne
 * module que la clarté et la chroma. C'est ce qui permet à la Couronne d'utiliser quatre
 * traitements visuels différents sans qu'aucune branche change d'identité.
 *
 * - `'fill'` — la couleur canonique, **strictement inchangée** depuis ADR-26-22 (défaut) ;
 * - `'stroke'` — le contour de repos, **délégué à `darkenHex`** : c'est la définition de la parité
 *   avec les 4 reprs à pavage (ADR-26-02), pas un réglage. « Aucune règle nouvelle » (D13) ;
 * - `'link'` — le trait d'une arête radiale : **plus sombre et plus saturé** que le remplissage,
 *   parce qu'une teinte portée par un trait fin translucide est perçue beaucoup plus faiblement
 *   que la même sur une surface pleine ;
 * - `'node'` — le point d'un nœud : **chroma poussée au maximum du gamut** à cette clarté. Les
 *   nœuds sont des accents ponctuels qui doivent trancher sur leur propre lien.
 *
 * ⚠️ **`'fill'` est le DÉFAUT et le 3ᵉ paramètre, pas le 2ᵉ.** `colorForNode(node, ramp)` a DÉJÀ
 * deux paramètres — `ramp` vient de `useChartRamp()` et est injecté par tous les call-sites, c'est
 * ce qui garde la fonction pure. La signature d'ADR-26-17 (`colorForNode(node, role)`) écraserait
 * `ramp` et casserait les 4 reprs existantes. Le rôle passe donc **après**, avec défaut ⇒ **aucun
 * call-site existant ne bouge d'un octet**, et c'est ce qui rend le « zéro régression » atteignable.
 */
export type ColorRole = 'fill' | 'stroke' | 'link' | 'node'

/**
 * Écarts du rôle `'link'` par rapport au remplissage (ADR-26-17). ⏳ **Valeurs d'ÉCRAN** au sens de
 * la règle de processus de l'epic : à confirmer à la revue navigateur d'AC-R10. Question laissée
 * ouverte : *« à 913 liens fins et translucides, ΔHue ≥ 40° suffit-il encore ? »*.
 * Les tests verrouillent la FORME (plus sombre, plus saturé, même teinte), jamais ces nombres.
 *
 * ⚠️⚠️ **La clarté se module en RATIO, pas en écart absolu — et c'est une correction de l'ADR, pas
 * une préférence.** ADR-26-17 écrit « luminosité −0,25 ». Appliqué tel quel, ce serait juste sur une
 * frange claire (`L 0,71 → 0,46`) et **destructeur** sur le tronc, qui vit délibérément entre
 * `L 0,17` et `L 0,33` (`TRUNK_L_BY_LEVEL`) : `0,29 − 0,25 = 0,04`, soit un quasi-noir dont la
 * chroma s'effondre à **0** et dont la teinte, mesurée après l'aller-retour sRGB 8 bits, part de
 * **135°**. Autrement dit : la règle censée « garder la même teinte » la détruisait précisément là
 * où le trait est le plus long (les liens du centre). En ratio (`×0,75`), la couleur est **toujours
 * strictement plus sombre**, **jamais** négative, et l'écart reste proportionnel à la matière
 * disponible. Constaté par les tests d'AC-R8, pas à l'œil.
 */
const LINK_L_FACTOR = 0.75
const LINK_C_DELTA = 0.1
/**
 * ⭐ **Plafond de clarté du rôle `'link'` — une exigence d'ACCESSIBILITÉ, pas un goût.** WCAG 1.4.11
 * (« non-text contrast ») demande **≥ 3:1** entre un élément graphique porteur d'information et son
 * fond ; le fond ici est `body { background: #f3f4f6 }` (`globals.css:72`). **Mesuré** : au-delà de
 * `L ≈ 0,63` (teinte la plus défavorable de la charte), aucune chroma ne rattrape le déficit — la
 * classe la plus claire d'une base réelle au rang Famille tombait à **2,905:1**. Le simple ratio `×0,75`
 * ne suffit donc pas sur la frange claire, et le constater a demandé de calculer le ratio, pas de
 * regarder l'écran.
 *
 * ⚠️ **Le dégradé centre → frange SURVIT, il se comprime.** Le plafond n'aplatit pas la couleur : il
 * borne le haut de la plage. Deux rangs successifs d'une même branche restent distincts tant qu'ils
 * sont sous le plafond, et les branches claires se rejoignent seulement à leur extrémité — là où le
 * trait est de toute façon le plus court.
 */
const LINK_L_MAX = 0.6

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi)

/** Médiane (robuste aux accents isolés d'une charte, là où une moyenne se ferait tirer par eux). */
function mediane(valeurs: number[]): number {
  const tri = [...valeurs].sort((a, b) => a - b)
  const m = tri.length >> 1
  return tri.length % 2 ? tri[m] : (tri[m - 1] + tri[m]) / 2
}

/**
 * **Ce que la palette dérive encore de la rampe tenant** — depuis ADR-26-22 la couleur d'une
 * classe est ÉCHANTILLONNÉE (`sampleRamp`), donc l'essentiel n'a plus besoin d'être dérivé. Il
 * reste deux choses :
 *  - `h` / `c` : teinte et chroma du premier stop **CHROMATIQUE** — le TRONC seul s'en sert ;
 *  - `lMin` / `lSpan` : amplitude de clarté de la charte, qui sert à **replacer** la clarté
 *    échantillonnée dans la bande `[CLASSE_L_MIN, +CLASSE_L_SPAN]`.
 *
 * ⭐ **Arité STRICTEMENT 1, et un test l'assère.** Même réflexe que `homeFor.length === 1`
 * (`src/lib/__tests__/appMode.test.ts`) : un futur `deriveAnchor(ramp, override)` resterait pur,
 * typé et **vert aux tests**, tout en laissant un call-site figer une valeur en dur — c'est-à-dire
 * rendre la rampe tenant décorative sans que rien ne rougisse.
 *
 * ⚠️ **`h` = « premier stop CHROMATIQUE », pas `stops[0]`.** `rgbToOklch` rend `h: 0` pour un gris
 * pur — une CONVENTION, pas un rouge. Une rampe ouvrant sur un neutre (`#555555`, `#ffffff` : cas
 * banal d'une charte qui commence par sa couleur de fond) donnerait sinon au tronc un rouge que le
 * tenant n'a jamais choisi : bug silencieux PAR TENANT.
 *
 * ⚠️ **Lecture via `hexToRgb` (`colors.ts`) et non `hexToOklch` (`oklch.ts`)**, alors que les deux
 * existent : `oklch.ts` ne dépend de RIEN, son parseur ignore donc `rgb(...)` — or une rampe TENANT
 * peut arriver sous cette forme depuis une variable CSS (cas documenté à `hexToRgb` depuis 26-2).
 *
 * ⚠️ **Coût : O(|ramp|) par appel, donc par NŒUD.** ~7 stops, borné et constant — ne pas écrire
 * « O(1) » dans un commentaire d'appelant.
 */
export function deriveAnchor(ramp: string[]): {
  h: number
  c: number
  lMin: number
  lSpan: number
} {
  const stops = ramp.map((hex) => {
    const { r, g, b } = hexToRgb(hex)
    return rgbToOklch(r, g, b)
  })
  const chromatiques = stops.filter((s) => s.c > 0)
  const base = chromatiques.length > 0 ? chromatiques : stops
  const ls = base.map((s) => s.l)
  const lMin = Math.min(...ls)
  return { h: base[0].h, c: mediane(base.map((s) => s.c)), lMin, lSpan: Math.max(...ls) - lMin }
}

/**
 * **Enveloppe de teinte de la rampe tenant**, en `{ min, span }` — `min + span` peut dépasser 360°,
 * c'est voulu (un arc qui enjambe le rouge est un arc, pas deux).
 *
 * ⚠️ **Depuis ADR-26-22, cette fonction ne CONTRAINT plus rien : elle CONSTATE.** Le confinement
 * à la charte est devenu structurel — toute couleur de classe est un mélange de deux stops
 * voisins, donc dans l'enveloppe par construction. `hueArc` ne sert plus qu'à l'**énoncer** dans
 * `AC-CONFINEMENT`, et c'est bien ainsi : un invariant garanti par construction se vérifie, il ne
 * se calcule pas.
 *
 * ⚠️ **Enveloppe CIRCULAIRE, jamais `min/max` sur des degrés bruts.** C'est l'erreur qui a coûté
 * deux passages à cette story, en plus petit : un `Math.min/max` sur des angles décrit un segment
 * de droite, pas un arc. Une charte `{ 350°, 10°, 30° }` y serait lue « de 10° à 350° », soit
 * **340°** — l'inverse exact de son enveloppe réelle (40°). On cherche donc le plus grand TROU
 * circulaire entre teintes voisines ; l'arc est son complément.
 */
export function hueArc(ramp: string[]): { min: number; span: number } {
  const hs = ramp
    .map((hex) => {
      const { r, g, b } = hexToRgb(hex)
      return rgbToOklch(r, g, b)
    })
    .filter((c) => c.c > 0)
    .map((c) => c.h)
    .sort((a, b) => a - b)
  if (hs.length === 0) return { min: 0, span: 0 }
  if (hs.length === 1) return { min: hs[0], span: 0 }
  let trou = -1
  let apres = 0
  for (let i = 0; i < hs.length; i++) {
    const suivant = i + 1 < hs.length ? hs[i + 1] : hs[0] + 360
    if (suivant - hs[i] > trou) {
      trou = suivant - hs[i]
      apres = (i + 1) % hs.length
    }
  }
  return { min: hs[apres], span: 360 - trou }
}

/**
 * Un rectangle de l'icicle en coordonnées NORMALISÉES `[0,1]²` (jamais des pixels — la projection
 * en px vit dans `PartitionChart`, la projection polaire vivra dans le sunburst). `x0..x1` = étalement
 * dans la fratrie ; `y0..y1` = profondeur (0 en haut → 1 au plus profond, convention d3.partition).
 */
export interface PartitionNode {
  /** Coordonnée du socle (`{kind:'supra', rang, lbNom}`) — monnaie du cross-filter. Toujours `supra`
   *  (feuilles = familles) ; `null` ne survient jamais pour un nœud rendu (level ∈ 1..5). */
  coord: SupraCoord
  name: string
  /** Niveau taxonomique (`1=Règne … 5=Famille`). La racine `Vivant` (level 0) est EXCLUE du rendu. */
  level: number
  /** Profondeur d3 DANS LA VUE COURANTE (0=racine de la vue, omise du rendu ⇒ nœuds rendus ≥ 1).
   *  Égale `level` en vue COMPLÈTE (arbre uniforme), mais **PAS** après un re-root : un drill sur un
   *  ordre rend ses familles à `depth 1` alors qu'elles restent `level 5`. C'est `depth` — la
   *  profondeur relative à la vue — que lit la garde de parenté des labels (`appliquerParente`,
   *  26-13). ⚠️ Le LOD par rang qui la lisait avant (26-8) a été SUPPRIMÉ : la profondeur ne décide
   *  plus d'un droit d'écrire, seulement d'une cohérence parent↔enfant. */
  depth: number
  /** Richesse spécifique agrégée = `COUNT(DISTINCT cd_ref_sp)` (ADR-20-04, INV-F). */
  value: number
  x0: number
  x1: number
  y0: number
  y1: number
  /** Bucket « Inconnu » (taxonomie absente) → **non filtrable** (miroir strict de la table). */
  isUnknown: boolean
  /** Index DFS (pré-ordre, ordre d'insertion) de l'ANCRE de couleur (la classe, ou à défaut le premier
   *  rang au-dessous, `buildAncres`), `-1` pour les nœuds AU-DESSUS (Règne, Phylum → tronc neutre).
   *  Clé de `colorForNode`, qui réutilise la palette catégorielle. ⚠️ STABLE = ordre DFS, PAS le count (la couleur d'une classe
   *  ne saute pas quand un filtre change les volumes). */
  classeIndex: number
  /** Index du nœud dans sa fratrie, **en ordre d'INSERTION `buildTaxoTree`** (pas l'ordre trié par
   *  volume) et calculé sur l'arbre COMPLET. Sert au micro-décalage de clarté entre frères du
   *  TRONC (`colorForNode`) : sans lui, deux phylums adjacents seraient peints à l'identique.
   *  ⚠️ Même discipline de stabilité que `classeIndex` — un index tiré de l'ordre trié ferait
   *  sauter la clarté d'un phylum au premier filtre qui change les volumes. */
  siblingIndex: number
  /** Story `backlog-arbre-couleurs-2` (D2-3) : `level` de l'ancre de couleur quand ce n'est pas une
   *  classe (`buildAncres`). Absent sur une branche complète. */
  niveauAncre?: number
  /** Story `backlog-arbre-couleurs-2` (D2-4) : les frères affichés n'ont pas tous le même `level`
   *  (`fratrieMixte`), le rang s'écrit donc sous le libellé. Absent sur une fratrie homogène. */
  fratrieMixte?: true
  /** Story `backlog-arbre-couleurs-3` : lignée de couleur (`champsLignee`), en mode lignée seulement. */
  lignee?: { j: number; demiLargeur: number }
  /** Story `backlog-arbre-couleurs-6` : `cd_ref` de l'ancre épinglée (`champsEpingle`), sous épingle seulement. */
  cdRefAncre?: number
  /** Story `backlog-filtres-especes-10` : espèces retenues par les filtres et total du catalogue,
   *  recopiés de `TaxonDatum`. Absents sans filtre ; `retenues: 0` = éteint (`etatNoeud`). */
  retenues?: number
  total?: number
}

/**
 * `(name, level)` → coordonnée du socle. `level ∈ 1..5` (règne…famille) → `SupraCoord` ; hors de
 * cette plage (ex. `Vivant` level 0, jamais rendu) → `null`. **Jamais `species`** : les feuilles de
 * l'arbre sont des FAMILLES, donc `onNavigateSpecies` reste no-op côté icicle (invariant de type).
 */
export function nodeCoordOf(name: string, level: number): SupraCoord | null {
  const rang = LEVEL_TO_RANG[level]
  if (!rang) return null
  return { kind: 'supra', rang, lbNom: name }
}

/**
 * Sous-ensemble structurel suffisant pour décider de l'activité d'un nœud : `isActive` ne lit que
 * `coord.rang` et `coord.lbNom`.
 *
 * ⭐ **Élargi en 26-9, exactement comme `ColorableNode` l'a été en 26-11, et pour la même raison.**
 * La Mosaïque portée rend des `TreemapRect` — pas des `PartitionNode` (ni `x0/x1/y0/y1`, ni `depth`
 * de vue re-rootée). L'alternative aurait été un second `isActive` local dans `TreemapChart` : deux
 * définitions de « le nœud actif » qui divergeraient au premier ajustement, en silence. `PartitionNode`
 * reste assignable ⇒ **aucun call-site existant ne change**.
 */
export interface SelectableNode {
  coord: SupraCoord
}

/**
 * Le nœud est-il la sélection cross-filter courante ? Pur, name-based (même identité que
 * `TaxoTreeTable.isCurrent` : `rang` + `lbNom`). `null` ⇒ aucun highlight.
 */
export function isActive(node: SelectableNode, activeSelection: SupraCoord | null): boolean {
  return (
    !!activeSelection &&
    node.coord.rang === activeSelection.rang &&
    node.coord.lbNom === activeSelection.lbNom
  )
}

/**
 * Niveau des FEUILLES de l'arbre (`0 Vivant → 5 Famille`, cf. `LEVEL_TO_RANG` /
 * `buildTaxoTree`). Constante de FORME d'arbre, un seul point de vérité : après la story 26-7,
 * `level < 5` ne doit plus être écrit à la main nulle part dans `src/components/**` (AC-7c).
 */
const LEAF_LEVEL = 5

/**
 * Story 26-7 (D2/AC-7c) — **le nœud peut-il être re-rooté (drill-down) ?** PUR, jumeau exact
 * d'`isActive` ci-dessus (même forme, même rôle, même fichier). Feuilles (familles, `level 5`) et
 * bucket « Inconnu » exclus : un re-root y produirait une vue vide.
 *
 * ⚠️ **Le `!!onDrillNode` des charts N'ENTRE PAS dans ce prédicat.** C'est un fait de CÂBLAGE
 * (« ce parent m'a-t-il passé le handler ? »), pas une propriété du nœud — les composants gardent
 * donc `const drillable = isDrillableNode(node) && !!onDrillNode`. Mélanger les deux rendrait ce
 * module dépendant d'un détail de montage React et le sortirait de sa pureté.
 *
 * ⭐ **Paramètre ÉLARGI à `{ isUnknown, level }`** (story `backlog-especes-vue-derivee-du-filtre-1`) :
 * la TABLE s'en sert pour Maj+Entrée, l'équivalent clavier du double clic, sur ses `FlatRow`, même
 * prédicat que le geste souris, jamais un `level < 5` recopié. `PartitionNode` reste assignable.
 *
 * ⭐ **Quatre call-sites, pas deux** : la règle servait déjà au gate du double-clic dans
 * `PartitionChart` et `SunburstChart` (copie honnête assumée) ; l'affordance de 26-7 (curseur
 * distinct + ligne de geste au tooltip) en a besoin dans les deux wrappers. Sans extraction, chaque
 * ligne de l'Epic 26 recopiait le seuil dans deux fichiers de plus.
 */
export function isDrillableNode(node: Pick<PartitionNode, 'isUnknown' | 'level'>): boolean {
  return !node.isUnknown && node.level < LEAF_LEVEL
}

/**
 * Couleur d'un nœud, fonction **PURE** — **point de verrouillage UNIQUE** d'ADR-26-01, consommé par
 * les **4 représentations** issues de `buildPartition` : Empilement (`icicle`), Rayonnement
 * (`sunburst`), Mosaïque (`treemap`) et Galaxie. Aucun composant ne calcule de couleur de taxon.
 *
 * **Le modèle, depuis ADR-26-22 : la classe est un ÉCHANTILLON de la charte, le rang l'éclaircit.**
 *  - **TEINTE + CHROMA** = pris TELS QUELS à la rampe tenant (mélange de deux stops voisins) ;
 *  - **CLARTÉ** = la position de l'échantillon dans l'amplitude de la charte, **replacée** dans la
 *    bande des classes, **plus** le rang (`node.level`) — Classe → Ordre → Famille.
 *
 * ⭐ **Ce que les TROIS modèles rejetés avaient en commun : ils figeaient la clarté des classes.**
 * Chacun synthétisait une palette (roue HSL, roue OkLCH 360°, réseau confiné) en réservant `L` au
 * rang seul. Or la clarté est l'axe de variété principal de la charte mesurée (`0,391 → 0,752`) :
 * la figer retire à la marque ce qui la rend reconnaissable. La palette de l'ARBRE — la seule
 * jamais approuvée, et la seule que cette story n'avait jamais touchée — ne la figeait pas.
 *
 * ⛔ **Ne pas re-synthétiser une palette « mieux séparée ».** Les trois tentatives l'ont fait, et
 * la dernière séparait **2,7× MOINS BIEN** (`ΔE 0,0097`) que l'échantillonnage qu'elle remplaçait
 * (`0,0261`). Optimiser la séparation dans un espace perceptuel ne bat pas la charte : ça en sort.
 *
 * ⚠️ **`level`, JAMAIS `depth`.** `level` est le RANG taxonomique (invariant au re-root) ; `depth`
 * est la profondeur d3 DANS LA VUE (elle change quand on drille). Avec `depth`, la couleur d'une
 * branche **sauterait au drill-down** — exactement ce que tout le design de `classeIndex` s'emploie
 * à éviter. Gardé par le test « STABILITÉ couleur : une classe garde sa teinte du full-tree quand
 * on drille » (`partitionLayout.test.ts`).
 *
 * ⚠️ **`node.level` et `node.siblingIndex` sont LUS SANS REPLI.** Ce sont des champs **requis** de
 * `PartitionNode` : un `?? 3` défensif transformerait un futur appelant fautif en couleur
 * plausible-mais-fausse (même discipline que le refus des replis permissifs ailleurs dans le
 * projet). Un nœud fabriqué à la main sans ces champs doit produire du bruit, pas du vert.
 *
 * ⚠️ **Divergence assumée avec l'ARBRE legacy** (`TreeTaxonomique.tsx` → `buildNodeColorMap` avec
 * `ESPECE_COLOR_GROUP_DEPTH = 2`) : c'est le seul autre pipeline de couleur de la page, et il
 * colorie par **PHYLUM** via `generateCategoricalColors`. La divergence n'est plus seulement
 * d'INDEX (élagage `pruneTaxoTree` vs arbre entier) mais d'ESPACE et de MODÈLE (phylum + palette
 * sRGB échantillonnée vs classe + roue OkLCH). **Dette figée assumée**, hors périmètre de l'Epic 26
 * (liste fermée) : unification propre = module `taxoColors` partagé, story ultérieure.
 *
 * ⚠️ **Le tronc n'est PLUS `ramp[0]`** (AC6 du premier passage, **abrogé** par ADR-26-20/R2). Peindre
 * Règne et Phylum de la même couleur d'amorce était une **collision d'encodage** : `Cordés` et
 * `Arthropodes`, deux frères adjacents de même rang, lisaient comme un seul objet. Voir
 * `TRUNK_L_BY_LEVEL`.
 *
 * ⚠️ **Coût : O(|ramp|) + une recherche binaire de gamut (24 itérations) PAR NŒUD.** Borné et
 * constant, jamais fonction de `classeIndex` ni de la taille de l'arbre. ⛔ **Ne pas ajouter de
 * cache** : `fills` est déjà mémoïsé côté `PartitionChart`/`SunburstChart`, `cmap` côté
 * Mosaïque/Galaxie — un cache de plus serait une source d'invalidation pour zéro gain mesurable.
 *
 * ⭐ Signature `(node, ramp, role?)` **dans cet ordre, à ne pas réordonner** — le 3ᵉ paramètre a été
 * ajouté par la story 26-11 (ADR-26-17) et `'fill'` (défaut) est **strictement** le comportement
 * antérieur : aucun call-site existant ne passe de 3ᵉ argument, donc aucun ne bouge. Ne pas passer
 * à un objet d'options.
 *
 * ⭐ **Le 1ᵉʳ paramètre est un SOUS-ENSEMBLE STRUCTUREL, pas `PartitionNode`** (26-11). Cette
 * fonction ne lit que trois champs ; les typer explicitement (`ColorableNode`) permet à la
 * **Couronne** — qui n'est PAS une projection de `d3.partition` et n'a donc ni `x0/x1/y0/y1` ni
 * `depth` de vue — de consommer le **même** point de verrouillage. L'alternative aurait été de lui
 * faire fabriquer de faux rectangles, ou de recalculer sa propre palette : deux couleurs pour
 * `Aves` sur la même page, sans qu'aucun test ne rougisse. `PartitionNode` reste assignable — les
 * 4 call-sites existants ne changent pas.
 */
export interface ColorableNode {
  /** Rang taxonomique ABSOLU (invariant au re-root et au dépliage). ⛔ Jamais la profondeur de vue. */
  level: number
  /** Index DFS de l'ancre ancêtre (classe, ou premier rang sans classe), `-1` au-dessus (tronc). */
  classeIndex: number
  /** Index dans la fratrie, en ordre d'INSERTION. */
  siblingIndex: number
  /**
   * Story `backlog-arbre-couleurs-2` (D2-3) : `level` de l'ancre de couleur (`buildAncres`), d'où
   * se compte le palier de clarté. Absent ⇒ `CLASSE_LEVEL`, le rendu d'une branche complète.
   */
  niveauAncre?: number
  /**
   * Story `backlog-arbre-couleurs-3` (D3-7) : posé par les trois constructeurs, en mode lignée
   * seulement, sur tout nœud sous un enfant d'ancre (`champsLignee`). `j` : rang de cet enfant dans
   * la fratrie complète ; `demiLargeur` : celle de son ancre (`demiLargeurs`). Lu seulement si
   * `reglages.mode === 'lignee'`.
   */
  lignee?: { j: number; demiLargeur: number }
  /**
   * Story `backlog-arbre-couleurs-6` : `cd_ref` de l'ANCRE (pas du nœud), posé par les trois
   * constructeurs sur l'ancre épinglée et toute sa descendance (`champsEpingle`), absent ailleurs.
   * C'est la clé de `reglages.epingles`, lue en O(1).
   */
  cdRefAncre?: number
}

/**
 * ⭐ Story `backlog-arbre-couleurs-3` (D3-7) : `reglages` est le **4ᵉ paramètre**, ajouté en dernier
 * comme `role` l'avait été, avec un défaut qui rend la couleur d'avant la story à l'octet (D3-2) :
 * aucun call-site existant ne bouge. Les charts le reçoivent de `useReglagesArbre()`.
 */
export function colorForNode(
  node: ColorableNode,
  ramp: string[],
  role: ColorRole = 'fill',
  reglages: ReglagesArbre = REGLAGES_ARBRE_DEFAUT,
): string {
  const fill = fillForNode(node, ramp, reglages)
  return role === 'fill' ? fill : applyColorRole(fill, role)
}

/**
 * Applique un rôle à une couleur de remplissage. **La teinte est INVARIANTE** : seules la clarté et
 * la chroma bougent. Un rôle qui déplacerait la teinte ferait mentir tout l'encodage — une branche
 * changerait d'identité selon qu'on regarde son trait ou son point.
 *
 * ⭐ **EXPORTÉE depuis le 2026-07-29** (revue navigateur, 2ᵉ passe : *« appliquer la couleur des
 * labels travaillés pour la Couronne »* à l'Arbre). Elle était privée parce que `colorForNode` en
 * était l'unique porte d'entrée — or celle-ci exige un `ColorableNode` (`level`/`classeIndex`/
 * `siblingIndex`), une monnaie que l'**Arbre n'a pas** : il calcule ses couleurs de branche par
 * `buildNodeColorMap`, keyées par `uid`. Sans cet export, la seule voie était de recopier le calcul
 * `'link'` (clarté × `LINK_L_FACTOR`, plafonnée à `LINK_L_MAX`, chroma + `LINK_C_DELTA`) dans
 * l'Arbre — un 2ᵉ exemplaire libre de diverger, et avec lui la garantie de contraste que
 * `contrasteLabels.test.ts` ne mesure QUE sur celui-ci.
 *
 * ⚠️ `'stroke'` passe par `darkenHex` (sRGB) et non par OkLCH, **délibérément** : c'est la
 * définition de la parité avec les 4 reprs à pavage (`SEGMENT_STROKE_DARKEN`, ADR-26-02, où les
 * deux reprs Nivo utilisent le modifier `['darker', k]`). Recalculer ce contour « proprement » en
 * OkLCH donnerait un 5ᵉ contour différent des 4 autres — la divergence exacte que 26-2 a fermée.
 */
export function applyColorRole(fill: string, role: Exclude<ColorRole, 'fill'>): string {
  if (role === 'stroke') return darkenHex(fill, SEGMENT_STROKE_DARKEN)
  const { r, g, b } = hexToRgb(fill)
  const base = rgbToOklch(r, g, b)
  if (role === 'node') {
    // « Pleine saturation » = le maximum du gamut à CETTE clarté et CETTE teinte — une opération
    // définie (`maxChromaInGamut`), pas un réglage à l'œil.
    return oklchToHex(base.l, maxChromaInGamut(base.l, base.h), base.h)
  }
  // `'link'` — plus sombre et plus saturé : un trait fin translucide rend une teinte beaucoup plus
  // faiblement qu'une surface pleine. Ratio, jamais écart absolu (cf. `LINK_L_FACTOR`).
  const l = clamp(base.l * LINK_L_FACTOR, 0, LINK_L_MAX)
  return oklchToHex(l, clampChromaToGamut(l, base.c + LINK_C_DELTA, base.h), base.h)
}

/** Le calcul canonique du remplissage — corps historique de `colorForNode`, inchangé. */
function fillForNode(node: ColorableNode, ramp: string[], reglages: ReglagesArbre): string {
  if (ramp.length === 0) return '#000000'

  const ancre = deriveAnchor(ramp)

  // ── TRONC (Règne, Phylum, racine) : clarté par rang, micro-décalage par frère, zéro teinte
  // consommée — il emprunte la teinte d'ancrage, jamais un échantillon de la roue.
  if (node.classeIndex < 0) {
    const rang = clamp(node.level, 0, TRUNK_L_BY_LEVEL.length - 1)
    // Alternance ± sur la PARITÉ de l'index de frère : deux frères consécutifs EN ORDRE
    // D'INSERTION sont de parités opposées, donc à `2 × TRUNK_SIBLING_OFFSET` l'un de l'autre — ce
    // que ne garantirait pas un décalage proportionnel à l'index (qui filerait hors bande au 5ᵉ
    // frère).
    // ⚠️ **Consécutif en INSERTION ≠ voisin À L'ÉCRAN, et la limite est assumée.** `buildPartition`
    // trie la fratrie par richesse décroissante : au-delà de deux frères, le tri peut mettre côte à
    // côte deux index de même parité (donc de même clarté). Le cas nommé par ADR-26-20/R2 —
    // `Cordés` / `Arthropodes`, les deux premiers phylums — est couvert ; une paire quelconque de
    // douze ne l'est pas. ⛔ Ne PAS « corriger » en indexant sur l'ordre trié : la clarté sauterait
    // au premier filtre qui change les volumes (test « STABILITÉ index = DFS, PAS le count »), et
    // une couleur qui bouge selon le filtre n'est plus une identité.
    const sens = node.siblingIndex % 2 === 0 ? -1 : 1
    const l = clamp(TRUNK_L_BY_LEVEL[rang] + sens * TRUNK_SIBLING_OFFSET, TRUNK_L_MIN, TRUNK_L_MAX)
    return oklchToHex(l, clampChromaToGamut(l, ancre.c * TRUNK_C_RATIO, ancre.h), ancre.h)
  }

  // ── CLASSE : un ÉCHANTILLON de la rampe, pas une couleur synthétisée. `frac(i·φ)` distribue les
  // positions de façon quasi uniforme sans jamais se répéter — deux classes consécutives tombent
  // aux antipodes de la rampe, ce qui donne aux grosses branches leur écart maximal.
  // Story `backlog-arbre-couleurs-3` : le tirage décale la position de l'ancre (D3-3) ; en mode
  // lignée, un enfant d'ancre et sa descendance échantillonnent la rampe AUTOUR d'elle (D3-4). Dans
  // les deux cas la couleur est `sampleRamp(t)` : aucune teinte fabriquée (ADR-26-22, AC8).
  //
  // Story `backlog-arbre-couleurs-6` (D6-3, D6-4) : une ancre épinglée remplace l'ÉCHANTILLON par la
  // couleur de l'admin, et rien d'autre. Sa clarté passe par le même replacement dans la bande que
  // celle d'un échantillon : le poids visuel et le contraste restent ceux du système. Ni le tirage
  // ni la position de lignée n'entrent : l'index de l'ancre ne bouge pas, les autres non plus.
  const epingle = node.cdRefAncre !== undefined ? reglages.epingles?.get(node.cdRefAncre) : undefined
  let couleurSource: string
  if (epingle) {
    couleurSource = epingle
  } else {
    const tAncre = positionAncre(node.classeIndex, reglages.tirage)
    const t =
      reglages.mode === 'lignee' && node.lignee
        ? positionEnfant(tAncre, node.lignee.j, node.lignee.demiLargeur)
        : tAncre
    couleurSource = sampleRamp(t, ramp)
  }
  const echantillon = hexToRgb(couleurSource)
  const base = rgbToOklch(echantillon.r, echantillon.g, echantillon.b)

  // La clarté échantillonnée est REPLACÉE dans la bande des classes (position relative conservée),
  // puis décalée par le rang. `lSpan === 0` (charte à clarté unique) ⇒ milieu de bande. Une épingle
  // saisie peut sortir de l'amplitude de la charte (`#ffffff`) : sa position est bornée à la bande.
  // ⛔ Pas l'échantillon : le borner changerait d'un octet une rampe ouvrant sur un neutre (AC3).
  const brute = ancre.lSpan > 0 ? (base.l - ancre.lMin) / ancre.lSpan : 0.5
  const position = epingle ? clamp(brute, 0, 1) : brute
  // Story `backlog-arbre-couleurs-2` (D2-3) : le palier se compte depuis l'ANCRE. Squamata, ancre
  // de rang ordre, est au palier 0 comme Amphibia, sa voisine de rang classe.
  const palier = clamp(node.level - (node.niveauAncre ?? CLASSE_LEVEL), 0, BRANCH_L_LEVELS - 1)
  // D6-5 : en lignée sous épingle, les frères se distinguent par la clarté, sans teinte fabriquée.
  const ecartLignee =
    epingle && reglages.mode === 'lignee' && node.lignee
      ? (node.lignee.j % 2 === 0 ? -1 : 1) * EPINGLE_LIGNEE_OFFSET
      : 0
  const l = CLASSE_L_MIN + position * CLASSE_L_SPAN + palier * BRANCH_L_STEP + ecartLignee

  // Teinte et chroma sont pris TELS QUELS à la charte. Le clamp de gamut est structurel : à la
  // clarté replacée, la chroma d'origine peut sortir du gamut, et `oklchToHex` l'écrêterait alors
  // canal par canal — ce qui déplacerait la TEINTE de 10-20° en silence.
  const h = base.h
  const c = clampChromaToGamut(l, base.c, h)
  return oklchToHex(l, c, h)
}

/**
 * Pré-calcule l'index DFS (pré-ordre, ORDRE D'INSERTION de `buildTaxoTree`) de chaque nœud CLASSE,
 * puis propage cet index à toute sa descendance.
 *
 * ⭐ Depuis `backlog-arbre-couleurs-2` : l'index de chaque **ANCRE** (`buildAncres`, dont c'est la
 * première moitié du résultat). Les classes gardent `0..N−1` à l'identique, les ancres sans classe
 * prennent `N..` ; les nœuds au-dessus de toute ancre restent à `-1`. Keyé par **identité d'objet** `TaxonDatum` : d3
 * conserve `node.data === l'objet original`, donc ce map reste valide après `.sort()`. Les nœuds
 * au-dessus de la classe (Vivant, Règne, Phylum) → `-1` (tronc). L'ordre d'insertion (et non l'ordre
 * trié par valeur) maximise la cohérence avec l'ordre de groupes de couleur du dendrogramme (§P6) et
 * garantit que la couleur d'une classe ne SAUTE PAS quand un filtre change les volumes (index ≠ count).
 *
 * ⭐ **EXPORTÉ depuis 26-11** (il était privé), avec `buildSiblingIndex` : le radial tree n'est PAS
 * une projection de `d3.partition`, il n'a donc pas de `PartitionNode` — mais il doit peindre ses
 * classes **exactement** comme le Rayonnement et l'Empilement. Recopier ces deux marches dans
 * `radialTreeAdapter.ts` produirait deux tables d'index vouées à diverger au premier changement de
 * discipline (ordre d'insertion vs ordre trié), et la divergence serait MUETTE : deux couleurs pour
 * `Aves` sur la même page, aucun test rouge. `colorForNode` est le point de verrouillage unique ;
 * ses ENTRÉES doivent l'être aussi.
 */
export function buildClasseIndex(root: TaxonDatum): Map<TaxonDatum, number> {
  return buildAncres(root).classeOf
}

/**
 * Story `backlog-arbre-couleurs-2` (D2-1, D2-2, D2-3) : les **ancres de couleur** de l'arbre.
 *
 * Une ancre est un nœud de `level === CLASSE_LEVEL`, **ou** le premier nœud de `level >
 * CLASSE_LEVEL` qui n'a aucune ancre parmi ses ancêtres. TaxRef v18 ne donne aucune classe aux
 * reptiles (Reptilia est paraphylétique) : sous `Chordata`, l'ordre `Squamata` est le frère de la
 * classe `Amphibia`, et sans ancre il tombait au brun du tronc avec toute sa descendance. Le mot
 * est « ancre », jamais « pseudo-classe » : le code n'affirme rien de taxonomique, aucun nœud
 * n'est créé, aucun libellé n'est substitué (D-B1-4).
 *
 *  - `classeOf` : index de teinte de l'ancre, propagé à sa descendance, `-1` au-dessus (tronc) ;
 *  - `niveauAncreOf` : `level` de l'ancre, **seulement quand il diffère de `CLASSE_LEVEL`**. Absent
 *    sur une branche complète, donc les nœuds construits n'y gagnent aucun champ et le rendu
 *    d'avant la story est identique à l'octet près.
 *
 * ⭐ **Deux passes, et c'est tout l'enjeu.** Passe 1 : les classes, compteur `0..N−1` dans l'ordre
 * DFS d'insertion, exactement l'algorithme d'avant. Passe 2 : les ancres sans classe, compteur
 * `N..N+M−1`, même ordre. ⛔ Une marche en une passe intercalerait les ancres : toutes les classes
 * situées après `Squamata` en ordre DFS glisseraient d'un cran et changeraient de couleur.
 *
 * `indexClasse` / `niveauAncre` (figés sur l'arbre COMPLET par `figerIndexDeTeinte` en mode
 * retirer) sont lus sur **toute** ancre : un sous-arbre élagué dont la racine est sous une classe
 * (la racine implicite de la Mosaïque) fait de cette racine une ancre, qui retrouve ainsi la
 * teinte et le palier de sa vraie ancre.
 *
 * Story `backlog-arbre-couleurs-3` (D3-4, D3-7) : deux sorties de plus, pour la lignée.
 *  - `ligneeOf` : pour tout nœud sous un enfant d'ancre (enfant compris), le rang `j` de cet enfant
 *    dans la fratrie COMPLÈTE (`indexFratrie ?? i`, la règle de `buildSiblingIndex`). Une racine
 *    élaguée qui n'est pas une vraie ancre retrouve le sien par `indexLignee` (figé) ;
 *  - `nbAncres` : le nombre d'ancres de l'arbre COMPLET (figé en `nbAncres` sous élagage) : la
 *    demi-largeur d'une ancre dépend de ses voisines, un filtre ne doit pas la changer (AC6).
 *
 * Story `backlog-arbre-couleurs-6` : `cdRefAncreOf`, le `cd_ref` de l'ancre pour elle et toute sa
 * descendance (absent sans `cd_ref`, D6-6), figé en `cdRefAncre` sous élagage : la racine implicite
 * d'un arbre élagué (un ordre) retrouve ainsi l'épingle de sa vraie ancre.
 */
export function buildAncres(root: TaxonDatum): {
  classeOf: Map<TaxonDatum, number>
  niveauAncreOf: Map<TaxonDatum, number>
  ligneeOf: Map<TaxonDatum, number>
  cdRefAncreOf: Map<TaxonDatum, number>
  nbAncres: number
} {
  const classeOf = new Map<TaxonDatum, number>()
  const niveauAncreOf = new Map<TaxonDatum, number>()
  const ligneeOf = new Map<TaxonDatum, number>()
  const cdRefAncreOf = new Map<TaxonDatum, number>()
  // Ancres dans l'ordre DFS d'insertion, avec leur niveau ; la passe 2 les numérote.
  const ancres: Array<{ node: TaxonDatum; niveau: number }> = []
  // `level ?? depth` — MÊME repli que `buildPartition` (`data.level ?? node.depth`). Sur une
  // hiérarchie `buildTaxoTree` (level 0..5 toujours renseigné) c'est inerte ; l'alignement garantit
  // qu'un `TaxonDatum` fabriqué à la main (golden futur / autre data-adapter du sunburst) classe la
  // classe au MÊME niveau que celui rendu — sinon classeIndex et coloriage divergeraient en silence.
  const reperer = (node: TaxonDatum, depth: number, sousAncre: boolean) => {
    const level = node.level ?? depth
    const estAncre = !sousAncre && level >= CLASSE_LEVEL
    if (estAncre) ancres.push({ node, niveau: node.niveauAncre ?? level })
    node.children?.forEach((c) => reperer(c, depth + 1, sousAncre || estAncre))
  }
  reperer(root, 0, false)

  // Story `backlog-filtres-especes-10` : un arbre élagué porte l'index de l'arbre COMPLET
  // (`indexClasse`), la couleur d'une branche ne dépend donc pas du filtre.
  // Story `backlog-arbre-couleurs-6` : le `cd_ref` de l'ancre, figé comme l'index (`cdRefAncre`, posé
  // même `null`) ; sans figement, celui du nœud. `null` : ancre non épinglable (D6-6).
  type Ancre = { i: number; niveau: number; cdRef: number | null }
  const cdRefDe = (node: TaxonDatum) => (node.cdRefAncre !== undefined ? node.cdRefAncre : (node.cdRef ?? null))
  const index = new Map<TaxonDatum, Ancre>()
  let counter = 0
  for (const { node, niveau } of ancres) {
    if (niveau === CLASSE_LEVEL) index.set(node, { i: node.indexClasse ?? counter++, niveau, cdRef: cdRefDe(node) })
  }
  for (const { node, niveau } of ancres) {
    if (niveau !== CLASSE_LEVEL) index.set(node, { i: node.indexClasse ?? counter++, niveau, cdRef: cdRefDe(node) })
  }

  const propager = (node: TaxonDatum, ancre: Ancre | undefined, j: number | undefined) => {
    const estAncre = index.has(node)
    const a = index.get(node) ?? ancre
    // Vivant/Règne/Phylum restent hors ancre (-1, tronc) ; l'ancre et sa descendance portent son index.
    classeOf.set(node, a ? a.i : -1)
    if (a && a.niveau !== CLASSE_LEVEL) niveauAncreOf.set(node, a.niveau)
    if (a && a.cdRef !== null) cdRefAncreOf.set(node, a.cdRef)
    // Une ancre n'a pas de lignée, sauf la racine élaguée qui en porte une figée.
    const lignee = estAncre ? node.indexLignee : j
    if (lignee !== undefined) ligneeOf.set(node, lignee)
    node.children?.forEach((c, k) =>
      propager(c, a, estAncre && lignee === undefined ? (c.indexFratrie ?? k) : lignee),
    )
  }
  propager(root, undefined, undefined)

  // Le compte de l'arbre complet quand il est figé ; `max(i) + 1` couvre toute ancre indexée.
  let nbAncres = counter
  for (const { node } of ancres) nbAncres = Math.max(nbAncres, node.nbAncres ?? 0, index.get(node)!.i + 1)
  return { classeOf, niveauAncreOf, ligneeOf, cdRefAncreOf, nbAncres }
}

/**
 * Story `backlog-arbre-couleurs-3` : la table des demi-largeurs d'un arbre, ou `null` hors mode lignée
 * (les nœuds construits n'y gagnent alors aucun champ : goldens d'avant la story identiques, D3-2).
 */
export function tableLignee(nbAncres: number, reglages: ReglagesArbre): number[] | null {
  return reglages.mode === 'lignee' ? demiLargeurs(nbAncres, reglages.tirage, CRAN_LIGNEE[reglages.largeur]) : null
}

/**
 * Story `backlog-arbre-couleurs-3` (D3-7) : le champ `lignee` d'un nœud construit, absent hors mode
 * lignée et hors lignée. Partagé par les trois constructeurs, comme `champsAncre`.
 */
export function champsLignee(
  ancres: { classeOf: ReadonlyMap<TaxonDatum, number>; ligneeOf: ReadonlyMap<TaxonDatum, number> },
  demi: readonly number[] | null,
  data: TaxonDatum,
): { lignee?: { j: number; demiLargeur: number } } {
  const j = ancres.ligneeOf.get(data)
  const ci = ancres.classeOf.get(data)
  if (!demi || j === undefined || ci === undefined || ci < 0) return {}
  return { lignee: { j, demiLargeur: demi[ci] } }
}

/**
 * Story `backlog-arbre-couleurs-6` : le champ `cdRefAncre` d'un nœud construit, **absent** hors d'une
 * ancre épinglée (épingle orpheline comprise) : sans épingle, les nœuds construits sont ceux d'avant
 * la story (AC3). Partagé par les trois constructeurs, comme `champsLignee`.
 */
export function champsEpingle(
  cdRefAncreOf: ReadonlyMap<TaxonDatum, number>,
  reglages: ReglagesArbre,
  data: TaxonDatum,
): { cdRefAncre?: number } {
  const cdRef = cdRefAncreOf.get(data)
  return cdRef !== undefined && reglages.epingles?.has(cdRef) ? { cdRefAncre: cdRef } : {}
}

/**
 * Index de chaque nœud dans sa fratrie, en **ORDRE D'INSERTION `buildTaxoTree`**, keyé par
 * identité d'objet `TaxonDatum` (même mécanique que `buildClasseIndex` : d3 conserve
 * `node.data === l'objet original`, le map survit donc au `.sort()`).
 *
 * ⚠️ **Ordre d'insertion, PAS l'ordre trié par volume — et c'est tout l'enjeu.** `buildPartition`
 * trie la fratrie par richesse décroissante ; si le micro-décalage de clarté du tronc suivait CET
 * ordre, un filtre qui fait passer `Arthropodes` devant `Cordés` intervertirait leurs clartés. Une
 * couleur qui bouge selon le filtre n'est plus une identité, c'est un artefact. Même raison, même
 * remède que `classeIndex`.
 *
 * Calculé sur l'arbre COMPLET (comme `classeIndex`) ⇒ la clarté d'un phylum ne saute pas non plus
 * au drill-down.
 */
export function buildSiblingIndex(root: TaxonDatum): Map<TaxonDatum, number> {
  const idx = new Map<TaxonDatum, number>()
  const walk = (node: TaxonDatum) => {
    node.children?.forEach((enfant, i) => {
      // Même raison que `indexClasse` : rang dans la fratrie COMPLÈTE quand l'arbre est élagué.
      idx.set(enfant, enfant.indexFratrie ?? i)
      walk(enfant)
    })
  }
  idx.set(root, 0) // la racine `Vivant` est fille unique de rien — index 0 par convention.
  walk(root)
  return idx
}

/**
 * Identité canonique d'un nœud (`${rang}:${lbNom}`) — MÊME convention que le `cmap` treemap/galaxie
 * et le `data-node-key` de `PartitionChart`. Clé du re-root (`rootId`) et des crumbs du fil d'Ariane.
 */
export function partitionNodeId(coord: SupraCoord): string {
  return `${coord.rang}:${coord.lbNom}`
}

/** Un maillon du fil d'Ariane du re-root (`Vivant › … › focus`). `id: null` = racine (retour arbre complet). */
export interface PartitionCrumb {
  /** `${rang}:${lbNom}` cliquable, ou `null` pour la racine synthétique « Vivant » (arbre complet). */
  id: string | null
  name: string
  /** Rang supra (`regne`…`famille`) ou `null` (Vivant). */
  rang: SupraCoord['rang'] | null
  level: number
  /**
   * Le maillon agrège un rang non renseigné — drapeau ÉMIS par `buildTaxoTree` (D3).
   * Le fil d'Ariane est la seule surface où le bucket s'écrit en toutes lettres même quand
   * la représentation, elle, ne rend aucun label (cas de la Galaxie) : sans ce drapeau, le
   * mot « Inconnu » survivait là où personne ne pensait à le chercher.
   */
  isUnknown: boolean
}

/**
 * Chaîne d'ancêtres (data objects) de la racine `Vivant` jusqu'au nœud d'identité `rootId` INCLUS,
 * ou `null` si `rootId` est introuvable. DFS pré-ordre, PREMIÈRE occurrence (homonymie inter-règne
 * rarissime au grain classe → tolérée pour un drill décoratif). PUR.
 */
export function findDatumChain(root: TaxonDatum, rootId: string): TaxonDatum[] | null {
  let found: TaxonDatum[] | null = null
  const walk = (node: TaxonDatum, depth: number, chain: TaxonDatum[]) => {
    if (found) return
    const level = node.level ?? depth
    const coord = nodeCoordOf(node.name, level)
    const nextChain = [...chain, node]
    if (coord && partitionNodeId(coord) === rootId) {
      found = nextChain
      return
    }
    node.children?.forEach((c) => walk(c, depth + 1, nextChain))
  }
  walk(root, 0, [])
  return found
}

/**
 * Fil d'Ariane du re-root : `[{Vivant}, …ancêtres, {focus}]` — cliquable pour remonter. `rootId` nul
 * ou introuvable → `[]` (pas de breadcrumb, vue arbre complet). PUR. La racine `Vivant` porte `id:null`
 * (retour arbre complet). Consommé par le wrapper icicle/sunburst (`useState` local, PAS Zustand).
 */
export function partitionPath(root: TaxonDatum | null, rootId: string | null): PartitionCrumb[] {
  if (!root || !rootId) return []
  const chain = findDatumChain(root, rootId)
  if (!chain) return []
  return chain.map((d, i) => {
    const level = d.level ?? i
    const coord = nodeCoordOf(d.name, level)
    return {
      id: coord ? partitionNodeId(coord) : null,
      name: d.name,
      rang: coord?.rang ?? null,
      level,
      isUnknown: d.isUnknown === true,
    }
  })
}

/** Options de `buildPartition`. */
export interface BuildPartitionOptions {
  /** Re-root (drill-down) sur le sous-arbre du nœud `${rang}:${lbNom}`. `null`/absent = arbre complet.
   *  Introuvable → repli SILENCIEUX sur l'arbre complet (jamais `[]` sur un id périmé). */
  rootId?: string | null
  /** Story `backlog-arbre-couleurs-3` : réglages de l'arbre (`useReglagesArbre`). Absent : le défaut. */
  reglages?: ReglagesArbre
}

/**
 * Construit la liste plate ordonnée des rectangles de l'icicle depuis la hiérarchie
 * `buildTaxoTree` + `computeAggregates`.
 *
 *  1. `d3.hierarchy(root)` (structure) ; `.sum(feuille → value)` reconstruit les sommes — **doit
 *     égaler `computeAggregates`** (additivité §D-1, vérifiée par le golden : somme feuilles ==
 *     valeur parent). On somme UNIQUEMENT les feuilles (`children ? 0 : value`) : les valeurs
 *     internes seraient double-comptées sinon.
 *  2. `.sort((a,b) => b.value - a.value)` — fratrie par richesse DÉCROISSANTE (déterministe pour le
 *     golden + lisibilité), tie-break nom croissant (`localeCompare 'fr'`, comme `flattenTaxoTree`).
 *  3. `partition().size([1,1])` — coordonnées `[0,1]²` (le rendu projette en px/polaire).
 *  4. Pré-ordre DFS sur les enfants TRIÉS → liste stable. **Le nœud RACINE de la vue (depth 0) est
 *     OMIS** : `Vivant` en vue complète (non filtrable, occupe `[0,1]²`), OU le nœud de re-root en
 *     drill (le sous-arbre RE-NORMALISE la surface → sa descendance remplit le canvas, ce qui règle
 *     l'écrasement Arthropoda). Le fil d'Ariane (`partitionPath`) porte le « où suis-je ».
 *
 * ⚠️ **`classeIndex` calculé sur l'arbre COMPLET, jamais sur le sous-arbre** (STABILITÉ couleur : une
 * classe garde sa teinte quand on drille — l'objet `TaxonDatum` est partagé entre full-tree et sous-
 * arbre, donc le map reste valide). Re-root **100 % pur-data** : rien en aval du rendu ne change
 * (export-capture/couleur/marges gratis).
 *
 * `root` nul (catalogue vide) → `[]`.
 */
export function buildPartition(
  root: TaxonDatum | null,
  { rootId = null, reglages = REGLAGES_ARBRE_DEFAUT }: BuildPartitionOptions = {},
): PartitionNode[] {
  if (!root) return []

  // classeIndex ET siblingIndex TOUJOURS depuis l'arbre complet (stabilité couleur cross-drill).
  const ancres = buildAncres(root)
  const { classeOf, niveauAncreOf } = ancres
  const demi = tableLignee(ancres.nbAncres, reglages)
  const siblingOf = buildSiblingIndex(root)

  // Re-root : résoudre le sous-arbre effectif. Id introuvable → repli sur l'arbre complet.
  let subtree: TaxonDatum = root
  if (rootId) {
    const chain = findDatumChain(root, rootId)
    if (chain) subtree = chain[chain.length - 1]
  }

  const h = hierarchy<TaxonDatum>(subtree)
    .sum(valeurPropre)
    .sort((a, b) => (b.value ?? 0) - (a.value ?? 0) || a.data.name.localeCompare(b.data.name, 'fr'))

  // `partition()(h)` mute `h` en place et le retourne typé `HierarchyRectangularNode` (porte x0/x1/y0/y1).
  const rootRect = partition<TaxonDatum>().size([1, 1])(h)

  const out: PartitionNode[] = []
  // Pré-ordre DFS manuel (déterministe) sur les enfants déjà triés par d3.
  const visit = (node: HierarchyRectangularNode<TaxonDatum>) => {
    const data = node.data
    const level = data.level ?? node.depth
    // Nœud RACINE de la vue (depth 0) EXCLU : Vivant en full-tree, ou le nœud de re-root en drill.
    if (node.depth >= 1) {
      const coord = nodeCoordOf(data.name, level)
      // Défensif : un nœud sans coord supra (hors 1..5) n'a pas sa place dans l'icicle.
      if (coord) {
        out.push({
          coord,
          name: data.name,
          level,
          depth: node.depth,
          value: node.value ?? 0,
          x0: node.x0,
          x1: node.x1,
          y0: node.y0,
          y1: node.y1,
          // Drapeau ÉMIS par `buildTaxoTree`, jamais redéduit du nom (D3).
          isUnknown: data.isUnknown === true,
          classeIndex: classeOf.get(data) ?? -1,
          siblingIndex: siblingOf.get(data) ?? 0,
          ...champsAncre(niveauAncreOf, data),
          ...champsLignee(ancres, demi, data),
          ...champsEpingle(ancres.cdRefAncreOf, reglages, data),
          ...(fratrieMixte(node.parent?.data) ? { fratrieMixte: true as const } : {}),
          ...(data.retenues !== undefined ? { retenues: data.retenues, total: data.total } : {}),
        })
      }
    }
    node.children?.forEach(visit)
  }
  visit(rootRect)
  return out
}

/**
 * Story `backlog-arbre-couleurs-2` (D2-3) : le champ `niveauAncre` d'un nœud construit, **absent**
 * quand l'ancre est une classe. Partagé par les trois constructeurs (`buildPartition`,
 * `buildTreemap`, `buildRadialTree`) pour qu'ils ne divergent pas sur la règle d'absence, qui est
 * ce qui garde les goldens d'avant la story identiques.
 */
export function champsAncre(
  niveauAncreOf: ReadonlyMap<TaxonDatum, number>,
  data: TaxonDatum,
): { niveauAncre?: number } {
  const niveau = niveauAncreOf.get(data)
  return niveau !== undefined ? { niveauAncre: niveau } : {}
}
