// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Harnais de la fixture F-diff (story `backlog-sensibilite-2`, AC5 ; décision D-R18 du cadrage).
 *
 *   npx tsx scripts/sensibilite/harnais_fixture.ts --fixture-seule
 *   npx tsx scripts/sensibilite/harnais_fixture.ts
 *   npx tsx scripts/sensibilite/harnais_fixture.ts --adaptateur mdv
 *
 * Le mode complet joue aussi le contrat zonage (story `backlog-territoires-1`) : `zonage.sql` après
 * l'adaptateur, la publication après la couche, et les étapes de `scripts/zonage/verificationsZonage.ts` ;
 * puis le rattachement par la fabrication (story `backlog-territoires-2`), étapes de
 * `scripts/zonage/verificationsRattachement.ts`, `calculer_liens.sql` et `construire_couche.sql` par `psql`.
 *
 * Options :
 *   --connexion <url>   sans mot de passe ; défaut postgresql://sensi_harnais@127.0.0.1:15432
 *                       (port local du tunnel SSH vers le serveur)
 *   --base <nom>        défaut sensi_fixture ; tout nom hors `sensi_fixture[_suffixe]` est refusé
 *   --env <fichier>     fichier du mot de passe, défaut .env.sensi-harnais.local
 *                       (variable SENSI_HARNAIS_PASSWORD) ; JAMAIS .env.local
 *   --fixture-seule     joue la fixture et vérifie ses relations géométriques, sans la couche
 *   --adaptateur mdv    (story 8) projette F-diff dans le schéma `mdv`, supprime les schémas
 *                       GeoNature, puis construit la couche par `adaptateur_mdv.sql` ; défaut `web`
 *
 * À chaque passage : `SET jit = off`, création des schémas GeoNature de la fixture depuis les
 * fichiers du dépôt (lus sur place, jamais copiés), vérifications, puis suppression des schémas
 * dans `finally`. Le mode complet joue la couche de diffusion (`couche_diffusion.sql`, story 3),
 * la construit deux fois et la compare aux attendus écrits à la main (`fixture/attendus.json`).
 *
 * Verrou : chaque harnais (celui-ci, `harnais_roles.ts`, `harnais_calcul.ts`) prend le verrou
 * consultatif `CLE_VERROU_HARNAIS` à la connexion, et attend s'il est pris. Deux passages
 * simultanés sur la même base se détruiraient : chacun supprime les schémas de l'autre.
 *
 * Garde-fou : ce script supprime `gn_synthese`, `ref_geo`, `taxonomie`, `ref_nomenclatures`, et
 * les schémas `web`, `diffusion`, `sensi` que pose le harnais des rôles (story 6a). Il refuse donc
 * toute base dont le nom n'est pas celui de la fixture, et tout schéma existant qui n'a pas été
 * posé par un passage précédent du harnais (marqueur : `fixture.parametres`).
 *
 * La base et le rôle se créent une fois, par superutilisateur : `creer_base_harnais.sql`, procédure
 * dans `docs/diffusion/harnais-fixture.md`.
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { Client, type QueryResult } from 'pg'
import { comparerCouche, formaterEcart, type Attendus } from './comparaisonCouche'
import { afficherInventaire, afficherRapport, inventaireMdv, sonderSources } from './preflight_sources'
import { confronterInventaire } from './rapportSources'
import { empreinteCorrespondance } from '../../src/lib/sensibilite/correspondanceEmpreinte'
import {
  COLONNES_LOCALISANTES,
  COLONNES_OBS_DIFFUSION,
  COLONNES_OBS_ZONE_PUBLIQUE,
  CONTRAT_ADAPTATEUR,
} from '../../src/lib/sensibilite/coucheDiffusion'
import {
  empreinteZonage,
  verifierContratZonageSource,
  verifierIndexUnites,
  verifierSansEnable,
  verifierTablesPubliees,
  verifierTemoinNonDiffuse,
  verifierVuesInchangees,
  verifierZonesPubliees,
} from '../zonage/verificationsZonage'
import { verifierRattachement } from '../zonage/verificationsRattachement'
import { verifierEmprise } from '../zonage/verificationsEmprise'
import { verifierGrandeurs, verifierPlanRecherche } from './verificationsGrandeurs'

const RACINE = path.resolve(__dirname, '..', '..')
const DOSSIER_FIXTURE = path.join(RACINE, 'scripts', 'sensibilite', 'fixture')
/** Le cœur de la couche (story 3). Son absence fait échouer le mode complet. */
export const FICHIER_COUCHE = path.join(RACINE, 'scripts', 'sensibilite', 'couche_diffusion.sql')
/** Les adaptateurs (story 8, D8-1) : un seul par base, joué juste après le cœur. */
export const FICHIERS_ADAPTATEUR = {
  web: path.join(RACINE, 'scripts', 'sensibilite', 'adaptateur_web.sql'),
  mdv: path.join(RACINE, 'scripts', 'sensibilite', 'adaptateur_mdv.sql'),
} as const
export type Adaptateur = keyof typeof FICHIERS_ADAPTATEUR
/** Le contrat zonage (story `backlog-territoires-1`), joué après l'adaptateur (D1-2). */
export const FICHIER_ZONAGE = path.join(RACINE, 'scripts', 'zonage', 'zonage.sql')

/** Joue le cœur, un adaptateur puis le zonage, tels qu'écrits : ce que fait l'opérateur par `psql`. */
export async function definirCouche(client: Client, adaptateur: Adaptateur = 'web'): Promise<void> {
  await client.query(readFileSync(FICHIER_COUCHE, 'utf8'))
  await client.query(readFileSync(FICHIERS_ADAPTATEUR[adaptateur], 'utf8'))
  await client.query(readFileSync(FICHIER_ZONAGE, 'utf8'))
}

/** Verrou consultatif des harnais, distinct du verrou des données (`CLE_VERROU_DONNEES`). */
export const CLE_VERROU_HARNAIS = 7202610071

/**
 * Schémas posés par un passage (celui-ci ou le harnais des rôles, `scripts/roles/harnais_roles.ts`),
 * tous supprimés au nettoyage. `web`, `diffusion` et `sensi` n'existent que sur la base de fixture.
 */
export const SCHEMAS_FIXTURE = ['gn_synthese', 'ref_geo', 'taxonomie', 'ref_nomenclatures', 'fixture', 'web', 'diffusion', 'sensi', 'zonage', 'mdv']
/** Schémas GeoNature, supprimés en mode `mdv` avant la couche : la preuve que rien ne les lit. */
export const SCHEMAS_GEONATURE = ['gn_synthese', 'ref_nomenclatures', 'ref_geo', 'taxonomie']
export const BASE_AUTORISEE = /^sensi_fixture(_[a-z0-9]+)?$/

/** Identifiants SENSIBILITE de la base de démo, relevés le 2026-10-07 (code → id). */
const IDS_DEMO: Record<string, number> = { '0': 67, '1': 68, '1b': 1002, '2': 69, '3': 70, '4': 71 }

interface Relation {
  nom: string
  sql: string
}

/**
 * Les relations géométriques que le catalogue des cas annonce. Chaque requête rend un booléen ;
 * `true` attendu. Si l'une est fausse, les attendus reposent sur un territoire qui n'est pas
 * celui qu'on croit.
 */
const zone = (type: string, code: string) =>
  `(SELECT a.geom FROM ref_geo.l_areas a JOIN ref_geo.bib_areas_types t USING (id_type)
     WHERE t.type_code = '${type}' AND a.area_code = '${code}')`
const obs = (id: number) => `(SELECT the_geom_local FROM gn_synthese.synthese WHERE id_synthese = ${id})`
const partageUnBord = (g1: string, g2: string) =>
  `(ST_Touches(${g1}, ${g2}) AND ST_Length(ST_Intersection(${g1}, ${g2})) > 0)`
const interieursSeCoupent = (g1: string, g2: string) => `ST_Relate(${g1}, ${g2}, 'T********')`

export const RELATIONS: Relation[] = [
  { nom: 'A et B limitrophes', sql: partageUnBord(zone('COM', 'J0001'), zone('COM', 'J0002')) },
  { nom: 'A et C limitrophes', sql: partageUnBord(zone('COM', 'J0001'), zone('COM', 'J0003')) },
  { nom: 'B et C limitrophes', sql: partageUnBord(zone('COM', 'J0002'), zone('COM', 'J0003')) },
  { nom: 'B et D limitrophes', sql: partageUnBord(zone('COM', 'J0002'), zone('COM', 'J0004')) },
  { nom: 'C et D limitrophes', sql: partageUnBord(zone('COM', 'J0003'), zone('COM', 'J0004')) },
  { nom: 'A et D ne se touchent pas', sql: `NOT ST_Intersects(${zone('COM', 'J0001')}, ${zone('COM', 'J0004')})` },
  {
    nom: 'EPCI = A ∪ B',
    sql: `ST_Equals(${zone('EPCI', 'J-EPCI-1')}, ST_Union(${zone('COM', 'J0001')}, ${zone('COM', 'J0002')}))`,
  },
  {
    nom: 'ZNIEFF à cheval sur A et B',
    sql: `${interieursSeCoupent(zone('ZNIEFF1', 'J-ZN-1'), zone('COM', 'J0001'))}
      AND ${interieursSeCoupent(zone('ZNIEFF1', 'J-ZN-1'), zone('COM', 'J0002'))}`,
  },
  {
    nom: 'chaque M5 dans exactement une M10',
    sql: `NOT EXISTS (
      SELECT 1 FROM ref_geo.l_areas m5 JOIN ref_geo.bib_areas_types t5 ON t5.id_type = m5.id_type AND t5.type_code = 'M5'
       WHERE (SELECT count(*) FROM ref_geo.l_areas m10 JOIN ref_geo.bib_areas_types t10
                ON t10.id_type = m10.id_type AND t10.type_code = 'M10'
               WHERE ST_CoveredBy(m5.geom, m10.geom)) <> 1)`,
  },
  {
    nom: 'aucune M5 sur le département J2 (variante sans M5)',
    sql: `NOT EXISTS (
      SELECT 1 FROM ref_geo.l_areas m5 JOIN ref_geo.bib_areas_types t5 ON t5.id_type = m5.id_type AND t5.type_code = 'M5'
       WHERE ${interieursSeCoupent('m5.geom', zone('DEP', 'J2'))})`,
  },
  {
    nom: 'obs 12 (CAS-11) déborde sur deux M10',
    sql: `(SELECT count(*) = 2 FROM ref_geo.l_areas a JOIN ref_geo.bib_areas_types t USING (id_type)
            WHERE t.type_code = 'M10' AND ${interieursSeCoupent(obs(12), 'a.geom')})`,
  },
  {
    nom: 'obs 13 (CAS-12) dans A, à cheval sur deux M5',
    sql: `ST_Within(${obs(13)}, ${zone('COM', 'J0001')})
      AND (SELECT count(*) = 2 FROM ref_geo.l_areas a JOIN ref_geo.bib_areas_types t USING (id_type)
            WHERE t.type_code = 'M5' AND ${interieursSeCoupent(obs(13), 'a.geom')})`,
  },
  {
    nom: 'obs 14 (CAS-13) couverte par deux communes',
    sql: `ST_Covers(${zone('COM', 'J0001')}, ${obs(14)}) AND ST_Covers(${zone('COM', 'J0002')}, ${obs(14)})`,
  },
  {
    nom: 'obs 14 (CAS-13) rattachée à A et à B par cor_area_synthese',
    sql: `(SELECT count(*) = 2 FROM gn_synthese.cor_area_synthese c JOIN ref_geo.l_areas a USING (id_area)
            JOIN ref_geo.bib_areas_types t USING (id_type) WHERE c.id_synthese = 14 AND t.type_code = 'COM')`,
  },
  {
    nom: 'obs 15 (CAS-14) à cheval sur deux départements',
    sql: `${interieursSeCoupent(obs(15), zone('DEP', 'J1'))} AND ${interieursSeCoupent(obs(15), zone('DEP', 'J2'))}`,
  },
  {
    nom: 'obs 16 (CAS-15) hors de toute commune',
    sql: `NOT EXISTS (SELECT 1 FROM ref_geo.l_areas a JOIN ref_geo.bib_areas_types t USING (id_type)
            WHERE t.type_code = 'COM' AND ST_Intersects(a.geom, ${obs(16)}))`,
  },
  {
    nom: 'obs 18 saisie sous un synonyme de cd_ref 9000003',
    sql: `(SELECT t.cd_nom <> t.cd_ref AND t.cd_ref = 9000003 FROM gn_synthese.synthese s
             JOIN taxonomie.taxref t ON t.cd_nom = s.cd_nom WHERE s.id_synthese = 18)`,
  },
  { nom: 'RNN dans le PNR (story 4)', sql: `ST_Within(${zone('RNN', 'J-RNN-1')}, ${zone('PNR', 'J-PNR-1')})` },
  { nom: 'ENS dans D (story 4)', sql: `ST_Within(${zone('ENS', 'J-ENS-1')}, ${zone('COM', 'J0004')})` },
  {
    nom: 'obs 30 (CAS-28) dans le PNR et dans la RNN',
    sql: `ST_Within(${obs(30)}, ${zone('PNR', 'J-PNR-1')}) AND ST_Within(${obs(30)}, ${zone('RNN', 'J-RNN-1')})`,
  },
  {
    nom: 'obs 32 (CAS-30) dans une maille 5 km à cheval sur A et B',
    sql: `ST_Within(${obs(32)}, ${zone('M5', '5kmL93E0605N6905')})
      AND ${interieursSeCoupent(zone('M5', '5kmL93E0605N6905'), zone('COM', 'J0001'))}
      AND ${interieursSeCoupent(zone('M5', '5kmL93E0605N6905'), zone('COM', 'J0002'))}`,
  },
  {
    // Story backlog-territoires-9 : le point est à 10,001 unités de Lambert 93 de B (9,9985 m réels).
    nom: 'obs 38 (CAS-35) dans A, à 10,001 unités de Lambert 93 de B, dans la maille 5 km 605-6910',
    sql: `ST_Within(${obs(38)}, ${zone('COM', 'J0001')}) AND abs(ST_Distance(${obs(38)}, ${zone('COM', 'J0002')}) - 10.001) < 1e-6
      AND ST_Within(${obs(38)}, ${zone('M5', '5kmL93E0605N6910')})`,
  },
  {
    nom: 'statuts : 34 absente, 35 et 38 invalides, 31 présente et certaine, toutes les autres vides',
    sql: `(SELECT array_agg(s.id_synthese || ':' || coalesce(o.cd_nomenclature, '-') || ':' || coalesce(v.cd_nomenclature, '-') ORDER BY s.id_synthese)
               = ARRAY['31:Pr:1', '34:No:-', '35:-:4', '38:-:4']
             FROM gn_synthese.synthese s
             LEFT JOIN ref_nomenclatures.t_nomenclatures o ON o.id_nomenclature = s.id_nomenclature_observation_status
             LEFT JOIN ref_nomenclatures.t_nomenclatures v ON v.id_nomenclature = s.id_nomenclature_valid_status
            WHERE s.id_nomenclature_observation_status IS NOT NULL OR s.id_nomenclature_valid_status IS NOT NULL)`,
  },
  {
    nom: 'id_nomenclature adverses : 1b plus petit que 0',
    sql: `(SELECT max(id_nomenclature) FILTER (WHERE cd_nomenclature = '1b')
                < max(id_nomenclature) FILTER (WHERE cd_nomenclature = '0')
             FROM ref_nomenclatures.t_nomenclatures n JOIN ref_nomenclatures.bib_nomenclatures_types b USING (id_type)
            WHERE b.mnemonique = 'SENSIBILITE')`,
  },
  {
    nom: 'id_nomenclature adverses : aucun code ne garde son id de la base de démo',
    sql: `NOT EXISTS (SELECT 1 FROM ref_nomenclatures.t_nomenclatures n
            JOIN ref_nomenclatures.bib_nomenclatures_types b USING (id_type)
           WHERE b.mnemonique = 'SENSIBILITE' AND (n.cd_nomenclature, n.id_nomenclature) IN (${Object.entries(IDS_DEMO)
             .map(([c, id]) => `('${c}', ${id})`)
             .join(', ')}))`,
  },
  {
    nom: 'seules les 8 observations sans niveau (cas 08, 19 à 22, 25 à 27) ont une sensibilité vide',
    sql: `(SELECT array_agg(id_synthese ORDER BY id_synthese) = ARRAY[8, 21, 22, 23, 24, 27, 28, 29]
             FROM gn_synthese.synthese WHERE id_nomenclature_sensitivity IS NULL)`,
  },
]

function argument(nom: string, defaut: string): string {
  const i = process.argv.indexOf(nom)
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : defaut
}

function lireMotDePasse(fichier: string): string {
  if (process.env.SENSI_HARNAIS_PASSWORD) return process.env.SENSI_HARNAIS_PASSWORD
  if (path.basename(fichier) === '.env.local') throw new Error('Le mot de passe du harnais ne vit jamais dans .env.local.')
  if (!existsSync(fichier)) throw new Error(`Fichier de mot de passe absent : ${fichier} (SENSI_HARNAIS_PASSWORD=…).`)
  for (const brute of readFileSync(fichier, 'utf8').split('\n')) {
    const m = brute.trim().match(/^SENSI_HARNAIS_PASSWORD=(.*)$/)
    if (m) return m[1].replace(/^(['"])(.*)\1$/, '$2')
  }
  throw new Error(`SENSI_HARNAIS_PASSWORD absent de ${fichier}.`)
}

/** Refuse de toucher des schémas qu'un passage du harnais n'a pas posés. */
export async function verifierTerrainVierge(client: Client): Promise<void> {
  const presents = (
    await client.query('SELECT nspname FROM pg_namespace WHERE nspname = ANY($1)', [SCHEMAS_FIXTURE])
  ).rows.map((r) => r.nspname as string)
  if (presents.length === 0) return
  const marque = (await client.query("SELECT to_regclass('fixture.parametres') IS NOT NULL AS m")).rows[0].m
  if (!marque) {
    throw new Error(
      `Schémas présents sans marqueur de la fixture (${presents.join(', ')}) : ce n'est pas une base de harnais, rien n'est supprimé.`,
    )
  }
  console.log(`Restes d'un passage interrompu (${presents.join(', ')}) : supprimés.`)
  await nettoyer(client)
}

export async function nettoyer(client: Client): Promise<void> {
  await client.query(`DROP SCHEMA IF EXISTS ${SCHEMAS_FIXTURE.join(', ')} CASCADE`)
}

export async function jouerFichier(client: Client, nom: string): Promise<void> {
  const chemin = path.join(DOSSIER_FIXTURE, nom)
  await client.query(readFileSync(chemin, 'utf8'))
  console.log(`✓ ${path.relative(RACINE, chemin)} joué`)
}

/**
 * Connexion du harnais (`--connexion`, `--base`, `--env`), partagée avec le harnais des rôles.
 * Refuse toute base hors `sensi_fixture[_suffixe]` et tout mot de passe dans l'URL.
 */
export interface ParametresHarnais {
  host: string
  port: number
  user: string
  password: string
  database: string
}

/** Paramètres de connexion du harnais, lus une fois ; aussi passés à `psql` (harnais des VMs). */
export function parametresHarnais(): ParametresHarnais {
  const base = argument('--base', 'sensi_fixture')
  if (!BASE_AUTORISEE.test(base)) throw new Error(`Base refusée : « ${base} » n'est pas une base de fixture.`)
  const url = new URL(argument('--connexion', 'postgresql://sensi_harnais@127.0.0.1:15432'))
  if (url.password) throw new Error('Pas de mot de passe dans --connexion : il passerait dans la liste des processus.')
  return {
    // `new URL('postgresql://u@[::1]:1').hostname` garde les crochets, que `pg` ne résout pas.
    host: url.hostname.replace(/^\[|\]$/g, ''),
    port: Number(url.port || 5432),
    user: decodeURIComponent(url.username),
    password: lireMotDePasse(argument('--env', path.join(RACINE, '.env.sensi-harnais.local'))),
    database: base,
  }
}

export async function connecterHarnais(): Promise<{ client: Client; base: string }> {
  const parametres = parametresHarnais()
  const base = parametres.database
  const client = new Client(parametres)
  await client.connect()
  const libre = (await client.query('SELECT pg_try_advisory_lock($1) AS ok', [CLE_VERROU_HARNAIS])).rows[0].ok
  if (!libre) {
    console.log(`Un autre harnais tient le verrou ${CLE_VERROU_HARNAIS} sur ${base} : attente…`)
    await client.query('SELECT pg_advisory_lock($1)', [CLE_VERROU_HARNAIS])
  }
  return { client, base }
}

// ── La couche de diffusion sur la fixture (story 3) ────────────────────────────────────────────

/**
 * Joue le cœur et l'adaptateur `web` tels qu'écrits, puis y copie les entrées de la fixture : les
 * déclarations par source, les niveaux calculés (story 0), le floutage fait par la source.
 */
export async function jouerCouche(client: Client): Promise<void> {
  await definirCouche(client, 'web')
  await client.query(`INSERT INTO sensi.declaration_source (id_source, traitement, declare_le, declare_par)
    SELECT d.id_source, d.traitement, p.date_reference::timestamptz, 'fixture F-diff'
      FROM fixture.declaration_source d CROSS JOIN fixture.parametres p
    ON CONFLICT (id_source) DO UPDATE SET traitement = EXCLUDED.traitement`)
  await client.query(`INSERT INTO sensi.niveau_calcule (unique_id_sinp, cd_nomenclature, origine, ref_version, moteur_version, calcule_le)
    SELECT n.unique_id_sinp, n.cd_nomenclature, n.origine, 'fixture', 'fixture', p.date_reference::timestamptz
      FROM fixture.niveau_calcule n CROSS JOIN fixture.parametres p
    ON CONFLICT (unique_id_sinp) DO NOTHING`)
  await client.query(`INSERT INTO sensi.grain_declare_source (id_synthese, grain)
    SELECT id_synthese, grain FROM fixture.grain_declare_source ON CONFLICT (id_synthese) DO NOTHING`)
}

/**
 * Construit la couche à la date de référence de la fixture puis publie le zonage, comme
 * `construire_couche.sql`, dans une seule transaction (D1-7) : la garde du rattachement (story
 * `backlog-territoires-2`), la couche, la publication. Un message à plusieurs instructions forme une
 * transaction implicite, et s'inscrit dans celle de l'appelant quand une étape en a ouvert une.
 */
export async function construireCouche(client: Client, generation: string): Promise<Record<string, unknown>> {
  await client.query('SET statement_timeout = 0')
  const r = (await client.query(
    `SELECT zonage.verifier_rattachement() AS rattachement;
     SELECT sensi.construire_couche((SELECT date_reference FROM fixture.parametres), ${client.escapeLiteral(generation)}) AS resume;
     SELECT zonage.publier() AS zonage`,
  )) as unknown as QueryResult[]
  return r[1].rows[0].resume
}

/**
 * Empreinte de ce que la couche publie et calcule, hors identifiant de génération et heure de
 * calcul : deux constructions sur les mêmes entrées doivent la rendre à l'identique (AC1).
 */
export async function empreinteCouche(client: Client): Promise<string> {
  const requetes = [
    `SELECT id_synthese, unique_id_sinp, id_source, cd_nom, cd_ref, date_min, date_max, niveau_source, niveau_calcule,
            ref_version, moteur_version, grain_declare_source, declaration, grain_niveau, grain_plancher, sensi_grain,
            sensi_origine, escalade, unite_type_code, unite_area_code, version_regles, date_reference
       FROM sensi.obs_sensibilite`,
    `SELECT ${COLONNES_OBS_DIFFUSION.filter((c) => c !== 'generation' && !c.startsWith('geom')).join(', ')},
            ST_AsText(geom) AS geom, ST_AsText(geom_point, 6) AS geom_point
       FROM diffusion.obs_diffusion`,
    `SELECT ${COLONNES_OBS_ZONE_PUBLIQUE.filter((c) => c !== 'zone_id_area').join(', ')} FROM diffusion.obs_zone_publique`,
    `SELECT u.area_code AS unite, uz.grain_unite, uz.zone_type_code, uz.zone_area_code, uz.couvre, round(uz.surface_commune_m2)
       FROM diffusion.unite_zone uz JOIN ref_geo.l_areas u ON u.id_area = uz.unite_id_area`,
  ]
  const h = createHash('sha256')
  for (const sql of requetes) {
    const lignes = (await client.query(`SELECT t::text AS l FROM (${sql}) t ORDER BY 1`)).rows.map((r) => r.l as string)
    h.update(lignes.join('\n') + '\n--\n')
  }
  return h.digest('hex')
}

const scalaire = async (client: Client, sql: string, params: unknown[] = []): Promise<unknown> =>
  Object.values((await client.query(sql, params)).rows[0] ?? {})[0]

type Etape = (ok: boolean, texte: string) => void

/** Zones désactivées par l'étape des unités inactives : tout ce que touche CAS-04, et son département. */
export const ZONES_DESACTIVEES = ['J1', 'J0001', 'J0002', 'J-EPCI-1', 'J-ZN-1', '10kmL93E060N690']

/**
 * Unités et zones inactives (mise en base du 2026-10-11, story `backlog-sensibilite-0`, T9) :
 * `enable` borne l'emprise servie par l'instance, jamais la diffusion. Une observation sensible
 * hors de l'emprise garde son grain et ses zones de dilution ; avec le filtre, elle montait
 * jusqu'à `non_diffuse` (90 % des sensibles SiRF de la démo). Joué dans une transaction annulée :
 * la couche servie n'est pas touchée.
 */
async function verifierUnitesInactives(client: Client, etape: Etape, attendus: Attendus): Promise<void> {
  const cas = attendus.observations.find((o) => o.cas === 'CAS-04')!
  const attenduesZones = cas.zones.map((z) => `${z.type_code} ${z.area_code} ${z.appartenance}`).sort()
  const servie = await scalaire(client, 'SELECT DISTINCT generation FROM diffusion.obs_diffusion')
  await client.query('BEGIN')
  try {
    const n = (await client.query('UPDATE ref_geo.l_areas SET enable = false WHERE area_code = ANY($1)', [ZONES_DESACTIVEES])).rowCount
    await construireCouche(client, 'fixture-inactives')
    const r = (await client.query(`SELECT sensi_grain, unite_area_code FROM sensi.obs_sensibilite WHERE id_synthese = $1`,
      [cas.id_synthese])).rows[0]
    const zones = (await client.query(`SELECT zone_type_code || ' ' || zone_area_code || ' ' || appartenance AS z
        FROM diffusion.obs_zone_publique WHERE id_synthese = $1 AND zone_type_code = ANY($2)`,
      [cas.id_synthese, attendus.types_zone_publics])).rows.map((x) => x.z as string).sort()
    etape(
      n === ZONES_DESACTIVEES.length && r?.sensi_grain === cas.grain && r?.unite_area_code === cas.unite?.area_code,
      `unités inactives : CAS-04 garde ${cas.grain} ${cas.unite?.area_code} quand ses ${n} zones sont inactives (obtenu ${r?.sensi_grain} ${r?.unite_area_code ?? '-'})`,
    )
    etape(
      JSON.stringify(zones) === JSON.stringify(attenduesZones),
      `unités inactives : CAS-04 garde ses ${attenduesZones.length} zones de dilution (obtenu ${zones.length}${zones.length === attenduesZones.length ? '' : ` : en trop ${zones.filter((z) => !attenduesZones.includes(z)).join(', ') || 'aucune'}, manquantes ${attenduesZones.filter((z) => !zones.includes(z)).join(', ') || 'aucune'}`})`,
    )
  } finally {
    await client.query('ROLLBACK')
  }
  etape(
    (await scalaire(client, 'SELECT DISTINCT generation FROM diffusion.obs_diffusion')) === servie &&
      (await scalaire(client, 'SELECT count(*) FROM ref_geo.l_areas WHERE NOT enable')) === '0',
    `unités inactives : transaction annulée, couche ${String(servie)} et ref_geo intacts`,
  )
}

/**
 * Dilution bornée au territoire de la source (2026-10-12, story `backlog-sensibilite-0`) : une
 * observation diluée n'est comptée que dans les zones où la source a au moins un rattachement
 * (`sensi.source_obs_zone`). Sans cette borne, une maille 10 km à cheval sur la limite régionale
 * étalait ses observations sur 400 communes hors des Hauts-de-France, sur la démo. Dans une
 * transaction annulée, la commune B perd ses rattachements : CAS-04 (maille 10 km sur A et B) ne
 * doit plus compter B, et garde ses autres zones.
 */
async function verifierZonesDeLaSource(client: Client, etape: Etape, attendus: Attendus): Promise<void> {
  const cas = attendus.observations.find((o) => o.cas === 'CAS-04')!
  const attenduesZones = cas.zones
    .filter((z) => !(z.type_code === 'COM' && z.area_code === 'J0002'))
    .map((z) => `${z.type_code} ${z.area_code} ${z.appartenance}`).sort()
  const servie = await scalaire(client, 'SELECT DISTINCT generation FROM diffusion.obs_diffusion')
  await client.query('BEGIN')
  try {
    const n = (await client.query(`DELETE FROM gn_synthese.cor_area_synthese
        WHERE id_area = (SELECT id_area FROM ref_geo.l_areas WHERE area_code = 'J0002')`)).rowCount ?? 0
    await construireCouche(client, 'fixture-zones-source')
    const zones = (await client.query(`SELECT zone_type_code || ' ' || zone_area_code || ' ' || appartenance AS z
        FROM diffusion.obs_zone_publique WHERE id_synthese = $1 AND zone_type_code = ANY($2)`,
      [cas.id_synthese, attendus.types_zone_publics])).rows.map((x) => x.z as string).sort()
    etape(
      n > 0 && JSON.stringify(zones) === JSON.stringify(attenduesZones),
      `dilution bornée : sans rattachement dans B (${n} retirés), CAS-04 garde ${attenduesZones.length} zones sans B (obtenu ${zones.length}${zones.includes('COM J0002 diluee') ? ', B encore comptée' : ''})`,
    )
  } finally {
    await client.query('ROLLBACK')
  }
  etape(
    (await scalaire(client, 'SELECT DISTINCT generation FROM diffusion.obs_diffusion')) === servie,
    `dilution bornée : transaction annulée, couche ${String(servie)} intacte`,
  )
}

/** AC5 de la story 3, dans les deux modes : rien de ce qui localise ne sort hors du grain `precis`. */
async function verifierRienNeFuit(client: Client, etape: Etape): Promise<void> {
  const colonnes = (await client.query(`SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'diffusion' AND table_name = 'obs_diffusion' ORDER BY ordinal_position`)).rows.map((r) => r.column_name)
  etape(JSON.stringify(colonnes) === JSON.stringify(COLONNES_OBS_DIFFUSION), 'AC5 colonnes de obs_diffusion = COLONNES_OBS_DIFFUSION')
  const colonnesZ = (await client.query(`SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'diffusion' AND table_name = 'obs_zone_publique' ORDER BY ordinal_position`)).rows.map((r) => r.column_name)
  etape(JSON.stringify(colonnesZ) === JSON.stringify(COLONNES_OBS_ZONE_PUBLIQUE), 'AC5 colonnes de obs_zone_publique = COLONNES_OBS_ZONE_PUBLIQUE')
  etape(
    (await scalaire(client, `SELECT count(*) FROM diffusion.obs_diffusion WHERE sensi_grain = 'non_diffuse'`)) === '0',
    'AC5 aucun grain non_diffuse dans obs_diffusion',
  )
  const fuite = COLONNES_LOCALISANTES.map((c) => `${c} IS NOT NULL`).join(' OR ')
  etape(
    (await scalaire(client, `SELECT count(*) FROM diffusion.obs_diffusion WHERE sensi_grain <> 'precis' AND (${fuite})`)) === '0',
    'AC5 aucune ligne non precis avec une géométrie ou un champ localisant',
  )
  etape(
    (await scalaire(client, `SELECT count(*) FROM diffusion.obs_zone_publique z
        JOIN sensi.obs_sensibilite o USING (id_synthese) WHERE o.sensi_grain = 'non_diffuse'`)) === '0',
    'AC5 aucune observation non diffusée dans obs_zone_publique',
  )
}

/**
 * Définition de `unite_zone` avant la story 10 (commit 2477c072) : toutes les unités contre toutes
 * les zones publiées. Recopiée ici, jamais relue dans `couche_diffusion.sql` : l'oracle doit rester
 * fixe quand la construction change (restriction, remèdes de second rang). Le filtre `enable` en a
 * été retiré le 2026-10-11, comme de la couche (`verifierUnitesInactives`) ; les zones y sont bornées
 * au territoire de la source depuis le 2026-10-12 (`verifierZonesDeLaSource`). La surface commune s'y
 * mesure par la fonction du cœur, sur l'ellipsoïde, depuis la story `backlog-territoires-9` : l'oracle
 * vérifie la restriction aux unités utilisées, pas la mesure (prouvée contre pyproj,
 * `verificationsGrandeurs.ts`).
 */
export const UNITE_ZONE_REFERENCE = `
  WITH unites AS (
    SELECT su.id_area, su.type_code, su.area_code, su.geom, gu.grain, gu.cote_min_grille_m
      FROM sensi.grain_unite gu
      JOIN sensi.source_unites su ON su.type_code = gu.type_code
  ),
  zones AS (
    SELECT su.id_area, su.type_code, su.area_code, su.geom, g.cote_m
      FROM sensi.source_unites su
      JOIN sensi.type_zone_publie tp ON tp.type_code = su.type_code
      LEFT JOIN sensi.grille g ON g.type_code = su.type_code
     WHERE g.cote_m IS NOT NULL
        OR EXISTS (SELECT 1 FROM sensi.source_obs_zone soz WHERE soz.id_area = su.id_area)
  ),
  paires AS (
    SELECT u.id_area AS unite_id_area, u.grain AS grain_unite,
           z.id_area AS zone_id_area, z.type_code AS zone_type_code, z.area_code AS zone_area_code,
           ST_Covers(z.geom, u.geom) AS couvre,
           CASE WHEN u.grain = 'departement' THEN NULL ELSE sensi.aire_m2(ST_Intersection(z.geom, u.geom)) END AS surface_commune_m2
      FROM unites u
      JOIN zones z ON ST_Intersects(z.geom, u.geom) AND NOT ST_Touches(z.geom, u.geom)
     WHERE z.cote_m IS NULL OR (u.cote_min_grille_m IS NOT NULL AND z.cote_m >= u.cote_min_grille_m)
  )
  SELECT unite_id_area, grain_unite, zone_id_area, zone_type_code, zone_area_code, couvre, surface_commune_m2
    FROM paires
   WHERE CASE WHEN grain_unite = 'departement' THEN couvre
              ELSE couvre OR surface_commune_m2 >= sensi.seuil_unite_zone_m2() END`

/** Unités de F-diff qu'aucune observation diluée ne porte : la non-vacuité du contrôle. */
export const UNITES_SANS_OBSERVATION = [
  { type_code: 'COM', area_code: 'J0003' },
  { type_code: 'M10', area_code: '10kmL93E061N691' },
]

/**
 * Story 10 (AC2, AC4), dans les deux modes : `unite_zone` ne porte que des unités utilisées, et
 * égale ligne à ligne l'ancienne définition restreinte à ces unités.
 */
async function verifierUniteZone(client: Client, etape: Etape): Promise<void> {
  etape(
    (await scalaire(client, `SELECT count(*) FROM diffusion.unite_zone uz
        WHERE NOT EXISTS (SELECT 1 FROM sensi.obs_publique p WHERE p.unite_id_area = uz.unite_id_area)`)) === '0',
    'AC2 (story 10) unite_zone : aucune unité sans observation publiée',
  )
  const absentes = (await client.query(`SELECT su.type_code || ' ' || su.area_code AS u,
        EXISTS (SELECT 1 FROM diffusion.unite_zone uz WHERE uz.unite_id_area = su.id_area) AS presente
      FROM sensi.source_unites su
      JOIN jsonb_to_recordset($1::jsonb) AS x(type_code text, area_code text) USING (type_code, area_code)`, [JSON.stringify(UNITES_SANS_OBSERVATION)])).rows
  etape(
    absentes.length === UNITES_SANS_OBSERVATION.length && absentes.every((r) => r.presente === false),
    `AC2 (story 10) unités sans observation diluée absentes de unite_zone (${absentes.map((r) => r.u).join(', ')})`,
  )
  // L'oracle : même projection que l'empreinte, l'unité par son code (lisible en mode `mdv`).
  const projection = (source: string) => `SELECT u.area_code AS unite, x.grain_unite, x.zone_type_code, x.zone_area_code,
        x.couvre, round(x.surface_commune_m2) AS surface
      FROM (${source}) x JOIN sensi.source_unites u ON u.id_area = x.unite_id_area`
  const reference = `SELECT * FROM (${UNITE_ZONE_REFERENCE}) r
      WHERE r.unite_id_area IN (SELECT unite_id_area FROM sensi.obs_publique WHERE unite_id_area IS NOT NULL)`
  const ecarts = (await client.query(`WITH a AS (${projection('SELECT * FROM diffusion.unite_zone')}),
        b AS (${projection(reference)})
      SELECT 'en trop' AS sens, a.*::text AS l FROM (SELECT * FROM a EXCEPT ALL SELECT * FROM b) a
      UNION ALL SELECT 'manquante', b.*::text FROM (SELECT * FROM b EXCEPT ALL SELECT * FROM a) b`)).rows
  for (const e of ecarts.slice(0, 10)) console.log(`  ✗ ${e.sens} : ${e.l}`)
  const n = await scalaire(client, 'SELECT count(*) FROM diffusion.unite_zone')
  etape(
    ecarts.length === 0 && n !== '0',
    `AC4 (story 10) oracle : unite_zone (${n} lignes) = ancienne définition restreinte aux unités utilisées, ${ecarts.length} écart(s)`,
  )
}

/** Les trois vues de l'adaptateur rendent exactement `CONTRAT_ADAPTATEUR` (story 8, AC1). */
async function verifierContrat(client: Client, etape: Etape, adaptateur: Adaptateur): Promise<void> {
  const lignes = (await client.query(`SELECT table_name AS t, column_name AS c, udt_name AS u FROM information_schema.columns
      WHERE table_schema = 'sensi' AND table_name = ANY($1) ORDER BY table_name, ordinal_position`, [Object.keys(CONTRAT_ADAPTATEUR)])).rows
  const obtenu: Record<string, Array<[string, string]>> = {}
  for (const l of lignes) (obtenu[l.t] ??= []).push([l.c, l.u])
  const ecarts = Object.entries(CONTRAT_ADAPTATEUR).filter(([vue, cols]) => JSON.stringify(obtenu[vue] ?? []) !== JSON.stringify(cols))
  for (const [vue] of ecarts) console.log(`  ✗ ${vue} : ${JSON.stringify(obtenu[vue] ?? [])}`)
  etape(ecarts.length === 0, `AC1 (story 8) adaptateur ${adaptateur} : les trois vues rendent CONTRAT_ADAPTATEUR`)
}

/** Le mode complet : la couche contre les attendus et contre ses critères d'acceptation. */
async function verifierCouche(client: Client): Promise<number> {
  let echecs = 0
  const etape = (ok: boolean, texte: string) => {
    if (!ok) echecs++
    console.log(`${ok ? '✓' : '✗'} ${texte}`)
  }
  if (!existsSync(FICHIER_COUCHE)) {
    etape(false, 'couche de diffusion absente (story 3)')
    return echecs
  }
  const attendus: Attendus = JSON.parse(readFileSync(path.join(DOSSIER_FIXTURE, 'attendus.json'), 'utf8'))

  console.log('\nCouche de diffusion :')
  await jouerCouche(client)
  await verifierContratZonageSource(client, etape, 'web')
  await verifierVuesInchangees(client, etape, 'web')
  await verifierIndexUnites(client, etape, 'web')

  // Pré-vol des sources (story 8, AC3), avant la construction : la source 15 n'est pas déclarée.
  const prevol = await sonderSources(client)
  afficherRapport(prevol)
  etape(
    JSON.stringify(prevol.non_declarees) === JSON.stringify([{ id_source: 15, observations: 2 }]) &&
      prevol.non_inscrites === 0 && prevol.niveau_calcule_sans_sinp.length === 0 && prevol.grain_declare_orphelins === 0,
    'AC3 (story 8) pré-vol web : la source 15, non déclarée, et rien d\'autre',
  )

  const resume1 = await construireCouche(client, 'fixture-1')
  console.log(`✓ ${path.relative(RACINE, FICHIER_COUCHE)} et ${path.relative(RACINE, FICHIERS_ADAPTATEUR.web)} joués, couche construite (${JSON.stringify(resume1.par_grain)})`)

  // AC3 : chaque observation contre ses attendus écrits à la main.
  const calcul = (await client.query(`SELECT id_synthese, cd_ref, sensi_grain, sensi_origine, escalade, unite_type_code, unite_area_code
      FROM sensi.obs_sensibilite ORDER BY id_synthese`)).rows
  const publiees = (await client.query('SELECT id_synthese FROM diffusion.obs_diffusion')).rows.map((r) => r.id_synthese as number)
  const zones = (await client.query(`SELECT id_synthese, zone_type_code, zone_area_code, appartenance
      FROM diffusion.obs_zone_publique`)).rows
  const ecarts = comparerCouche(attendus, calcul, publiees, zones)
  for (const e of ecarts) console.log(`  ✗ ${formaterEcart(e)}`)
  const cas = new Set(attendus.observations.map((o) => o.cas)).size
  etape(ecarts.length === 0, `AC3 F-diff : ${attendus.observations.length} observations, ${cas} cas, ${ecarts.length} écart(s)`)

  // AC2 : l'empreinte de la correspondance SQL égale celle du TS.
  const versions = (await client.query('SELECT DISTINCT version_regles AS v FROM sensi.obs_sensibilite')).rows.map((r) => r.v)
  etape(
    versions.length === 1 && versions[0] === empreinteCorrespondance(),
    `AC2 version_regles = empreinte TS (${String(versions[0]).slice(0, 12)}…)`,
  )

  // AC4 : contraintes de la table du calcul.
  etape(
    (await scalaire(client, `SELECT count(*) - count(DISTINCT id_synthese) FROM sensi.obs_sensibilite`)) === '0' &&
      (await scalaire(client, `SELECT count(*) FROM sensi.obs_sensibilite WHERE sensi.rang_grain(sensi_grain) IS NULL`)) === '0',
    'AC4 aucun doublon, aucun grain hors liste',
  )

  // AC5 : rien qui fuit. Contrat de l'adaptateur (story 8).
  await verifierRienNeFuit(client, etape)
  await verifierContrat(client, etape, 'web')

  // Story 10 : unités utilisées seulement, et l'oracle de l'ancienne définition.
  await verifierUniteZone(client, etape)

  // Story backlog-territoires-9 : les grandeurs sur l'ellipsoïde contre pyproj, et le plan de la
  // recherche de l'unité sur sa table de passe.
  await verifierGrandeurs(client, etape)
  await verifierPlanRecherche(client, etape)

  // Contrat zonage (story backlog-territoires-1) : tables publiées, zones, témoin, pas d'enable.
  await verifierTablesPubliees(client, etape)
  await verifierZonesPubliees(client, etape, 'web')
  await verifierTemoinNonDiffuse(client, etape, 'web', (g) => construireCouche(client, g))
  await verifierSansEnable(client, etape)

  // `enable` ne borne pas la diffusion (mise en base du 2026-10-11).
  await verifierUnitesInactives(client, etape, attendus)
  await verifierZonesDeLaSource(client, etape, attendus)

  // AC8 : une requête bbox sur obs_diffusion passe par un index spatial.
  await client.query('SET enable_seqscan = off')
  const plans: string[] = []
  for (const sql of [
    `SELECT id_synthese FROM diffusion.obs_diffusion WHERE geom_point && ST_MakeEnvelope(2.3, 48.9, 2.6, 49.1, 4326)`,
    `SELECT id_synthese FROM diffusion.obs_diffusion WHERE geom && ST_MakeEnvelope(600000, 6900000, 610000, 6910000, 2154)`,
  ]) {
    plans.push(JSON.stringify((await client.query(`EXPLAIN (FORMAT JSON) ${sql}`)).rows[0]['QUERY PLAN']))
  }
  await client.query('RESET enable_seqscan')
  etape(
    plans.every((p) => /"Index Name":"obs_publique_geom(_point)?_idx"/.test(p)),
    'AC8 bbox sur obs_diffusion (geom_point et geom) : parcours d\'index spatial',
  )

  // AC1 : le fichier rejoué puis la couche reconstruite rendent la même empreinte. Le zonage a la
  // sienne : celle de la couche reste comparable à celle d'avant le contrat zonage (AC2 de la story 1).
  const e1 = await empreinteCouche(client)
  const z1 = await empreinteZonage(client)
  await jouerCouche(client)
  await construireCouche(client, 'fixture-2')
  const e2 = await empreinteCouche(client)
  const z2 = await empreinteZonage(client)
  etape(e1 === e2, `AC1 idempotence : même empreinte aux deux passages (${e1.slice(0, 12)}…)`)
  etape(z1 === z2, `AC1 (zonage) idempotence : les trois fichiers rejoués, même empreinte du zonage (${z1.slice(0, 12)}…)`)
  etape(
    (await scalaire(client, `SELECT count(*) FROM diffusion.resume_couche WHERE generation IN ('fixture-1', 'fixture-2')`)) === '2',
    'résumé de chaque construction écrit dans diffusion.resume_couche',
  )

  // AC9 : une construction refusée laisse la couche précédente servie.
  let refus: string | null = null
  try {
    await client.query('SELECT sensi.construire_couche(NULL)')
  } catch (e) {
    refus = (e as Error).message
  }
  etape(
    !!refus && (await scalaire(client, 'SELECT DISTINCT generation FROM diffusion.obs_diffusion')) === 'fixture-2',
    `AC9 construction refusée (${refus ?? 'aucune erreur'}), couche précédente intacte`,
  )

  // Rattachement par la fabrication (story backlog-territoires-2) : la couche construite sur des
  // liens M10 et EPCI calculés rend l'empreinte AC1 du passage de référence (profil vide, tous les
  // liens de la source).
  await verifierRattachement(client, etape, {
    adaptateur: 'web',
    parametres: parametresHarnais(),
    construire: (g) => construireCouche(client, g),
    controleCouche: async () => {
      const e = await empreinteCouche(client)
      return { ok: e === e1, detail: `empreinte AC1 ${e.slice(0, 12)}… (référence ${e1.slice(0, 12)}…)` }
    },
  })

  // Emprise de l'instance (story backlog-territoires-3) : déclarée, rattachée, publiée, puis
  // retirée ; la couche revient à l'empreinte AC1 du passage de référence.
  await verifierEmprise(client, etape, {
    adaptateur: 'web',
    parametres: parametresHarnais(),
    construire: (g) => construireCouche(client, g),
    controleCouche: async () => {
      const e = await empreinteCouche(client)
      return { ok: e === e1, detail: `empreinte AC1 ${e.slice(0, 12)}… (référence ${e1.slice(0, 12)}…)` }
    },
  })

  // AC6 : une observation insérée dans la source après la passe est absente de la couche.
  await client.query(`INSERT INTO gn_synthese.synthese
      (id_synthese, unique_id_sinp, id_source, id_nomenclature_sensitivity, cd_nom, nom_cite, the_geom_local, the_geom_point,
       "precision", date_min, date_max)
    SELECT 900, md5('fixture-f-diff-900')::uuid, id_source, id_nomenclature_sensitivity, cd_nom, nom_cite, the_geom_local,
           the_geom_point, "precision", date_min, date_max
      FROM gn_synthese.synthese WHERE id_synthese = 1`)
  etape(
    (await scalaire(client, `SELECT (SELECT count(*) FROM sensi.obs_sensibilite WHERE id_synthese = 900)
        + (SELECT count(*) FROM diffusion.obs_diffusion WHERE id_synthese = 900)
        + (SELECT count(*) FROM diffusion.obs_zone_publique WHERE id_synthese = 900)`)) === '0',
    'AC6 fermé par défaut : une observation arrivée après la passe est absente',
  )
  return echecs
}

// ── La couche sur une base `mdv` (story 8) ─────────────────────────────────────────────────────

const DOSSIER_MDV = path.join(DOSSIER_FIXTURE, 'mdv')

interface AttendusMdv {
  cas_repris: string[]
  /** Zones (`type:code`) d'un cas repris qui sortent du territoire de la projection mdv. */
  zones_hors_territoire?: Record<string, string[] | string>
  sources_non_declarees: Record<string, number>
  observations: Attendus['observations']
}

/**
 * Mode `--adaptateur mdv` : F-diff projetée dans `mdv`, schémas GeoNature supprimés, puis le cœur
 * et `adaptateur_mdv.sql`, un import tardif (MDV-01), les déclarations copiées par le registre,
 * la construction et la comparaison aux attendus F-diff des cas repris et à `attendus_mdv.json`.
 */
async function verifierCoucheMdv(client: Client): Promise<number> {
  let echecs = 0
  const etape: Etape = (ok, texte) => {
    if (!ok) echecs++
    console.log(`${ok ? '✓' : '✗'} ${texte}`)
  }
  const attendusFdiff: Attendus = JSON.parse(readFileSync(path.join(DOSSIER_FIXTURE, 'attendus.json'), 'utf8'))
  const attendusMdv: AttendusMdv = JSON.parse(readFileSync(path.join(DOSSIER_MDV, 'attendus_mdv.json'), 'utf8'))
  const attendus: Attendus = {
    ...attendusFdiff,
    observations: [
      ...attendusFdiff.observations.filter((o) => attendusMdv.cas_repris.includes(o.cas)).map((o) => {
        const hors = attendusMdv.zones_hors_territoire?.[o.cas]
        return Array.isArray(hors) ? { ...o, zones: o.zones.filter((z) => !hors.includes(`${z.type_code}:${z.area_code}`)) } : o
      }),
      ...attendusMdv.observations,
    ],
  }

  console.log('\nCouche de diffusion sur une base mdv :')
  await jouerFichier(client, 'mdv/schema_mdv.sql')
  await jouerFichier(client, 'mdv/depuis_fdiff.sql')
  await client.query(`DROP SCHEMA ${SCHEMAS_GEONATURE.join(', ')} CASCADE`)
  etape(
    (await scalaire(client, 'SELECT count(*) FROM pg_namespace WHERE nspname = ANY($1)', [SCHEMAS_GEONATURE])) === '0',
    `schémas GeoNature supprimés (${SCHEMAS_GEONATURE.join(', ')}) : rien ne peut les lire`,
  )
  await definirCouche(client, 'mdv')
  console.log(`✓ ${path.relative(RACINE, FICHIER_COUCHE)} et ${path.relative(RACINE, FICHIERS_ADAPTATEUR.mdv)} joués`)
  const registre1 = (await client.query('SELECT source, id_source FROM sensi.source_mdv ORDER BY source')).rows
  await jouerFichier(client, 'mdv/import_tardif.sql')

  // Les entrées de la fixture, par le registre : `fixture-<id_source F-diff>` vers l'identifiant
  // du registre. Le floutage fait par la source se copie tel quel (même identifiant d'observation).
  await client.query(`INSERT INTO sensi.declaration_source (id_source, traitement, declare_le, declare_par)
    SELECT r.id_source, d.traitement, p.date_reference::timestamptz, 'fixture mdv'
      FROM fixture.declaration_source d
      JOIN sensi.source_mdv r ON r.source = 'fixture-' || d.id_source
      CROSS JOIN fixture.parametres p
    ON CONFLICT (id_source) DO UPDATE SET traitement = EXCLUDED.traitement`)
  await client.query(`INSERT INTO sensi.grain_declare_source (id_synthese, grain)
    SELECT id_synthese, grain FROM fixture.grain_declare_source ON CONFLICT (id_synthese) DO NOTHING`)

  await verifierContrat(client, etape, 'mdv')
  await verifierContratZonageSource(client, etape, 'mdv')
  await verifierVuesInchangees(client, etape, 'mdv')
  await verifierIndexUnites(client, etape, 'mdv')

  // Pré-vol des sources (story 8, AC3) et inventaire de la base (AC4), avant la construction.
  const prevol = await sonderSources(client)
  afficherRapport(prevol)
  const idDe = async (source: string) =>
    (await client.query('SELECT id_source FROM sensi.source_mdv WHERE source = $1', [source])).rows[0]?.id_source as number
  etape(
    JSON.stringify(prevol.non_declarees) === JSON.stringify([{ id_source: await idDe('fixture-15'), observations: 1 }]) &&
      prevol.non_inscrites === 1 &&
      JSON.stringify(prevol.niveau_calcule_sans_sinp) === JSON.stringify([{ id_source: await idDe('fixture-16'), observations: 1 }]) &&
      prevol.grain_declare_orphelins === 2,
    'AC3 (story 8) pré-vol mdv : source non déclarée, source non inscrite, niveau_calcule sans SINP, 2 floutages orphelins (obs 7 et 20)',
  )
  const inventaire = await inventaireMdv(client)
  afficherInventaire(inventaire, confronterInventaire(inventaire))
  etape(
    !inventaire.relations['gn_synthese.synthese'] && inventaire.observations === 8 && inventaire.is_sensitive_vrai === 1,
    'AC4 (story 8) inventaire mdv lu sur la fixture (8 observations, 1 is_sensitive, aucun schéma GeoNature)',
  )

  const resume = await construireCouche(client, 'fixture-mdv-1')
  console.log(`✓ couche construite (${JSON.stringify(resume.par_grain)})`)

  const calcul = (await client.query(`SELECT id_synthese, cd_ref, sensi_grain, sensi_origine, escalade, unite_type_code, unite_area_code
      FROM sensi.obs_sensibilite ORDER BY id_synthese`)).rows
  const publiees = (await client.query('SELECT id_synthese FROM diffusion.obs_diffusion')).rows.map((r) => r.id_synthese as number)
  const zones = (await client.query(`SELECT id_synthese, zone_type_code, zone_area_code, appartenance
      FROM diffusion.obs_zone_publique`)).rows
  const ecarts = comparerCouche(attendus, calcul, publiees, zones)
  for (const e of ecarts) console.log(`  ✗ ${formaterEcart(e)}`)
  etape(
    ecarts.length === 0,
    `AC2 (story 8) : ${attendusMdv.cas_repris.length} cas F-diff repris et ${attendusMdv.observations.length} cas mdv, ${ecarts.length} écart(s)`,
  )

  // Le résumé compte la source non déclarée par son identifiant et la source non inscrite à part.
  const parSource = new Map(registre1.map((r) => [r.source as string, String(r.id_source)]))
  const resumeAttendu = Object.fromEntries(
    Object.entries(attendusMdv.sources_non_declarees).map(([cle, n]) => [cle === 'non_inscrite' ? cle : parSource.get(cle) ?? `?${cle}`, n]),
  )
  const trier = (o: unknown) => JSON.stringify(Object.entries(o as Record<string, unknown>).sort())
  etape(
    trier(resume.sources_non_declarees) === trier(resumeAttendu),
    `AC2 (story 8) résumé : sources_non_declarees = ${JSON.stringify(resume.sources_non_declarees)} (D8-3)`,
  )

  await verifierRienNeFuit(client, etape)
  await verifierUniteZone(client, etape)
  await verifierTablesPubliees(client, etape)
  await verifierZonesPubliees(client, etape, 'mdv')
  await verifierTemoinNonDiffuse(client, etape, 'mdv', (g) => construireCouche(client, g))
  await verifierSansEnable(client, etape)

  // SRID unique dans les trois vues, celui de la source (2154 pour cet adaptateur, D8-5 ; la couche
  // n'exige plus qu'il soit métrique, story backlog-territoires-9) ; le point en 4326.
  const srids = (await client.query(`SELECT 'source_obs.geom' AS v, array_agg(DISTINCT ST_SRID(geom)) AS s FROM sensi.source_obs
      UNION ALL SELECT 'source_obs.geom_point', array_agg(DISTINCT ST_SRID(geom_point)) FROM sensi.source_obs
      UNION ALL SELECT 'source_unites.geom', array_agg(DISTINCT ST_SRID(geom)) FROM sensi.source_unites`)).rows
  etape(
    srids.every((r) => JSON.stringify(r.s) === (r.v === 'source_obs.geom_point' ? '[4326]' : '[2154]')),
    `AC2 (story 8) SRID unique, celui de la source : ${srids.map((r) => `${r.v} ${JSON.stringify(r.s)}`).join(', ')}`,
  )
  await verifierPlanRecherche(client, etape)

  // L'index d'expression sert la recherche d'unité (même expression que la vue).
  await client.query('SET enable_seqscan = off')
  const plan = JSON.stringify((await client.query(`EXPLAIN (FORMAT JSON) SELECT id_area FROM sensi.source_unites
      WHERE geom ~ ST_Expand(ST_SetSRID(ST_MakePoint(604000, 6902000), 2154), 0)`)).rows[0]['QUERY PLAN'])
  await client.query('RESET enable_seqscan')
  etape(/"Index Name":"ref_geo_geom_2154_idx"/.test(plan), 'D8-5 index d\'expression ST_Transform(geom, 2154) utilisé par sensi.source_unites')

  // Rejouer l'adaptateur : le registre ne renumérote rien, la source tardive s'inscrit.
  const z1 = await empreinteZonage(client)
  await definirCouche(client, 'mdv')
  const z2 = await empreinteZonage(client)
  etape(z1 === z2, `AC1 (zonage) mdv : les trois fichiers rejoués, même empreinte du zonage (${z1.slice(0, 12)}…)`)
  const registre2 = (await client.query('SELECT source, id_source FROM sensi.source_mdv ORDER BY source')).rows
  const stables = registre1.every((r) => registre2.some((r2) => r2.source === r.source && r2.id_source === r.id_source))
  etape(
    stables && registre2.length === registre1.length + 1 && registre2.some((r) => r.source === 'fixture-tardive'),
    `D8-2 registre rejoué : ${registre1.length} sources gardent leur identifiant, la source tardive s'inscrit`,
  )
  etape(
    (await scalaire(client, 'SELECT DISTINCT generation FROM diffusion.obs_diffusion')) === 'fixture-mdv-1',
    'adaptateur rejoué : la couche servie est intacte',
  )

  // Rattachement par la fabrication (story backlog-territoires-2) : sur les liens M10 et EPCI
  // calculés, les attendus F-diff repris et mdv restent verts.
  const controleMdv = async () => {
    const calculee = (await client.query(`SELECT id_synthese, cd_ref, sensi_grain, sensi_origine, escalade, unite_type_code, unite_area_code
        FROM sensi.obs_sensibilite ORDER BY id_synthese`)).rows
    const pub = (await client.query('SELECT id_synthese FROM diffusion.obs_diffusion')).rows.map((r) => r.id_synthese as number)
    const zs = (await client.query(`SELECT id_synthese, zone_type_code, zone_area_code, appartenance FROM diffusion.obs_zone_publique`)).rows
    const e = comparerCouche(attendus, calculee, pub, zs)
    for (const x of e) console.log(`  ✗ ${formaterEcart(x)}`)
    return { ok: e.length === 0, detail: `attendus mdv, ${e.length} écart(s)` }
  }
  await verifierRattachement(client, etape, {
    adaptateur: 'mdv',
    parametres: parametresHarnais(),
    construire: (g) => construireCouche(client, g),
    controleCouche: controleMdv,
  })
  await verifierEmprise(client, etape, {
    adaptateur: 'mdv',
    parametres: parametresHarnais(),
    construire: (g) => construireCouche(client, g),
    controleCouche: controleMdv,
  })
  return echecs
}

async function principal(): Promise<number> {
  const fixtureSeule = process.argv.includes('--fixture-seule')
  const adaptateur = argument('--adaptateur', 'web')
  if (adaptateur !== 'web' && adaptateur !== 'mdv') throw new Error(`Adaptateur inconnu : « ${adaptateur} » (web ou mdv).`)
  const { client, base } = await connecterHarnais()
  let echecs = 0
  /** Faux tant que le terrain n'est pas reconnu : un schéma étranger n'est jamais supprimé. */
  let terrainAuHarnais = false
  try {
    await client.query('SET jit = off')
    const ctx = (await client.query('SELECT current_database() AS b, current_user AS u, postgis_lib_version() AS p')).rows[0]
    if (ctx.b !== base) throw new Error(`Connecté à ${ctx.b}, pas à ${base}.`)
    console.log(`Base ${ctx.b}, rôle ${ctx.u}, PostGIS ${ctx.p}, jit = off\n`)

    await verifierTerrainVierge(client)
    terrainAuHarnais = true
    await jouerFichier(client, 'schema_min.sql')
    await jouerFichier(client, 'donnees.sql')

    console.log('\nRelations géométriques annoncées par le catalogue :')
    for (const r of RELATIONS) {
      const ok = (await client.query(`SELECT (${r.sql}) AS ok`)).rows[0].ok === true
      if (!ok) echecs++
      console.log(`${ok ? '✓' : '✗'} ${r.nom}`)
    }
    console.log(`\n${RELATIONS.length - echecs}/${RELATIONS.length} relations vraies.`)

    if (!fixtureSeule && echecs === 0) echecs += adaptateur === 'mdv' ? await verifierCoucheMdv(client) : await verifierCouche(client)
    console.log(`\n${echecs === 0 ? 'VERT' : 'ROUGE'} : ${echecs} échec(s).`)
  } finally {
    try {
      if (terrainAuHarnais) {
        await nettoyer(client)
        console.log('\nSchémas de la fixture supprimés.')
      }
    } finally {
      await client.end()
    }
  }
  return echecs === 0 ? 0 : 1
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  principal()
    .then((code) => process.exit(code))
    .catch((e: Error) => {
      console.error(`✗ ${e.message}`)
      process.exit(2)
    })
}
