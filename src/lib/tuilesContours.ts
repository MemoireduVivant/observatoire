// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les contours d'un type de territoire en tuiles vectorielles (story `backlog-contours-3-route-tuiles`,
 * cadrage `backlog-contours-cadrage.md`, D-C2, D-C7, D-C8, D-C11).
 *
 * Deux routes lisent ce module : `/api/territoires/tuiles/{z}/{x}/{y}/` (une tuile MVT) et
 * `/api/territoires/tuiles/table/` (le dictionnaire identifiant ↔ code ↔ nom du type). Toutes deux
 * lisent `vm('contours_paliers')` (`scripts/create_web_mv_contours_paliers.sql`), un jeu de contours
 * par zoom entier, déjà simplifié : la route ne simplifie rien, elle filtre et encode.
 *
 * ⛔ LA TUILE NE PORTE QUE LA GÉOMÉTRIE ET L'IDENTIFIANT ENTIER (`id_tuile`, D3-2). MapLibre peint un
 * `feature-state` par identifiant numérique : un code texte se convertit par `+code` ou se hache sur
 * 32 bits, et deux codes de même image se repeignent en silence (spike `backlog-contours-2`, Q2).
 * Code, nom et `sans_obs` passent par la table, chargée une fois par type, avant la première tuile.
 *
 * ⛔ LA VERSION (D3-5, amende D-C8). Les tuiles sont servies `immutable` un an sous `?v=` : la version
 * doit changer dès que les identifiants ou les contours peuvent changer. Elle porte l'`id` de la
 * dernière bascule SERVIE (`ok` ou `inconclusive` : un `inconclusive` renomme aussi les `_new`) et
 * l'`oid` de la VM (une reconstruction par le script seul, hors bascule, change l'`oid`). Une requête
 * dont le `v` diffère de la version relue sert l'état courant hors du cache partagé, jamais une erreur.
 */
import { NextResponse } from 'next/server'
import pool from '@/lib/db'
import { etatProcessus } from '@/lib/etatProcessus'
import { diffusion, vm } from '@/lib/dbSchema'
import { PG_UNDEFINED } from '@/lib/pgErrors'
import type { TerritoireConfig } from '@/lib/territoireConfig'
import { sqlMailleVideToucheUneCommuneRefGeo, sqlZonePorteDesDonnees, type FragmentZone } from '@/lib/contoursZones'
import { COUCHE_TUILE, RAISON_CONTOURS_ABSENTS, type EmpriseTable } from '@/lib/tuilesContoursContrat'
import { octetsDeReponse } from '@/lib/octetsDeReponse'

/** Étendue et tampon des tuiles (D3-2) : ceux de la mesure de la story 1. ⛔ Jamais sous 4 096. */
export const ETENDUE_TUILE = 4096
export const TAMPON_TUILE = 64
export const TYPE_MVT = 'application/vnd.mapbox-vector-tile'

// Le nom de la couche MVT et la raison du 404 vivent dans le contrat partagé, lisible côté client
// sans tirer `pg` (story `backlog-contours-4`, D4-3).
export { COUCHE_TUILE, RAISON_CONTOURS_ABSENTS } from '@/lib/tuilesContoursContrat'
export type { EmpriseTable, TableContours, ZoneTuile } from '@/lib/tuilesContoursContrat'

/** D3-7 : la VM n'est pas construite sur cette instance. La carte garde le chemin GeoJSON (D-C11). */
export function reponseContoursAbsents() {
  return NextResponse.json(
    { error: 'Contours en tuiles indisponibles', reason: RAISON_CONTOURS_ABSENTS },
    { status: 404, headers: { 'Cache-Control': 'no-store' } },
  )
}

/**
 * Le corps d'une réponse, en clair, avec `Vary: Accept-Encoding` (la compression varie selon le client).
 *
 * ⛔ Jamais compressé par la route. D3-9 le faisait (Next ne compresse ni la tuile ni le JSON sous
 * `next start`, mesuré le 2026-10-21) ; depuis Next 15.5.16, `send-response.js` retire
 * `Content-Encoding` de toute réponse de route : le corps gzippé partait sans son en-tête, le proxy le
 * recompressait, et la carte recevait du gzip illisible (incident du 2026-11-26). La compression est
 * celle du proxy : Traefik (gzip activé par Coolify sur chaque application), le CDN sur Netlify.
 * Garde : `aucuneCompressionParLesRoutes.test.ts`.
 */
export function reponseCorps(corps: Uint8Array | string, entetes: Record<string, string>, type: string): Response {
  // Depuis TypeScript 5.9, un `Uint8Array` dont le tampon peut être partagé n'est plus un
  // `BodyInit` (notes de version de 5.9) : `octetsDeReponse` le type après vérification, sans copie.
  return new Response(typeof corps === 'string' ? corps : octetsDeReponse(corps), { status: 200, headers: { ...entetes, 'Content-Type': type, Vary: 'Accept-Encoding' } })
}

/** `42P01` ou `42703` : la VM, ou une colonne d'elle (`id_tuile`), manque. */
export function estRelationAbsente(error: unknown): boolean {
  return PG_UNDEFINED.has((error as { code?: string } | null)?.code ?? '')
}

// ─── Validation de z/x/y (D3-8) ─────────────────────────────────────────────────────────────────

/**
 * Au-delà, `ST_TileEnvelope` lève : 400 avant toute requête plutôt qu'un 500. MapLibre ne demande
 * pas de tuile au-dessus du `maxzoom` de sa source (le palier max de la table).
 */
const ZOOM_MAX = 30

/** `z`, `x`, `y` d'une tuile, ou `null` (400) : entiers décimaux sans signe, `0 ≤ x, y < 2^z`. */
export function validerTuile(z: string, x: string, y: string): { z: number; x: number; y: number } | null {
  if (!/^\d{1,2}$/.test(z) || !/^\d{1,7}$/.test(x) || !/^\d{1,7}$/.test(y)) return null
  const [nz, nx, ny] = [Number(z), Number(x), Number(y)]
  if (nz > ZOOM_MAX) return null
  const cote = 2 ** nz
  if (nx >= cote || ny >= cote) return null
  return { z: nz, x: nx, y: ny }
}

// ─── Version (D3-5) ─────────────────────────────────────────────────────────────────────────────

/** Mémoïsation par processus, comme le registre des types (`TYPES_GENERIQUES_TTL_MS`). */
export const VERSION_TUILES_TTL_MS = 60_000

/** L'`oid` de la VM, et la présence du journal : `to_regclass` ne lève jamais. */
export const SQL_ETAT_CONTOURS = `SELECT to_regclass($1)::oid AS oid, to_regclass($2) IS NOT NULL AS journal`

/**
 * La dernière bascule SERVIE. ⚠️ `ok` OU `inconclusive` : herpéto n'a jamais eu de bascule `ok`, et un
 * `inconclusive` renomme bien les `_new`. Une `refusee` laisse les VMs d'avant, elle n'en change rien.
 * Aucun agrégat (anneau 1 de la concordance, comme `SQL_JOURNAL_BASCULE`).
 */
export const SQL_DERNIERE_BASCULE_SERVIE = `SELECT id
  FROM ${vm('journal_bascule_vms')}
 WHERE fin IS NOT NULL AND verdict IN ('ok', 'inconclusive')
 ORDER BY id DESC
 LIMIT 1`

/**
 * Révision du format servi, dernier segment de la version. La table et les tuiles sont gardées un an
 * (`immutable`) sous leur URL : changer la révision change toutes les URL et périme les copies des
 * navigateurs. Passée à `r2` le 2026-11-26 : les copies servies en gzip recompressé (Next 15.5.16+ retire
 * `Content-Encoding`, voir `reponseCorps`) restaient illisibles sous l'ancienne version.
 */
export const REVISION_TUILES = 'r2'

/** Forme d'une version : `<bascule>-<oid>-<révision>`, bascule et oid en base 36. */
export const FORME_VERSION_TUILES = /^[0-9a-z]{1,13}-[0-9a-z]{1,13}-r[0-9]{1,3}$/

const base36 = (v: unknown): string => BigInt(String(v)).toString(36)

/** La version, depuis l'`oid` de la VM et l'`id` de la bascule (`null` : aucune), et la révision. Pure. */
export function composerVersion(oid: unknown, bascule: unknown): string {
  return `${bascule === null || bascule === undefined ? '0' : base36(bascule)}-${base36(oid)}-${REVISION_TUILES}`
}

const memoire = etatProcessus('tuilesContours', () => ({
  cacheVersion: null as { valeur: string | null; expiry: number } | null,
  dernierSignalSansContours: 0,
}))

/** Pour les tests. */
export function viderCacheVersionTuiles(): void {
  memoire.cacheVersion = null
  memoire.dernierSignalSansContours = 0
}

/**
 * Une instance sans `contours_paliers` n'a pas de contours (story `backlog-contours-7-retrait`,
 * D7-4) : la page d'accueil le journalise par cette fonction quand elle reçoit une version `null`,
 * au plus une fois par fenêtre de mémoïsation de la version. Jamais appelée par `versionTuiles()`,
 * que la route des tuiles lit aussi : une requête de tuile ne dit rien de l'accueil.
 */
export function signalerSansContours(maintenant = Date.now()): void {
  if (memoire.dernierSignalSansContours && maintenant - memoire.dernierSignalSansContours < VERSION_TUILES_TTL_MS) return
  memoire.dernierSignalSansContours = maintenant
  console.error("contours_paliers absente : carte d'accueil sans contours (runbook 12, bloc contours_paliers).")
}

/**
 * La version courante des tuiles, ou `null` quand la VM est absente (D3-7). Mémoïsée 60 s ;
 * `{ frais: true }` la relit sans cache (un `?v=` qui diffère). Exportée pour la page d'accueil
 * (story 4), qui la passe à la carte dans sa propre prop `versionTuiles`, à côté de l'empreinte.
 *
 * ⛔ Seul le `42P01` du journal est absorbé (partie bascule à `0`) : toute autre erreur remonte, et
 * la route la trie (une coupure reste une coupure). Un échec n'est jamais mis en cache.
 */
export async function versionTuiles(options: { frais?: boolean } = {}): Promise<string | null> {
  const maintenant = Date.now()
  if (!options.frais && memoire.cacheVersion && memoire.cacheVersion.expiry > maintenant) return memoire.cacheVersion.valeur
  const { rows } = await pool.query<{ oid: unknown; journal: boolean }>(SQL_ETAT_CONTOURS, [
    vm('contours_paliers'),
    vm('journal_bascule_vms'),
  ])
  const oid = rows[0]?.oid
  let valeur: string | null = null
  if (oid !== null && oid !== undefined) {
    let bascule: unknown = null
    if (rows[0]?.journal) {
      try {
        bascule = (await pool.query<{ id: unknown }>(SQL_DERNIERE_BASCULE_SERVIE)).rows[0]?.id ?? null
      } catch (error) {
        // Journal disparu entre les deux lectures : la partie bascule vaut 0, comme sans journal.
        if (!estRelationAbsente(error)) throw error
      }
    }
    valeur = composerVersion(oid, bascule)
  }
  memoire.cacheVersion = { valeur, expiry: maintenant + VERSION_TUILES_TTL_MS }
  return valeur
}

/**
 * La version courante et si la réponse sort du cache partagé (D3-6) : `?v=` absent, mal formé, ou
 * différent de la version relue sans cache. Un `v` mal formé ne déclenche pas de relecture.
 */
export async function versionDeRequete(v: string | null): Promise<{ courante: string | null; horsCachePartage: boolean }> {
  let courante = await versionTuiles()
  if (v !== null && v !== courante && FORME_VERSION_TUILES.test(v)) courante = await versionTuiles({ frais: true })
  return { courante, horsCachePartage: v !== courante }
}

// ─── SQL (D3-2 à D3-4) ──────────────────────────────────────────────────────────────────────────

/**
 * Les filtres de la tuile, ceux des routes GeoJSON (D3-4), passés par la route : le filtre d'emprise
 * de l'accueil (`sqlFiltreEmprise`), ou, zones vides actives, celui des zones vides
 * (`sqlFiltreEmpriseAvecVides`). Absents : les zones qui portent des données publiques.
 */
export interface FiltresTuile {
  /** Zones vides actives (`zonesVidesDeRequete`) : toutes les zones du type, moins celles que le filtre cache. */
  vides: boolean
  /** Le fragment d'emprise de la route, ou `undefined` (aucun filtre d'emprise). */
  filtreZone?: FragmentZone
}

/**
 * La requête d'une tuile : une seule requête, filtres dans le `WHERE` de la sous-requête (la
 * simplification est faite, c'est la VM). `$1` le code du type, `$2..$4` z, x, y, puis les
 * paramètres des fragments. ⛔ z, x, y en paramètres, jamais interpolés (`docs/sql-geonature.md`).
 */
export function sqlTuileContours(
  config: TerritoireConfig,
  tuile: { z: number; x: number; y: number },
  filtres: FiltresTuile,
): { sql: string; params: unknown[] } {
  const premier = 5
  const presence = sqlZonePorteDesDonnees(config, 'c.area_code', premier)
  const suivant = premier + presence.params.length
  // Zones vides : toutes les zones, sauf une maille vide qui ne touche aucune commune ; le fragment
  // d'emprise reçoit la clause de présence (une zone observée garde la règle de `sqlFiltreEmprise`).
  const zones = filtres.vides
    ? `TRUE${sqlMailleVideToucheUneCommuneRefGeo(config, 'c.area_code', presence.clause, vm('zones_referentiel'), 1)}`
    : presence.clause
  const emprise = filtres.filtreZone
    ? filtres.vides
      ? filtres.filtreZone('c.area_code', suivant, presence.clause)
      : filtres.filtreZone('c.area_code', suivant)
    : { clause: '', params: [] as unknown[] }
  const sql = `
        SELECT ST_AsMVT(m, '${COUCHE_TUILE}', ${ETENDUE_TUILE}, 'geom', 'id_tuile') AS tuile
          FROM (
            SELECT c.id_tuile,
                   ST_AsMVTGeom(c.geom, ST_TileEnvelope($2::integer, $3::integer, $4::integer), ${ETENDUE_TUILE}, ${TAMPON_TUILE}, true) AS geom
              FROM ${vm('contours_paliers')} c
             WHERE c.area_type_code = $1
               AND c.palier = $2::integer
               AND c.geom && ST_TileEnvelope($2::integer, $3::integer, $4::integer, margin => ${TAMPON_TUILE}.0 / ${ETENDUE_TUILE})
               AND ${zones}${emprise.clause}
          ) m
         WHERE m.geom IS NOT NULL
      `
  // Zones vides sans maille ni emprise : la présence ne figure plus dans le SQL, son discriminant
  // (PNR, RNN) ne part pas ; PostgreSQL refuse un paramètre fourni sans être cité (08P01). Le
  // fragment d'emprise, quand il existe, la cite toujours et se numérote à sa suite.
  const presenceCitee = !filtres.vides || zones.includes(presence.clause) || emprise.clause.includes(presence.clause)
  return {
    sql,
    params: [config.areaTypeCode, tuile.z, tuile.x, tuile.y, ...(presenceCitee ? presence.params : []), ...emprise.params],
  }
}

/**
 * La table des zones du type (D3-3) : une ligne par zone de la VM, lue au palier max, triée par
 * `id`. Non filtrée (c'est un dictionnaire, la tuile décide de ce qui se dessine). Le nom vient de
 * `ref_geo` pour un type historique, du zonage publié pour un générique (mêmes branches que
 * `geom_simplified`) ; la route y applique les homonymes. `palier_min`, `palier_max` : les bornes
 * de la VM, écrites une seule fois dans son script (D1-3).
 *
 * `e_ouest` à `e_nord` (story `backlog-contours-4`, D4-12) : la boîte, en 4326, des zones qui
 * portent des données, au palier min ; le cadrage de l'accueil sans emprise publiée. Répétée sur
 * chaque ligne (un seul agrégat, joint), `NULL` si aucune zone observée. La boîte 3857 se transforme
 * par ses coins : Mercator garde les méridiens et les parallèles droits.
 *
 * `code` (story `backlog-contours-5-autres-surfaces`, D5-2) : la seule zone de ce code, en paramètre
 * positionnel après ceux de la présence. Les bornes mènent alors la jointure : une ligne tant que la
 * VM sert le type, son `id` à `NULL` si le code n'y est pas (la route rend `zones: []`, pas le 404).
 * L'emprise n'y est pas calculée : 150 ms sur herpéto (l'agrégat parcourt les 34 839 communes) à
 * chaque page et chaque image, pour un champ qu'aucune ne lit ; la route l'omet (mesures de la story).
 */
export function sqlTableContours(config: TerritoireConfig, code?: string): { sql: string; params: unknown[] } {
  const presence = sqlZonePorteDesDonnees(config, 'c.area_code', 2)
  const nom = config.generique
    ? { colonne: 'zz.libelle', jointure: `LEFT JOIN ${diffusion('zonage_zone')} zz ON zz.code_source = c.area_type_code AND zz.code = c.area_code` }
    : {
        colonne: 'a.area_name',
        jointure: `LEFT JOIN ref_geo.bib_areas_types bat ON bat.type_code = c.area_type_code
          LEFT JOIN ref_geo.l_areas a ON a.id_type = bat.id_type AND a.area_code = c.area_code`,
      }
  const emprise = code === undefined
    ? `SELECT ST_Transform(ST_SetSRID(ST_Extent(c.geom)::geometry, 3857), 4326) AS g
            FROM ${vm('contours_paliers')} c
            JOIN bornes b ON c.palier = b.palier_min
           WHERE c.area_type_code = $1
             AND ${presence.clause}`
    : 'SELECT NULL::geometry AS g'
  const numeroCode = 2 + presence.params.length
  const zones = code === undefined
    ? {
        depuis: `FROM ${vm('contours_paliers')} c
          JOIN bornes b ON c.palier = b.palier_max
          CROSS JOIN emprise e`,
        fin: `WHERE c.area_type_code = $1
         ORDER BY c.id_tuile`,
      }
    : {
        depuis: `FROM bornes b
          CROSS JOIN emprise e
          LEFT JOIN ${vm('contours_paliers')} c
            ON c.palier = b.palier_max
           AND c.area_type_code = $1
           AND c.area_code = $${numeroCode}`,
        fin: `WHERE b.palier_max IS NOT NULL`,
      }
  const sql = `
        WITH bornes AS (
          SELECT min(palier) AS palier_min, max(palier) AS palier_max
            FROM ${vm('contours_paliers')}
           WHERE area_type_code = $1
        ),
        emprise AS (
          ${emprise}
        )
        SELECT c.id_tuile AS id,
               c.area_code AS code,
               ${nom.colonne} AS nom,
               NOT ${presence.clause} AS sans_obs,
               b.palier_min,
               b.palier_max,
               ST_XMin(e.g) AS e_ouest,
               ST_YMin(e.g) AS e_sud,
               ST_XMax(e.g) AS e_est,
               ST_YMax(e.g) AS e_nord
          ${zones.depuis}
          ${nom.jointure}
         ${zones.fin}
      `
  return { sql, params: [config.areaTypeCode, ...presence.params, ...(code === undefined ? [] : [code])] }
}

/** Une ligne de `sqlTableContours`. */
export interface LigneTableContours {
  /** `NULL` sous `?code=` quand le code n'est pas dans la VM (D5-2). */
  id: number | null
  code: string
  nom: string | null
  sans_obs: boolean
  palier_min: number
  palier_max: number
  e_ouest: number | null
  e_sud: number | null
  e_est: number | null
  e_nord: number | null
}

/** La boîte `[ouest, sud, est, nord]` d'une ligne de la table, `null` si elle n'est pas lisible. */
export function empriseDeLigne(ligne: Pick<LigneTableContours, 'e_ouest' | 'e_sud' | 'e_est' | 'e_nord'> | undefined): EmpriseTable | null {
  if (!ligne) return null
  const boite = [ligne.e_ouest, ligne.e_sud, ligne.e_est, ligne.e_nord].map((v) => (v === null || v === undefined ? Number.NaN : Number(v)))
  return boite.every(Number.isFinite) ? (boite as EmpriseTable) : null
}
