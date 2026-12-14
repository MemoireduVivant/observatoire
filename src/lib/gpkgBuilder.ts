// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import { readFileSync, unlinkSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { GENERIC_DATA_PROVIDER } from './productIdentity'
import { nomFrancaisOuNull } from './nomsFr/nomAffichableTaxon'

/**
 * Le nom français d'une ligne de la table `especes` (série `backlog-noms-fr`, D-N12, story 4) :
 * `nomFrancaisOuNull` (surcharge éditoriale de `noms-fr.tsv`, sinon le premier nom TaxRef), `NULL`
 * sans nom, jamais le latin recopié (D-N1). La colonne s'AJOUTE en dernier : `nom_valide`,
 * `nom_vern` (la liste TaxRef, brute) et les rangs latins gardent leur place et leur contenu (AC5).
 */
function nomFrancaisLigne(e: GpkgEspeceRow): string | null {
  return nomFrancaisOuNull({ latin: e.nom_valide, nomVern: e.nom_vern, cdRef: e.cd_ref })
}

export interface GpkgTerritoireRow {
  code_zone: string
  nom_zone: string
  geom_wkb: Buffer
  nb_obs: number
  nb_especes: number
  an_obs_min: number
  an_obs_max: number
}

export interface GpkgEspeceRow {
  cd_ref: string
  nom_valide: string
  nom_complet: string
  nom_vern: string
  group1_inpn: string
  group2_inpn: string
  ordre: string
  famille: string
  classe: string
  phylum: string
  regne: string
  nb_obs: number
  /** Story backlog-sensibilite-7 (AC8) : `precis`, le grain le plus fin, ou `mixte` ; jamais vide. */
  grain_diffusion: string
}

const WGS84_WKT =
  'GEOGCS["WGS 84",DATUM["WGS_1984",SPHEROID["WGS 84",6378137,298.257223563]],' +
  'PRIMEM["Greenwich",0],UNIT["degree",0.0174532925199433,AUTHORITY["EPSG","9122"]],AUTHORITY["EPSG","4326"]]'

function wrapWkbAsGpkg(wkb: Buffer, srsId = 4326): Buffer {
  const hdr = Buffer.allocUnsafe(8)
  hdr[0] = 0x47
  hdr[1] = 0x50
  hdr[2] = 0x00
  hdr[3] = 0x01 // flags: little-endian, no envelope, non-empty
  hdr.writeInt32LE(srsId, 4)
  return Buffer.concat([hdr, wkb])
}

// ─── Chargement natif de better-sqlite3 ─────────────────────────────────────────
//
// Le moteur d'écriture SQLite est un module natif. Le paquet livre un binaire Node-API par
// plateforme (`prebuilds/`), indépendant de la version de Node mais pas du système : un
// conteneur sans binaire pour sa plateforme, ou dont la glibc est trop ancienne, fait échouer
// `new Database()` au chargement. Panne d'infrastructure, classée à part d'une panne de base.

/**
 * Échec de chargement du module natif `better-sqlite3` : binaire absent pour la plateforme ou
 * refusé par le système, jamais une erreur métier. Les routes la rendent en 503
 * `native-unavailable`, distinct du 500 d'une panne de base ; l'erreur d'origine est dans `cause`.
 */
export class GpkgNativeUnavailableError extends Error {
  constructor(cause: unknown) {
    super('better-sqlite3 native module unavailable', { cause })
    this.name = 'GpkgNativeUnavailableError'
  }
}

/**
 * Vrai seulement pour un échec de chargement natif : binaire refusé par le système
 * (`ERR_DLOPEN_FAILED`) ou absent pour la plateforme (`MODULE_NOT_FOUND`) ; le message
 * `NODE_MODULE_VERSION` des binaires d'avant Node-API reste reconnu. Une erreur de requête ou
 * d'insertion survient après l'ouverture, hors `openSqlite`, et n'est jamais classée native.
 */
function isNativeLoadError(err: unknown): boolean {
  const code = (err as { code?: unknown } | null)?.code
  if (code === 'ERR_DLOPEN_FAILED' || code === 'MODULE_NOT_FOUND') return true
  const msg = err instanceof Error ? err.message : String(err)
  return msg.includes('NODE_MODULE_VERSION') || msg.includes('Cannot find module')
}

/**
 * Point de chargement natif UNIQUE (Story 14-11, AC1) — partagé par `buildGpkg` et
 * `buildMaillesGpkg`. Charge `better-sqlite3` et ouvre la base `tmpPath`. Un échec
 * de **chargement natif** (voir `isNativeLoadError`) est reclassé en
 * `GpkgNativeUnavailableError` ; toute autre erreur est propagée telle quelle.
 */
export async function openSqlite(tmpPath: string) {
  try {
    const { default: Database } = await import('better-sqlite3')
    return new Database(tmpPath)
  } catch (err) {
    if (isNativeLoadError(err)) throw new GpkgNativeUnavailableError(err)
    throw err
  }
}

/**
 * Sonde ADVISORY (Story 14-11, AC6) du module natif `better-sqlite3`, pour
 * `/api/health`. Réutilise `openSqlite` (MÊME chemin de chargement que l'export)
 * sur une base `:memory:` éphémère. **Ne throw JAMAIS** : repli `'error'` sur tout
 * échec — le champ health est purement informatif et ne doit pas casser le endpoint.
 */
export async function probeNativeSqlite(): Promise<'ok' | 'error'> {
  try {
    const db = await openSqlite(':memory:')
    db.close()
    return 'ok'
  } catch {
    return 'error'
  }
}

export async function buildGpkg(
  territoire: GpkgTerritoireRow,
  especes: GpkgEspeceRow[],
  exportDate: string,
  dataProvider: string = GENERIC_DATA_PROVIDER
): Promise<Buffer> {
  const tmpPath = join(tmpdir(), `gpkg-${Date.now()}-${Math.random().toString(36).slice(2)}.gpkg`)
  const db = await openSqlite(tmpPath) // Story 14-11 (AC1) — chargement natif unifié + classé
  let dbClosed = false

  try {
    // Story 14-1 (AC4) — MEMORY plutôt que WAL : le fichier .gpkg est éphémère et
    // mono-écrivain (un seul GET le construit puis le lit), le WAL est donc inutile et
    // produit des fichiers latéraux `-wal`/`-shm` dans tmpdir() — risqués en environnement
    // serverless. MEMORY garde le journal en RAM : après db.close(), tout le contenu est
    // dans le .gpkg principal, readFileSync(tmpPath) reste correct (buffer identique).
    db.pragma('journal_mode = MEMORY')
    db.pragma('application_id = 1196444487') // 0x47504B47 = 'GPKG'
    db.pragma('user_version = 10200')         // GPKG 1.2.0

    db.exec(`
      CREATE TABLE gpkg_spatial_ref_sys (
        srs_name TEXT NOT NULL,
        srs_id INTEGER NOT NULL PRIMARY KEY,
        organization TEXT NOT NULL,
        organization_coordsys_id INTEGER NOT NULL,
        definition TEXT NOT NULL,
        description TEXT
      );

      CREATE TABLE gpkg_contents (
        table_name TEXT NOT NULL PRIMARY KEY,
        data_type TEXT NOT NULL,
        identifier TEXT,
        description TEXT DEFAULT '',
        last_change DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S.000Z','now')),
        min_x REAL, min_y REAL, max_x REAL, max_y REAL,
        srs_id INTEGER REFERENCES gpkg_spatial_ref_sys(srs_id)
      );

      CREATE TABLE gpkg_geometry_columns (
        table_name TEXT NOT NULL,
        column_name TEXT NOT NULL,
        geometry_type_name TEXT NOT NULL,
        srs_id INTEGER NOT NULL REFERENCES gpkg_spatial_ref_sys(srs_id),
        z TINYINT NOT NULL,
        m TINYINT NOT NULL,
        CONSTRAINT pk_geom_cols PRIMARY KEY (table_name, column_name)
      );

      CREATE TABLE territoire (
        fid INTEGER PRIMARY KEY AUTOINCREMENT,
        geom BLOB,
        code_zone TEXT,
        nom_zone TEXT,
        nb_obs INTEGER,
        nb_especes INTEGER,
        an_obs_min INTEGER,
        an_obs_max INTEGER,
        source TEXT,
        export_date TEXT
      );

      CREATE TABLE especes (
        fid INTEGER PRIMARY KEY AUTOINCREMENT,
        code_zone TEXT,
        cd_ref TEXT,
        nom_valide TEXT,
        nom_complet TEXT,
        nom_vern TEXT,
        group1_inpn TEXT,
        group2_inpn TEXT,
        ordre TEXT,
        famille TEXT,
        classe TEXT,
        phylum TEXT,
        regne TEXT,
        nb_obs INTEGER,
        grain_diffusion TEXT,
        nom_francais TEXT
      );

      -- Related Tables Extension (OGC 18-000)
      CREATE TABLE gpkg_extensions (
        table_name TEXT,
        column_name TEXT,
        extension_name TEXT NOT NULL,
        definition TEXT NOT NULL,
        scope TEXT NOT NULL,
        CONSTRAINT ge_tce UNIQUE (table_name, column_name, extension_name)
      );

      CREATE TABLE gpkgext_relations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        base_table_name TEXT NOT NULL,
        base_primary_column TEXT NOT NULL,
        related_table_name TEXT NOT NULL,
        related_primary_column TEXT NOT NULL,
        relation_name TEXT NOT NULL,
        mapping_table_name TEXT NOT NULL
      );

      CREATE TABLE territoire_especes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        base_id INTEGER NOT NULL,
        related_id INTEGER NOT NULL
      );
    `)

    // Systèmes de référence obligatoires OGC GPKG 1.3
    const insertSrs = db.prepare(
      `INSERT INTO gpkg_spatial_ref_sys VALUES (?,?,?,?,?,?)`
    )
    insertSrs.run('Undefined geographic SRS', -1, 'NONE', -1, 'undefined', null)
    insertSrs.run('Undefined cartesian SRS', 0, 'NONE', 0, 'undefined', null)
    insertSrs.run('WGS 84 geodetic', 4326, 'EPSG', 4326, WGS84_WKT, 'longitude/latitude en degrés décimaux')

    // Enregistrement des couches dans gpkg_contents
    const now = new Date().toISOString()
    db.prepare(
      `INSERT INTO gpkg_contents (table_name, data_type, identifier, description, last_change, srs_id)
       VALUES (?,?,?,?,?,?)`
    ).run('territoire', 'features', 'territoire', `Territoire — ${dataProvider}`, now, 4326)

    db.prepare(
      `INSERT INTO gpkg_contents (table_name, data_type, identifier, description, last_change, srs_id)
       VALUES (?,?,?,?,?,?)`
    ).run('especes', 'attributes', 'especes', `Espèces observées — ${dataProvider}`, now, null)

    // Colonne géométrie pour la couche territoire
    db.prepare(
      `INSERT INTO gpkg_geometry_columns VALUES (?,?,?,?,?,?)`
    ).run('territoire', 'geom', 'GEOMETRY', 4326, 0, 0)

    // Déclaration Related Tables Extension (OGC GPKG 18-000)
    const extDef = 'http://www.geopackage.org/18-000.html'
    const insertExt = db.prepare(
      `INSERT OR IGNORE INTO gpkg_extensions (table_name, column_name, extension_name, definition, scope)
       VALUES (?,?,?,?,?)`
    )
    insertExt.run(null, null, 'related_tables', extDef, 'read-write')
    insertExt.run('gpkgext_relations', null, 'related_tables', extDef, 'read-write')
    insertExt.run('territoire_especes', null, 'related_tables', extDef, 'read-write')

    db.prepare(
      `INSERT INTO gpkgext_relations
         (base_table_name, base_primary_column, related_table_name, related_primary_column, relation_name, mapping_table_name)
       VALUES (?,?,?,?,?,?)`
    ).run('territoire', 'fid', 'especes', 'fid', 'simple_attributes', 'territoire_especes')

    // Insertion du territoire
    const geomGpkg = wrapWkbAsGpkg(territoire.geom_wkb)
    db.prepare(
      `INSERT INTO territoire (geom, code_zone, nom_zone, nb_obs, nb_especes, an_obs_min, an_obs_max, source, export_date)
       VALUES (?,?,?,?,?,?,?,?,?)`
    ).run(
      geomGpkg,
      territoire.code_zone,
      territoire.nom_zone,
      territoire.nb_obs,
      territoire.nb_especes,
      territoire.an_obs_min,
      territoire.an_obs_max,
      dataProvider,
      exportDate
    )

    // Insertion des espèces en batch (code_zone pour jointure redondante)
    const insertEspece = db.prepare(
      `INSERT INTO especes (code_zone, cd_ref, nom_valide, nom_complet, nom_vern, group1_inpn, group2_inpn, ordre, famille, classe, phylum, regne, nb_obs, grain_diffusion, nom_francais)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    )
    const insertMany = db.transaction((rows: GpkgEspeceRow[]) => {
      for (const e of rows) {
        insertEspece.run(
          territoire.code_zone,
          e.cd_ref, e.nom_valide, e.nom_complet, e.nom_vern,
          e.group1_inpn, e.group2_inpn, e.ordre, e.famille,
          e.classe, e.phylum, e.regne, e.nb_obs, e.grain_diffusion,
          nomFrancaisLigne(e)
        )
      }
    })
    insertMany(especes)

    // Table de mapping territoire ↔ espèces (Related Tables Extension)
    db.exec(`INSERT INTO territoire_especes (base_id, related_id) SELECT 1, fid FROM especes`)

    db.close()
    dbClosed = true
    return readFileSync(tmpPath)
  } finally {
    if (!dbClosed) { try { db.close() } catch { /* ignoré */ } }
    try { unlinkSync(tmpPath) } catch { /* ignoré */ }
  }
}

// ─── Export GPKG mailles espèce/taxon (Story 14-7) ──────────────────────────────

/** Une maille du GPKG espèce/taxon : polygone (WKB) + densité d'observations. */
export interface GpkgMailleRow {
  code_zone: string
  nb_obs: number
  geom_wkb: Buffer
}

/** Attributs d'identité du taxon exporté (répliqués sur chaque feature maille). */
export interface GpkgTaxonIdentite {
  cd_ref: string
  nom_valide: string
  nom_vern: string | null
  /**
   * Le nom français du taxon (série `backlog-noms-fr`, D-N12, story 4), `null` sans nom : celui
   * d'une espèce par `nomFrancaisOuNull`, celui d'un taxon supra par `nomAffichableTaxon` (le
   * `nom_vern` d'un supra est `null` : sans cette colonne, « Oiseaux » n'était écrit nulle part).
   * Colonne écrite en DERNIER : les autres gardent leur place et leur contenu (AC5).
   */
  nom_francais: string | null
}

/**
 * Construit un GeoPackage des **mailles 10×10 km** d'une espèce ou d'un taxon
 * (Story 14-7) : une couche `mailles` de type `features` où chaque ligne est un
 * polygone de maille + son `nb_obs`, décorée des attributs d'identité du taxon.
 * L'ensemble reflète **exactement** la carte de répartition de la fiche.
 *
 * ⚠️ Fonction **sœur** de `buildGpkg` (territoire) — la structure diffère (N
 * polygones × 1 taxon ici, vs 1 polygone + N espèces + Related Tables là-bas), donc
 * `buildGpkg` n'est **pas** généralisé (risque de régression territoire). On réutilise
 * les helpers de module (`wrapWkbAsGpkg`, `WGS84_WKT`, scaffold OGC), pas la fonction.
 *
 * Hérité 14-1 : `journal_mode = MEMORY` (pas de fichiers latéraux `-wal`/`-shm` en
 * serverless), `db.close()` avant `readFileSync`, `unlinkSync` en `finally`.
 *
 * Une espèce **sans obs maille** (`mailles = []`, cas légitime) produit un GPKG
 * **valide à 0 feature** — l'utilisateur voit déjà une carte vide côté fiche.
 */
export async function buildMaillesGpkg(
  mailles: GpkgMailleRow[],
  identite: GpkgTaxonIdentite,
  exportDate: string,
  dataProvider: string = GENERIC_DATA_PROVIDER,
): Promise<Buffer> {
  const tmpPath = join(tmpdir(), `gpkg-mailles-${Date.now()}-${Math.random().toString(36).slice(2)}.gpkg`)
  const db = await openSqlite(tmpPath) // Story 14-11 (AC1) — chargement natif unifié + classé
  let dbClosed = false

  try {
    // 14-1 (AC4) — MEMORY : fichier .gpkg éphémère et mono-écrivain, WAL inutile.
    db.pragma('journal_mode = MEMORY')
    db.pragma('application_id = 1196444487') // 0x47504B47 = 'GPKG'
    db.pragma('user_version = 10200')         // GPKG 1.2.0

    db.exec(`
      CREATE TABLE gpkg_spatial_ref_sys (
        srs_name TEXT NOT NULL,
        srs_id INTEGER NOT NULL PRIMARY KEY,
        organization TEXT NOT NULL,
        organization_coordsys_id INTEGER NOT NULL,
        definition TEXT NOT NULL,
        description TEXT
      );

      CREATE TABLE gpkg_contents (
        table_name TEXT NOT NULL PRIMARY KEY,
        data_type TEXT NOT NULL,
        identifier TEXT,
        description TEXT DEFAULT '',
        last_change DATETIME NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%S.000Z','now')),
        min_x REAL, min_y REAL, max_x REAL, max_y REAL,
        srs_id INTEGER REFERENCES gpkg_spatial_ref_sys(srs_id)
      );

      CREATE TABLE gpkg_geometry_columns (
        table_name TEXT NOT NULL,
        column_name TEXT NOT NULL,
        geometry_type_name TEXT NOT NULL,
        srs_id INTEGER NOT NULL REFERENCES gpkg_spatial_ref_sys(srs_id),
        z TINYINT NOT NULL,
        m TINYINT NOT NULL,
        CONSTRAINT pk_geom_cols PRIMARY KEY (table_name, column_name)
      );

      CREATE TABLE mailles (
        fid INTEGER PRIMARY KEY AUTOINCREMENT,
        geom BLOB,
        code_maille TEXT,
        nb_obs INTEGER,
        cd_ref TEXT,
        nom_valide TEXT,
        nom_vern TEXT,
        source TEXT,
        export_date TEXT,
        nom_francais TEXT
      );
    `)

    // Systèmes de référence obligatoires OGC GPKG 1.3
    const insertSrs = db.prepare(
      `INSERT INTO gpkg_spatial_ref_sys VALUES (?,?,?,?,?,?)`
    )
    insertSrs.run('Undefined geographic SRS', -1, 'NONE', -1, 'undefined', null)
    insertSrs.run('Undefined cartesian SRS', 0, 'NONE', 0, 'undefined', null)
    insertSrs.run('WGS 84 geodetic', 4326, 'EPSG', 4326, WGS84_WKT, 'longitude/latitude en degrés décimaux')

    // Enregistrement de la couche mailles dans gpkg_contents
    const now = new Date().toISOString()
    db.prepare(
      `INSERT INTO gpkg_contents (table_name, data_type, identifier, description, last_change, srs_id)
       VALUES (?,?,?,?,?,?)`
    ).run('mailles', 'features', 'mailles', `Mailles 10×10 km — ${identite.nom_valide} — ${dataProvider}`, now, 4326)

    // Colonne géométrie de la couche mailles
    db.prepare(
      `INSERT INTO gpkg_geometry_columns VALUES (?,?,?,?,?,?)`
    ).run('mailles', 'geom', 'GEOMETRY', 4326, 0, 0)

    // Insertion des mailles en batch (identité taxon répliquée par ligne)
    const insertMaille = db.prepare(
      `INSERT INTO mailles (geom, code_maille, nb_obs, cd_ref, nom_valide, nom_vern, source, export_date, nom_francais)
       VALUES (?,?,?,?,?,?,?,?,?)`
    )
    const insertMany = db.transaction((rows: GpkgMailleRow[]) => {
      for (const m of rows) {
        insertMaille.run(
          wrapWkbAsGpkg(m.geom_wkb),
          m.code_zone,
          m.nb_obs,
          identite.cd_ref,
          identite.nom_valide,
          identite.nom_vern,
          dataProvider,
          exportDate,
          identite.nom_francais ?? null,
        )
      }
    })
    insertMany(mailles)

    db.close()
    dbClosed = true
    return readFileSync(tmpPath)
  } finally {
    if (!dbClosed) { try { db.close() } catch { /* ignoré */ } }
    try { unlinkSync(tmpPath) } catch { /* ignoré */ }
  }
}
