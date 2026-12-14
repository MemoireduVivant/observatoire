// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 23-4 — RÉDUCTEURS PURS du composeur « Arbre du vivant ». **Sans React, sans `pool`** :
 * toute la logique de mutation de la grille (toggle, réordonner, choisir la vue par défaut,
 * appliquer un preset, « Tout activer ») vit ici, testable en fonctions pures. Le composant
 * `ArbreVivantComposer` n'est plus qu'un peintre de cet état ; le brouillon de la page le porte
 * (story backlog-admin-13c).
 *
 * ⚠️ **Invariant GRAVÉ, miroir de `getRepresentationsConfig`** : pour TOUT état atteignable par
 * ces réducteurs depuis un seed valide, `toStatePayload(state)` produit un `{available, default}`
 * avec `available.length > 0` ET `default ∈ available`. C'est l'UI qui est le rempart primaire
 * (le résolveur floore aussi, mais on ne s'en remet pas au floor silencieux — §P5, AC6).
 */
import {
  REPRESENTATION_IDS,
  getRepresentationsConfig,
  type RepresentationId,
  type RepresentationsConfig,
} from '@/lib/representationsCatalog'
import {
  DEFAULT_RADIAL_DEPTH,
  getRadialDepth,
  type RadialDepth,
} from '@/lib/especes/radialTreeDepth'
import {
  DEFAULT_MIN_ZOOM,
  isMinZoomChoice,
  isZoomableRepresentation,
  readStoredMaxZooms,
  readStoredMinZoom,
  resolveMaxZoom,
  type MinZoomChoice,
  type StoredMaxZooms,
} from '@/lib/especes/zoomLimits'
import {
  DEFAULT_FILTRAGE,
  isFiltrageChoice,
  readStoredFiltrage,
  type FiltrageChoice,
} from '@/lib/especes/arbreFiltre'

/** Une carte de la grille : une représentation, activée ou non. L'ORDRE de `cards` = l'ordre du menu public. */
export interface ComposerCard {
  id: RepresentationId
  enabled: boolean
}

export interface ComposerState {
  /** Cartes ORDONNÉES (activées + désactivées) — l'ordre porte l'ordre d'affichage du menu. */
  cards: ComposerCard[]
  /** Vue d'ouverture. INVARIANT : toujours l'id d'une carte activée. */
  default: RepresentationId
  /**
   * Story 26-11 (T4) — rang SOUHAITÉ du squelette de la Couronne (`representations_config.radial
   * .default_depth`).
   *
   * ⚠️ **Il est dans l'état du composeur pour une raison défensive, pas ergonomique.**
   * `toStatePayload` sérialise l'ÉTAT, et `saveAdminSection` écrit la sortie du parse Zod : si la
   * profondeur ne transitait pas par ici, **le moindre enregistrement de composition l'effacerait**
   * — l'admin réordonne ses tuiles, clique Enregistrer, et le réglage de profondeur disparaît. Le
   * POST rendrait 200, le toast serait vert, et la couronne retomberait au défaut. C'est le même
   * échec muet que le `strip` de Zod (D5), par l'autre bout de la chaîne.
   */
  radialDepth: RadialDepth
  /**
   * Story 26-15 — plafonds de zoom SOUHAITÉS, par représentation
   * (`representations_config.{repr}.max_zoom`). Valeurs **stockées** : une clé ABSENTE veut dire
   * « l'admin n'a jamais rien posé », et cette distinction est ce qui permet à l'écran de montrer
   * le défaut *comme un défaut* (D6.2).
   *
   * ⚠️⚠️ **Même raison DÉFENSIVE que `radialDepth` ci-dessus, en PIRE.** `toStatePayload` sérialise
   * l'ÉTAT : une valeur qui ne transiterait pas par ici serait effacée au premier « Enregistrer »
   * de composition (200, toast vert, réglage disparu). Et le risque est ici **N-aire et
   * asymétrique** — il y a une valeur par représentation, on teste celle qu'on vient d'écrire, pas
   * les quatre autres. Un seul oubli et **ce plafond-là** disparaît, des jours plus tard.
   * Verrouillé par `maxZoomComposer2615.test.ts` (AC-3), qui boucle sur les 5.
   */
  maxZooms: StoredMaxZooms
  /**
   * Story `backlog-arbre-vivant-plancher-dezoom-admin` : recul maximal SOUHAITÉ, un seul pour les
   * cinq représentations zoomables (`representations_config.min_zoom`, à la racine). **Absent veut
   * dire « l'admin n'a rien posé »**, donc le défaut ×0,75 ; le défaut lui-même n'est jamais stocké.
   *
   * ⚠️ **Même raison DÉFENSIVE que `radialDepth` et `maxZooms`** : `toStatePayload` sérialise
   * l'ÉTAT, une valeur qui ne transiterait pas par ici serait effacée au premier « Enregistrer » de
   * composition. Verrouillé par `minZoomComposer.test.ts`, qui passe chaque action.
   */
  minZoom?: MinZoomChoice
  /**
   * Story `backlog-filtres-especes-10` (AC4) : mode de l'arbre filtré FORCÉ par l'admin
   * (`representations_config.filtrage`, à la racine). **Absent veut dire automatique**, le défaut
   * n'est jamais stocké.
   *
   * ⚠️ **Même raison DÉFENSIVE que `radialDepth`, `maxZooms` et `minZoom`** : une valeur qui ne
   * transiterait pas par l'état serait effacée au premier « Enregistrer » de composition.
   * Verrouillé par `filtrageComposer.test.ts`, qui passe chaque action.
   */
  filtrage?: FiltrageChoice
}

/**
 * Payload POSTé pour `representations_config` — la composition **plus** les blocs par
 * représentation. Type distinct de `RepresentationsConfig` (qui reste la forme RÉSOLUE de la seule
 * composition, lue par le menu public) : ce sont des questions orthogonales, elles ne partagent
 * qu'une clé de stockage.
 *
 * ⚠️ Le bloc `radial` porte les DEUX réglages de la Couronne (profondeur 26-11 + plafond 26-15) :
 * une clé parallèle créerait deux endroits où chercher un réglage de la même représentation (D1).
 *
 * ⚠️ **Les représentations SANS viewport sont exclues du TYPE, pas seulement du réducteur** (D6.1) :
 * `Exclude<RepresentationId, 'radial'>` laissait le compilateur accepter `payload.table = { max_zoom }`,
 * c'est-à-dire exactement l'état que `setMaxZoom`, `readStoredMaxZooms` et Zod passent leur temps à
 * refuser chacun de son côté. La règle est tenable au type : on la tient au type.
 */
export type RepresentationsConfigPayload = RepresentationsConfig & {
  radial: { default_depth: RadialDepth; max_zoom?: number }
  /** Recul maximal, à la racine : un réglage pour les cinq surfaces zoomables, jamais par repr. */
  min_zoom?: MinZoomChoice
  /** Mode de l'arbre filtré, à la racine : un réglage pour les sept représentations. */
  filtrage?: FiltrageChoice
} & Partial<
    Record<Exclude<RepresentationId, 'radial' | 'table' | 'galaxie'>, { max_zoom?: number }>
  >

/**
 * Amorce la grille depuis une config résolue (AC4) : cartes activées d'abord **dans l'ordre**
 * de `available`, puis les ids restants (`REPRESENTATION_IDS \ available`) **appended** désactivés
 * (modèle `mergeStatsWithRegistry`). `default` = `resolved.default` (déjà ∈ available par contrat).
 */
export function seedFromConfig(
  resolved: RepresentationsConfig,
  radialDepth: RadialDepth = DEFAULT_RADIAL_DEPTH,
  maxZooms: StoredMaxZooms = {},
  minZoom?: MinZoomChoice,
  filtrage?: FiltrageChoice
): ComposerState {
  const enabled = resolved.available.map((id) => ({ id, enabled: true }))
  const disabled = REPRESENTATION_IDS
    .filter((id) => !resolved.available.includes(id))
    .map((id) => ({ id, enabled: false }))
  const state: ComposerState = {
    cards: [...enabled, ...disabled],
    default: resolved.default,
    radialDepth,
    maxZooms,
  }
  // Propriétés posées seulement si définies : « rien de posé » reste une ABSENCE, pas un `undefined`.
  return {
    ...state,
    ...(minZoom !== undefined ? { minZoom } : {}),
    ...(filtrage !== undefined && filtrage !== DEFAULT_FILTRAGE ? { filtrage } : {}),
  }
}

/**
 * Amorce depuis la valeur BRUTE d'`admin_config['representations_config']` — composition résolue
 * par `getRepresentationsConfig`, profondeur par `getRadialDepth`, plafonds par
 * `readStoredMaxZooms`. Point d'entrée unique du composant (les trois résolveurs ne se croisent
 * jamais ailleurs : trois questions orthogonales, une seule clé de stockage).
 *
 * ⛔⛔ **CODE REVIEW 2026-08-01 — une valeur HORS BORNES en base VERROUILLAIT l'écran entier.**
 * Le seed la reprenait telle quelle (« la valeur stockée est une intention »), `toStatePayload` la
 * ré-émettait, et `reprZoomBlockSchema` la rejetait en 400 : à partir de là, **plus aucun
 * enregistrement de `/admin/arbre-vivant` ne passait** — ni un réordonnancement, ni la vue
 * d'ouverture, ni la densité de la Couronne — pour une valeur que l'admin n'avait pas saisie
 * (écriture psql, seed, ou simple resserrement futur des bornes), avec un toast rouge générique qui
 * ne désignait aucun champ. Et l'écran l'affichait « Personnalisé (×400) », c'est-à-dire comme un
 * réglage EN VIGUEUR, pendant que le public voyait le défaut.
 *
 * ⇒ Le composeur ne seede que ce que le rendu public honore : `resolveMaxZoom(id, v) === v`. Ce
 * n'est **pas un clamp** (AC-9 / D5) — on ne substitue jamais une borne à la valeur saisie, on
 * écarte entièrement la valeur illégale, et l'écran affiche alors « Standard (par défaut) », qui est
 * exactement ce que le visiteur obtient. Le seul juge reste `resolveMaxZoom` : l'écran d'admin
 * n'invente pas une seconde légalité.
 */
export function seedFromRaw(raw: unknown): ComposerState {
  const stockees = readStoredMaxZooms(raw)
  const honorees: StoredMaxZooms = {}
  for (const [id, v] of Object.entries(stockees) as [RepresentationId, number][]) {
    if (resolveMaxZoom(id, v) === v) honorees[id] = v
  }
  // Story `backlog-arbre-vivant-plancher-dezoom-admin` : même discipline pour le recul : seule une
  // valeur que `resolveMinZoom` honore est seedée (sinon `0.6` posé en SQL serait ré-émis et
  // refusé en 400 à chaque enregistrement de l'écran). Le défaut stocké à la main est lui aussi
  // écarté : absent et ×0,75 disent la même chose, et seul l'absent ne fige pas le tenant.
  const recul = readStoredMinZoom(raw)
  const minZoom = isMinZoomChoice(recul) && recul !== DEFAULT_MIN_ZOOM ? recul : undefined
  // Story `backlog-filtres-especes-10` : même discipline pour le mode de l'arbre filtré. Une valeur
  // hors liste posée en SQL n'est pas seedée (elle serait ré-émise puis refusée en 400).
  const mode = readStoredFiltrage(raw)
  const filtrage = isFiltrageChoice(mode) ? mode : undefined
  return seedFromConfig(getRepresentationsConfig(raw), getRadialDepth(raw), honorees, minZoom, filtrage)
}

/**
 * Applique un preset (ou n'importe quelle config brute) : **re-passe par le résolveur** avant de
 * re-seeder — exactement le même chemin que l'amorçage (AC7). Un preset re-normalisé est donc
 * traité identiquement à une config chargée depuis la DB.
 *
 * ⚠️ **La profondeur courante SURVIT au preset** (2ᵉ paramètre), **et les plafonds de zoom aussi**
 * (3ᵉ), **ainsi que le recul** (4ᵉ) **et le mode de l'arbre filtré** (5ᵉ) : un preset curate une **composition** (quelles vues, dans quel ordre, laquelle s'ouvre),
 * pas la densité du premier écran ni la profondeur d'exploration. Les réinitialiser au passage
 * ferait perdre des réglages que l'admin n'a pas touchés — et il n'aurait aucune raison de le
 * soupçonner.
 */
export function applyConfig(
  raw: unknown,
  radialDepth: RadialDepth = DEFAULT_RADIAL_DEPTH,
  maxZooms: StoredMaxZooms = {},
  minZoom?: MinZoomChoice,
  filtrage?: FiltrageChoice
): ComposerState {
  return seedFromConfig(getRepresentationsConfig(raw), radialDepth, maxZooms, minZoom, filtrage)
}

/** Choisit le rang souhaité du squelette de la Couronne. Normalisé (jamais de valeur hors union). */
export function setRadialDepth(state: ComposerState, depth: RadialDepth): ComposerState {
  return { ...state, radialDepth: depth }
}

/**
 * Story 26-15 — pose (ou RETIRE, avec `undefined`) le plafond de zoom souhaité d'une représentation.
 *
 * ⚠️ **`undefined` retire la propriété, il ne la fige PAS au défaut** — c'est le « Réinitialiser »
 * de l'écran (D6.5 : la vraie sécurité n'est pas l'étroitesse de la plage, c'est la réversibilité
 * visible). Écrire le défaut à la place rendrait le retour arrière indiscernable d'un choix, et
 * figerait ce tenant sur la valeur du jour même si le défaut de code évoluait plus tard.
 *
 * ⚠️ **Sans effet sur une représentation SANS viewport** (Tableau, Galaxie — D6.1) : le réglage
 * n'existe pas pour elles, l'UI ne l'offre pas, et le réducteur ne s'en remet pas à l'UI.
 *
 * ⛔ **Aucun clamp ici.** Les bornes sont tenues par le champ de saisie (message qui explique) et
 * par le schéma Zod (400 bruyant). Un clamp silencieux au réducteur ferait exactement ce que D5
 * interdit : afficher 40 là où l'admin a tapé 400, sans jamais dire non.
 */
export function setMaxZoom(
  state: ComposerState,
  id: RepresentationId,
  value: number | undefined
): ComposerState {
  if (!isZoomableRepresentation(id)) return state
  const maxZooms = { ...state.maxZooms }
  if (value === undefined) delete maxZooms[id]
  else maxZooms[id] = value
  return { ...state, maxZooms }
}

/**
 * Story `backlog-arbre-vivant-plancher-dezoom-admin` : pose le recul maximal, ou le RETIRE.
 *
 * ⚠️ **Choisir le défaut (×0,75) retire la valeur**, comme `undefined` : écrire le défaut figerait
 * ce tenant sur la valeur du jour si le défaut de code changeait (même règle que « Standard » pour
 * le plafond). Aucun clamp : le type n'admet que les choix, le schéma refuse le reste en 400.
 */
export function setMinZoom(state: ComposerState, value: MinZoomChoice | undefined): ComposerState {
  if (value === undefined || value === DEFAULT_MIN_ZOOM) {
    if (state.minZoom === undefined) return state
    const { minZoom: _retire, ...reste } = state
    return reste
  }
  return { ...state, minZoom: value }
}

/**
 * Story `backlog-filtres-especes-10` (AC4) : pose le mode de l'arbre filtré, ou le RETIRE.
 * ⚠️ Choisir automatique (le défaut) retire la valeur, comme « Standard » pour le plafond : écrire
 * le défaut figerait ce tenant sur la valeur du jour si le défaut de code changeait.
 */
export function setFiltrage(state: ComposerState, value: FiltrageChoice | undefined): ComposerState {
  if (value === undefined || value === DEFAULT_FILTRAGE) {
    if (state.filtrage === undefined) return state
    const { filtrage: _retire, ...reste } = state
    return reste
  }
  return { ...state, filtrage: value }
}

/** Nombre de cartes activées — sert au garde-fou « au moins une vue ». */
export function enabledCount(state: ComposerState): number {
  return state.cards.filter((c) => c.enabled).length
}

/** `true` si le toggle de cette carte doit être VERROUILLÉ (dernière carte activée — AC6). */
export function isLastEnabled(state: ComposerState, id: RepresentationId): boolean {
  const card = state.cards.find((c) => c.id === id)
  return !!card?.enabled && enabledCount(state) <= 1
}

/**
 * Story `backlog-bac-a-sable-admin-13` (partie B, D-B) : les actives dans leur ordre, puis les
 * inactives dans l'ordre de `REPRESENTATION_IDS`, exactement ce que `seedFromConfig` produit.
 * L'ordre d'une inactive n'existe nulle part (`toStatePayload` n'écrit que les actives) : le garder
 * dans l'état afficherait une modification que rien ne retient.
 */
export function normaliserCartes(cards: readonly ComposerCard[]): ComposerCard[] {
  const rang = (id: RepresentationId) => {
    const i = REPRESENTATION_IDS.indexOf(id)
    return i < 0 ? REPRESENTATION_IDS.length : i
  }
  return [
    ...cards.filter((c) => c.enabled),
    ...cards.filter((c) => !c.enabled).sort((a, b) => rang(a.id) - rang(b.id)),
  ]
}

/** Pose les cartes normalisées ; rend `state` lui-même si rien ne change (le geste est un no-op). */
function avecCartes(state: ComposerState, cards: readonly ComposerCard[], def = state.default): ComposerState {
  const normalisees = normaliserCartes(cards)
  const inchangees = normalisees.every((c, i) => c.id === state.cards[i]?.id && c.enabled === state.cards[i].enabled)
  if (inchangees && normalisees.length === state.cards.length && def === state.default) return state
  return { ...state, cards: normalisees, default: def }
}

/**
 * Bascule une carte on/off (AC6) :
 *  - **désactiver la dernière carte activée** = NO-OP (garde « au moins une vue » ; l'UI verrouille
 *    aussi le toggle, mais le réducteur ne s'y fie pas) ;
 *  - **désactiver la carte `default`** déplace le default sur `available[0]` (1ʳᵉ carte activée
 *    restante, dans l'ordre grille) — jamais un état `{default ∉ available}` en sortie ;
 *  - activer une carte ne touche jamais le default.
 *
 * Désactivée, la carte passe après les actives ; réactivée, elle devient la dernière active (D-B).
 */
export function toggleCard(state: ComposerState, id: RepresentationId): ComposerState {
  const card = state.cards.find((c) => c.id === id)
  if (!card) return state

  if (card.enabled) {
    if (enabledCount(state) <= 1) return state // au moins une vue — NO-OP
    const cards = state.cards.map((c) => (c.id === id ? { ...c, enabled: false } : c))
    let def = state.default
    if (def === id) {
      // La carte par défaut vient d'être coupée → premier activé restant, dans l'ordre grille.
      def = cards.find((c) => c.enabled)!.id
    }
    return avecCartes(state, cards, def)
  }

  // Activation — le default courant reste valide (il pointait déjà une carte activée).
  return avecCartes(state, state.cards.map((c) => (c.id === id ? { ...c, enabled: true } : c)))
}

/**
 * Déplace une carte d'un cran (dir = -1 monter, +1 descendre). NO-OP aux extrémités (AC5), et
 * NO-OP pour un échange qui touche une inactive : la normalisation le défait (D-B).
 */
export function moveCard(state: ComposerState, id: RepresentationId, dir: -1 | 1): ComposerState {
  const i = state.cards.findIndex((c) => c.id === id)
  if (i < 0) return state
  const j = i + dir
  if (j < 0 || j >= state.cards.length) return state
  const cards = [...state.cards]
  ;[cards[i], cards[j]] = [cards[j], cards[i]]
  return avecCartes(state, cards)
}

/**
 * Déplace une carte vers l'index absolu `to` (utilisé par le drag dnd-kit, qui donne un index
 * cible). Clampé et NO-OP si hors bornes ou identique — `available`/`default` inchangés (seul
 * l'ordre bouge). Une active déposée chez les inactives devient la dernière active (D-B).
 */
export function reorderCard(state: ComposerState, id: RepresentationId, to: number): ComposerState {
  const from = state.cards.findIndex((c) => c.id === id)
  if (from < 0 || to < 0 || to >= state.cards.length || from === to) return state
  const cards = [...state.cards]
  const [moved] = cards.splice(from, 1)
  cards.splice(to, 0, moved)
  return avecCartes(state, cards)
}

/** Choisit la vue d'ouverture (AC5) — n'accepte QUE des cartes activées (on n'ouvre pas sur une vue coupée). */
export function setDefault(state: ComposerState, id: RepresentationId): ComposerState {
  const card = state.cards.find((c) => c.id === id)
  if (!card || !card.enabled) return state
  return { ...state, default: id }
}

/**
 * « Tout activer » (AC3/AC7) — action CALCULÉE, pas un preset : active toutes les cartes en
 * conservant l'ordre courant. Le default reste valide (toutes activées) ; s'il était déjà valide
 * il est conservé, sinon (défensif) on retombe sur la 1ʳᵉ carte.
 */
export function activateAll(state: ComposerState): ComposerState {
  const cards = state.cards.map((c) => ({ ...c, enabled: true }))
  const def = cards.some((c) => c.id === state.default) ? state.default : cards[0].id
  return { ...state, cards, default: def }
}

/**
 * Sérialise l'état vers le payload de `save('representations_config', …)` (AC8) : `available` =
 * ids des cartes ACTIVÉES dans l'ordre de la grille, `default` = vue d'ouverture. Satisfait
 * l'invariant du résolveur par construction (garanti par les garde-fous ci-dessus).
 */
export function toStatePayload(state: ComposerState): RepresentationsConfigPayload {
  // Story 26-15 — les N plafonds sont ré-émis AVANT le bloc `radial`, qui les recouvre en y
  // ajoutant sa profondeur (les deux réglages de la Couronne vivent dans le même bloc — D1).
  // ⚠️ **Seules les valeurs POSÉES sont émises** : une instance vierge ne doit écrire AUCUNE clé de
  // plafond, sinon le premier « Enregistrer » figerait les défauts du jour en base et un futur
  // ajustement du défaut de code ne toucherait plus jamais ce tenant, sans que personne ne l'ait
  // décidé (même faute que matérialiser `layers_config.blocks` au premier enregistrement).
  const blocs: Record<string, { max_zoom?: number }> = {}
  for (const [id, v] of Object.entries(state.maxZooms)) {
    if (typeof v === 'number') blocs[id] = { max_zoom: v }
  }
  return {
    available: state.cards.filter((c) => c.enabled).map((c) => c.id),
    default: state.default,
    // Recul : émis SEULEMENT s'il est posé. Une instance vierge n'écrit aucune clé `min_zoom`.
    ...(state.minZoom !== undefined ? { min_zoom: state.minZoom } : {}),
    // Mode de l'arbre filtré : même règle, émis SEULEMENT s'il est posé.
    ...(state.filtrage !== undefined ? { filtrage: state.filtrage } : {}),
    ...blocs,
    // Story 26-11 (T4) — TOUJOURS ré-émis, même inchangé. La clé est écrite en entier (le POST
    // remplace la valeur JSONB) : omettre ce bloc reviendrait à effacer le réglage à chaque
    // enregistrement de composition. Verrouillé par un test dédié.
    radial: { default_depth: state.radialDepth, ...blocs.radial },
  }
}
