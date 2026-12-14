// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 26-11 (T4, ADR-26-16) — **profondeur du squelette de la couronne, réglable par TENANT**.
 * Module PUR : aucun `'use client'`, aucun React, **aucun `pool`** — c'est ce qui permet à un Client
 * Component de l'importer (même discipline que `betaFlags.ts` vs `betaFeatures.ts`, et
 * `appModeCore.ts` vs `appMode.ts`).
 *
 * **Pourquoi une config et pas une constante** : le bon défaut dépend de la DENSITÉ de la base, qui
 * n'est pas connue au build. Sur une base réelle, *Famille* = 913 nœuds et passe ; sur une petite base
 * le même réglage donne une couronne clairsemée ; sur AuRA on ne sait pas. C'est exactement le
 * critère d'admission d'une clé de config : pas « le tenant pourrait vouloir », mais **« le bon
 * choix dépend de son instance et je ne peux pas le calculer »**.
 *
 * ⭐ **Le paramètre est un RANG SOUHAITÉ ; ce module rend une PROFONDEUR EFFECTIVE, plafonnée par le
 * budget, À LA LECTURE.** Doctrine `default_world` appliquée sans exception : **aucun gate à
 * l'écriture**. L'admin écrit `'famille'`, le POST réussit, la ligne est légale en base même si elle
 * crève le budget. Au rendu, on **descend** au palier le plus profond qui tient (`famille → ordre →
 * classe`, plancher). La valeur stockée est une **intention**, la profondeur montée un **effet**.
 * ⚠️ **Motif décisif, qu'un gate d'écriture ne couvrirait pas** : la base **grossit après le
 * réglage** — le tenant règle `famille` à 913 nœuds, ingère une saison de plus, et 913 devient
 * 3 100 **sans que personne n'ait rien écrit**. Le seul endroit qui voit la vérité est le rendu.
 *
 * ⚠️ **`fail-open` ici = « ne throw jamais », repli sur `'famille'` — le DÉFAUT, pas le permissif.**
 * DB down, valeur illisible, rang inconnu, entier (`7`), `null` ⇒ `'famille'`. Sens aligné sur
 * `getDefaultWorld` (repli sur le **statu quo**), **pas** sur `getAppMode` (`'dual'`) ni
 * `getPhotosNcAllowed` (`true`) qui replient sur le permissif. Replier sur « tout déplié » ferait
 * monter 10 462 nœuds sur un hoquet de config : la couronne devient un disque noir.
 */
import type { TaxonDatum } from './buildTaxoTree'

/**
 * Les trois presets, **NOMMÉS — jamais un entier** (ADR-26-16). Un entier invite à taper `7` et à
 * ne rien comprendre au résultat ; et il fuiterait dans l'URL et dans la DB comme une grandeur
 * qu'aucun rang taxonomique ne porte.
 */
export const RADIAL_DEPTHS = ['classe', 'ordre', 'famille'] as const
export type RadialDepth = (typeof RADIAL_DEPTHS)[number]

/**
 * Défaut : **Famille** (913 nœuds sur une base réelle) — arbitrage porteur du 2026-07-27, **contre** la
 * proposition `'ordre'`. Motif : à 913, *Insecta* occupe **56 %** de la couronne dès le premier
 * écran, donc la silhouette est vraie sans qu'on ait cliqué ; à 161 elle n'en pèse que 20 % et
 * *« la forme ment par omission »*. **Zéro ligne DB requise** : une instance vierge se
 * comporte exactement comme le défaut.
 */
export const DEFAULT_RADIAL_DEPTH: RadialDepth = 'famille'

/** Rang taxonomique (`TaxonDatum.level`) le plus profond monté par chaque preset. */
export const RADIAL_DEPTH_LEVEL: Readonly<Record<RadialDepth, number>> = {
  classe: 3,
  ordre: 4,
  famille: 5,
}

/**
 * Libellés d'interface **en langue naturelle** (ADR-26-16) — l'admin choisit une
 * première impression, il ne compte pas des nœuds. Le compte, lui, est affiché À CÔTÉ, et **calculé
 * sur son instance** (jamais les chiffres d'une autre instance en dur).
 */
export const RADIAL_DEPTH_LABEL: Readonly<Record<RadialDepth, string>> = {
  classe: 'Silhouette',
  ordre: 'Structure',
  famille: 'Vivant',
}

/**
 * ⭐ **Budget de montage — constante EXPORTÉE et NOMMÉE** (AC-R1). Valeur choisie **sur mesure, pas
 * ronde** : *Coleoptera* (**2 003**, le pire ordre d'une base réelle) + squelette contextuel + marge.
 *
 * ⚠️ **La formulation `< 2000` est MORTE** : un clic parfaitement légitime la violait de 3 unités.
 * *« Un AC qu'un clic légitime viole de 3 unités n'est pas un AC, c'est une coïncidence »*.
 *
 * ⚠️ **Le budget compte des NŒUDS MONTÉS, pas `nodes + links`** — et c'est un écart ASSUMÉ avec la
 * lettre d'AC-R1. Dans un arbre, `links = nodes − 1`, donc `nodes + links = 2·nodes − 1` : lire le
 * budget comme `nodes + links ≤ 2500` reviendrait à `nodes ≤ 1250`, et *Coleoptera* (2 003) ne
 * « frôlerait » plus le budget — il serait **exclu d'office**, comme le squelette *Famille* lui-même
 * (913 nœuds ⇒ 1 825). Or **tout le dimensionnement du §2.8 est fait en comptes de NŒUDS** (913 ·
 * 2 003 · 2 500), trois fois. La lettre de l'AC et son intention divergent ; on suit l'intention,
 * et on l'écrit. Comme `links` est une fonction affine de `nodes`, la garantie de borne reste
 * exacte à un facteur près — aucune ambiguïté de comportement, seulement de formulation.
 *
 * ⚠️ **Ce nombre dépend de la base mesurée dans sa JUSTIFICATION, pas dans son application** : la règle
 * (« un dépliage ne monte jamais plus que le budget ; au-delà on s'arrête au rang suivant ») tient
 * sur AuRA. Les nombres qui l'ont calibrée, non.
 */
export const MAX_MOUNTED_NODES = 2500

/** Le plus profond au plus superficiel — l'ordre dans lequel le clamp descend. */
const DEPTHS_DESC: readonly RadialDepth[] = ['famille', 'ordre', 'classe']

/**
 * Normalise une valeur brute en preset. **Ne throw jamais** ; tout ce qui n'est pas exactement
 * `'classe'` / `'ordre'` / `'famille'` retombe sur le défaut — y compris un entier (`3`, `7`), une
 * chaîne de rang non réglable (`'genre'`, `'espece'`), `null`, `undefined`, un objet.
 */
export function parseRadialDepth(raw: unknown): RadialDepth {
  return (RADIAL_DEPTHS as readonly unknown[]).includes(raw) ? (raw as RadialDepth) : DEFAULT_RADIAL_DEPTH
}

/**
 * Lit le rang SOUHAITÉ dans la valeur brute d'`admin_config['representations_config']`.
 *
 * ⚠️ **La propriété vit sous l'id du RADIAL (`representations_config.radial.default_depth`), jamais
 * sous `galaxie`** (D6). ADR-26-16 a été écrite au round 3, quand le radial *remplaçait* la Galaxie ;
 * le round 4 a renversé ce point (ADR-26-19) : la Galaxie reste, avec sa profondeur FIGÉE et un AC
 * négatif qui lui interdit tout dépliage. Ranger le réglage sous `galaxie` créerait un réglage qui
 * configure une représentation sans profondeur réglable, pendant que celle qui en a une lirait une
 * clé absente. **Silencieux, et faux dans les deux sens.**
 *
 * ⚠️ **Clé DISTINCTE de la composition** (`available`/`default`) : la composition dit *quelles vues
 * existent*, la profondeur dit *ce que l'une d'elles montre au premier écran*. Questions
 * orthogonales — même figure que `beta_features` vs `share_config`, et `app_mode` vs `default_world`.
 */
export function getRadialDepth(raw: unknown): RadialDepth {
  if (!raw || typeof raw !== 'object') return DEFAULT_RADIAL_DEPTH
  const radial = (raw as { radial?: unknown }).radial
  if (!radial || typeof radial !== 'object') return DEFAULT_RADIAL_DEPTH
  return parseRadialDepth((radial as { default_depth?: unknown }).default_depth)
}

/** Nombre de nœuds montés par chaque preset, **sur CETTE instance** (racine `Vivant` exclue). */
export type SkeletonSizes = Record<RadialDepth, number>

/**
 * Mesure les trois squelettes en **une seule traversée** de la hiérarchie. C'est cette fonction —
 * et pas une table de constantes — qui alimente l'écran d'admin : *« le rabattement silencieux est
 * acceptable en runtime ; il ne l'est pas dans l'écran qui règle »* (ADR-26-16). Afficher les
 * chiffres d'une grande base sur une petite instance serait un chiffre **faux**, pas une approximation.
 */
export function measureSkeletons(root: TaxonDatum | null): SkeletonSizes {
  const sizes: SkeletonSizes = { classe: 0, ordre: 0, famille: 0 }
  if (!root) return sizes
  const visit = (n: TaxonDatum, depth: number) => {
    const level = n.level ?? depth
    // La racine (level 0) n'est pas un taxon : elle n'est comptée dans aucun squelette (§2.8).
    if (level >= 1) {
      for (const d of RADIAL_DEPTHS) {
        if (level <= RADIAL_DEPTH_LEVEL[d]) sizes[d] += 1
      }
    }
    n.children?.forEach((c) => visit(c, depth + 1))
  }
  visit(root, 0)
  return sizes
}

/**
 * ⭐ **Le clamp — À LA LECTURE, et il DESCEND, il ne throw pas.** Rend le preset le plus profond qui
 * tient dans le budget, en partant du rang souhaité et sans jamais remonter au-dessus de lui (un
 * tenant qui a demandé `'ordre'` n'obtient pas `'famille'` parce que sa base est petite : on respecte
 * l'intention, on ne la « corrige » pas vers le haut).
 *
 * **Plancher `'classe'`** : même si le squelette Règne→Classe crève le budget (instance pathologique),
 * on le monte quand même. Une couronne trop dense reste une couronne ; une couronne vide n'est plus
 * une représentation, et l'utilisateur n'aurait aucun moyen de comprendre ce qui s'est passé.
 */
export function resolveRadialDepth(
  souhaite: RadialDepth,
  mesures: SkeletonSizes,
  budget: number = MAX_MOUNTED_NODES
): RadialDepth {
  // On part du souhait et on descend — `DEPTHS_DESC` est ordonné du plus profond au plus superficiel.
  // ⚠️ **`Math.max(…, 0)` n'est PAS défensif par superstition** (code-review 26-11) : sans lui, une
  // valeur hors union (`'genre'` forcé par un cast, une régression de `parseRadialDepth`) donne
  // `indexOf === -1`, et la boucle démarre sur `DEPTHS_DESC[-1] === undefined` ⇒ `mesures[undefined]`
  // ⇒ comparaison avec `undefined` ⇒ faux ⇒ on tombe sur le premier élément. Le résultat n'est
  // correct AUJOURD'HUI que parce que le défaut se trouve être aussi le plus profond : le jour où
  // `DEFAULT_RADIAL_DEPTH` redeviendrait `'ordre'` (la proposition écartée du 2026-07-27), une valeur
  // inconnue résoudrait **plus profond que le défaut**, en silence.
  const depart = Math.max(DEPTHS_DESC.indexOf(souhaite), 0)
  for (let i = depart; i < DEPTHS_DESC.length; i++) {
    const d = DEPTHS_DESC[i]
    if (mesures[d] <= budget) return d
  }
  return 'classe' // plancher — jamais rien de plus superficiel qu'une silhouette
}

/**
 * Raccourci de bout en bout : valeur brute d'`admin_config` + hiérarchie ⇒ **rang effectif** monté.
 * Le seul point d'entrée dont un composant a besoin ; les fonctions ci-dessus restent exportées
 * pour que chaque marche (parse · mesure · clamp) soit testable isolément.
 */
export function effectiveRadialDepth(raw: unknown, root: TaxonDatum | null): RadialDepth {
  return resolveRadialDepth(getRadialDepth(raw), measureSkeletons(root))
}
