// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Moteur de filtre PUR de la fiche (Epic 15, story 15-6).
 *
 * CONSOMME les primitives partagées de `src/store/reducers/filterReducer.ts`
 * (`toggleMultiValue`) en les instanciant avec les types PROPRES à la fiche
 * (`FicheFilterEvent` / `FicheFilterState`) — JAMAIS le `FilterEvent` territoire
 * (AD11). Aucune ré-implémentation du toggle → zéro drift avec le territoire (le
 * face-à-face/ordre de clic est, lui aussi, fourni par `insertStatIntoOrder` du
 * même module, prêt pour le store fiche 15-8).
 *
 * Pur, zéro I/O, zéro React. Le moteur reçoit la matière (`rows`, via les sélecteurs)
 * et l'état de filtre ; il ne fetch rien (SQL = 15-5, hooks = 15-9, câblage = 15-10).
 */
import type { FicheFilterAxis, FicheFilterEvent } from '@/types/fiche'
import { toggleMultiValue, reduceByMode } from '@/store/reducers/filterReducer'
import { getAxisMode, type FicheFilterKey } from '@/lib/filterConfig'
import { MAILLON_STORE_AXIS } from './ficheDrillLevel'
import type { FicheFilterState } from './types'
import { groupeSousEspecesActif } from './perimetreEspece'

/**
 * Axe d'ÉMISSION (vocabulaire d'état/événement `temporal`/`geographic`) → clé du
 * registre FICHE (vocabulaire de la BARRE `lieu`/`mois`/`annee`) pour résoudre le
 * `mode` déclaré (story 17-1). Inverse du mappage barre→état `AXIS_TO_FILTER_KEY`
 * (`selectors.ts`), restreint aux DEUX axes toggle discrets `mode`-dispatchables
 * (`annee`/`anneeSelect` ont une sémantique propre, P14 — hors `reduceByMode`).
 */
const TOGGLE_AXIS_TO_CONFIG_KEY: Record<FicheFilterAxis, FicheFilterKey> = {
  temporal: 'mois',
  geographic: 'lieu',
}

/** État de filtre fiche initial : aucun axe contraint (état non filtré → garde A.8). */
export const EMPTY_FICHE_FILTERS: FicheFilterState = Object.freeze({
  temporal: null,
  geographic: null,
  annee: null,
  selectedAnnees: [],
  // Axes grain-ligne (story 17-5) — vides par défaut (n'altèrent PAS la garde A.8 à
  // l'état non filtré : ils ne contraignent que la matière grain-ligne, jamais l'UNION).
  taxo: null,
  listeRouge: null,
  statutReglementaire: null,
  // Axe `groupe` (story 18-9, `group2_inpn`) — vide par défaut (même invariant A.8 : ne
  // contraint que la matière grain-ligne via l'accesseur injecté, jamais l'UNION Phase 1).
  groupe: null,
  // Exclusion « année en cours » (story 18-29) — défaut SÛR `true` (= aligné
  // `DEFAULT_ADMIN_CONFIG.features.show_incomplete_year=false`). Non un axe utilisateur :
  // n'entre PAS dans `isFicheFilterEmpty`/`isFicheFilterUserEmpty`. Posé à l'init depuis le
  // flag admin (`resolveInitialFicheFilters`) et préservé par `reset()`.
  excludeIncompleteYear: true,
  // Périmètre de la fiche espèce (story `backlog-fiche-espece-perimetre-sous-especes`) : l'espèce
  // seule par défaut. Sans interaction, la fiche reste celle d'avant la story.
  perimetreEspece: 'seule',
})

/**
 * Toggle PUR du SET d'années (prep-postepic16-10) — réutilise la primitive partagée
 * `toggleMultiValue` (zéro réimplémentation, parité `temporal`/`geographic`) puis
 * NORMALISE le résultat en `number[]` (la primitive retombe à scalaire/null pour 1/0
 * élément ; le champ `selectedAnnees` est toujours un tableau). Set vide passé en `null`
 * pour réveiller la branche « aucune valeur courante » de `toggleMultiValue`.
 */
function toggleAnneeSet(current: number[] | undefined, value: number): number[] {
  const base = current && current.length > 0 ? current : null
  const toggled = toggleMultiValue<number>(base, value)
  if (toggled === null) return []
  return Array.isArray(toggled) ? toggled : [toggled]
}

/**
 * Réducteur PUR `applyFicheFilterEvent` — instancie la primitive partagée
 * `toggleMultiValue` sur l'axe émis (toggle intelligent IDENTIQUE au territoire) :
 *  - `'temporal'`   → champ `temporal` (mois `mois_obs` ; la phéno est la seule visu
 *                     temporelle émettrice, AD3) — toggle discret.
 *  - `'geographic'` → champ `geographic` (`code_zone` ; top territoires + carte) — toggle discret.
 *  - `'annee'`      → champ `annee` (plage `{ min, max }`, prep-postEpic15-6 / DR6) —
 *                     PAS un toggle : on POSE la plage. Clamp `min ≤ max` PUR (DR9 : bornes
 *                     inversées → swap, jamais d'état zéro-résultat inexpliqué) ; deux bornes
 *                     ouvertes (`{ null, null }`) → `annee: null` (l'axe redevient non contraint).
 *
 * Ne mute pas `state` (retourne un nouvel objet).
 */
export function reduceFicheFilterEvent(
  state: FicheFilterState,
  event: FicheFilterEvent,
): FicheFilterState {
  if (event.axis === 'temporal') {
    const numVal = typeof event.value === 'number' ? event.value : null
    // Dispatch déclaratif `mode` (story 17-1) : `mode:'multi'` ⇒ `reduceByMode` retombe
    // EXACTEMENT sur `toggleMultiValue` (byte-identique 15-6). Le jour où un axe déclare
    // `'single'` (17-5), il hérite du set exclusif sans toucher au moteur.
    const mode = getAxisMode(TOGGLE_AXIS_TO_CONFIG_KEY.temporal)
    return { ...state, temporal: reduceByMode(mode, state.temporal, numVal) }
  }
  if (event.axis === 'geographic') {
    const strVal = typeof event.value === 'string' ? event.value : null
    const mode = getAxisMode(TOGGLE_AXIS_TO_CONFIG_KEY.geographic)
    const typeEvenement = 'typeLieu' in event ? event.typeLieu : undefined
    // Sans type ni dans l'événement ni dans l'état : le toggle d'avant la story, à l'octet.
    if (typeEvenement === undefined && state.typeLieu == null) {
      return { ...state, geographic: reduceByMode(mode, state.geographic, strVal) }
    }
    // Story `backlog-filtres-especes-8` (AC1/AC5) : UN SEUL type par sélection. Un code d'un autre
    // type remplace la sélection au lieu de s'y ajouter ; même type ⇒ toggle inchangé. Le type est
    // vidé avec le dernier lieu.
    // Un état hérité SANS type (lien ancien) a un type inconnu : un code typé le remplace aussi.
    const autreType = typeEvenement !== undefined && state.geographic != null
      && (state.typeLieu == null || typeEvenement !== state.typeLieu)
    const geographic = reduceByMode(mode, autreType ? null : state.geographic, strVal)
    const typeLieu = geographic == null ? null : (typeEvenement ?? state.typeLieu ?? null)
    return { ...state, geographic, typeLieu }
  }
  if (event.axis === 'anneeSelect') {
    // SET multi cliqué (prep-postepic16-10) — toggle cumulatif (empile / retire au re-clic),
    // strict miroir `selectedAnnee` territoire. La BORNE `annee` n'est PAS touchée.
    return { ...state, selectedAnnees: toggleAnneeSet(state.selectedAnnees, event.value) }
  }
  if (event.axis === 'annee') {
    const { min, max } = event.value
    // Deux bornes ouvertes ⇒ pas de filtre (isEmpty redevient true, « Tout effacer » disparaît).
    if (min === null && max === null) return { ...state, annee: null }
    // Clamp min ≤ max dans le réducteur PUR (DR9) : bornes inversées → swap (préserve les
    // deux valeurs saisies). Règle : jamais d'état zéro-résultat inexpliqué.
    if (min !== null && max !== null && min > max) {
      return { ...state, annee: { min: max, max: min } }
    }
    return { ...state, annee: { min, max } }
  }
  if (event.axis === 'taxo') {
    // PREMIER câblage PRODUCTION de `reduceSingle` (story 17-5, A5). `mode:'single'`
    // est DÉCLARÉ dans `FICHE_FILTER_REGISTRY` → `reduceByMode` route vers le set
    // exclusif (remplacement de branche, jamais cumul). Le `domain` (sous-groupes
    // disponibles, porté par l'événement) active l'invariant anti-zéro DANS le
    // réducteur : `value ∉ domain` (deep-link `?taxo=Inexistant`) retombe au défaut
    // `null` plutôt que de produire un singleton hors-domaine qui filtrerait tout
    // (AC-9.7.3). L'UI ne doit JAMAIS dédoubler cette garde (source unique de vérité).
    // Story 18-9 (Option B) : l'axe `taxo` porte désormais une COLONNE ciblée (`taxoCol`).
    // ABSENT ⇒ chemin dropdown 17-5 (sous-niveau immédiat). Un clic de drill-down chart pose
    // `event.col` (`ordre`/`famille`) → l'accesseur routera sur cette colonne. Un drill vers
    // une AUTRE colonne REMPLACE le set (même si la chaîne coïncide) : on ne considère le
    // re-clic « toggle-off » que lorsque la colonne effective est INCHANGÉE — sinon le
    // `reduceSingle` recevrait un `current=null` (pas de toggle-off cross-colonne possible).
    // Story 18-63 (ADR-18D-03) : `event.col`, quand il est posé, est un maillon de chaîne porté
    // par l'axe store `taxo` selon `MAILLON_STORE_AXIS` (tout sauf `group2`, qui emprunte la
    // branche `groupe`) ; `nom_valide` (feuille espèce, hors chaîne groupe — story 18-60) reste
    // lui aussi sur cet axe. Le toggle ci-dessous (anti-zéro `domain`, `reduceSingle`, toggle-off
    // same-col) est INCHANGÉ — la table ne factorise QUE le routage d'axe, pas la mécanique.
    const strVal = typeof event.value === 'string' ? event.value : null
    const nextCol = event.col ?? null
    const sameCol = (state.taxoCol ?? null) === nextCol
    const current = sameCol ? (state.taxo ?? null) : null
    const mode = getAxisMode('taxo')
    const next = reduceByMode<string>(mode, current, strVal, event.domain) as string[] | null
    // Le set redevenu vide (re-clic / hors-domaine / null) ⇒ la colonne aussi (axe non contraint).
    return { ...state, taxo: next, taxoCol: next ? nextCol : null }
  }
  if (event.axis === 'listeRouge') {
    // Axe `multi` (catégories LR non-exclusives) — `reduceByMode('multi', …)` = toggle
    // cumulatif `toggleMultiValue`, strict miroir `selectedRedListCategory` territoire.
    const strVal = typeof event.value === 'string' ? event.value : null
    const mode = getAxisMode('liste_rouge')
    return { ...state, listeRouge: reduceByMode<string>(mode, state.listeRouge ?? null, strVal) }
  }
  if (event.axis === 'statutReglementaire') {
    // Axe `multi` (tags réglementaires non-exclusifs) — miroir `selectedStatutReglementaire`.
    const strVal = typeof event.value === 'string' ? event.value : null
    const mode = getAxisMode('statuts_regl')
    return { ...state, statutReglementaire: reduceByMode<string>(mode, state.statutReglementaire ?? null, strVal) }
  }
  if (event.axis === 'groupe') {
    // Axe `multi` `group2_inpn` (story 18-9) — `reduceByMode('multi', …)` = toggle cumulatif
    // `toggleMultiValue`, strict miroir `selectedGroup2` territoire (zéro toggle réimplémenté).
    //
    // Story 18-63 (ADR-18D-03) : la résolution de l'axe store PORTEUR passe désormais par la
    // table déclarative `MAILLON_STORE_AXIS` (remplace le raisonnement implicite). `group2` est
    // le SEUL maillon de la chaîne taxo porté par l'axe `groupe` (`MAILLON_STORE_AXIS.group2 ===
    // 'groupe'`) — tous les autres (`phylum`/`classe`/`ordre`/`famille`) vivent sur `taxo`+
    // `taxoCol` (branche ci-dessus). Clé calculée = `'groupe'` ⇒ comportement BYTE-IDENTIQUE.
    const targetAxis = MAILLON_STORE_AXIS.group2
    const strVal = typeof event.value === 'string' ? event.value : null
    const mode = getAxisMode('groupe')
    return { ...state, [targetAxis]: reduceByMode<string>(mode, state.groupe ?? null, strVal) }
  }
  if (event.axis === 'perimetreEspece') {
    // Story `backlog-fiche-espece-perimetre-sous-especes` (D1) : on POSE le périmètre, jamais un
    // toggle : le contrôle segmenté émet la valeur choisie, la pastille et « Tout effacer »
    // émettent `'seule'`. Valeur hors vocabulaire (lien forgé) ⇒ état inchangé.
    if (event.value !== 'seule' && event.value !== 'avec_sous_especes') return state
    return { ...state, perimetreEspece: event.value }
  }
  return state
}

/** Reset PUR (D5 + DR8) → état initial, AXE ANNÉE (borne + set) + axes grain-ligne 17-5 INCLUS (nouvel objet, jamais la constante figée).
 *
 * ⚠️ Story 18-29 : `excludeIncompleteYear` revient au défaut sûr `true`. Le store `reset()` doit
 * RÉINJECTER le flag admin courant par-dessus (la contrainte de cadrage admin ne se perd pas à un
 * « Tout effacer » utilisateur) — cf. `createFicheStore` § `reset`. */
export function resetFicheFilters(): FicheFilterState {
  return {
    temporal: null,
    geographic: null,
    annee: null,
    selectedAnnees: [],
    taxo: null,
    listeRouge: null,
    statutReglementaire: null,
    groupe: null,
    excludeIncompleteYear: true,
    perimetreEspece: 'seule',
  }
}

/** `true` si une valeur d'axe multi/single est non contrainte (null/[] = vide). */
function axisEmpty(v: string | string[] | number | number[] | null | undefined): boolean {
  return v == null || (Array.isArray(v) && v.length === 0)
}

/** `true` si aucun axe n'est contraint (état non filtré — condition de la garde A.8). */
export function isFicheFilterEmpty(state: FicheFilterState): boolean {
  // `annee` est vide si absent/null OU si ses deux bornes sont ouvertes (robuste même si
  // un appelant pose `{ null, null }` sans passer par le réducteur qui le normaliserait).
  const anneeEmpty =
    state.annee == null || (state.annee.min === null && state.annee.max === null)
  const setEmpty = state.selectedAnnees == null || state.selectedAnnees.length === 0
  return (
    state.temporal === null &&
    state.geographic === null &&
    anneeEmpty &&
    setEmpty &&
    axisEmpty(state.taxo) &&
    axisEmpty(state.listeRouge) &&
    axisEmpty(state.statutReglementaire) &&
    axisEmpty(state.groupe) &&
    // Story `backlog-fiche-espece-perimetre-sous-especes` (D2) : le choix « avec ses sous-espèces »
    // est un filtre utilisateur : « Tout effacer » doit apparaître pour le retirer.
    !groupeSousEspecesActif(state)
  )
}

/**
 * `true` si l'état est « vierge DU POINT DE VUE UTILISATEUR » (story 12-3, AC5/AC3) :
 * soit strictement non filtré (`isFicheFilterEmpty`), soit contraint UNIQUEMENT par
 * l'année de début par défaut admin (`{ min: defaut, max: null }`, sans autre axe).
 *
 * Le défaut admin est un « défaut UX élargissable » (D2), PAS un filtre que l'utilisateur
 * a posé : il ne doit donc JAMAIS faire basculer la garde `donneesLimitees` en mode
 * dynamique (sinon une fiche tomberait en `<DonneesLimitees>`/état vide à la seule
 * présence du défaut — AC5 l'interdit). La matière reste filtrée par le défaut côté
 * charts (`filterRows`) ; seule cette garde « neutralise » le défaut.
 *
 * `defautAnneeDebut === null` (config absente / fiche sans défaut) ⇒ se dégrade
 * EXACTEMENT à `isFicheFilterEmpty` (INV-E, non-régression 15-9).
 */
export function isFicheFilterUserEmpty(
  state: FicheFilterState,
  defautAnneeDebut: number | null,
): boolean {
  if (state.temporal !== null || state.geographic !== null) return false
  // Un SET d'années cliqué est une sélection UTILISATEUR explicite (prep-postepic16-10, AC10) ⇒
  // état NON vide (la garde donneesLimitees ne neutralise QUE le défaut admin de borne).
  if (state.selectedAnnees != null && state.selectedAnnees.length > 0) return false
  // Axes grain-ligne 17-5 + axe groupe 18-9 contraints = sélection utilisateur explicite ⇒ état NON vide.
  if (
    !axisEmpty(state.taxo) ||
    !axisEmpty(state.listeRouge) ||
    !axisEmpty(state.statutReglementaire) ||
    !axisEmpty(state.groupe)
  ) {
    return false
  }
  // Story `backlog-fiche-espece-perimetre-sous-especes` (D2) : le choix du périmètre est un geste de
  // l'utilisateur. ⚠️ Le bandeau « Vue filtrée » ne lit PAS ce prédicat : il lit `vueSousEnsemble`.
  if (groupeSousEspecesActif(state)) return false
  const annee = state.annee
  if (annee == null || (annee.min === null && annee.max === null)) return true
  // Seule l'année par défaut admin exacte (« depuis YYYY », sans borne max) est neutre.
  return (
    defautAnneeDebut !== null && annee.min === defautAnneeDebut && annee.max === null
  )
}

/**
 * La page montre-t-elle un SOUS-ensemble des observations du périmètre choisi ? (story
 * `backlog-fiche-espece-perimetre-sous-especes`, D2). `true` ssi un AUTRE axe que le périmètre de
 * la fiche espèce est posé par l'utilisateur (le défaut année admin ne compte pas).
 *
 * ⛔ Le choix « avec ses sous-espèces » SEUL rend `false` : on explore alors un ensemble plus GRAND,
 * et le bandeau « Vue filtrée : vous explorez un sous-ensemble ; ce ne sont plus les totaux » serait
 * faux. Lu par ce bandeau, par l'état vide « filtre trop étroit » et par la garde `donneesLimitees`
 * (qui, sans autre axe, se lit sur le KPI du périmètre actif). Sans le choix, identique à
 * `!isFicheFilterUserEmpty`.
 */
export function vueSousEnsemble(state: FicheFilterState, defautAnneeDebut: number | null): boolean {
  return !isFicheFilterUserEmpty({ ...state, perimetreEspece: 'seule' }, defautAnneeDebut)
}

/**
 * Résout l'état de filtre INITIAL du store factory fiche (story 12-3, AC2/AC3) en
 * distinguant explicitement DEUX chemins d'init — API, pas heuristique :
 *
 *  - **init VIERGE** (`options.filters` ABSENT) : part de l'état non contraint et,
 *    si une année de début par défaut admin est fournie, POSE `{ min: defaut, max: null }`
 *    (« Depuis l'année : YYYY ») — c'est le seul endroit où le défaut s'injecte (AC2).
 *  - **init AVEC ÉTAT EXPLICITE** (`options.filters` FOURNI, même `annee: null`) : l'état
 *    fourni est utilisé VERBATIM ; le défaut admin ne s'applique JAMAIS (AC3).
 *
 * Cette distinction `filters === undefined ? vierge : explicite` est le **point
 * d'accroche de l'Epic 14** : une restauration d'URL passera un état explicite complet
 * (l'expéditeur a pu retirer la pastille) → le défaut ne l'écrasera pas.
 */
export function resolveInitialFicheFilters(options: {
  filters?: FicheFilterState
  defautAnneeDebut?: number | null
  /**
   * Flag admin `features.show_incomplete_year` (story 18-29) — descendu le long du seam
   * `defautAnneeDebut`. Dérivé en `excludeIncompleteYear = !(showIncompleteYear === true)`
   * (polarité IDENTIQUE au territoire, [adminSlice.ts:62]) et appliqué aux DEUX chemins (vierge
   * ET explicite/URL-restore) : c'est une contrainte de cadrage admin qui doit TOUJOURS refléter
   * l'admin courant, pas un filtre restaurable. Absent/`undefined` ⇒ `true` (défaut sûr, AC2).
   */
  showIncompleteYear?: boolean
}): FicheFilterState {
  // Story 18-29 — le flag admin prime sur l'état fourni : l'exclusion « année en cours » reflète
  // TOUJOURS l'admin courant (jamais une valeur restaurée d'URL périmée).
  const excludeIncompleteYear = !(options.showIncompleteYear === true)
  // Chemin EXPLICITE : un état fourni prime (le défaut année admin est ignoré, AC3) — mais on
  // surcharge `excludeIncompleteYear` du flag admin courant.
  if (options.filters !== undefined) {
    return { ...options.filters, excludeIncompleteYear }
  }
  // Chemin VIERGE : état non contraint + défaut année admin si posé (AC2).
  const base = resetFicheFilters()
  const withDefaut =
    typeof options.defautAnneeDebut === 'number'
      ? { ...base, annee: { min: options.defautAnneeDebut, max: null } }
      : base
  return { ...withDefaut, excludeIncompleteYear }
}
