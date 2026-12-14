// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Décoration admin des visus FICHE (story backlog-admin-parite-personnaliser-icone-titre, T5).
 *
 * Porte les overrides `visu_config.{icone,titre_alt,label}` jusqu'aux seams de lecture
 * publique (`ficheVisuLabel`, `FichePromotedChartCard`), qui sont des fonctions PURES
 * appelées depuis ~40 sites n'ayant aucun accès au `visu_config`.
 *
 * ## Pourquoi un porteur de module et pas un paramètre
 *
 * D16 a REFUSÉ de mutualiser les résolveurs d'affichage publics, et pour la même raison
 * refuse d'élargir leur signature : `ficheVisuLabel(key)` est appelé ~40 fois en position
 * de prop (`title={ficheVisuLabel('phenologie')}`). Y injecter un 2ᵉ argument, c'est le
 * diff de 42 sites que la story a explicitement écarté, mêlé à un changement de
 * persistance — illisible et risqué pour un gain comportemental nul.
 *
 * Le territoire résout exactement le même problème de la même façon : `resolveStatDisplay`
 * lit `adminStatsOverrides` depuis le store Zustand GLOBAL (`adminSlice`). Ce module est
 * le pendant fiche de ce store — en plus petit, et sans réintroduire `useAppStore` dans le
 * monde fiche (interdiction dure AD1/CS4, fork Epic 15 assumé).
 *
 * ## Contrat
 *
 *  - **Écrivain UNIQUE** : `FicheStoreProvider`, qui reçoit déjà `visu_config` en SSR-hint
 *    (RSC → props → store) et l'installe AVANT le premier render de ses enfants. Aucun
 *    autre call-site n'appelle `setFicheVisuDecorations`.
 *  - **Valeur statique par chargement de page** : `visu_config` est injecté par le serveur
 *    et ne change pas pendant la vie de la page ⇒ aucune re-render à déclencher, aucune
 *    incohérence de rendu concurrent.
 *  - **Un provider sans `visuConfig` REMET À ZÉRO** (et ne conserve pas la valeur d'une
 *    fiche précédente) : en navigation client d'une fiche à l'autre, un état résiduel
 *    afficherait l'icône du taxon d'avant.
 *  - **Absent ⇒ registre**, au caractère près (INV-E). Un `titre_alt`/`label` blanc compte
 *    comme absent (`.trim()`), par symétrie avec `resolveStatDisplay` côté territoire.
 */
import type { AdminVisuConfig } from '@/lib/visu/toggleableVisu'

export interface FicheVisuDecoration {
  /** Nom de la visu (chipset, menus, titres) — override de `ficheVisuLabel`. */
  label?: string
  /** Titre affiché en tête de carte quand il doit différer du nom de la visu. */
  titre_alt?: string
  /** Nom d'icône Lucide (whitelist `ADMIN_ICON_NAMES`). */
  icone?: string
}

let decorations: AdminVisuConfig = {}

/**
 * Installe la décoration admin de la fiche courante. Écrivain unique :
 * `FicheStoreProvider`. `undefined` ⇒ remise à zéro (pas de rémanence inter-fiches).
 */
export function setFicheVisuDecorations(config: AdminVisuConfig | undefined): void {
  // ⚠️ GARDE SERVEUR — un état de module vit à l'échelle du PROCESS Node, pas de la requête.
  // Si une surface fiche cessait un jour d'être `dynamic({ ssr:false })`, installer ici la
  // décoration ferait fuiter la config d'un tenant dans la réponse d'un autre. Le monde
  // fiche est intégralement client (AD1/CS4) ⇒ ne rien installer côté serveur ne retire
  // rien, et retombe sur le registre (comportement d'avant la story).
  if (typeof window === 'undefined') return
  decorations = config ?? {}
}

/** Remise à zéro explicite — tests, et lisibilité du call-site de démontage. */
export function resetFicheVisuDecorations(): void {
  decorations = {}
}

/**
 * Override de NOM d'une visu fiche. `undefined` ⇒ aucun override (le seam retombe sur le
 * registre). Blanc ≡ absent : vider le champ dans l'admin revient au défaut.
 */
export function ficheVisuLabelOverride(key: string): string | undefined {
  return decorations.label?.[key]?.trim() || undefined
}

/**
 * Override de TITRE DE CARTE d'une visu fiche. Distinct de `label` (miroir exact de la
 * distinction territoire) : `label` nomme la visu partout, `titre_alt` ne coiffe que la carte.
 */
export function ficheVisuTitreAltOverride(key: string): string | undefined {
  return decorations.titre_alt?.[key]?.trim() || undefined
}

/**
 * Override d'ICÔNE d'une visu fiche, à la forme `{ icon, color }` de `FICHE_STAT_ICON` /
 * `ficheVisuIconMeta` pour s'insérer TEL QUEL en tête de leur cascade.
 *
 * ⚠️ Aucune `color` : l'admin choisit une icône, jamais sa couleur. La carte retombe donc
 * sur `--color-accent` (son fallback existant) dès qu'une icône est overridée — c'est le
 * comportement du territoire, où `resolveStatDisplay` ne rend qu'un `iconKey`.
 */
export function ficheVisuIconOverride(key: string): { icon: string; color?: string } | undefined {
  const icon = decorations.icone?.[key]?.trim()
  return icon ? { icon } : undefined
}
