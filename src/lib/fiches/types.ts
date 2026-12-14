// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Modèle de registre axe-aware des visualisations de fiche (Epic 15, A.6 / AD3).
 *
 * Pur, sans I/O — importable par le moteur (15-6), le store (15-8), le câblage
 * (15-10) ET le futur admin (Epic 12, AD10). Aucun `pg`/`fetch`/`window`/store.
 */
import type { TerritoireBreakdownRow } from './territoiresQuery'
import type { TaxonRangSupra } from '@/lib/taxonRang'
import type { DescripteurTable, StatInfo } from '@/lib/statsRegistry'
import type { PerimetreEspece } from './perimetreEspece'

/**
 * Axe d'une visualisation = axe de RENDU, qui par construction est aussi l'axe
 * d'ÉMISSION au clic (AD3).
 *
 * La scission rendu ≠ émission (champ `emits?: Axis`) est un ajout futur
 * PUREMENT ADDITIF (AD4) — ne PAS l'introduire maintenant (généralité
 * spéculative = dette). Point d'extension documenté, pas codé : le jour venu,
 * `emits` défautera à `axis`.
 *
 * Source unique du vocabulaire d'axe : `src/types/fiche.ts` ré-exporte `Axis`.
 * On dit `'geographic'` partout — JAMAIS `'geo'`.
 *
 * Un 4ᵉ axe (ex. `'validation'`) entre comme simple valeur supplémentaire de
 * cette union : ZÉRO refonte de `isFilterableInContext` (CS3, prouvé en test).
 */
export type Axis = 'temporal' | 'taxonomic' | 'geographic' | 'none'

/** Contexte de fiche où une visualisation peut être rendue. */
export type FicheContext = 'territoire' | 'espece' | 'taxon'

export interface VisuDescriptor {
  /** Identité de la visu (statKey fiche, ou clé du registre territoire). */
  key: string
  /**
   * Discriminante de rendu — déjà obligatoire dans le registre territoire
   * (`StatDefinition.kind`). Source des `kind` territoire : `STATS_REGISTRY`.
   *
   * `'editorial'` (prep-postEpic15-3 / C1) = SUR-ENSEMBLE du `kind` territoire :
   * un bloc éditorial (À propos, Position taxo, En quelques mots) ne se rend PAS
   * comme un chart Nivo (pas de `DashboardErrorBoundary`/`resolveMargin`) →
   * `kind` répond « comment ça se rend », orthogonal à « qui pilote » (les flags
   * `userToggleable`/`adminControllable` de `FicheVisuEntry`). INVARIANT testé :
   * le registre TERRITOIRE ne produit JAMAIS `kind:'editorial'`.
   */
  kind: 'chart' | 'table' | 'kpi' | 'map' | 'editorial'
  /** Axe de rendu = axe d'émission au clic (AD3). */
  axis: Axis
  /** Contextes où la visu a du sens (réutilisation par déclaration). */
  contexts: FicheContext[]
  // emits?: Axis  ← PAS maintenant (AD4) : défautera à `axis` le jour où rendu ≠ émission.
}

/**
 * Entrée du registre FICHE (prep-postEpic15-3) = `VisuDescriptor` + modèle de
 * contrôle à 2 NIVEAUX (décision PO 2026-06-10, figée). Deux flags ORTHOGONAUX
 * (pas un enum mono-valué) parce qu'une stat analytique est à la fois
 * toggleable-utilisateur ET pilotable-admin : les audiences coexistent sur la
 * même entrée. L'anti-combinaison-morte passe par INV-1 (test), pas par le type.
 *
 * Invariants (testés ici, posés en paramétrique par 15-prep-4) :
 *  - INV-1 (anti-entrée morte) : `userToggleable || adminControllable === true`.
 *  - INV-2 (éditorial)        : `kind === 'editorial' ⟹ !userToggleable`.
 *
 * Le contrat partagé `ToggleableVisu` (fiche + territoire) est EXTRAIT en
 * 15-prep-4 — ici on garde un type fiche-spécifique (pas de fusion physique des
 * registres : contrat ≠ fusion).
 */
export interface FicheVisuEntry extends VisuDescriptor {
  /**
   * Icône lucide (clé de `STAT_ICON_REGISTRY`) affichée devant le titre de section
   * (parité TERRITOIRE — story prep-postepic16-10, écart 3). SEAM des clés FICHE-NATIVES
   * (Option B) : une clé hors `STATS_REGISTRY` (ex. `fiche.accumulationObs`) n'a pas
   * d'icône via `FICHE_STAT_ICON` ; elle DOIT donc la déclarer ici pour que
   * `FichePromotedChartCard` la résolve par fallback natif→territoire. Absente ⇒ pas d'icône.
   */
  icon?: string
  /** Couleur de l'icône (défaut câblage `var(--color-accent)`). */
  iconColor?: string
  /** Apparaît dans le chipset utilisateur (X visible) ? */
  userToggleable: boolean
  /** Pilotable par tenant admin (Epic 12 / AD10) ? */
  adminControllable: boolean
  /** État initial si non overridé (lu par les 2 niveaux : seed user + futur admin). */
  defaultVisible: boolean
  /**
   * Représentation LISIBLE À FAIBLE VOLUME (story 18-1) — crochet DÉCLARATIF
   * par-représentation. Sous le seuil « données limitées » (`DONNEES_LIMITEES_THRESHOLD`),
   * le fallback `<DonneesLimitees>` masque la famille analytique (un chart sur 2 obs donne
   * un faux signal), MAIS une visu flaggée ici reste rendue : pour une espèce rare, les
   * quelques points de la carte sont l'information la plus précieuse.
   *
   * Le fallback ne code AUCUN `if (carte)` en dur : il consulte la LISTE dérivée de ce flag
   * (`ficheLowVolumeReadableKeys`). Ajouter une autre représentation lisible à faible volume
   * (tableau brut, mini-timeline…) = poser ce flag, ZÉRO branche supplémentaire dans le
   * fallback. C'est le point d'extension que la finition par-représentation (Phase 4 du
   * cadrage Epic 18) GÉNÉRALISE — elle n'a pas à le réécrire. Absent ⇒ `false` (masqué sous le seuil).
   */
  lowVolumeReadable?: boolean
  /**
   * Largeur de rendu (face-à-face half/full, primitive `insertStatIntoOrder`).
   * Le mix half/full fiche diffère du territoire — on ne copie pas aveuglément la
   * règle (D3/C7). Le face-à-face est désormais ACTIVÉ, mais BORNÉ au duo issu de
   * la scission Epic 16 A.8 : `fiche.repartitionMonde` + `fiche.galeriePhotos` sont
   * `'half'` (rendu côte à côte / pleine largeur résolu par `FicheEnQuelquesMotsDuo`,
   * cf. `getColSpan` de `ZoneDashboards`) ; tout le reste est `'full'`. La
   * généralisation du `getColSpan` à l'ensemble RÉSOLU complet (entrelacement avec
   * l'ordre admin + autres half futures) reste une itération future (story 16-7).
   */
  width: 'half' | 'full'
  /** Libellé humain (chipset utilisateur + titres de section). */
  label: string
  /**
   * DÉFAUT MÉTIER du seuil de rang (story backlog-fiche-admin-seuil-rang-visu, T3/AC1) —
   * « à partir de quel rang taxonomique cette visu a du sens » (ex. un classement de
   * familles → `'ordre'` : dégénéré sur une fiche famille). C'est la VÉRITÉ MÉTIER
   * universelle de la visu, écrasable par tenant via `visu_config.min_rang[key]` (AC2).
   * ABSENT ⇒ visible à tous les rangs (restriction OPT-IN, jamais de masquage par surprise).
   * Le SENS n'a PAS de défaut registry : constante système `'haut'` + override admin pur
   * (`min_rang_sens`) — l'inversion est une exception éditoriale rare, pas une propriété
   * intrinsèque de la visu. Résolu via `ficheVisuMinRang` → `passesRangThresholdGate`.
   */
  minRang?: TaxonRangSupra
  /**
   * Défaut de CONTENU info FICHE (Méthode/Intérêt) — story 19-15, AC5/AC7. Les visus
   * FICHE-NATIVES (`fiche.*`) n'ont pas de `StatDefinition` territoire d'où dériver un texte :
   * leur défaut vit ICI, au lieu de déclaration (D6), et est projeté dans le contrat partagé
   * via `FICHE_TOGGLEABLE`. Lu par `resolveStatInfo(key, 'fiche')`. Absent ⇒ pas de défaut
   * (bouton « i » masqué tant qu'aucun override DB — fallback gracieux, jamais d'écran vide).
   */
  info?: StatInfo
  /**
   * Origine de la Vue tableau (story `backlog-vue-tableau-1`, D1-3). OBLIGATOIRE, comme au registre
   * territoire : `projetee` (mesure et dimension pour `projeterTable`), `liste` (`kind: 'table'`),
   * `exemptee` avec sa raison, `absente` transitoire. Les clés PROMUES portent le leur dans
   * `FICHE_PLACEMENT`. Verrou : `src/lib/statsRegistry/__tests__/descripteurTable.test.ts`.
   */
  table: DescripteurTable
}

/**
 * Profil d'un contexte : les axes ANCRÉS, c.-à-d. déjà fixés par le contexte
 * (regarder UN territoire ancre la géographie ; regarder UN taxon ancre la
 * taxonomie). Un axe ancré n'est pas filtrable.
 */
export interface ContextProfile {
  anchored: Axis[]
}

/**
 * Plage d'années filtrable de la fiche (prep-postEpic15-6, DR6). Bornes ouvertes
 * par `null` : `{ min: 2000, max: null }` = « depuis 2000 », `{ min: null, max: 2010 }`
 * = « jusque 2010 ». Champ porté par `FicheFilterState.annee` ET payload de
 * l'événement de plage `{ axis: 'annee' }` (`src/types/fiche.ts`).
 */
export interface FicheAnneeRange {
  min: number | null
  max: number | null
}

/**
 * Colonne taxonomique CIBLÉE par l'axe `taxo` (story 18-9, verdict ÉTAPE 0 — Option B).
 *
 * L'axe `taxo` 17-5 filtrait toujours le **sous-niveau immédiat** du rang de la fiche
 * (`ficheTaxoSubgroupKey` : regne→phylum, …, famille→`nom_valide`), posé par le dropdown
 * « Affiner sous ce taxon ». Un clic de DRILL-DOWN sur un nœud sunburst/treemap peut viser
 * un niveau qui ne coïncide PAS avec ce sous-niveau (`SunburstTaxonomiquePresentation` émet
 * `ordre` ET `famille`). On GÉNÉRALISE donc l'axe en `(colonne, valeur)` : ce qualificatif
 * OPTIONNEL porte la colonne ciblée. ABSENT/null ⇒ chemin dropdown inchangé (sous-niveau
 * immédiat) → **rétro-compat dure 17-5** (single exclusif + anti-zéro `domain` préservés).
 *
 * Whitelist = colonnes taxonomiques de `ObservationFiltrableRow` (17-2) — domaine naturel,
 * PAS spéculatif (AD4). `nom_valide` est le cas terminal (sous-niveau de `famille`, genre
 * absent — D1/Q4).
 *
 * `TAXO_FILTER_COLS` est la forme RUNTIME (source unique) : whitelist de validation
 * serveur (story opt-in #1, T1) pour interpoler l'axe `taxo` en SQL (`{col} = $N`) sans
 * jamais faire confiance au paramètre HTTP. Toutes ces valeurs sont des colonnes réelles
 * dénormalisées des VMs `observatoire_*` (grain commun) → sûres à interpoler une fois
 * validées contre cette liste.
 */
export const TAXO_FILTER_COLS = ['regne', 'phylum', 'classe', 'ordre', 'famille', 'nom_valide'] as const

export type TaxoFilterCol = (typeof TAXO_FILTER_COLS)[number]

/** Garde de type runtime : `v` est-il une colonne taxo whitelistée (story opt-in #1) ? */
export function isTaxoFilterCol(v: string): v is TaxoFilterCol {
  return (TAXO_FILTER_COLS as readonly string[]).includes(v)
}

/**
 * État de filtre PUR de la fiche, keyé sur l'AXE (story 15-6). Divergence ASSUMÉE
 * vs `FilterState` territoire (CS4 : élargir `FilterState` est INTERDIT — la fiche
 * a son propre vocabulaire d'axe). Multi-valeurs par axe (OR intra-axe via
 * `isValueInFilter`, AND inter-axes) :
 *  - `temporal`   : mois (`mois_obs`) sélectionnés — la phéno est la seule visu
 *                   temporelle émettrice (AD3 / `FICHE_VISU_REGISTRY`).
 *  - `geographic` : codes territoire (`code_zone`) sélectionnés (top territoires + carte).
 *  - `annee`      : plage d'années (`an_obs`) — 3ᵉ champ ADDITIF (DR6, prep-postEpic15-6).
 *                   PAS une extension de `temporal` : le mois est un toggle DISCRET
 *                   (`toggleMultiValue` / `isValueInFilter`), l'année une PLAGE CONTINUE
 *                   (bornes min/max). Les fusionner casserait le pattern toggle.
 *                   Optionnel (extension strictement additive) : absent ou `null` = pas
 *                   de filtre année. C'est la **BORNE** de cadrage (« Depuis 2000 »),
 *                   JAMAIS écrite par un clic chart (slider barre / défaut admin seuls) —
 *                   miroir `anneeDebut`/`anneeFin` territoire (prep-postepic16-10).
 *  - `selectedAnnees` : **SET multi-cliqué** d'années (`an_obs`) — miroir `selectedAnnee`
 *                   territoire (4ᵉ champ ADDITIF, prep-postepic16-10). DISTINCT de la borne :
 *                   toggle DISCRET cumulatif (clic empile/retire via `toggleMultiValue`),
 *                   surligne les années cliquées et filtre la page. Un range `{min,max}` ne
 *                   peut PAS porter `{2018, 2021}` non-contigus → vrai set. Optionnel : absent
 *                   ou `[]` = aucune sélection (comportement strictement identique à avant le
 *                   split). OR intra-axe via `isValueInFilter` (parité `temporal`/`geographic`).
 *
 * Les noms de champs = les valeurs de `FicheFilterAxis` (`src/types/fiche.ts`) →
 * `reduceFicheFilterEvent` route `event.axis` directement vers le champ homonyme
 * (`'anneeSelect'` → `selectedAnnees`).
 *
 * Axes grain-ligne (story 17-5, Q2 — 3 champs PLATS, jamais un sous-objet `statuts`) :
 *  - `taxo`                : axe `single` (partition hiérarchique — un sous-groupe
 *                            exclusif sous le périmètre). FORME `string[]` à 1 élément
 *                            (jamais le scalaire nu) pour que `filterRowsExcludingAxis`
 *                            reste mode-agnostique (AC-9.4) ; défaut « toute la famille »
 *                            = `null`. Granularité variable selon le rang de la fiche
 *                            (`famille` → espèce, le genre étant absent — Q4).
 *  - `listeRouge`          : axe `multi` (catégories LR non-exclusives) — joint au
 *                            grain-ligne via `statutsParEspece[row.cd_ref].lrCode`.
 *  - `statutReglementaire` : axe `multi` (tags réglementaires non-exclusifs) — joint
 *                            via `statutsParEspece[row.cd_ref]` (protégé / ZNIEFF).
 *
 * Divergence ASSUMÉE vs `FilterState` territoire (CS4) : ces axes n'existent que sur
 * la matière grain-ligne `ObservationFiltrableRow` (17-2), absente de l'UNION Phase 1.
 * Optionnels (extension strictement additive) : absent/`null`/`[]` = axe non contraint
 * — n'altère PAS la garde `donneesLimitees` à l'état non filtré (non-régression A.8).
 */
export interface FicheFilterState {
  temporal: number | number[] | null
  geographic: string | string[] | null
  /**
   * Type de territoire des codes de `geographic` (story `backlog-filtres-especes-8-lieu-pluriel-fiche`,
   * AC1/AC2) : `com`, `epci`, `znieff`… UN SEUL type par sélection (une seule VM). QUALIFICATIF de
   * `geographic`, jamais une contrainte autonome (comme `taxoCol` pour `taxo`) : il n'entre dans
   * aucune garde « vide ». Posé par le lien partagé (`type_lieu`), le typeahead et l'héritage de
   * l'accueil ; vidé avec le lieu. Absent ⇒ le type se déduit de la matière (`availableTerritoires`),
   * comportement d'avant la story. Il fait foi là où la matière de zone manque (fiche `tooLarge`).
   */
  typeLieu?: string | null
  annee?: FicheAnneeRange | null
  selectedAnnees?: number[]
  taxo?: string[] | null
  /**
   * Colonne taxonomique que vise le set `taxo` courant (story 18-9, Option B). Absent/null
   * ⇒ chemin dropdown 17-5 (sous-niveau immédiat du rang). Posé (`'ordre'`/`'famille'`/…)
   * par un clic de drill-down chart : l'accesseur `ficheTaxoAccessor` route alors sur cette
   * colonne au lieu du sous-niveau immédiat. QUALIFICATIF du set `taxo`, jamais une contrainte
   * autonome : l'axe est vide ⟺ `taxo` est vide (taxoCol n'entre PAS dans les gardes vide/reset).
   */
  taxoCol?: TaxoFilterCol | null
  listeRouge?: string | string[] | null
  statutReglementaire?: string | string[] | null
  /**
   * Axe `groupe` (`group2_inpn`) — story 18-9, mode `multi` (miroir `selectedGroup2 ∈
   * MULTI_FILTERS` territoire). Divergence ASSUMÉE vs `FilterState` territoire (CS4). N'existe
   * que sur la matière grain-ligne (`group2_inpn` injecté via `ficheGroupeAccessor`) — absent
   * de l'UNION Phase 1. Optionnel/additif : absent/`null`/`[]` = axe non contraint (n'altère
   * PAS la garde `donneesLimitees` A.8 à l'état non filtré). OR intra-axe via `isValueInFilter`.
   */
  groupe?: string | string[] | null
  /**
   * Exclusion de l'ANNÉE EN COURS (incomplète) — story 18-29, P16. Miroir EXACT du
   * `FilterState.excludeIncompleteYear` territoire ([adminSlice.ts:62] / [filterUtils.ts:101]),
   * porté ici pour que la fiche respecte le même flag admin `features.show_incomplete_year`.
   * NON un filtre utilisateur : c'est une CONTRAINTE DE CADRAGE admin sur l'univers observable
   * (D4) — dérivée à l'init (`!(show_incomplete_year === true)`) le long du seam `defautAnneeDebut`,
   * JAMAIS via `adminSlice` (isolation store, AD1/CS4), et PRÉSERVÉE par `reset()`.
   *
   * `true`  ⇒ `ficheBaseUniverse` retire les rows `an_obs >= currentYear` (chokepoint → KPI /
   *           charts / slider héritent) ; PAS de pastille (rien d'incomplet montré).
   * `false` ⇒ l'année en cours est incluse + pastille `showPartialYearPill` sur les reps à axe année.
   *
   * Optionnel pour la rétro-compat des fixtures pures (absent/`undefined` ⇒ AUCUNE exclusion :
   * `ficheBaseUniverse` n'exclut que sur `=== true`). En PRODUCTION le store le pose TOUJOURS
   * (dérivation d'init, défaut sûr `true` = aligné `DEFAULT_ADMIN_CONFIG.features.show_incomplete_year=false`).
   */
  excludeIncompleteYear?: boolean
  /**
   * Périmètre de la fiche ESPÈCE (story `backlog-fiche-espece-perimetre-sous-especes`, D1/D2) :
   * l'espèce seule (défaut) ou l'espèce avec ses sous-espèces. Absent ⇒ `'seule'`.
   *
   * ⚠️ Ce n'est pas un axe de RESTRICTION des lignes : aucun `filterRows` ne le lit. Il change la
   * MATIÈRE (le serveur rend le groupe, `sse=1`) et se comporte pour le reste comme un filtre
   * utilisateur (pastille, « Tout effacer », lien « Vue filtrée », gardes « vide »). Jamais posé sur
   * une fiche taxon ni sur une fiche sans sous-espèce (la restauration d'URL l'y ignore).
   */
  perimetreEspece?: PerimetreEspece
}

/**
 * Matière agrégée (story 15-5) sur laquelle le moteur filtre : l'UNION cross-VM
 * pré-agrégée au grain `(type_territoire × code_zone × an_obs × mois_obs)`. Le
 * `kpi.nb_obs` vient du hook fetch (`useFicheEspeceData` / `useFicheTaxonData`),
 * HORS du moteur pur — d'où la signature `deriveFiltreSansObservation(rows, state, distinct)`
 * sans `kpi` (la garde A.8 se lit sur le KPI, dans `useFicheDerivedData`).
 */
export interface FicheDataShape {
  rows: TerritoireBreakdownRow[]
}
