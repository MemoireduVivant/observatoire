// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { StatInfo } from './statsRegistry'
import { STATS_REGISTRY } from './statsRegistry'
import { FICHE_PLACEMENT, FICHE_VISU_REGISTRY } from './fiches/registry'
import type { StatInfoOverride, StatInfoWorld } from './statInfoTypes'

/**
 * Fusion BAS-NIVEAU d'un override DB sur un défaut registry (story 19-15) — extrait
 * INCHANGÉ de l'ancien `resolveStatInfo(stat, overrides)` (axes recomposés depuis
 * l'override, méthode/intérêt overridés sinon défaut). `base` = défaut registry du
 * monde courant (déjà résolu), `o` = override DB de ce monde. Renvoie `null` ssi ni
 * défaut ni override (→ bouton « i » masqué en 19-16). Réutilisé tel quel par le host
 * fiche (`resolveFicheInfoText`) pour préserver son comportement 19-2.
 */
export function mergeStatInfo(
  base: StatInfo | undefined,
  o: StatInfoOverride | undefined,
): StatInfo | null {
  if (!base && !o) return null
  const hasOverrideAxes = !!(o?.abscisse?.trim() || o?.ordonnee?.trim())
  // F-dette-2 (story backlog-admin-parite-personnaliser-axes, AC7) — un override d'UN SEUL
  // axe ne doit jamais produire d'axe VIDE : `StatInfoBox` teste `info.axes` (l'objet), pas
  // ses membres, donc un `{ x: '', y: 'Rang' }` afficherait un libellé « Abscisse » suivi de
  // rien. On ne recompose les axes QUE si les deux côtés sont renseignés (l'override comble
  // ce que le défaut porte) ; sinon on retombe sur le défaut registry — quitte à n'afficher
  // aucun axe quand il n'y en a pas. Le cas était pré-existant mais inatteignable tant que
  // seul le territoire (dont les défauts portent toujours les 2 axes) pouvait les saisir.
  const x = o?.abscisse?.trim() || base?.axes?.x || ''
  const y = o?.ordonnee?.trim() || base?.axes?.y || ''
  return {
    axes: hasOverrideAxes && x && y ? { x, y } : base?.axes,
    method:  o?.methode?.trim() || base?.method  || '',
    insight: o?.interet?.trim() || base?.insight || '',
  }
}

/**
 * Défaut registry de CONTENU info pour `(world, key)`, AVANT override (story 19-15, AC9).
 * Implémente les 2ᵉ et 3ᵉ lignes du contrat D6/D4 :
 *   - `territoire` : `STATS_REGISTRY[key].info` ;
 *   - `fiche`      : défaut NATIF `fiche.*` (`FICHE_VISU_REGISTRY[key].info`, AC5)
 *                    ?? défaut PROMU explicite (`FICHE_PLACEMENT[key].info`, facultatif AC6)
 *                    ?? (si key promue) texte TERRITOIRE `STATS_REGISTRY[key].info`  ← fallback D4 ;
 *   - sinon `undefined` (clé fiche-native sans texte / clé inconnue → `null` après merge).
 *
 * Le fallback D4 réutilise le texte territoire du REGISTRY (validé par l'utilisateur,
 * « zéro rédaction »), PAS l'override DB territoire — ne pas faire fuiter un texte
 * territoire édité par tenant dans la fiche (cohérence D2 : textes distincts par monde).
 */
function registryInfoForWorld(key: string, world: StatInfoWorld): StatInfo | undefined {
  // Défense en profondeur : seul `'fiche'` prend la branche fiche — toute valeur `world`
  // inattendue (cast, JSON externe) retombe sur le défaut territoire, jamais l'inverse
  // (miroir `getStatInfoOverrides()`, `statInfo.ts`, qui applique la même garde).
  if (world !== 'fiche') {
    return STATS_REGISTRY.find((s) => s.key === key)?.info
  }
  const native = FICHE_VISU_REGISTRY.find((e) => e.key === key)?.info
  if (native) return native
  const placement = FICHE_PLACEMENT[key]
  if (!placement) return undefined // ni natif ni promu → aucun défaut fiche
  return placement.info ?? STATS_REGISTRY.find((s) => s.key === key)?.info
}

/**
 * Resolver world-aware du cadre info (story 19-15, AC8/AC9). Contrat :
 * ```
 * info(world, key) = override DB (world, key)  ⊕  défaut registry du monde
 *                    ?? (key promue ∧ world='fiche') texte territoire   ?? null
 * ```
 * `overrides` = slice du MONDE courant (`getStatInfoOverrides()[world]`), keyée par
 * `stat_key` nu — l'isolation inter-mondes vient du choix de slice par l'appelant.
 * La fusion override⊕défaut reste celle, inchangée, du territoire (`mergeStatInfo`).
 * `world` défaut `'territoire'` pour ne pas casser les call-sites territoire existants.
 */
export function resolveStatInfo(
  key: string,
  world: StatInfoWorld = 'territoire',
  overrides?: Record<string, StatInfoOverride>,
): StatInfo | null {
  return mergeStatInfo(registryInfoForWorld(key, world), overrides?.[key])
}
