// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Helpers PURS de l'éditeur admin `visu_config` (story 12-2 / T3) — module
 * client-safe (zéro import `db`/`vm`). Traduit dans les deux sens entre la forme
 * GELÉE `AdminVisuConfig` (contrat 15-4) et la liste d'items éditables du
 * `SortableToggleList`.
 *
 * INV-C (isolation par surface) : ces helpers ne manipulent QUE la branche fiche
 * (`hidden['fiche.*']` et les records par clé). `ficheItemsToVisuConfig` PRÉSERVE les clés
 * `hidden` non-fiche (territoire nues) du config précédent : écrire côté fiche ne touche jamais
 * la branche territoire.
 *
 * ⛔ **Ni lecture ni écriture de `order`** (story `backlog-sommaire-14a`, AC7) : l'ordre des
 * graphiques vit dans `layout_config`, que l'écran écrit par la clé logique `layout_config_monde`.
 * `visu_config.order` disparaît au premier enregistrement de l'écran Espèces, `order.territoire`
 * compris (il n'avait plus de lecteur depuis la story `backlog-sommaire-10`).
 *
 * INV-F : ces helpers servent l'UNIQUE writer `visu_config` (le sous-onglet
 * Statistiques Espèces). Le sous-onglet Territoires écrit `stats_config` (backend
 * distinct, hors de ce module).
 */
import {
  EMPTY_VISU_CONFIG,
  availableContextsForKey,
  resolveDisponibilite,
  clampDefautVisibilite,
  type AdminVisuConfig,
  type Disponibilite,
  type DefautVisibilite,
} from '@/lib/visu/toggleableVisu'
// Story 18-6 : nouvelle arête `adminVisuEditor → ficheVisibility` (acyclique — `ficheVisibility`
// n'importe pas `adminVisuEditor`). Le résolveur d'ordre vit côté `visu/` (sens d'import C7 :
// `visu/` consomme `fiches/registry`, jamais l'inverse). Story 18-22 : + la baseline curée
// par contexte (`ficheCuratedDefautVisibilite`), source unique de l'état affiché ET de la
// référence « ≠ default » de la sérialisation.
import { ficheAdminEditorOrder, ficheCuratedDefautVisibilite } from '@/lib/visu/ficheVisibility'
// ⚠️ `ficheVisuRegistryLabel` et NON `ficheVisuLabel` (story
// backlog-admin-parite-personnaliser-icone-titre) : l'éditeur doit voir le défaut NU. S'il
// lisait le résolveur, un override déjà posé se présenterait à lui comme le défaut — la
// comparaison « ≠ défaut » deviendrait toujours fausse et l'override, une fois écrit, ne
// pourrait plus jamais être retiré.
import { ficheVisuRegistryLabel, ficheVisuMinRang } from '@/lib/fiches/registry'
import type { FicheContext } from '@/lib/fiches/types'
import type { RangSeuilSens, TaxonRangSupra } from '@/lib/taxonRang'

/**
 * Défaut visible RÉSOLU pour l'éditeur (story 18-22), en enum par contexte : override admin
 * (legacy booléen `true`→both/`false`→none OU enum) clampé à la capability s'il est posé,
 * SINON la curation par contexte (`ficheCuratedDefautVisibilite`). C'est l'état affiché par
 * les toggles Esp/Tax de l'éditeur — fidèle au READ path de la fiche.
 */
function resolveDefautVisibiliteEditor(
  key: string,
  visuConfig: AdminVisuConfig,
): DefautVisibilite {
  const raw = visuConfig.visible_by_default?.[key]
  if (raw === undefined) return ficheCuratedDefautVisibilite(key)
  const asEnum: DefautVisibilite = typeof raw === 'boolean' ? (raw ? 'both' : 'none') : raw
  return clampDefautVisibilite(asEnum, availableContextsForKey(key))
}

/** Item minimal de l'éditeur fiche (sous-ensemble de `SortableItem`). */
export interface VisuEditorItem {
  key: string
  label: string
  /** Visible côté public ? `false` ⇒ `hidden[key] = true`. */
  enabled: boolean
  /** Capability STATIQUE (story 16-4) — badge + verrou. Dérivée, jamais mutée. */
  availableContexts: FicheContext[]
  /** Disponibilité RÉSOLUE (story 16-4) — `'both'` clampé à la capability. */
  disponibilite: Disponibilite
  /**
   * Visibilité par défaut RÉSOLUE PAR CONTEXTE (story 18-22) — enum `DefautVisibilite`
   * clampé à la capability. Remplace l'ancien booléen plat (context-free) qui ne pouvait
   * pas exprimer espèce ≠ taxon (cause racine du bug 18-22).
   */
  visible_by_default: DefautVisibilite
  /**
   * Seuil de rang RÉSOLU (story backlog-fiche-admin-seuil-rang-visu) — override admin
   * `min_rang[key]` SINON défaut métier registry (`ficheVisuMinRang`). `undefined` ⇒ « Tous
   * rangs ». N'a de sens que pour les visus taxon-capable (le contrôle UI est masqué sinon).
   */
  minRang?: TaxonRangSupra
  /** Sens du seuil RÉSOLU (story seuil-rang). Absent en config ⇒ `'haut'` (défaut système). */
  minRangSens?: RangSeuilSens
  /**
   * Décoration OVERRIDE (story backlog-admin-parite-personnaliser-icone-titre) — parité avec
   * `stats_config.{icone,titre_alt}` du territoire. `undefined` ⇒ aucun override, la fiche
   * affiche le défaut du registre (état « hérité » de l'éditeur, D21).
   *
   * ⚠️ Ces trois champs portent l'OVERRIDE, jamais la valeur résolue : `label` vaut le défaut
   * registre quand rien n'est overridé (c'est ce que l'input doit afficher), et le writer
   * ci-dessous ne le persiste que s'il en DIFFÈRE.
   */
  icone?: string
  titre_alt?: string
}

/**
 * Projette `visu_config` en liste d'items éditables pour la surface fiche.
 *
 * Base = l'**UNION** des visus `adminControllable` rendues sur la fiche (story 18-6, AC1) :
 * natives `fiche.*` **et** les 13 stats territoire promues (`FICHE_PROMOTED_KEYS`), dans l'ordre
 * du catalogue (`ficheAdminEditorOrder([])`, qui ne reçoit jamais `hidden`) : les visus masquées
 * restent LISTÉES (donc réactivables), `enabled` reflète l'état `hidden` réel.
 * Label/capability/disponibilité/visible_by_default d'une promue sont résolus par les résolveurs
 * existants (source unique, aucune table recopiée).
 *
 * ⚠️ L'ordre AFFICHÉ n'est pas celui-ci : l'écran range ces items dans l'ordre du monde résolu de
 * `layout_config` (story `backlog-sommaire-14a`).
 */
export function visuConfigToFicheItems(
  visuConfig: AdminVisuConfig = EMPTY_VISU_CONFIG,
): VisuEditorItem[] {
  const orderedKeys = ficheAdminEditorOrder([])
  return orderedKeys.map((key) => ({
    key,
    // Décoration : override admin > défaut registre (la règle mutualisée `toSortableItems`
    // applique la même cascade sur les DEUX mondes ; ici on fournit la valeur déjà résolue
    // pour ce backend, dont la forme est un record plat et non un champ d'item).
    label: visuConfig.label?.[key] ?? ficheVisuRegistryLabel(key),
    icone: visuConfig.icone?.[key],
    titre_alt: visuConfig.titre_alt?.[key],
    enabled: visuConfig.hidden?.[key] !== true,
    availableContexts: availableContextsForKey(key),
    disponibilite: resolveDisponibilite(key, visuConfig),
    visible_by_default: resolveDefautVisibiliteEditor(key, visuConfig),
    // Story seuil-rang : seuil RÉSOLU (override admin ⤳ défaut registry) + sens (défaut 'haut').
    minRang: visuConfig.min_rang?.[key] ?? ficheVisuMinRang(key),
    minRangSens: visuConfig.min_rang_sens?.[key] ?? 'haut',
  }))
}

/**
 * Reconstruit le payload `visu_config` depuis la liste d'items de l'éditeur fiche,
 * en PRÉSERVANT la branche territoire du config précédent (INV-C).
 *
 *  - aucun `order` (story `backlog-sommaire-14a`) : l'ordre s'écrit dans `layout_config`.
 *  - `hidden` : on repart des clés `hidden` de `prev` NON gérées par l'éditeur fiche
 *    (territoire nues + clés fiche.* obsolètes inertes), puis on pose `hidden:true`
 *    pour chaque visu fiche désactivée. Une visu activée est ABSENTE du record
 *    (absent ≡ `false` ≡ visible — INV-E).
 */
export function ficheItemsToVisuConfig(
  items: VisuEditorItem[],
  prev: AdminVisuConfig = EMPTY_VISU_CONFIG,
): AdminVisuConfig {
  const ficheKeys = new Set(items.map((i) => i.key))
  const nextHidden: Record<string, boolean> = {}
  // Story 18-22 : le record porte l'enum par contexte ; les valeurs territoire préservées
  // (legacy booléennes) restent valides via l'union (rétro-compat dure).
  const nextVisibleByDefault: Record<string, boolean | DefautVisibilite> = {}
  const nextDisponibilite: Record<string, Disponibilite> = {}
  // Story seuil-rang : deux records additionnels (même isolation INV-C par espace de clés).
  const nextMinRang: Record<string, TaxonRangSupra> = {}
  const nextMinRangSens: Record<string, RangSeuilSens> = {}
  // Story backlog-admin-parite-personnaliser-icone-titre (T3) — décoration, même isolation
  // INV-C par espace de clés que les records ci-dessus. Ferme F-dette-1 (D17) : `label` était
  // éditable dans l'écran et n'était persisté nulle part.
  const nextIcone: Record<string, string> = {}
  const nextTitreAlt: Record<string, string> = {}
  const nextLabel: Record<string, string> = {}

  // Clé hors-éditeur fiche = branche territoire (clés nues, espace de clés disjoint) :
  // PRÉSERVÉE telle quelle pour les records (INV-C). Les clés `fiche.*` absentes du
  // registre courant (ex. `fiche.enQuelquesMots` supprimée en 16-10) sont élagées —
  // inertes au rendu mais polluant `visu_config` à chaque save.
  const keepTerritoire = (k: string) => !ficheKeys.has(k) && !k.startsWith('fiche.')
  for (const [k, v] of Object.entries(prev.hidden ?? {})) {
    if (keepTerritoire(k)) nextHidden[k] = v
  }
  for (const [k, v] of Object.entries(prev.visible_by_default ?? {})) {
    if (keepTerritoire(k)) nextVisibleByDefault[k] = v
  }
  for (const [k, v] of Object.entries(prev.disponibilite ?? {})) {
    if (keepTerritoire(k)) nextDisponibilite[k] = v
  }
  for (const [k, v] of Object.entries(prev.min_rang ?? {})) {
    if (keepTerritoire(k)) nextMinRang[k] = v
  }
  for (const [k, v] of Object.entries(prev.min_rang_sens ?? {})) {
    if (keepTerritoire(k)) nextMinRangSens[k] = v
  }
  for (const [k, v] of Object.entries(prev.icone ?? {})) {
    if (keepTerritoire(k)) nextIcone[k] = v
  }
  for (const [k, v] of Object.entries(prev.titre_alt ?? {})) {
    if (keepTerritoire(k)) nextTitreAlt[k] = v
  }
  for (const [k, v] of Object.entries(prev.label ?? {})) {
    if (keepTerritoire(k)) nextLabel[k] = v
  }

  // Écrire les records fiche UNIQUEMENT pour les valeurs ≠ default (pas de bruit JSONB,
  // rétro-compat A.3) : une visu activée / un visible_by_default au défaut registre /
  // une disponibilité au défaut clampé restent ABSENTS du record (absent ≡ default).
  for (const item of items) {
    if (!item.enabled) nextHidden[item.key] = true
    // Story 18-22 : baseline = curation PAR CONTEXTE (même fonction que le READ path) — on ne
    // persiste que l'override RÉELLEMENT distinct de la curation (pas de bruit JSONB, INV-E). Fin
    // de l'asymétrie context-free (`ficheVisuDefaultVisible`) qui rendait le toggle décoratif.
    if (item.visible_by_default !== ficheCuratedDefautVisibilite(item.key)) {
      nextVisibleByDefault[item.key] = item.visible_by_default
    }
    if (item.disponibilite !== resolveDisponibilite(item.key, EMPTY_VISU_CONFIG)) {
      nextDisponibilite[item.key] = item.disponibilite
    }
    // Story seuil-rang : on ne persiste l'override `min_rang` que s'il DIFFÈRE du défaut métier
    // registry (omet les clés vides — pas de `min_rang:{}` parasite, T5). Décision PO « zéro seed
    // prod » ⇒ `regDefault` est `undefined` partout pour l'instant : la règle se réduit donc à
    // « persister tout seuil non vide ». (Forward : si un défaut registry est seedé un jour, un
    // admin qui revient au défaut n'écrit rien ; ramener à « Tous rangs » alors qu'un défaut existe
    // n'est pas représentable par l'absence — cas non rencontré tant qu'aucun seed n'existe.)
    const regDefault = ficheVisuMinRang(item.key)
    const seuil = item.minRang
    if (seuil && seuil !== regDefault) nextMinRang[item.key] = seuil
    else if (!seuil) delete nextMinRang[item.key]
    // Sens : persisté seulement `'bas'` ET un seuil EFFECTIF posé (override ou défaut registry).
    // `'haut'` = défaut système ⇒ jamais persisté (pas de bruit JSONB).
    const effSeuil = seuil ?? regDefault
    if (effSeuil && item.minRangSens === 'bas') nextMinRangSens[item.key] = 'bas'
    else delete nextMinRangSens[item.key]

    // ─ Décoration (story backlog-admin-parite-personnaliser-icone-titre, T3) ─
    // Même discipline que les records ci-dessus : on ne persiste QUE l'override réellement
    // distinct du défaut, et on SUPPRIME dès qu'on y revient. Le `delete` explicite est ce
    // qui rend « vider le champ = revenir au défaut » vrai : sans lui, une clé écrite une
    // fois resterait à jamais dans le JSONB et l'admin ne pourrait plus jamais l'annuler.
    const icone = item.icone?.trim()
    if (icone) nextIcone[item.key] = icone
    else delete nextIcone[item.key]

    const titreAlt = item.titre_alt?.trim()
    if (titreAlt) nextTitreAlt[item.key] = titreAlt
    else delete nextTitreAlt[item.key]

    // `label` : l'input affiche le défaut registre quand rien n'est overridé (l'admin voit
    // le nom réel de la visu, pas un champ vide) — on ne persiste donc que s'il en DIFFÈRE,
    // sinon le premier enregistrement figerait tous les libellés du registre en base et
    // toute évolution ultérieure du registre serait masquée par cette copie morte.
    const label = item.label?.trim()
    if (label && label !== ficheVisuRegistryLabel(item.key)) nextLabel[item.key] = label
    else delete nextLabel[item.key]
  }

  const next: AdminVisuConfig = {}
  if (Object.keys(nextHidden).length > 0) next.hidden = nextHidden
  if (Object.keys(nextVisibleByDefault).length > 0) next.visible_by_default = nextVisibleByDefault
  if (Object.keys(nextDisponibilite).length > 0) next.disponibilite = nextDisponibilite
  if (Object.keys(nextMinRang).length > 0) next.min_rang = nextMinRang
  if (Object.keys(nextMinRangSens).length > 0) next.min_rang_sens = nextMinRangSens
  if (Object.keys(nextIcone).length > 0) next.icone = nextIcone
  if (Object.keys(nextTitreAlt).length > 0) next.titre_alt = nextTitreAlt
  if (Object.keys(nextLabel).length > 0) next.label = nextLabel
  return next
}
