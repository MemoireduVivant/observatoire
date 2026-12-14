// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Store FACTORY de la fiche explorable (Epic 15, story 15-8 — Option C / AD1 / CS4).
 *
 * `createFicheStore()` = **factory** Zustand vanilla (`createStore`), PAS un singleton
 * module-level : une instance par fiche montée, fournie par `FicheStoreProvider`
 * (context-scoped). Deux instances ⇒ états STRICTEMENT indépendants (AC1).
 *
 * INTERDICTION DURE (AD1 / CS4) : ce module n'importe JAMAIS le singleton territoire
 * `useAppStore` (cross-contamination `selectedMois` territoire↔espèce + couplage
 * admin↔store). Garde grep dans `__tests__/ficheStore.test.ts`.
 *
 * CÂBLAGE ONLY (D3) : chaque action DÉLÈGUE à une fonction PURE de 15-6
 * (`filterEngine.ts` pour les filtres, `reducers/filterReducer.ts` pour le
 * face-à-face half/full) et `set()` le nouvel état. ZÉRO logique métier réimplémentée
 * ici — toute sémantique de filtre vit (et se teste) en 15-6.
 *
 * `applyFilterEvent` est l'action publique pour les clics (toggle intelligent hérité du
 * moteur) ; `setFilter` n'est JAMAIS exposé (cohérence A.4 / docs/store-reference.md).
 */
import { createStore } from 'zustand/vanilla'
import {
  reduceFicheFilterEvent,
  resetFicheFilters,
  resolveInitialFicheFilters,
} from '@/lib/fiches/filterEngine'
import { popTaxoChain } from '@/lib/fiches/ficheDrillLevel'
import type { TaxonRang } from '@/components/fiche-taxon/FicheTaxon'
import { INTERACTIVITE_OPTIN_DEFAULT } from '@/lib/fiches/ficheInteractivite'
// Client d'émission analytics — module NEUTRE (aucun import du singleton territoire) :
// l'interdiction dure AD1/CS4 reste tenue, et la garde grep de `ficheStore.test.ts` verte.
import { track } from '@/lib/analytics/track'
import type { FicheAnneeRange, FicheFilterState } from '@/lib/fiches/types'
import type { TerritoireBreakdownRow } from '@/lib/fiches/territoiresQuery'
// TYPE-ONLY (effacé au runtime) : `adminConfig.ts` importe `pool` — ce store est client.
import type { AdminConfig } from '@/lib/adminConfig'
import type {
  ObservationFiltrableRow,
  StatutEspece,
} from '@/lib/fiches/observationsFiltrablesQuery'
import type { FicheFilterEvent } from '@/types/fiche'

/**
 * Deux états de filtre fiche sont-ils équivalents ? (story analytics-4, AC2)
 *
 * Sert UNIQUEMENT à décider s'il y a lieu d'émettre un event de mesure — jamais à décider d'un
 * rendu ni d'un `set`. Comparaison **superficielle**, sur l'union des clés (un axe optionnel qui
 * apparaît ou disparaît est un changement), avec un cas spécial pour les tableaux (les axes
 * `multi` portent `number[]`/`string[]`) et pour la plage `annee` (`{ min, max }`).
 *
 * ⚠️ Volontairement TOLÉRANTE dans un seul sens : si elle se trompe, c'est en émettant un event
 * de trop (comportement d'avant), jamais en avalant un vrai changement — un filtre appliqué qui
 * ne serait pas compté serait un trou de mesure, plus coûteux qu'un doublon.
 */
function filtresInchanges(a: FicheFilterState, b: FicheFilterState): boolean {
  if (a === b) return true
  const cles = new Set([...Object.keys(a), ...Object.keys(b)]) as Set<keyof FicheFilterState>
  for (const cle of cles) {
    const va = a[cle] as unknown
    const vb = b[cle] as unknown
    if (va === vb) continue
    if (Array.isArray(va) && Array.isArray(vb)) {
      if (va.length === vb.length && va.every((v, i) => v === vb[i])) continue
      return false
    }
    // Plage `annee` : `{ min, max }` reconstruit à chaque commit — comparer les bornes.
    if (
      va && vb && typeof va === 'object' && typeof vb === 'object' &&
      'min' in va && 'min' in vb && 'max' in va && 'max' in vb
    ) {
      if ((va as FicheAnneeRange).min === (vb as FicheAnneeRange).min &&
          (va as FicheAnneeRange).max === (vb as FicheAnneeRange).max) continue
      return false
    }
    return false
  }
  return true
}

/** Forme d'état + actions du store fiche. Le React Context ne porte QUE l'instance
 * Zustand (docs/store-reference.md : Context ≠ store) — l'état vit ici. */
export interface FicheStoreState {
  /** Matière agrégée (story 15-5) sur laquelle le moteur filtre. */
  rows: TerritoireBreakdownRow[]
  /**
   * Matière GRAIN-LIGNE (story 17-2, contrat `ObservationFiltrableRow`) — ADDITIVE,
   * DISTINCTE de `rows` (UNION Phase 1) : elle CONSERVE `cd_ref` + colonnes taxo
   * dénormalisées et alimente les axes taxo/LR/réglementaire (17-5). Vide tant que
   * non chargée (fiche espèce dégénérée mono-cd_ref → jamais fetchée ; taxon supra
   * `donneesVolumineuses` → skip fetch). Le lookup `statutsParEspece` (keyed `cd_ref`)
   * porte LR/protégé/ZNIEFF (forme normalisée 17-2, jointure client miroir `dataJoiner`).
   */
  obsFiltrables: ObservationFiltrableRow[]
  /**
   * Matière DISTINCTE de la fiche taxon (story `backlog-comptage-obs-distinctes-3-fiches-filtrees`,
   * D3) : même grain que `obsFiltrables` SANS la dimension zone (`cd_ref × an × mois`), une ligne par
   * observation. Source de tout compte d'observations sans lieu (D2, `ficheBaseUniverse`).
   * ⚠️ `null` ≠ `[]` : `null` = indisponible (VM absente, flux en échec, pas encore chargée) ⇒ repli
   * sur les lignes de commune ; `[]` = aucune observation. Posée par la MÊME action que
   * `obsFiltrables`, au même instant : deux écritures séparées peindraient un rendu intermédiaire
   * gonflé, puis le chiffre juste (le « saut » de l'AC7).
   */
  obsDistinctes: ObservationFiltrableRow[] | null
  /** Lookup statut keyed `cd_ref` (contrat 17-2) — accesseurs LR/réglementaire grain-ligne. */
  statutsParEspece: Record<string, StatutEspece>
  /** État de filtre PUR keyé sur l'axe (15-6). */
  filters: FicheFilterState
  /** Visibilité O(1) des visus (clé registre fiche). */
  visibleStats: Record<string, boolean>
  /** Ordre d'affichage = ordre de clic utilisateur (face-à-face half/full hérité). */
  statsOrder: string[]
  /**
   * `true` si l'ordre/visibilité des stats a été MODIFIÉ par l'utilisateur (chipset) OU
   * RESTAURÉ depuis l'URL (`?stats=`, story 17-7). Le seed registre/admin ne le pose PAS :
   * sur une fiche fraîche `statsDirty` reste `false`, et le lien de partage n'encode donc
   * PAS l'ordre seed (parité URL nue, AC-7.1). Le compose taxon (interne) ne le touche pas.
   */
  statsDirty: boolean
  /**
   * Année de début par défaut admin (`features.default_year_start`, story 12-3),
   * RETENUE en l'état (jamais re-posée par `reset` — divergence assumée vs territoire,
   * AC4 : le défaut ne revient qu'à la prochaine init vierge). Lue par la garde
   * `donneesLimitees` (`isFicheFilterUserEmpty`) pour neutraliser le défaut (AC5).
   * `null` = config absente / fiche sans défaut (INV-E).
   */
  adminDefaultAnneeDebut: number | null
  /**
   * Composition du menu de partage (story 14-5), état BRUT DB — seedé par props RSC, JAMAIS lu
   * via `adminSlice` (isolation store fiche, AD1/CS4).
   *
   * ⚠️ Ne jamais la lire en direct pour décider d'un rendu : la passer à
   * `getShareConfig('fiche', …)`, seul module qui sache trancher. `null` ⇒ défauts fiche (INV-E).
   *
   * ⚠️ `share_menu` n'est PAS transporté ici, et ce n'est pas un oubli : le shim de compat est
   * territoire-only (le traduire pour une fiche lui donnerait des options territoire). La fiche
   * n'a donc que 2 branches de cascade — la cible, ou les défauts.
   */
  adminShareConfig: AdminConfig['share_config'] | null
  /**
   * Flags beta déjà RÉSOLUS serveur (story 14-4) — seedés par props RSC, comme ci-dessus.
   * `null` = non hydraté ⇒ `DEFAULT_BETA_FEATURES` (tout OFF, fail-safe).
   */
  adminBetaFeatures: AdminConfig['beta_features'] | null
  /**
   * OPT-IN conscient à l'interactivité en mode dégradé volume (story opt-in #3). `false` =
   * lecture seule stricte (18-42, défaut `INTERACTIVITE_OPTIN_DEFAULT`) : override serveur
   * désarmé, bandeau honnête + pilule « Lecture seule ». `true` (bouton « Activer les filtres »)
   * ré-arme l'override serveur (17-7) → les surfaces lourdes se re-dérivent côté serveur (Chemin 2).
   * État par utilisateur/session, JAMAIS posé par le seed/restore URL — l'opt-in est toujours un
   * choix explicite (anti chip-actif-mais-inerte au montage). Préservé par `reset()` (« Tout
   * effacer » vide les filtres, pas le mode d'interactivité choisi). Sans effet hors mode dégradé.
   */
  interactiviteOptIn: boolean
  // — Actions (câblage : délèguent au moteur pur) —
  /** Bascule l'opt-in interactivité (story opt-in #3) — `true` = ré-arme l'override serveur. */
  setInteractiviteOptIn: (value: boolean) => void
  /** Action publique pour les clics graphiques : toggle intelligent délégué au moteur. */
  applyFilterEvent: (event: FicheFilterEvent) => void
  /**
   * Remonte d'UN cran la chaîne de drill taxonomique (story 18-64 — moteur de
   * `useFicheDrillBack.popOneLevel`). CÂBLAGE ONLY (D3) : délègue à la fonction PURE
   * `popTaxoChain` de 18-63 (ADR-18D-03), qui retire le maillon courant le plus profond
   * en re-pointant le bon axe store (`taxo`/`taxoCol` ou `groupe`). BORNÉ par le rang de la
   * fiche : `popTaxoChain` ne remonte JAMAIS au-dessus de `rangFiche` (la chaîne est tronquée
   * sous ce rang) et est un NO-OP sûr au plancher (`currentCol === null`) — AC2/AC3.
   * `rangFiche` est la borne SSR-hint (jamais dérivée des filtres), passée par le hook.
   */
  popDrillChain: (rangFiche: TaxonRang) => void
  /** Toggle de visibilité d'une visu : ordre admin (`reorderStats`) ou ajout en fin, jamais de repli. */
  toggleStat: (key: string) => void
  /** « Tout effacer » du chipset utilisateur (miroir `clearAllStats` territoire) :
   * vide la famille analytique (jamais les éditoriaux, séparation structurelle). */
  clearStats: () => void
  /** Story backlog-sommaire-11a (AC7) : éteint ces clés en UN `set()` (« tout effacer » d'une
   * section, story 13a) ; `statsDirty: true`. Muette, comme `clearStats`. */
  masquerStats: (cles: readonly string[]) => void
  /**
   * Compose `statsOrder` en UNE fois (story 16-7, anti-saut C.4) — appelée par
   * l'Explorable taxon quand le cube statuts/structure lazy (16-2/16-3) est arrivé :
   * remplace l'ordre seedé (clés immédiates) par l'ensemble RÉSOLU + gardé (gates A.10
   * appliqués en amont par `ficheComposeStatsOrder`). Idempotente sur entrée identique
   * (pas de recomposition à chaud → pas de bascule de parité half/full). `visibleStats`
   * est aligné sur l'ordre composé. */
  composeStats: (statsOrder: string[]) => void
  /** Reset des filtres à l'état non contraint (délégué à `resetFicheFilters`). */
  reset: () => void
  /** Réinitialise le SEUL axe géographique (« réinitialiser le lieu » — 15-10a AC4),
   * en conservant l'axe temporel s'il est posé. */
  resetGeographic: () => void
  /** Vide le SEUL set d'années cliqué (`selectedAnnees: []`, prep-postepic16-10) —
   * retrait du chip `anneeSelect`, sans toucher la borne `annee` ni les autres axes. */
  clearSelectedAnnees: () => void
  /** Injection de la matière (hook data 15-9). */
  setRows: (rows: TerritoireBreakdownRow[]) => void
  /**
   * Injection de la matière grain-ligne (story 17-5, hook `useFicheObsFiltrables`).
   * ADDITIVE — n'altère JAMAIS `rows`/`filters`/`statsOrder` (Phase 1 byte-identique).
   */
  setObsFiltrables: (
    rows: ObservationFiltrableRow[],
    statutsParEspece: Record<string, StatutEspece>,
    obsDistinctes: ObservationFiltrableRow[] | null,
  ) => void
}

/** Options de création — état initial optionnel + résolveur de largeur. */
export interface CreateFicheStoreOptions {
  rows?: TerritoireBreakdownRow[]
  filters?: FicheFilterState
  visibleStats?: Record<string, boolean>
  statsOrder?: string[]
  /** `true` ⇒ l'ordre des stats injecté vient d'une restauration URL `?stats=` (story 17-7) :
   *  le store naît `statsDirty` (le partage ré-encodera l'ordre). Absent ⇒ seed (non dirty). */
  statsDirty?: boolean
  /**
   * Re-dérive `statsOrder` en ORDRE ADMIN à l'activation d'une stat (story 18-14) — injecté par
   * `FicheStoreProvider` = closure `(keys) => ficheOrderVisibleStats(context, visuConfig, ordre,
   * keys, rang)`. Capturé en closure (jamais stocké dans l'état). Absent ⇒ ajout en fin (store nu
   * des tests). ⛔ Jamais de repli face-à-face : le store ne replie pas, l'affichage replie (story
   * `backlog-sommaire-11b`, R6-5).
   */
  reorderStats?: (visibleKeys: string[]) => string[]
  /**
   * Année de début par défaut admin (story 12-3). Appliquée UNIQUEMENT à l'init
   * VIERGE (`filters` absent) via `resolveInitialFicheFilters` → pose
   * `annee: { min: defaut, max: null }`. Ignorée si `filters` est fourni (état
   * explicite, AC3). Conservée dans l'état (`adminDefaultAnneeDebut`) pour la garde
   * `donneesLimitees` (AC5). Absente/`null` = aucun défaut (INV-E).
   */
  defautAnneeDebut?: number | null
  /**
   * Flag admin `features.show_incomplete_year` (story 18-29) — descendu le long du seam
   * `defautAnneeDebut`. `resolveInitialFicheFilters` le dérive en `filters.excludeIncompleteYear =
   * !(showIncompleteYear === true)` (défaut sûr `true`, AC2). Capturé à l'init ; le `reset()`
   * RÉINJECTE le flag courant par-dessus l'état remis à zéro (contrainte de cadrage admin
   * non effaçable par « Tout effacer »). JAMAIS lu via `adminSlice` (isolation store, AD1/CS4).
   */
  showIncompleteYear?: boolean
  /**
   * Composition du partage + flags beta (story 14-5) — descendus le long du seam
   * `defautAnneeDebut`/`visuConfig` (RSC → props → store), jamais lus d'`adminSlice` (AD1/CS4).
   * C'est la plomberie que 14-4 (D12) avait différée en la nommant : elle prend son sens
   * maintenant que la policy fiche cesse d'être un littéral.
   * Absents ⇒ défauts fiche + beta OFF.
   */
  shareConfig?: AdminConfig['share_config']
  betaFeatures?: AdminConfig['beta_features']
  /**
   * État initial de l'opt-in interactivité (story opt-in #3). Échappatoire de TEST uniquement —
   * les vrais sites de montage ne le posent JAMAIS (l'opt-in naît `INTERACTIVITE_OPTIN_DEFAULT`
   * = `false` et ne bascule que par le bouton runtime). Absent ⇒ défaut désarmé.
   */
  interactiviteOptIn?: boolean
}

/** Type de l'instance retournée par la factory (API store vanilla Zustand). */
export type FicheStore = ReturnType<typeof createFicheStore>

/**
 * Crée une instance de store fiche ISOLÉE. Appelée 1× par `FicheStoreProvider` au
 * mount (jamais module-level). Le résolveur `reorderStats` est capturé en closure
 * (jamais stocké dans l'état → pas de fonction sérialisée dans le store).
 */
export function createFicheStore(options: CreateFicheStoreOptions = {}) {
  // Story 18-14 : résolveur d'ordre admin (injecté par le Provider). Absent ⇒ ordre de clic.
  const reorderStats = options.reorderStats

  return createStore<FicheStoreState>((set, get) => ({
    rows: options.rows ?? [],
    obsFiltrables: [],
    obsDistinctes: null,
    statutsParEspece: {},
    // API d'init EXPLICITE (story 12-3) : `filters` fourni = état explicite (défaut
    // ignoré, AC3) ; absent = init vierge (le défaut admin s'injecte, AC2).
    filters: resolveInitialFicheFilters(options),
    visibleStats: options.visibleStats ?? {},
    statsOrder: options.statsOrder ?? [],
    statsDirty: options.statsDirty ?? false,
    adminDefaultAnneeDebut: options.defautAnneeDebut ?? null,
    // Story 14-5 — seedés par props (RSC), jamais lus d'`adminSlice` (isolation AD1/CS4).
    adminShareConfig: options.shareConfig ?? null,
    adminBetaFeatures: options.betaFeatures ?? null,
    // Opt-in interactivité — désarmé par défaut (lecture seule stricte 18-42). JAMAIS seedé/restauré
    // depuis l'URL : l'option n'est exposée que pour les tests (échappatoire), pas via le partage.
    interactiviteOptIn: options.interactiviteOptIn ?? INTERACTIVITE_OPTIN_DEFAULT,

    setInteractiviteOptIn: (value) => set({ interactiviteOptIn: value }),

    applyFilterEvent: (event) => {
      const avant = get().filters
      set((state) => ({ filters: reduceFicheFilterEvent(state.filters, event) }))
      // Mesure d'audience (story analytics-4, AC1/AC2) — @invariant-unchanged:INV-006
      // ⚠️ Le store fiche est le SECOND choke-point de filtre du produit (fork Epic 15) :
      // ne l'instrumenter pas rendrait la mesure aveugle à toute la fiche explorable
      // (Epics 15→18), et « ce graphe n'est jamais ouvert » serait faux par construction.
      //
      // ⚠️⚠️ **L'ÉMISSION EST CONDITIONNÉE À UN VRAI CHANGEMENT D'ÉTAT.** La story supposait
      // qu'« atteindre cette action a par construction changé l'état » (pas de lock au niveau
      // du store fiche) — c'est FAUX, et une revue adverse l'a montré sur un chemin réel :
      // `YearRangeInputs` commit au `onBlur` **inconditionnel**, donc traverser au clavier
      // (Tab, sans rien taper) appelle `setAnnee(null, null)` sur un axe déjà vide ⇒
      // `reduceFicheFilterEvent` rend `{ ...state, annee: null }`, un objet NEUF au contenu
      // IDENTIQUE. Émettre là compterait `annee` comme « filtre utilisé » à chaque navigation
      // clavier — et `annee` deviendrait le faux champion de la table « Filtres les plus
      // utilisés », celle sur la foi de laquelle une fonctionnalité sera retirée. Même faute de
      // véracité que compter un filtre bloqué par `isViewLocked` côté territoire (AC2).
      // La comparaison est SUPERFICIELLE : elle attrape aussi le fall-through `return state`
      // du réducteur (axe futur sans branche — mode d'échec parfaitement silencieux), et ne
      // laisse passer que le cas dégénéré d'un tableau reconstruit à contenu égal.
      if (filtresInchanges(avant, get().filters)) return
      // `axis` est nommé ainsi pour la whitelist INV-006 ; on émet le NOM DE L'AXE, jamais
      // `event.value` (qui porte un territoire, une année, un nom d'espèce…).
      const axis: string = event.axis
      track('filter_apply', { target: axis })
    },

    // Story 18-64 — câblage pur : retire le maillon courant le plus profond (borné au rang fiche).
    popDrillChain: (rangFiche) =>
      set((state) => ({ filters: popTaxoChain(rangFiche, state.filters) })),

    // ⚠️ Le paramètre est nommé `statKey` (et non `key`, son nom d'origine) POUR L'ANCRE-TEST
    // INV-006 : sa whitelist de `target` admet `statKey`, jamais `key` — dont le fossile de
    // mutation-check `track('filter_apply', { target: key, meta })` doit rester ROUGE. La
    // signature publique (`toggleStat: (key: string) => void`) est inchangée : seul le nom du
    // paramètre local bouge, et c'est lui que lit la garde statique.
    toggleStat: (statKey) => {
      set((state) => {
        if (state.visibleStats[statKey]) {
          // Désactivation — retrait de l'ordre (miroir `toggleStatVisibility` territoire).
          return {
            visibleStats: { ...state.visibleStats, [statKey]: false },
            statsOrder: state.statsOrder.filter((k) => k !== statKey),
            statsDirty: true, // modification utilisateur ⇒ le partage encode l'ordre (17-7).
          }
        }
        // Activation — story 18-14 : re-dérive l'ORDRE ADMIN (`reorderStats`) → la stat (ré)activée
        // s'insère à sa POSITION ADMIN. Sans résolveur injecté (tests store nus) → ajout en fin.
        // ⛔ Aucun repli face-à-face : l'affichage replie (story `backlog-sommaire-11b`, R6-5).
        return {
          visibleStats: { ...state.visibleStats, [statKey]: true },
          statsOrder: reorderStats
            ? reorderStats([...state.statsOrder, statKey])
            : state.statsOrder.includes(statKey)
              ? state.statsOrder
              : [...state.statsOrder, statKey],
          statsDirty: true,
        }
      })
      // Mesure d'audience (story analytics-4, AC1) — @invariant-unchanged:INV-006
      // Activation ET désactivation (miroir territoire) ; `clearStats`/`composeStats` restent
      // muets (« Tout effacer » et la composition interne du lazy-cube ne sont pas des clics).
      track('stat_toggle', { target: statKey })
    },

    clearStats: () => set({ visibleStats: {}, statsOrder: [], statsDirty: true }),

    // Story backlog-sommaire-11a (AC7) : un seul `set()`, muet (comme `clearStats`).
    // @invariant-unchanged:INV-006
    masquerStats: (cles) =>
      set((state) => {
        const masquees = new Set<string>(cles)
        const visibleStats = { ...state.visibleStats }
        for (const cle of masquees) visibleStats[cle] = false
        return { visibleStats, statsOrder: state.statsOrder.filter((k) => !masquees.has(k)), statsDirty: true }
      }),

    composeStats: (statsOrder) =>
      set({
        statsOrder,
        visibleStats: Object.fromEntries(statsOrder.map((k) => [k, true])),
      }),

    // Story 18-29 : « Tout effacer » remet les axes UTILISATEUR à zéro mais PRÉSERVE
    // `excludeIncompleteYear` (contrainte de cadrage admin, pas un filtre utilisateur) — sinon un
    // reset réintroduirait l'année en cours / la pastille à contre-courant du flag admin.
    reset: () =>
      set((state) => ({
        filters: { ...resetFicheFilters(), excludeIncompleteYear: state.filters.excludeIncompleteYear },
      })),

    // Le type du lieu (story `backlog-filtres-especes-8`) part avec le lieu ; aucune clé ajoutée à un
    // état qui n'en portait pas.
    resetGeographic: () =>
      set((state) => ({
        filters: { ...state.filters, geographic: null, ...(state.filters.typeLieu != null ? { typeLieu: null } : {}) },
      })),

    clearSelectedAnnees: () =>
      set((state) => ({ filters: { ...state.filters, selectedAnnees: [] } })),

    setRows: (rows) => set({ rows }),

    setObsFiltrables: (obsFiltrables, statutsParEspece, obsDistinctes) =>
      set({ obsFiltrables, statutsParEspece, obsDistinctes: obsDistinctes ?? null }),
  }))
}
