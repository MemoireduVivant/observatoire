// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Types partagés pour les payloads des routes `/api/taxons/[rang]/[cd_ref]/*`
 * (Epic 9 — fiches taxon supra). Story 9-4 (architecture §4).
 *
 * Namespace **distinct** de `@/types/fiche-espece` (Epic 8). Les routes taxon
 * agrègent les observations de **toute la descendance** d'un taxon supra
 * (règne…famille) au grain « ensemble des espèces du taxon ». Le KPI
 * `nb_communes` de la fiche espèce devient ici `nb_especes`
 * (`COUNT(DISTINCT cd_ref)`), seule différence structurelle du payload stats.
 *
 * Ces types sont consommés côté serveur (route handlers), et plus tard par le
 * hook `useFicheTaxonData` (Story 9-7) et `TaxonEspecesTable` (Story 9-8).
 */

/**
 * Payload `/api/taxons/{rang}/{cd_ref}/stats`.
 *
 * `nb_especes = COUNT(DISTINCT cd_ref)` sur la descendance — remplace le
 * `nb_communes` de la fiche espèce. `nb_zones` = nombre de zones distinctes du
 * grain KPI (communes, via `observatoire_commune`).
 */
export interface TaxonStatsKpi {
  nb_obs: number
  nb_especes: number
  an_min: number | null
  an_max: number | null
  nb_zones: number
}

export interface TaxonStatsPhenoPoint {
  mois_obs: number
  nb_obs: number
}

/**
 * Point d'évolution annuelle (Epic 16, story 16-1) — grain `(an_obs)` issu de la
 * VM `observatoire_*`. `nb_especes = COUNT(DISTINCT cd_ref)` par année sert
 * `richesseAnnuelle` (taxon-only ; côté espèce le champ est trivialement 1).
 */
export interface TaxonStatsAnnuelPoint {
  an_obs: number
  nb_obs: number
  nb_especes: number
}

/**
 * Point « rythme de découverte » (story 18-58) — grain `(premier_an)` : nombre de NOUVELLES
 * espèces dont la première année observée (`MIN(an_obs)` PAR `cd_ref`, within-window) tombe cette
 * année-là. Forme distincte de `TaxonStatsAnnuelPoint` (pas de `nb_obs` — la métrique est un
 * comptage d'espèces à leur primeur, taxon-only).
 */
export interface TaxonStatsDecouvertePoint {
  an_obs: number
  nb_especes: number
}

/**
 * Point phéno annualisée (Epic 16, story 16-1) — grain `(an_obs × mois_obs)`,
 * miroir territoire de `/api/territoires/pheno-annuel`.
 */
export interface TaxonStatsAnMoisPoint {
  an_obs: number
  mois_obs: number
  nb_obs: number
}

export interface TaxonStatsPayload {
  kpi: TaxonStatsKpi
  pheno: TaxonStatsPhenoPoint[]
  /** Évolution annuelle `(an_obs)` — story 16-1. Fallback gracieux `[]` si VM absente. */
  annuel: TaxonStatsAnnuelPoint[]
  /**
   * Rythme de découverte `(premier_an)` — story 18-58, taxon-only. Première année par `cd_ref`
   * (`MIN(an_obs)` within-window), comptée par primeur. Repli server-backed du chart
   * `decouvertesAnnuelles` en mode dégradé volume. Fallback gracieux `[]` si VM absente.
   */
  decouvertes: TaxonStatsDecouvertePoint[]
  /** Phéno annualisée `(an_obs × mois_obs)` — story 16-1. Fallback gracieux `[]`. */
  anMois: TaxonStatsAnMoisPoint[]
  /**
   * Drapeau « données trop volumineuses » (Epic 17, story 17-2 — AC-2.3). Dérivé
   * serveur de `kpi.nb_obs ≥ DONNEES_TROP_VOLUMINEUSES_THRESHOLD` — pertinent
   * surtout côté taxon supra (les grands rangs dépassent largement le seuil). Posé
   * **ici** (additif) pour que le client (câblage 17-5) dégrade **avant** de fetch
   * le gros dataset `/observations-filtrables`. Aucun fetch déclenché ici.
   */
  donneesVolumineuses: boolean
}

/**
 * Point journalier (Epic 16, story 16-1), grain `(jour)` des observations diffusées
 * (VM `observatoire_calendrier_densite`, repli sur la couche), servi par la route lazy `/journalier`.
 */
export interface TaxonJournalierPoint {
  date_iso: string
  nb_obs: number
}

export interface TaxonJournalierPayload {
  journalier: TaxonJournalierPoint[]
}

/**
 * Une espèce descendante présente sur le territoire (bloc D2, Story 9-8).
 * `lrCode`/`protege`/`znieff` sont dérivés serveur des statuts BDC.
 */
export interface TaxonEspeceItem {
  cd_ref: string
  nom_vern: string | null
  nom_valide: string | null
  group2_inpn: string | null
  nb_obs: number
  /** Code Liste Rouge le plus critique (CR/EN/VU/NT/LC/DD/NA/NE…) ou null. */
  lrCode: string | null
  protege: boolean
  znieff: boolean
}

/**
 * Statuts agrégés de la descendance (bandeau anti-max, Story 9-7).
 *
 * « Sous statut LR » (`nbLR`) = espèces dont le code LR ∈ `LR_STATUT_CATEGORIES`
 * (`especeStatuts.ts`) = **disparues** {EX, EW, RE, CR*} + **menacées** {CR, EN,
 * VU, NT} (hypothèse **M3**, UX §5.2). À confirmer avant figement
 * définitif ; un basculement vers « menacées seules » (CR+EN+VU) ne touche que
 * `LR_MENACE_CATEGORIES`.
 *
 * ⚠️ Le volet « disparues » n'est pas décoratif (revue `backlog-statuts-c1`) :
 * depuis que ces 4 codes ont un rang fini, `classifyStatuts` peut retenir `RE`
 * là où il retenait `NT`. Compter sur M3 seule ferait **baisser** `nbLR` parce
 * qu'on a corrigé la gravité.
 */
export interface TaxonStatutsAgreges {
  nbTotal: number
  nbLR: number
  /** Décompte par catégorie LR présente (CR, EN, VU, NT, LC, DD…). */
  parCategorie: Record<string, number>
  nbProtegees: number
  nbZnieff: number
}

export interface TaxonEspecesPayload {
  especes: TaxonEspeceItem[]
  statutsAgreges: TaxonStatutsAgreges
}

/**
 * Année de présence d'une espèce dans la VM `observatoire_*` (cellule du cube).
 * `nb_obs` est conservé pour d'éventuelles marginales pondérées, mais la richesse
 * des stats statuts reste `COUNT(DISTINCT cd_ref)` — jamais une somme de `nb_obs`.
 */
export interface TaxonStatutCubeAnnee {
  an_obs: number
  nb_obs: number
}

/**
 * Une espèce résolue de la descendance, au **grain le plus fin** du cube statuts
 * (Epic 16, story 16-2). **Une ligne par `cd_ref`** portant son groupe, son
 * statut classé (LR / réglementaire / ZNIEFF déterminante) et la liste de ses
 * années de présence.
 *
 * Cette forme (lignes par espèce, et **non** cellules pré-agrégées) est décisive :
 * elle préserve l'identité `cd_ref` pour que **toute marginale
 * `COUNT(DISTINCT cd_ref)` reste exacte côté client** — le `COUNT(DISTINCT)`
 * n'étant PAS additif à travers la dimension année (une espèce CR présente en
 * 2010 et 2011 compte 1 dans le total « espèces CR » mais apparaît dans 2 points
 * de `bumpStatutsLR`).
 */
export interface TaxonStatutCubeEspece {
  cd_ref: string
  /**
   * [20-2b] Espèce repliée (sous-espèce → espèce parente, `cd_ref_sp`).
   *
   * ⚠️ TROIS états, jamais deux (backlog-comptage-especes-rangs-supra) :
   * `undefined` = cube servi sans la colonne (VM/instance antérieure) ⇒ repli gracieux
   * sur `cd_ref` ; `null` = le taxon n'est PAS une espèce (genre, famille…) ⇒ non
   * comptable ; valeur = espèce repliée. Toujours passer par `especeKey()` de
   * `src/lib/especeComptable.ts` — jamais `cd_ref_sp ?? cd_ref`, qui confond les deux
   * premiers. Le STATUT, lui, reste lu sur le `cd_ref` réel (INV-004).
   */
  cd_ref_sp?: string | null
  /** Groupe INPN (`group2_inpn`, ex. `'Mammifères'`) — dimension `groupe` du cube. */
  group2_inpn: string | null
  /** Code Liste Rouge le plus critique (CR/EN/VU/NT/LC/DD/NA/NE…) ou null. */
  lrCode: string | null
  /** Protégée (protection nationale / conventions) — dimension `statut_regl`. */
  protege: boolean
  /** ZNIEFF déterminante — dimension `statut_regl`. */
  znieff: boolean
  /** Années de présence dans la VM (dimension `année` du cube). */
  annees: TaxonStatutCubeAnnee[]
}

/**
 * Payload `/api/taxons/{rang}/{cd_ref}/statuts` — **le cube statuts** de la
 * descendance d'un taxon (Epic 16, story 16-2, insight A.12 « socle mutualisé »).
 *
 * Une seule route alimente six stats conservation/statuts (`listesRouges`,
 * `waffleStatuts`, `statutsReglementaires`, `sankeyGroupesStatuts`,
 * `bumpStatutsLR`, et le versant statut-croisé de `richesseAnnuelle`) :
 * **chaque composant n'est qu'une marginale/projection côté client** sur ce cube
 * (câblage 16-5/16-6/16-7). Espèce = pas de descendance → pas de cube
 * (statuts = badge inline, 16-9).
 */
export interface TaxonStatutsCubePayload {
  especes: TaxonStatutCubeEspece[]
}

/**
 * Une espèce résolue de la descendance, au **grain le plus fin** du cube
 * structure (Epic 16, story 16-3, insight A.12 « socle mutualisé »). **Une ligne
 * par `cd_ref`** portant sa **chaîne d'ascendance taxonomique dénormalisée**
 * (`group2_inpn`/`famille`/`ordre`/`classe`/`phylum`/`regne`, déjà présentes dans
 * la VM `observatoire_*`, cf. docs/sql-geonature.md) et la liste de ses années
 * de présence.
 *
 * Cette forme (lignes par espèce, et **non** cellules pré-agrégées `(famille ×
 * année)`) est décisive : elle préserve l'identité `cd_ref` pour que **toute
 * marginale reste exacte côté client** — la richesse famille `COUNT(DISTINCT
 * cd_ref)` (non additive sur l'année), le `premier_an`/`dernier_an` par espèce
 * (`MIN`/`MAX(annees.an_obs)` pour `accumulationCurve`/`decouvertesAnnuelles`/
 * `funnelFraicheur`), et le **nest hiérarchique** `regne → … → famille → espèce`
 * de `sunburstTaxo`/`treemapTaxo` (rollup pur des colonnes d'ascendance).
 */
export interface TaxonStructureEspece {
  cd_ref: string
  /**
   * [20-2b] Espèce repliée (sous-espèce → espèce parente, `cd_ref_sp`). Contrat à trois
   * états identique à `TaxonStatutCubeEspece.cd_ref_sp` — lire par `especeKey()`.
   * Consommé par le repli cube du scatter richesse / classement familles.
   */
  cd_ref_sp?: string | null
  nom_valide: string | null
  nom_vern: string | null
  /** Groupe INPN (`group2_inpn`, ex. `'Oiseaux'`) — maille de `radarComparaison`. */
  group2_inpn: string | null
  /** Famille — maille de `bumpFamilles`/`areaBumpFamilles`/`scatterRichesse`. */
  famille: string | null
  ordre: string | null
  classe: string | null
  phylum: string | null
  regne: string | null
  /** Années de présence dans la VM (dimension `année` du cube). */
  annees: { an_obs: number; nb_obs: number }[]
}

/**
 * Point de saisonnalité par groupe (Epic 16, story 16-3) — grain `(mois ×
 * group2_inpn)`. **Sibling aggregate explicitement distinct** du cube par-espèce :
 * ce dernier est année-grainé (`an_obs`), pas mois-grainé → la saisonnalité n'en
 * est **pas** une marginale, c'est une 2ᵉ passe SQL dédiée (`heatmapGroupe`,
 * A.12 « source phéno distincte »).
 */
export interface TaxonSaisonGroupePoint {
  mois_obs: number
  group2_inpn: string
  nb_obs: number
  /**
   * Ascendance dénormalisée (S0, ADR-18Cx-01) — le cube serveur les **renseigne
   * toujours** au grain `(mois × group2 × ordre × famille)`. **Optionnels** car
   * `heatmapPointsFromRows` (crossFilterDerive.ts) **retourne** ce type en
   * ré-agrégeant au grain `(mois × group2)`, où ordre/famille n'existent pas :
   * les rendre requis casserait ce chemin grain (frontière S0 ↔ re-dérive S2/S3).
   */
  ordre?: string | null
  famille?: string | null
}

/**
 * Payload `/api/taxons/{rang}/{cd_ref}/structure` — **le cube structure** de la
 * descendance d'un taxon (Epic 16, story 16-3, insight A.12 « socle mutualisé »).
 *
 * Une seule route alimente les douze stats de structure/composition
 * (`scatterRichesse`, `swarmplotEspeces`, `radarComparaison`, `bumpFamilles`,
 * `areaBumpFamilles`, `topEspeces`, `accumulationCurve`, `decouvertesAnnuelles`,
 * `funnelFraicheur` taxon, `heatmapGroupe`, `sunburstTaxo`, `treemapTaxo`) :
 * **chaque composant n'est qu'une marginale/projection côté client** sur ce cube
 * (câblage 16-6/16-7) — y compris la **hiérarchie radiale**, un rollup des
 * colonnes d'ascendance déjà dénormalisées (garde A.12 levée : pas de route ni de
 * transfo SQL dédiée). Espèce = pas de descendance → pas de structure interne
 * (corollaire A.4 « zéro Espèce seule »).
 */
export interface TaxonStructureCubePayload {
  especes: TaxonStructureEspece[]
  saisonnaliteGroupe: TaxonSaisonGroupePoint[]
}
