// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { AdminConfig } from '@/lib/adminConfig'
import type { FilterState } from '@/types'
import type { FilterMode } from '@/store/reducers/filterReducer'
import type { FicheContext } from '@/lib/fiches/types'
import { translateTaxonLabel } from '@/utils/formatters'
import { aliasSupra } from '@/lib/nomsFr/nomAffichableTaxon'
import { isTaxonRangSupra, type TaxonRangSupra } from '@/lib/taxonRang'

export type FilterCategory = 'taxo' | 'statut' | 'temporel' | 'geo'

export interface FilterDef {
  key: string
  label: string
  category: FilterCategory
  vmColumn?: string
  stateKey?: keyof FilterState
  /**
   * Mode de réduction de l'axe (story 17-1, A5). Lu UNIQUEMENT ici (jamais d'un
   * prop runtime ni du type de fiche) et dispatché par `reduceByMode`. Absent ⇒
   * `'multi'` (rétrocompat). Aucun axe ne déclare `'single'` en 17-1 (premier axe
   * single = axe taxo supra de 17-5) ; côté TERRITOIRE le `mode` est formalisé par
   * test de cohérence avec `MULTI_FILTERS`, le runtime `reduceFilterEvent` reste
   * intouché.
   */
  mode?: FilterMode
  /**
   * Contextes FICHE où l'axe a du sens (story 18-2, AC2/AC3) — MIROIR déclaratif du
   * champ `contexts` des visus (`VisuDescriptor`). Porté UNIQUEMENT par les `FilterDef`
   * de `FICHE_FILTER_REGISTRY` ; ABSENT sur les `FilterDef` territoire partagés (champ
   * optionnel : absent ⇒ aucune contrainte, rétrocompat dure). Source de vérité de
   * l'inertie LR/réglo/taxo sur fiche espèce (durcissement du verdict 18-0 : l'absence
   * de ces contrôles n'est plus une omission de câblage mais une donnée lisible-machine).
   */
  contexts?: FicheContext[]
  /**
   * La VALEUR de ce filtre est un nom latin de taxon (`lb_nom` TaxRef) ⇒ son LIBELLÉ
   * d'affichage passe par `translateTaxonLabel` (story `backlog-libelles-fr-filtres-taxo`).
   * Lu UNIQUEMENT par `libelleValeurFiltre` : le prochain rang ajouté au registre est
   * traduit par construction, sans qu'aucune surface ait à tester sa clé.
   *
   * ⛔ Contrat `value = latin` / `label = français` : seule la chaîne AFFICHÉE est
   * traduite. La valeur qui circule (store, URL, lien partagé, SQL, ETag) reste le latin.
   * Traduire la `value` casserait filtres, liens déjà partagés et exports d'un coup, avec
   * une suite verte (garde R3, `libellesFrFiltresTaxoCablage.test.ts`).
   * ⛔ ABSENT sur `group2_inpn` : ses valeurs sont DÉJÀ françaises (« Oiseaux »,
   * « Insectes »). Les traduire n'aurait aucun sens et, le jour où une entrée du
   * dictionnaire porterait le même mot, les réécrirait sans qu'on comprenne pourquoi.
   */
  valeursLatines?: true
  /**
   * État de l'entrée sur une instance qui n'a JAMAIS réglé ses filtres (clé absente ou `[]`).
   * Lu UNIQUEMENT par `getDefaultFilterItemsFor` (backlog-filtre-taxo-unifie-territoire).
   *
   * ⛔ Tester `!== false`, jamais `=== true` : les entrées historiques ne portent pas le champ
   * et doivent rester allumées. L'idiome inverse éteindrait toute la barre d'une instance vierge.
   * Sans ce champ, INV-E (« config vide ⇒ tout activé ») allumerait un filtre neuf chez tous les
   * tenants non réglés, sans que personne l'ait demandé. Un tenant DÉJÀ réglé n'est pas concerné :
   * `mergeFilterItemsWithRegistry` y ajoute toujours le membre neuf décoché.
   */
  defaultEnabled?: boolean
}

export const FILTER_REGISTRY: FilterDef[] = [
  { key: 'espece',       label: 'Nom d\'espèce (vernaculaire ou scientifique)', category: 'taxo',                       stateKey: 'selectedEspece' },
  { key: 'regne',        label: 'Règne taxonomique',                 category: 'taxo',     vmColumn: 'regne',        stateKey: 'selectedRegne', valeursLatines: true },
  { key: 'phylum',       label: 'Phylum (embranchement)',            category: 'taxo',     vmColumn: 'phylum',       stateKey: 'selectedPhylum', valeursLatines: true },
  { key: 'classe',       label: 'Classe',                            category: 'taxo',     vmColumn: 'classe',       stateKey: 'selectedClasse', valeursLatines: true },
  { key: 'ordre',        label: 'Ordre',                             category: 'taxo',     vmColumn: 'ordre',        stateKey: 'selectedOrdre', valeursLatines: true },
  { key: 'famille',      label: 'Famille',                           category: 'taxo',     vmColumn: 'famille',      stateKey: 'selectedFamille', valeursLatines: true },
  { key: 'group2_inpn',  label: "Groupe d'espèces (Oiseaux, Insectes…)",  category: 'taxo',     vmColumn: 'group2_inpn',  stateKey: 'selectedGroup2' },
  { key: 'liste_rouge',  label: 'Statuts Liste rouge',               category: 'statut',                              stateKey: 'selectedRedListCategory' },
  { key: 'statuts_regl', label: 'Statuts réglementaires',            category: 'statut',                              stateKey: 'selectedStatutReglementaire' },
  { key: 'mois',         label: "Mois d'observation",                category: 'temporel',                            stateKey: 'selectedMois' },
  { key: 'annees',       label: "Plage d'années (Depuis / Jusqu'à)", category: 'temporel' },
  // backlog-filtre-taxo-unifie-territoire : champ à suggestions du règne à la famille, plus les
  // groupes INPN. Ni `vmColumn` ni `stateKey` : ce n'est pas un axe mais une SAISIE, qui écrit
  // dans les six `stateKey` taxo existants (jamais une septième clé de store). ADDITIF : il ne
  // masque aucun menu. Désactivé par défaut, y compris sur une instance vierge.
  { key: 'taxon_unifie', label: 'Groupe taxonomique',                category: 'taxo',     defaultEnabled: false },
]

export type FilterKey =
  | 'espece'
  | 'regne'
  | 'phylum'
  | 'classe'
  | 'ordre'
  | 'famille'
  | 'group2_inpn'
  | 'liste_rouge'
  | 'statuts_regl'
  | 'mois'
  | 'annees'
  | 'taxon_unifie'

// ─── Registres des surfaces ESPÈCES (story 12-2b) ────────────────────────────
//
// Sous-onglet « Espèces » de l'écran Fonctionnalités. Deux surfaces de filtres
// réelles, chacune avec sa clé `admin_config` plate (D-schema, par surface-qui-lit) :
//   - catalogue `/especes` (arbre du vivant) → `filters_config_arbre`
//   - fiche taxon/espèce explorable (Epic 15) → `filters_config_fiche`
//
// Parité territoire STRICTE (D-PO1) : même shape persistée `{key,label,enabled,order}[]`,
// même composant `SortableToggleList`, même helper `mergeFilterItemsWithRegistry` (juste
// paramétré par le registre). INV-E : clé absente/vide ⇒ tous activés, ordre du registre.

/**
 * Les six rangs taxo du catalogue `/especes` : les seules entrées arbre qu'un menu sait rendre
 * aujourd'hui. Ordre taxonomique (règne→groupe) = ordre par défaut unique des chips ET des
 * dropdowns (`FiltresPanel`/`FiltresTaxoDropdowns`).
 */
export const ARBRE_TAXO_KEYS = ['regne', 'phylum', 'classe', 'ordre', 'famille', 'group2_inpn'] as const
export type ArbreTaxoKey = (typeof ARBRE_TAXO_KEYS)[number]

/**
 * Toutes les entrées de `filters_config_arbre` (backlog-filtres-especes-2, décision F10 : enrichir
 * la clé, jamais une seconde). Les quinze qui suivent les rangs naissent ÉTEINTES : une instance
 * vierge garde l'accueil d'avant. Une entrée activée sans interface ne rend rien ; chaque story
 * d'interface (4 et suivantes) branche la sienne.
 */
export const ARBRE_FILTER_KEYS = [
  ...ARBRE_TAXO_KEYS,
  'taxon_unifie',
  'lr_regionale', 'lr_nationale', 'lr_europeenne', 'lr_mondiale', 'statuts_regl',
  'annees', 'mois',
  'lieu',
  'tri',
  'raccourci_patrimoniales', 'raccourci_eee', 'raccourci_non_revues', 'raccourci_nouvelles', 'raccourci_en_ce_moment',
] as const
export type ArbreFilterKey = (typeof ARBRE_FILTER_KEYS)[number]

/** Rang taxo que les menus de `/especes` savent rendre ? Tout le reste y est ignoré, sans bruit. */
export function estCleTaxoArbre(cle: string): cle is ArbreTaxoKey {
  return (ARBRE_TAXO_KEYS as readonly string[]).includes(cle)
}

/**
 * Groupes de l'écran admin de l'accueil Espèce. ⛔ Ce n'est PAS `FilterCategory` : le tri et les
 * raccourcis ne sont pas des natures de filtre, et les libellés de `FILTER_GROUP_LABELS` ont été
 * arbitrés pour la barre du visiteur. Un groupe ne porte que l'écran admin.
 */
export type ArbreGroupe = 'quoi' | 'statut' | 'quand' | 'ou' | 'liste' | 'raccourcis'
export const ARBRE_GROUPES: readonly { id: ArbreGroupe; label: string }[] = [
  { id: 'quoi', label: 'Quoi' },
  { id: 'statut', label: 'Statut' },
  { id: 'quand', label: 'Quand' },
  { id: 'ou', label: 'Où' },
  { id: 'liste', label: 'Liste' },
  { id: 'raccourcis', label: 'Raccourcis' },
]

/** Entrée du registre arbre. Pas de `category` : son groupe admin la classe, et lui seul. */
export interface ArbreEntreeDef {
  key: ArbreFilterKey
  label: string
  groupe: ArbreGroupe
  /** Même contrat que `FilterDef.defaultEnabled` : absent ⇒ allumé sur une instance vierge. */
  defaultEnabled?: boolean
  valeursLatines?: true
}

/** Entrée qui reprend le libellé du registre territoire : un seul wording par filtre. */
function depuisTerritoire(key: ArbreFilterKey, groupe: ArbreGroupe, defaultEnabled?: false): ArbreEntreeDef {
  const def = getFilterByKey(key)!
  return {
    key,
    label: def.label,
    groupe,
    ...(def.valeursLatines && { valeursLatines: true as const }),
    ...(defaultEnabled === false && { defaultEnabled }),
  }
}

/**
 * Registre ARBRE, rangé groupe par groupe : l'ordre du registre est l'ordre par défaut.
 * ⛔ Toute entrée neuve porte `defaultEnabled: false`, sinon elle s'allume chez chaque tenant
 * qui n'a jamais réglé ses filtres (garde `filterConfig.arbreEnrichi.test.ts`, AC2).
 */
export const ARBRE_FILTER_REGISTRY: ArbreEntreeDef[] = [
  ...ARBRE_TAXO_KEYS.map((k) => depuisTerritoire(k, 'quoi')),
  depuisTerritoire('taxon_unifie', 'quoi', false),
  { key: 'lr_regionale', label: 'Liste rouge régionale', groupe: 'statut', defaultEnabled: false },
  { key: 'lr_nationale', label: 'Liste rouge nationale', groupe: 'statut', defaultEnabled: false },
  { key: 'lr_europeenne', label: 'Liste rouge européenne', groupe: 'statut', defaultEnabled: false },
  { key: 'lr_mondiale', label: 'Liste rouge mondiale', groupe: 'statut', defaultEnabled: false },
  depuisTerritoire('statuts_regl', 'statut', false),
  depuisTerritoire('annees', 'quand', false),
  depuisTerritoire('mois', 'quand', false),
  { key: 'lieu', label: "Lieu d'observation", groupe: 'ou', defaultEnabled: false },
  { key: 'tri', label: 'Tri de la liste', groupe: 'liste', defaultEnabled: false },
  { key: 'raccourci_patrimoniales', label: 'Raccourci « Patrimoniales »', groupe: 'raccourcis', defaultEnabled: false },
  { key: 'raccourci_eee', label: 'Raccourci « Exotiques envahissantes »', groupe: 'raccourcis', defaultEnabled: false },
  { key: 'raccourci_non_revues', label: 'Raccourci « Non revues depuis N ans »', groupe: 'raccourcis', defaultEnabled: false },
  { key: 'raccourci_nouvelles', label: 'Raccourci « Nouvelles »', groupe: 'raccourcis', defaultEnabled: false },
  { key: 'raccourci_en_ce_moment', label: 'Raccourci « En ce moment »', groupe: 'raccourcis', defaultEnabled: false },
]

/**
 * Items de l'écran admin rangés par groupe (AC4), groupes vides écartés, membres triés par
 * `order` (ce que le résolveur lira). Une clé stockée hors registre tombe dans « Autres », en
 * dernier : l'écran la montre et la ré-enregistre, jamais il ne la perd.
 */
export function grouperEntreesArbre<T extends { key: string; order: number }>(
  items: readonly T[]
): { id: ArbreGroupe | 'autres'; label: string; items: T[] }[] {
  const groupeDe = new Map<string, ArbreGroupe>(ARBRE_FILTER_REGISTRY.map((f) => [f.key, f.groupe]))
  const tries = items.slice().sort((a, b) => a.order - b.order)
  return [
    ...ARBRE_GROUPES.map((g) => ({ id: g.id, label: g.label, items: tries.filter((i) => groupeDe.get(i.key) === g.id) })),
    { id: 'autres' as const, label: 'Autres', items: tries.filter((i) => !groupeDe.has(i.key)) },
  ].filter((g) => g.items.length > 0)
}

/**
 * Registre FICHE — 3 axes d'exploration de la fiche (Epic 15). Clés propres à la
 * surface fiche (`lieu`/`mois`/`annee`), distinctes des clés territoire. `lieu` =
 * typeahead territoire (catégorie `geo`), `mois`/`annee` = axes temporels.
 */
// Story 17-5 (T4) : axes grain-ligne ajoutés au registre FICHE — `taxo` (premier axe
// `mode:'single'` CÂBLÉ EN PROD), `liste_rouge`/`statuts_regl` (multi). Le registre est
// l'UNIQUE source de `getAxisMode` ; l'ajout NE force PAS le rendu (la présentation gate
// sur `availableAxes` ≥2 valeurs + garde-fou « visu visible », T6). Le label `taxo`
// reste générique ici — la présentation le rend rang-dynamique (« Affiner sous cette
// famille / cet ordre »).
export const FICHE_FILTER_KEYS = ['lieu', 'mois', 'annee', 'taxo', 'liste_rouge', 'statuts_regl', 'groupe'] as const
export type FicheFilterKey = (typeof FICHE_FILTER_KEYS)[number]
// Story 18-2 (AC2/AC3) : chaque axe fiche porte `contexts` — donnée déclarative de
// validité contextuelle (miroir du `contexts` des visus). `lieu`/`mois`/`annee` valent
// pour les deux contextes (UNION Phase 1 présente sur espèce ET taxon) ; les axes
// grain-ligne `taxo`/`liste_rouge`/`statuts_regl` n'ont de sens que sur une fiche TAXON
// (multi-`cd_ref`) — sur une fiche espèce mono-`cd_ref` ils dégénèrent (cf. verdict 18-0).
export const FICHE_FILTER_REGISTRY: FilterDef[] = [
  // `mode:'multi'` explicite (story 17-1) : déclaration source de `getAxisMode`. Les 3
  // axes Phase 1 sont multi (toggle cumulatif). `annee` porte `mode` par cohérence de
  // déclaration, mais sa logique (borne/clamp + set) n'est PAS dispatchée par
  // `reduceByMode` (axe à sémantique propre, P14 — cf. filterEngine.ts).
  { key: 'lieu',  label: 'Lieu',  category: 'geo',      mode: 'multi', contexts: ['espece', 'taxon'] },
  { key: 'mois',  label: 'Mois',  category: 'temporel', mode: 'multi', contexts: ['espece', 'taxon'] },
  { key: 'annee', label: 'Année', category: 'temporel', mode: 'multi', contexts: ['espece', 'taxon'] },
  // Axes grain-ligne (story 17-5). `taxo` = `single` (partition hiérarchique — un cd_ref
  // a un seul parent). LR/réglementaire = `multi` (catégories non-exclusives). Tous TAXON-only.
  { key: 'taxo',         label: 'Affiner sous ce taxon', category: 'taxo',   mode: 'single', contexts: ['taxon'] },
  { key: 'liste_rouge',  label: 'Liste rouge',           category: 'statut', mode: 'multi',  contexts: ['taxon'] },
  { key: 'statuts_regl', label: 'Statut réglementaire',  category: 'statut', mode: 'multi',  contexts: ['taxon'] },
  // Axe `groupe` (story 18-9) — `group2_inpn`, `multi` (miroir `selectedGroup2 ∈ MULTI_FILTERS`
  // territoire). TAXON-only (un groupe n'a de sens que sur une fiche multi-`cd_ref`). Moteur
  // POSÉ ici (réducteur + filterRows + traducteur) ; câblage charts en 18-10/18-11.
  { key: 'groupe',       label: 'Groupe taxonomique',    category: 'taxo',   mode: 'multi',  contexts: ['taxon'] },
]

/** Ce que les constructeurs de liste lisent d'une entrée : les registres territoire, arbre et fiche. */
type EntreeRegistre = Pick<FilterDef, 'key' | 'label' | 'defaultEnabled'>

/**
 * Génère un `filters_config` par défaut (INV-E : activés, dans l'ordre du registre fourni,
 * sauf une entrée qui déclare `defaultEnabled: false`).
 * Retourne uniquement les champs persistés — les métadonnées runtime (category,
 * vmColumn, stateKey) restent dans le registry in-code.
 *
 * ⛔ SEUL constructeur de liste par défaut du dépôt (garde G2, `filtresDefautCablage.test.ts`) :
 * un second qui ne lirait pas `defaultEnabled` rallumerait `taxon_unifie` sur tout le parc non
 * réglé, sans un bruit.
 */
function getDefaultFilterItemsFor(registry: readonly EntreeRegistre[]): AdminConfig['filters_config'] {
  return registry.map((f, i) => ({ key: f.key, label: f.label, enabled: f.defaultEnabled !== false, order: i }))
}

/** Défaut filtres territoire (`FILTER_REGISTRY`, 12 filtres dont `taxon_unifie` décoché). */
export function getDefaultFilterItems(): AdminConfig['filters_config'] {
  return getDefaultFilterItemsFor(FILTER_REGISTRY)
}

/** Défaut de l'accueil Espèce (`ARBRE_FILTER_REGISTRY` : six rangs allumés, quinze entrées éteintes). */
export function getDefaultArbreFilterItems(): AdminConfig['filters_config'] {
  return getDefaultFilterItemsFor(ARBRE_FILTER_REGISTRY)
}

/** Défaut filtres fiche (`FICHE_FILTER_REGISTRY` — 3 axes). */
export function getDefaultFicheFilterItems(): AdminConfig['filters_config'] {
  return getDefaultFilterItemsFor(FICHE_FILTER_REGISTRY)
}

/**
 * Lookup O(1) d'un FilterDef par sa clé. Retourne undefined si la clé est inconnue.
 */
export function getFilterByKey(key: string): FilterDef | undefined {
  return FILTER_REGISTRY.find((f) => f.key === key)
}

// ─── Libellés français des valeurs taxonomiques (backlog-libelles-fr-filtres-taxo) ───
//
// Deux vocabulaires de clés circulent dans les surfaces de filtres : la clé de registre
// (`classe`, dans `renderFilterControl`) et la clé du store (`selectedClasse`, dans les
// chips, les exports, l'embed). Les deux sont résolues ICI, depuis le registre, une fois.
const CLES_VALEURS_LATINES: ReadonlySet<string> = new Set(
  FILTER_REGISTRY.filter((f) => f.valeursLatines).flatMap((f) =>
    f.stateKey ? [f.key, f.stateKey as string] : [f.key]
  )
)

/** Le rang supra d'un axe de filtre, sur les deux vocabulaires de clés (`famille`, `selectedFamille`). */
const RANG_DE_CLE: ReadonlyMap<string, TaxonRangSupra> = new Map(
  FILTER_REGISTRY.filter((f) => f.valeursLatines && isTaxonRangSupra(f.key)).flatMap((f) =>
    (f.stateKey ? [f.key, f.stateKey as string] : [f.key]).map((c) => [c, f.key as TaxonRangSupra] as const)
  )
)

/** Vrai si la valeur de ce filtre (clé de registre OU clé du store) est un nom latin de taxon. */
export function estAxeValeursLatines(cle: string): boolean {
  return CLES_VALEURS_LATINES.has(cle)
}

/**
 * Libellé AFFICHÉ d'une valeur de filtre. Source unique : toute surface qui montre une
 * valeur de filtre au visiteur passe par ici (ou par `libellesValeursFiltre` /
 * `optionsValeursFiltre`, qui la délèguent).
 *
 * Axe `valeursLatines` ⇒ `translateTaxonLabel` (repli sur le latin, jamais d'invention :
 * « Zzyzxidae » reste « Zzyzxidae », sans marqueur). Tout autre axe ⇒ valeur inchangée.
 *
 * ⛔ Ne JAMAIS appliquer au `value` d'une option ni à ce qui part au store, à l'URL ou au
 * SQL : `value = latin`, `label = français`.
 */
export function libelleValeurFiltre(cle: string, valeur: string): string {
  return estAxeValeursLatines(cle) ? translateTaxonLabel(valeur) : valeur
}

/** `libelleValeurFiltre` appliqué à une valeur de filtre scalaire OU multi (ordre conservé). */
export function libellesValeursFiltre<T>(cle: string, valeur: T): T {
  if (!estAxeValeursLatines(cle)) return valeur
  if (Array.isArray(valeur)) return valeur.map((v) => libelleValeurFiltre(cle, String(v))) as T
  if (typeof valeur === 'string') return libelleValeurFiltre(cle, valeur) as T
  return valeur
}

/** Un seul collateur pour tous les menus : `localeCompare(…, 'fr')` en résout un par comparaison. */
const COLLATEUR_FR = new Intl.Collator('fr')

/**
 * Options `{ value, label }` d'un menu de filtre. `value` = valeur BRUTE reçue (le latin),
 * `label` = libellé résolu.
 *
 * Sur un axe latin, le menu est trié sur le LIBELLÉ (`localeCompare` fr) : trié sur le
 * latin, un menu traduit se lirait dans un ordre arbitraire (« Oiseaux » avant
 * « Mammifères », parce qu'`Aves` < `Mammalia`). Tout autre axe garde l'ordre reçu.
 *
 * ⚠️ Deux valeurs latines d'un même menu peuvent partager un libellé (`Actinopterygii` et
 * `Actinopteri` ⇒ « Actinoptérygiens ») : ces options-là, et elles seules, portent le latin
 * entre parenthèses, sinon le menu montre deux lignes identiques et indiscernables.
 * Le libellé du menu est seul concerné : chips et exports gardent `libelleValeurFiltre`.
 */
export function optionsValeursFiltre(
  cle: string,
  valeurs: readonly string[]
): { value: string; label: string; alias?: readonly string[] }[] {
  // Les alias d'un rang supra (« Paridés » pour Mésanges) suivent l'option : l'écran de choix les
  // cherche (`filtrerListeFermee`), aucun menu ne les affiche.
  const rang = RANG_DE_CLE.get(cle)
  const options = valeurs.map((v) => {
    const alias = rang ? aliasSupra(rang, v) : []
    return { value: v, label: libelleValeurFiltre(cle, v), ...(alias.length ? { alias } : {}) }
  })
  if (!estAxeValeursLatines(cle)) return options
  const occurrences = new Map<string, number>()
  for (const o of options) occurrences.set(o.label, (occurrences.get(o.label) ?? 0) + 1)
  return options
    .sort((a, b) => COLLATEUR_FR.compare(a.label, b.label) || COLLATEUR_FR.compare(a.value, b.value))
    .map((o) => ((occurrences.get(o.label) ?? 0) > 1 && o.label !== o.value ? { ...o, label: `${o.label} (${o.value})` } : o))
}

/**
 * Fusionne un filters_config persisté avec un registre courant (défaut `FILTER_REGISTRY`,
 * paramétrable pour les surfaces espèces — story 12-2b).
 *
 * - Les entrées déjà présentes conservent leur `enabled` et `order` (l'admin garde sa config).
 * - Leur `label` est resynchronisé depuis le registry (source de vérité).
 * - Les nouvelles entrées du registry (absentes du persisté) sont ajoutées à la fin,
 *   **désactivées par défaut** — l'admin doit les activer explicitement.
 * - Les clés du persisté absentes du registry sont conservées telles quelles (jamais supprimées).
 *
 * Permet à un admin d'un observatoire déjà configuré de voir apparaître les nouveaux
 * filtres dans la page Fonctionnalités après une mise à jour du produit.
 */
export function mergeFilterItemsWithRegistry(
  saved: AdminConfig['filters_config'],
  registry: readonly EntreeRegistre[] = FILTER_REGISTRY
): AdminConfig['filters_config'] {
  const byKey = new Map(registry.map((f) => [f.key, f]))
  const savedKeys = new Set(saved.map((s) => s.key))

  const refreshed = saved.map((item) => {
    const def = byKey.get(item.key)
    return def ? { ...item, label: def.label } : item
  })

  const missing = registry
    .filter((f) => !savedKeys.has(f.key))
    .map((f, i) => ({
      key: f.key,
      label: f.label,
      enabled: false,
      order: saved.length + i,
    }))

  return [...refreshed, ...missing]
}

/**
 * Résout l'ordre + la visibilité d'une surface espèce en une liste ORDONNÉE de clés
 * activées (sous-ensemble du registre). INV-E : config absente/vide ⇒ toutes les clés
 * du registre, dans l'ordre du registre (comportement actuel). Pure (server-safe).
 */
function resolveEnabledKeys(
  config: AdminConfig['filters_config'] | undefined,
  registry: readonly EntreeRegistre[]
): string[] {
  const items = config && config.length > 0
    ? mergeFilterItemsWithRegistry(config, registry)
    : getDefaultFilterItemsFor(registry)
  const known = new Set(registry.map((f) => f.key))
  // Dédup défensif : un `filters_config_*` malformé (clé répétée, le schéma Zod n'impose
  // pas l'unicité) ne doit JAMAIS produire deux contrôles avec la même `key` React (chip/axe
  // dupliqué + warning console). On garde la première occurrence (ordre déjà résolu par `sort`).
  const seen = new Set<string>()
  return items
    .filter((i) => i.enabled && known.has(i.key))
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((i) => i.key)
    .filter((k) => !seen.has(k) && (seen.add(k), true))
}

/**
 * Clés arbre activées, ordonnées (story 12-2b) : l'UNIQUE résolveur de `filters_config_arbre`.
 * Consommé en SSR-hint par `/especes`. Rend toutes les entrées activées, pas seulement les
 * rangs : chaque surface ne garde que les siennes (`estCleTaxoArbre` pour les menus taxo).
 */
export function resolveArbreFilterKeys(
  config: AdminConfig['filters_config_arbre'] | undefined
): ArbreFilterKey[] {
  return resolveEnabledKeys(config, ARBRE_FILTER_REGISTRY) as ArbreFilterKey[]
}

/**
 * Axes fiche activés, ordonnés (story 12-2b). Consommé en SSR-hint par les gardes
 * fiche espèce/taxon (`FicheFiltres` rend les axes dans cet ordre ; vide ⇒ `return null`).
 */
export function resolveFicheFilterAxes(
  config: AdminConfig['filters_config_fiche'] | undefined
): FicheFilterKey[] {
  return resolveEnabledKeys(config, FICHE_FILTER_REGISTRY) as FicheFilterKey[]
}

/**
 * Section éditoriale d'un item de `filters_config` (backlog-filtres-territoire-sections-avancees,
 * décision 1). SOURCE UNIQUE du prédicat — `resolveTerritoireFilterSections` et
 * `reindexFilterItemsBySection` en dépendent tous deux, jamais d'un test inline.
 *
 * ⚠️ **`fail-open` ici = repli sur le STATU QUO `'default'`, pour TOUTE valeur qui n'est
 * pas exactement `'avance'`** — absente, `null`, `'Avance'`, `'expert'`, ou n'importe quoi
 * d'écrit hors API admin (psql, seed, dump d'une version future). Le chemin de LECTURE
 * (`getAdminConfig`) est un passthrough JSONB brut : **aucun Zod ne le garde**, contrairement
 * au chemin d'écriture. Un prédicat symétrique (`section === 'default'` d'un côté,
 * `=== 'avance'` de l'autre) faisait TOMBER la valeur inconnue dans AUCUNE des deux sections :
 * le filtre disparaissait de la barre du visiteur, sans erreur, sans log, sans test rouge,
 * pendant que l'écran admin continuait de l'afficher coché dans « Filtres par défaut ».
 */
export function sectionDeFilterItem(item: { section?: string }): 'default' | 'avance' {
  return item.section === 'avance' ? 'avance' : 'default'
}

/**
 * Écarte une `section` que le SCHÉMA D'ÉCRITURE refuserait, en PRÉSERVANT l'absence
 * (jamais de matérialisation du défaut — même discipline que `sanitizeStoredLayers` vs
 * `resolveLayersConfig`, docs/admin-config/layers-config.md).
 *
 * ⚠️ Sans ça, une valeur illégale présente en base (psql/seed/resserrement futur de l'enum)
 * était re-postée telle quelle par `handleSaveTerritoire` puis **rejetée par Zod** ⇒ plus
 * AUCUN enregistrement de la carte « Filtres » ne passait — ni activation, ni ordre, ni
 * section — pour une valeur que l'admin n'a jamais saisie, avec un toast qui ne désigne
 * aucun champ. Patron identique à `seedFromRaw` / `max_zoom` (docs/admin-config/
 * representations-config.md) : **ce n'est pas un clamp**, la valeur illégale est ÉCARTÉE,
 * et l'écran affiche ce que le visiteur voit déjà (section par défaut).
 */
function assainirSection(
  item: AdminConfig['filters_config'][number]
): AdminConfig['filters_config'][number] {
  if (item.section === 'default' || item.section === 'avance') return item
  if (item.section === undefined) return item
  const { section: _rejete, ...reste } = item
  return reste
}

/**
 * Réindexe `order` SÉPARÉMENT par section (`'default'`/`'avance'`), 0..n-1 dans chacune,
 * en préservant l'ordre relatif des items DANS `items` (celui du drag-and-drop admin).
 * Fix du bug F1 (backlog-filtres-territoire-sections-avancees) : `handleSaveTerritoire`
 * réindexait `order` GLOBALEMENT sur tout le tableau plat, ce qui corrompait
 * silencieusement l'ordre au sein d'une section dès le premier `Enregistrer` suivant
 * un drag inter-sections (décision 2 : `order` est un concept PAR SECTION).
 * `section` absent (ou valeur ≠ `'avance'`) ⇒ traité comme `'default'` (décision 1).
 */
export function reindexFilterItemsBySection(
  items: AdminConfig['filters_config']
): AdminConfig['filters_config'] {
  const defaut = items.filter((i) => sectionDeFilterItem(i) === 'default')
  const avance = items.filter((i) => sectionDeFilterItem(i) === 'avance')
  return [
    ...defaut.map((item, i) => ({ ...assainirSection(item), order: i })),
    ...avance.map((item, i) => ({ ...assainirSection(item), order: i })),
  ]
}

/**
 * Partitionne les filtres TERRITOIRE activés en deux sections ordonnées
 * (backlog-filtres-territoire-sections-avancees, décisions 1-2). Résolveur pur,
 * miroir de `resolveArbreFilterKeys`/`resolveFicheFilterAxes` — comble le trou de
 * convention noté en F3 de la story (le territoire était la seule surface filtres
 * sans résolveur nommé).
 *
 * - `enabled`/`section` sont ORTHOGONAUX : un item désactivé est absent des deux
 *   sections quelle que soit sa `section`. Absence de `section` — OU toute valeur autre
 *   que `'avance'`, le chemin de lecture n'étant gardé par AUCUN Zod ⇒ `'default'`
 *   (statu quo strict, prédicat unique `sectionDeFilterItem`).
 * - `order` est trié SÉPARÉMENT par section, tie-break stable sur `key`.
 * - Une clé du registre absente du persisté est ajoutée `enabled:false` par
 *   `mergeFilterItemsWithRegistry` (F2) ⇒ absente des deux sections tant que
 *   l'admin ne l'active pas explicitement.
 */
export function resolveTerritoireFilterSections(
  saved: AdminConfig['filters_config'] | null | undefined,
  registry: FilterDef[] = FILTER_REGISTRY
): { defaut: string[]; avance: string[] } {
  const items = saved && saved.length > 0
    ? mergeFilterItemsWithRegistry(saved, registry)
    : getDefaultFilterItemsFor(registry)
  const known = new Set(registry.map((f) => f.key))

  // Tie-break DÉTERMINISTE (comparaison de code unité, jamais `localeCompare`) : l'ordre
  // de `localeCompare` dépend de la locale d'exécution — il peut différer entre le poste de
  // dev et le runtime du tenant sur des clés à underscore (`group2_inpn`, `liste_rouge`,
  // `statuts_regl`). Un tie-break qui se veut « stable » ne peut pas dépendre de l'ICU local.
  const byOrderThenKey = (a: { key: string; order: number }, b: { key: string; order: number }) =>
    a.order - b.order || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)

  const enabled = items.filter((i) => i.enabled && known.has(i.key))

  // Dédup défensif — PORTÉ DE `resolveEnabledKeys` (le patron que cette fonction déclare
  // suivre) : le schéma Zod n'impose PAS l'unicité des `key`. Deux lignes de même clé
  // rendaient deux contrôles React de même `key` (warning + contrôle fantôme) et, depuis
  // cette story, pouvaient porter DEUX `section` différentes ⇒ le même filtre affiché à la
  // fois en défaut et en avancé. On garde la première occurrence après tri.
  const vues = new Set<string>()
  const clesDeSection = (section: 'default' | 'avance') =>
    enabled
      .filter((i) => sectionDeFilterItem(i) === section)
      .slice()
      .sort(byOrderThenKey)
      .map((i) => i.key)
      .filter((k) => !vues.has(k) && (vues.add(k), true))

  // `defaut` d'abord : à clé dupliquée entre les deux sections, la section par défaut
  // gagne (repli sur le statu quo, jamais sur le masquage).
  const defaut = clesDeSection('default')
  const avance = clesDeSection('avance')

  return { defaut, avance }
}

/**
 * Mode de réduction d'un axe FICHE (story 17-1, A5) — résolu UNIQUEMENT depuis
 * `FICHE_FILTER_REGISTRY` (la config in-code, source unique du `mode` ; jamais d'un
 * prop runtime ni du type de fiche). Clé inconnue ou `mode` absent ⇒ `'multi'`
 * (défaut implicite rétrocompat, AC-9.5b). Consommé par `reduceFicheFilterEvent`
 * (`src/lib/fiches/filterEngine.ts`) pour router via `reduceByMode`.
 */
export function getAxisMode(key: string): FilterMode {
  return FICHE_FILTER_REGISTRY.find((f) => f.key === key)?.mode ?? 'multi'
}

/**
 * Validité contextuelle d'un axe FICHE (story 18-2, AC2/AC3) — MIROIR de
 * `isFilterableInContext` des visus, côté filtres. Résolu UNIQUEMENT depuis le champ
 * déclaratif `contexts` de `FICHE_FILTER_REGISTRY` (jamais d'un `if (context==='espece')`
 * codé en dur). Clé inconnue ou `contexts` absent ⇒ `true` (rétrocompat dure : un axe
 * sans déclaration n'est jamais contraint). POINT DE VÉRITÉ consommé par `FicheFiltres`
 * pour que l'inertie LR/réglo/taxo sur espèce soit DÉRIVÉE de la donnée.
 */
export function isFicheFilterInContext(key: string, context: FicheContext): boolean {
  const def = FICHE_FILTER_REGISTRY.find((f) => f.key === key)
  return def?.contexts ? def.contexts.includes(context) : true
}

/**
 * Intersecte une liste d'axes fiche (ordre admin résolu par `resolveFicheFilterAxes`)
 * avec la capability contextuelle (story 18-2). PUR, ordre préservé. C'est une
 * INTERSECTION avec la capability — jamais un remplacement de l'ordre/visibilité admin
 * (12-2b). Appliqué au plus près de la source unique (registre des axes activés), pas
 * dans le JSX.
 */
export function ficheFilterAxesInContext<K extends string>(
  axes: readonly K[],
  context: FicheContext,
): K[] {
  return axes.filter((k) => isFicheFilterInContext(k, context))
}

/**
 * Accesseur d'un axe FICHE sur une ligne de matière — renvoie la valeur catégorielle
 * que l'axe distingue (ou null/undefined si absente sur la ligne).
 */
export type FicheAxisAccessor<R> = (row: R) => string | number | null | undefined

/**
 * Accesseurs INTRINSÈQUES (lus directement sur la ligne) des axes Phase 1. Présents
 * sur l'UNION 15-5 ET le grain-ligne 17-2 → `availableAxes(rows, ['lieu','mois','annee'])`
 * fonctionne SANS accesseur injecté. Les axes grain-ligne (`taxo`/`liste_rouge`/
 * `statuts_regl`) n'ont PAS d'accesseur par défaut (rang-dépendant / lookup statut) :
 * le consommateur les injecte (cf. `ficheTaxoAccessor` / `makeStatutAccessors` de
 * `src/lib/fiches/selectors.ts`). Un axe sans accesseur résolu est EXCLU (sûr : sur
 * fiche espèce mono-cd_ref, aucun grain-ligne → axes dégénérés masqués, A4/AC-9.5).
 */
const DEFAULT_FICHE_AXIS_ACCESSORS: Record<string, FicheAxisAccessor<Record<string, unknown>>> = {
  lieu: (r) => r.code_zone as string,
  mois: (r) => r.mois_obs as number,
  annee: (r) => r.an_obs as number,
}

/**
 * `availableAxes(rows, axes, accessors?)` — fonction PURE **UI-only** (story 17-5, A4 /
 * AC-9.1). Retourne le SOUS-ENSEMBLE des `axes` dont l'accesseur a **≥2 valeurs
 * distinctes** dans `rows` (un axe mono-valué est un *résultat*, pas une erreur — il
 * est juste masqué pour ne pas exposer un contrôle orphelin). Sortie **⊆** des axes
 * fournis, **ordre préservé** ; `rows=[]` ⇒ `[]`.
 *
 * **Frontière A4 (test de validité)** : ZÉRO import de `filterEngine` — c'est de la
 * PRÉSENTATION (décide quel contrôle MONTER/démonter), hors du chemin du moteur. Le
 * helper se monte tel quel sur la matière territoire (axes toujours ≥2 là-bas) → il ne
 * se déclenche JAMAIS sur le territoire. Divergence **data-driven, pas type-driven**.
 *
 * **Domaine d'évaluation = `rows` NON-filtré** (décision PO, anti-clignotement) : le
 * consommateur passe la matière ABSOLUE (le taxon/l'espèce en entier), PAS la matière
 * courante `filterRows(rows, state)` — sinon un contrôle apparaîtrait/disparaîtrait à
 * chaque clic (piège n°3).
 */
export function availableAxes<R>(
  rows: readonly R[],
  axes: readonly string[],
  accessors: Record<string, FicheAxisAccessor<R>> = {},
): string[] {
  const resolved = { ...(DEFAULT_FICHE_AXIS_ACCESSORS as Record<string, FicheAxisAccessor<R>>), ...accessors }
  return axes.filter((axis) => {
    const accessor = resolved[axis]
    if (!accessor) return false
    const distinct = new Set<string | number>()
    for (const row of rows) {
      const v = accessor(row)
      if (v !== null && v !== undefined && v !== '') {
        distinct.add(v)
        if (distinct.size >= 2) return true
      }
    }
    return distinct.size >= 2
  })
}
