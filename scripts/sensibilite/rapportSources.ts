// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Pré-vol des sources (story `backlog-sensibilite-8`, AC3 et AC4) : le noyau pur de
 * `scripts/sensibilite/preflight_sources.ts`. Code de fabrication : il nomme `sensi`, les types de
 * zone et les tables d'une base, ce que l'application ne fait jamais (hors de `src/`).
 *
 * La sonde lit les vues de contrat (`sensi.source_obs`), donc vaut pour une base `web` comme pour
 * une base `mdv`, AVANT toute construction de la couche. Elle ne bloque rien (D-R3) : elle dit ce
 * que la construction fera d'une source sans déclaration, d'une source non inscrite, d'une
 * déclaration `niveau_calcule` sans identifiant SINP, d'un floutage déclaré pour une observation
 * qui n'existe plus. Ce module transforme les lignes lues en rapport ; testé sans base.
 */

/** Une ligne par source vue dans `sensi.source_obs` (`id_source` NULL : source non inscrite). */
export interface LigneSource {
  id_source: number | null
  observations: number
  /** Observations qui portent un identifiant SINP (la clé du niveau calculé). */
  avec_sinp: number
  /** Traitement déclaré, NULL si la source n'a pas de déclaration. */
  traitement: string | null
}

export interface RapportSources {
  sources: LigneSource[]
  /** Sources inscrites sans déclaration : rien d'elles ne sera diffusé. */
  non_declarees: Array<{ id_source: number; observations: number }>
  /** Observations sans source inscrite (adaptateur `mdv` pas rejoué après un import). */
  non_inscrites: number
  /** Sources déclarées `niveau_calcule` dont des observations n'ont pas d'identifiant SINP (D8-7). */
  niveau_calcule_sans_sinp: Array<{ id_source: number; observations: number }>
  /** Lignes de `sensi.grain_declare_source` sans observation (réimport `mdv`). */
  grain_declare_orphelins: number
  avertissements: string[]
}

const nombre = (n: number) => n.toLocaleString('fr-FR')

export function rapportSources(lignes: LigneSource[], grainDeclareOrphelins: number): RapportSources {
  const sources = [...lignes].sort((a, b) => (a.id_source ?? -1) - (b.id_source ?? -1))
  const non_declarees = sources
    .filter((l): l is LigneSource & { id_source: number } => l.id_source !== null && l.traitement === null)
    .map((l) => ({ id_source: l.id_source, observations: l.observations }))
  const non_inscrites = sources.filter((l) => l.id_source === null).reduce((n, l) => n + l.observations, 0)
  const niveau_calcule_sans_sinp = sources
    .filter((l): l is LigneSource & { id_source: number } => l.id_source !== null && l.traitement === 'niveau_calcule' && l.avec_sinp < l.observations)
    .map((l) => ({ id_source: l.id_source, observations: l.observations - l.avec_sinp }))

  const avertissements: string[] = []
  for (const s of non_declarees) {
    avertissements.push(`Source n° ${s.id_source} : aucune déclaration, ${nombre(s.observations)} observation(s) ne seront pas diffusées.`)
  }
  if (non_inscrites > 0) {
    avertissements.push(
      `${nombre(non_inscrites)} observation(s) d'une source non inscrite : rejouer l'adaptateur (adaptateur_mdv.sql), puis déclarer la source.`,
    )
  }
  for (const s of niveau_calcule_sans_sinp) {
    avertissements.push(
      `Source n° ${s.id_source} déclarée niveau_calcule : ${nombre(s.observations)} observation(s) sans identifiant SINP, jamais diffusées (origine defaut).`,
    )
  }
  if (grainDeclareOrphelins > 0) {
    avertissements.push(
      `${nombre(grainDeclareOrphelins)} ligne(s) de sensi.grain_declare_source sans observation : un réimport a changé les identifiants, le floutage déclaré ne s'applique plus.`,
    )
  }
  return { sources, non_declarees, non_inscrites, niveau_calcule_sans_sinp, grain_declare_orphelins: grainDeclareOrphelins, avertissements }
}

// ── Inventaire d'une base `mdv` (AC4) ────────────────────────────────────────────────────────

/** Ce que la sonde relève d'une base `mdv`, par le catalogue puis par des comptes. */
export interface InventaireMdv {
  /** Relations présentes (`to_regclass`), par nom qualifié. */
  relations: Record<string, boolean>
  /** Zones de `mdv.ref_geo` par `type_code`. */
  ref_geo: Record<string, number>
  /** Rattachements de `mdv.cor_obs_areas` par `type_code`. */
  rattachements: Record<string, number>
  /** Observations par `source`. */
  sources: Record<string, number>
  observations: number
  is_sensitive_vrai: number
  gbif_id_vide: number
  /** SRID des colonnes géométriques (`geometry_columns`). */
  srid: Record<string, number>
}

/**
 * Relevé statique du DDL et des imports de `mdv-pipeline` (commit 9ce7bd2, lu le 2026-10-10 ;
 * `ref_geo` compté sur la base de production). La mesure se confronte à lui.
 */
export const RELEVE_STATIQUE_MDV = {
  relations: {
    'mdv.observation': true,
    'mdv.ref_geo': true,
    'mdv.cor_obs_areas': true,
    'gn_synthese.synthese': false,
    'ref_nomenclatures.t_nomenclatures': false,
  },
  ref_geo: { COM: 34877, EPCI: 1265, DEP: 101, REG: 18, M10: 9625 },
  rattaches: ['COM', 'EPCI', 'M10'],
  sources: ['GBIF'],
  is_sensitive_vrai: 0,
  srid: { 'mdv.observation.geom': 4326, 'mdv.ref_geo.geom': 4326 },
} as const

/** Types de zone dont la couche a besoin : unités de diffusion (`sensi.grain_unite`) et zones publiques. */
export const TYPES_UNITE_COUCHE = ['COM', 'M5', 'M10', 'DEP'] as const
export const TYPES_ZONE_PRODUIT = ['COM', 'EPCI', 'ZNIEFF1', 'ENS', 'PNR', 'RNN', 'M10'] as const

export interface Confrontation {
  quoi: string
  statique: string
  mesure: string
  concorde: boolean
}

export interface BilanInventaire {
  confrontations: Confrontation[]
  /** Ce qui manque à la couche ou au produit, avec ce que la couche en fait (fermé par défaut). */
  manques: string[]
}

const liste = (xs: readonly string[]) => (xs.length ? [...xs].sort().join(', ') : 'aucun')

export function confronterInventaire(inv: InventaireMdv): BilanInventaire {
  const confrontations: Confrontation[] = []
  const ajouter = (quoi: string, statique: string, mesure: string) => confrontations.push({ quoi, statique, mesure, concorde: statique === mesure })

  for (const [rel, attendu] of Object.entries(RELEVE_STATIQUE_MDV.relations)) {
    ajouter(`relation ${rel}`, attendu ? 'présente' : 'absente', inv.relations[rel] ? 'présente' : 'absente')
  }
  const typesStatiques = Object.keys(RELEVE_STATIQUE_MDV.ref_geo)
  const typesMesures = Object.keys(inv.ref_geo).filter((t) => inv.ref_geo[t] > 0)
  ajouter('types de mdv.ref_geo', liste(typesStatiques), liste(typesMesures))
  ajouter('types rattachés (mdv.cor_obs_areas)', liste(RELEVE_STATIQUE_MDV.rattaches), liste(Object.keys(inv.rattachements).filter((t) => inv.rattachements[t] > 0)))
  ajouter('sources', liste(RELEVE_STATIQUE_MDV.sources), liste(Object.keys(inv.sources)))
  ajouter('observations is_sensitive = true', String(RELEVE_STATIQUE_MDV.is_sensitive_vrai), String(inv.is_sensitive_vrai))
  for (const [col, srid] of Object.entries(RELEVE_STATIQUE_MDV.srid)) ajouter(`SRID ${col}`, String(srid), String(inv.srid[col] ?? 'absent'))

  const manques: string[] = []
  const present = (t: string) => (inv.ref_geo[t] ?? 0) > 0
  if (!present('M5')) manques.push('Pas de maille 5 km (M5) : une observation au grain maille5 monte à maille10 (escalade).')
  for (const t of TYPES_UNITE_COUCHE.filter((x) => x !== 'M5' && !present(x))) {
    manques.push(`Pas de zone ${t} : aucune unité de diffusion à ce grain, l'observation monte au grain suivant ou n'est pas diffusée.`)
  }
  const absentsProduit = TYPES_ZONE_PRODUIT.filter((t) => !present(t))
  if (absentsProduit.length) manques.push(`Types de zone du produit absents de mdv.ref_geo : ${liste(absentsProduit)} (pages territoire vides pour ces types).`)
  const nonRattaches = TYPES_ZONE_PRODUIT.filter((t) => present(t) && !(inv.rattachements[t] > 0))
  if (nonRattaches.length) manques.push(`Types présents mais jamais rattachés : ${liste(nonRattaches)} (aucune présence exacte au grain precis).`)
  if (!inv.relations['ref_nomenclatures.t_nomenclatures']) manques.push('Pas de ref_nomenclatures : ni niveau SINP, ni statut d\'observation ou de validation (colonnes NULL).')
  manques.push('Pas d\'identifiant SINP ni de précision : une déclaration niveau_calcule ne diffuse rien (D8-7), la précision vaut 0.')
  if (inv.gbif_id_vide > 0) manques.push(`${inv.gbif_id_vide} observation(s) sans gbif_id : pas de lien vers la donnée d'origine.`)
  return { confrontations, manques }
}
