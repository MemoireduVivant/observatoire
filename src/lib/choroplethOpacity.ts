// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Opacité du choroplèthe — **module pur** (story `backlog-choropleth-g2-opacite-et-retour-zoom`).
 *
 * Sans dépendance de rendu, de store ni de `pool` : il ne connaît que des nombres et des
 * booléens. Consommé par un Client Component (`ChoroplethControls`), le hook de données et le
 * réducteur de la légende — même discipline que `choroplethLegendState.ts`.
 *
 * ⚠️ **Il porte DEUX domaines, et c'est le cœur de la story** (D1). Le visiteur peut descendre
 * à 0 parce que son geste est *temporaire* — retirer le voile une seconde pour voir le terrain
 * dessous, puis le remettre. L'admin ne le peut pas, parce que sa valeur est *l'état de départ
 * livré à tous les visiteurs de l'instance*. Ce sont deux objets différents ; la dissymétrie
 * est le design, jamais un oubli (AC-NEG-3).
 */

/** Domaine d'une opacité : bornes fermées, exprimées en fraction. */
export interface OpacityDomain {
  readonly min: number
  readonly max: number
}

/**
 * Défaut de repli — **la valeur historique en dur de `Map.tsx`** (`'fill-opacity': 1`), qui est
 * aussi le défaut du store (`mapSlice.choroplethOpacity`). Tout repli de ce module y retombe :
 * une opacité illisible ne doit jamais rendre la carte plus discrète que ce que le tenant a réglé.
 */
export const OPACITY_DEFAUT = 1

/**
 * Domaine du **curseur visiteur** — plancher 0.
 *
 * ⚠️ Le plancher 50 % a été posé le 2026-07-22 (`backlog-choropleth-c`, AC1 — cf. son Change
 * Log, « curseur borné [0.5, 1] ») pour protéger la lisibilité d'une lecture *statique*, avec
 * un second argument : « une carte invisible est indistinguable de désactivé ». Il est
 * renversé le 2026-08-03 (D1, tranché par le porteur) pour deux raisons, et il faut les deux :
 *  1. l'AC d'origine optimisait la lecture statique et **interdisait le geste dynamique**, qui
 *     est le job réel ;
 *  2. son second argument n'était juste que **tant que le curseur était le seul indice
 *     d'état**. Depuis `-g1`, la légende DIT l'état en permanence — et cette story lui ajoute
 *     `opacity-masked`. La frontière n'a pas disparu, elle a changé de porteur.
 *
 * ⛔ Ne pas restaurer `min: 0.5` ici de bonne foi : ce serait re-supprimer le geste que la
 * story existe pour rendre possible. Le plancher qui protège l'instance est celui d'en dessous.
 */
export const OPACITY_DOMAIN_VISITEUR: OpacityDomain = Object.freeze({ min: 0, max: 1 })

/**
 * Domaine du **réglage admin** — plancher 0,5, **maintenu** (AC-NEG-3).
 *
 * Un admin règle l'opacité de départ servie à tous les visiteurs de son instance : livrer une
 * analyse invisible par défaut, c'est livrer une instance qui a l'air cassée. Le visiteur, lui,
 * reprend la main immédiatement et voit la légende le lui dire.
 */
export const OPACITY_DOMAIN_ADMIN: OpacityDomain = Object.freeze({ min: 0.5, max: 1 })

/**
 * Le seed admin doit-il (re)poser l'opacité ? — **la garde d'AC2**.
 *
 * ⚠️ **Règle de comportement, pas correctif de cause** (D2). Le saut 50 %→100 % observé entre
 * deux captures a une cause NON ÉTABLIE. Ce qui rend cette garde légitime malgré tout : il
 * existe exactement **un** call-site qui écrit l'opacité hors action utilisateur (le seed de
 * `useChoroplethData`), et le gater sur « le visiteur a touché le curseur » rend le saut
 * impossible **par tout chemin qui passe par ce seed** — y compris ceux qu'on n'a pas
 * identifiés. On n'a pas besoin de savoir lequel a tiré : on supprime l'effet pour tous.
 *
 * ⚠️ Limite honnête : si le saut vient d'un call-site **autre** que ce seed, cette garde ne le
 * couvre pas. Voir les Completion Notes de la story.
 *
 * Le réglage admin est une **valeur initiale**, jamais une valeur imposée en continu.
 */
export function shouldSeedOpacity({
  touched,
  hasStyle,
}: {
  touched: boolean
  hasStyle: boolean
}): boolean {
  return !touched && hasStyle
}

/**
 * Rabat une valeur dans son domaine — **le seul point de passage d'une opacité venue du dehors**
 * (AC4).
 *
 * ⚠️ Rien ne clampait `style.fill_opacity` : un admin qui posait `0.2` produisait un
 * `<input min={0.5} value={0.2}>`, c'est-à-dire une **valeur hors domaine**. Le navigateur
 * affichait le curseur au plancher pendant que la peinture était à 0,2 — le curseur et la carte
 * disaient deux choses différentes, sans que rien ne signale laquelle croire.
 *
 * ⚠️ Toute valeur **non finie** (`undefined`, `null`, `NaN`, chaîne) retombe sur le défaut et
 * n'est PAS clampée vers le plancher : une colonne absente n'est pas « une opacité basse », et
 * peindre `NaN` ferait garder à MapLibre l'opacité précédente en silence.
 */
export function clampOpacity(
  value: number | null | undefined,
  domain: OpacityDomain,
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return OPACITY_DEFAUT
  return Math.min(domain.max, Math.max(domain.min, value))
}

/**
 * Valeur à restaurer au relâchement du bouton « aperçu » (AC3).
 *
 * ⚠️ **Cas limite explicite** : si la valeur précédente était elle-même 0, on remonte au défaut.
 * Restaurer 0 rendrait le bouton indistinguable d'un bouton mort — il aurait pourtant
 * parfaitement fonctionné.
 *
 * ⚠️ **Rabattue dans le domaine visiteur** (correctif de revue) : c'était le seul point
 * d'entrée du module qui restituait sa valeur sans la borner. Le store n'a AUCUNE borne (ses
 * setters sont plats, le clamp d'une valeur URL est différé à `deferred-work:2211`) : le jour
 * où le wiring URL accepte `?opacity=1.4`, l'aperçu mémoriserait puis restituerait cette
 * valeur, et `setPaintProperty` la refuserait en **conservant silencieusement** l'opacité
 * précédente — exactement le mode d'échec décrit deux fonctions plus haut.
 */
export function restoreOpacity(previous: number): number {
  if (!Number.isFinite(previous) || previous === 0) return OPACITY_DEFAUT
  return clampOpacity(previous, OPACITY_DOMAIN_VISITEUR)
}

/**
 * L'analyse est-elle masquée par l'opacité ? — entrée du réducteur de légende (AC1).
 *
 * ⚠️ `=== 0`, et surtout pas `!(v > 0)` : cette seconde forme renverrait `true` sur `NaN`, et la
 * légende annoncerait « analyse masquée » au-dessus d'une carte qui peint — exactement la classe
 * de mensonge que `-g1` a supprimée.
 */
export function isOpacityMasked(opacity: number): boolean {
  return Number.isFinite(opacity) && opacity === 0
}

/**
 * Texte annoncé par un lecteur d'écran sur le curseur (AC8).
 *
 * ⚠️ « 0 » nu laisserait l'utilisateur dans **exactement l'ambiguïté** que l'AC d'origine
 * craignait (masqué ? désactivé ?) — celle-là même que l'argument visuel de D1 ne lève que pour
 * les voyants, via la légende. `aria-valuetext` est ce qui rend le renversement de plancher
 * tenable pour tout le monde.
 */
export function opacityValueText(opacity: number): string {
  if (isOpacityMasked(opacity)) return '0 % — analyse masquée'
  return `${Math.round(opacity * 100)} %`
}
