// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Types partagés pour les payloads API des routes `/api/especes/[cd_ref]/*`.
 *
 * Story 8-1 (architecture §4). Définis ici pour être partagés entre routes
 * serveur, hook client et composants. Stats enrichi Story 8-6.
 */

/**
 * cd_ref des rangs ancêtres (null si non résolu). Ajouté Story 9-3 pour rendre
 * le fil d'Ariane de la fiche espèce cliquable (`/taxon/{rang}/{cd_ref}`).
 */
export interface CdRefAncetres {
  regne: number | null
  phylum: number | null
  classe: number | null
  ordre: number | null
  famille: number | null
}

export interface EspeceIdentiteTaxRef {
  cd_ref: string
  lb_nom: string
  nom_complet: string
  nom_vern: string | null
  lb_auteur: string | null
  group1_inpn: string | null
  group2_inpn: string | null
  regne: string | null
  phylum: string | null
  classe: string | null
  ordre: string | null
  famille: string | null
  genre: string | null  // ajouté Story 8-4 — split_part(lb_nom, ' ', 1), NULLIF trim (pas de colonne native taxref.genre lue)
  cdRefAncetres: CdRefAncetres  // ajouté Story 9-3 (additif) — fil d'Ariane cliquable
}

export interface EspeceStatutBdc {
  cd_type_statut: string
  code_statut: string
  label_statut: string
  cd_sig: string | null
  lb_type_statut: string
  regroupement_type: string | null
  /**
   * Colonnes du bloc statuts de la fiche (story `backlog-statuts-s3`).
   *
   * ⚠️ **OPTIONNELLES, et ce n'est pas de la timidité de typage** : les mêmes lignes de
   * statut sont fabriquées par plusieurs surfaces (catalogue, cubes, tests de
   * caractérisation) dont aucune n'a besoin de ces six champs. Les rendre requises
   * casserait tous ces call-sites à la compilation pour une information qu'ils n'affichent
   * pas. Structurellement compatible avec `LigneStatut` (S1), dont tous les champs le sont
   * pour la même raison.
   *
   * ⚠️ Corollaire pour qui les consomme : `undefined` (le feed ne porte pas la colonne)
   * n'est PAS `null` (la base n'a pas la valeur). Les helpers de `statutsBloc.ts` rendent
   * `null` dans les deux cas — le bloc affiche moins, il n'affiche jamais faux.
   */
  rq_statut?: string | null
  /** ⚠️ TEXTE, jamais `number` : segment d'identité de ligne (S1, `cleLigneStatut`). */
  cd_doc?: string | null
  full_citation?: string | null
  doc_url?: string | null
  niveau_admin?: string | null
  cd_iso3166_2?: string | null
}

/**
 * Périmètre de la fiche espèce (story `backlog-fiche-espece-perimetre-sous-especes`, D9) : ce que
 * la fiche sait d'elle-même pour proposer (ou non) le choix « avec ses sous-espèces ».
 */
export interface PerimetreEspeceIdentite {
  /** La fiche est celle d'une SOUS-ESPÈCE (catalogue : `cd_ref_sp ≠ cd_ref`) : ni bloc ni choix. */
  est_sous_espece: boolean
  /** Espèce de rattachement (elle-même, ou la parente d'une sous-espèce) ; `null` hors catalogue. */
  cd_ref_sp: number | null
  /** Sous-espèces OBSERVÉES sur le territoire entier (0 sur une sous-espèce). Décide la présence du bloc. */
  nb_sous_especes: number
}

export interface EspeceIdentitePayload {
  identite: EspeceIdentiteTaxRef
  statuts: EspeceStatutBdc[]
  /**
   * Story `backlog-fiche-espece-perimetre-sous-especes` : ABSENT d'une réponse servie par un cache
   * d'avant la story, `null` si le catalogue manque : dans les deux cas ni bloc ni choix (la fiche
   * reste celle d'avant, jamais un choix qui ne servirait rien).
   */
  perimetre_espece?: PerimetreEspeceIdentite | null
}

/** Payload `/api/especes/[cd_ref]/stats` (Story 8-6). */
export interface EspeceStatsKpi {
  nb_obs: number
  nb_communes: number
  an_min: number | null
  an_max: number | null
}

export interface EspeceStatsPhenoPoint {
  mois_obs: number
  nb_obs: number
}

/**
 * Point d'évolution annuelle (Epic 16, story 16-1) — grain `(an_obs)` issu de
 * `observatoire_commune`. Pas de `nb_especes` côté espèce (mono-espèce, pas de
 * descendance) — voir `TaxonStatsAnnuelPoint` pour le pendant taxon.
 */
export interface EspeceStatsAnnuelPoint {
  an_obs: number
  nb_obs: number
}

/**
 * Point phéno annualisée (Epic 16, story 16-1) — grain `(an_obs × mois_obs)`,
 * miroir territoire de `/api/territoires/pheno-annuel`.
 */
export interface EspeceStatsAnMoisPoint {
  an_obs: number
  mois_obs: number
  nb_obs: number
}

export interface EspeceStatsPayload {
  kpi: EspeceStatsKpi
  pheno: EspeceStatsPhenoPoint[]
  /** Évolution annuelle `(an_obs)` — story 16-1. */
  annuel: EspeceStatsAnnuelPoint[]
  /** Phéno annualisée `(an_obs × mois_obs)` — story 16-1. */
  anMois: EspeceStatsAnMoisPoint[]
  /**
   * Drapeau « données trop volumineuses » (Epic 17, story 17-2 — AC-2.3). Dérivé
   * serveur de `kpi.nb_obs ≥ DONNEES_TROP_VOLUMINEUSES_THRESHOLD`. Posé **ici**
   * (additif) pour que le client (câblage 17-5) sache, **avant** de fetch le gros
   * dataset `/observations-filtrables`, qu'il doit conserver les filtres Phase 1
   * (lieu/mois/année) et désactiver les axes taxo/LR/réglementaire avec un libellé
   * honnête. Aucun fetch déclenché ici — seul le drapeau est exposé.
   */
  donneesVolumineuses: boolean
}

/**
 * Point journalier (Epic 16, story 16-1), grain `(jour)` des observations diffusées
 * (VM `observatoire_calendrier_densite`, repli sur la couche), servi par la route lazy `/journalier`.
 */
export interface EspeceJournalierPoint {
  date_iso: string
  nb_obs: number
}

export interface EspeceJournalierPayload {
  journalier: EspeceJournalierPoint[]
}

/**
 * Payload `/api/especes/[cd_ref]/observations` (Story 8-6 AC2).
 * Anonymisé par défaut (`observateur: 'Anonyme'`) — TODO policy data.
 */
export interface EspeceObservationItem {
  /** Place dans l'ordre servi (1 à n). La route ne rend pas l'identifiant de l'observation. */
  rang: number
  date: string | null
  an: number | null
  mois: number | null
  jour: number | null
  observateur: string
}

export interface EspeceObservationsPayload {
  observations: EspeceObservationItem[]
}

/**
 * Payload de `/api/especes/[cd_ref]/sous-especes` (lot comptage, D4). `groupe` = total de l'espèce
 * ET de ses sous-espèces, le chiffre que la card de `/especes` affiche ; `null` quand rien n'est
 * observé sous l'espèce, ou que la VM ne le porte pas.
 */
export interface SousEspecesPayload {
  sous_especes: {
    cd_ref: number
    nom_valide: string | null
    nom_vern: string | null
    nb_obs: number
    nb_communes: number
  }[]
  groupe: { nb_obs: number; nb_communes: number } | null
}
