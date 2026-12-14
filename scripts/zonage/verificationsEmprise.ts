// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les étapes de l'emprise de l'instance sur la fixture F-diff (story
 * `backlog-territoires-3-emprise-instance`, AC1, AC2 et AC4).
 *
 * Jouées par `scripts/sensibilite/harnais_fixture.ts` dans ses deux modes (`web`, `mdv`), après
 * les étapes du rattachement (profil vide, source dans son état d'origine). `declarer_emprise.sql`
 * et `calculer_liens.sql` passent par `psql`, comme sur une instance ; la construction passe par
 * le lanceur du harnais (garde du rattachement comprise). À la fin, l'emprise est retirée et la
 * construction rend la couche de référence.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { Client } from 'pg'
import { COLONNES_ZONE_DECLAREE, TYPE_EMPRISE, ZONE_EMPRISE } from '../../src/lib/zonage/contratZonage'
import { jouerPsql, type SortiePsql } from '../sensibilite/psql'
import type { ParametresHarnais } from '../sensibilite/harnais_fixture'
import { FICHIER_CALCULER_LIENS } from './verificationsRattachement'
import type { Adaptateur, Etape } from './verificationsZonage'

const RACINE = path.resolve(__dirname, '..', '..')
export const FICHIER_DECLARER_EMPRISE = path.join(RACINE, 'scripts', 'zonage', 'declarer_emprise.sql')

const scalaire = async (client: Client, sql: string, params: unknown[] = []): Promise<unknown> =>
  Object.values((await client.query(sql, params)).rows[0] ?? {})[0]

const egal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** La première ligne d'erreur d'une sortie `psql` (serveur en anglais ou en français). */
const erreur = (r: SortiePsql) => (r.sortie.split('\n').find((l) => /ERROR|ERREUR/.test(l)) ?? '').trim()

export interface OptionsEmprise {
  adaptateur: Adaptateur
  parametres: ParametresHarnais
  /** Construit la couche comme `construire_couche.sql` (garde du rattachement comprise). */
  construire: (generation: string) => Promise<unknown>
  /** Ce que la couche doit rendre sans emprise : l'empreinte AC1 de référence, ou les attendus `mdv`. */
  controleCouche: () => Promise<{ ok: boolean; detail: string }>
}

/** `declarer_emprise.sql` par `psql`, en session en lecture seule si demandé (répétition à sec). */
function declarer(p: ParametresHarnais, variables: Record<string, string>, lectureSeule = false): SortiePsql {
  const texte = readFileSync(FICHIER_DECLARER_EMPRISE, 'utf8')
  return jouerPsql(p, lectureSeule ? `SET default_transaction_read_only = on;\n${texte}` : texte, variables)
}

const passeEmprise = (p: ParametresHarnais) =>
  jouerPsql(p, readFileSync(FICHIER_CALCULER_LIENS, 'utf8'), { code_source: TYPE_EMPRISE.code_source })

/** Ce que la déclaration a posé : type, publication, zone, profil, partition. */
async function trace(client: Client): Promise<string> {
  return JSON.stringify((await client.query(`SELECT
      (SELECT count(*) FROM zonage.type WHERE id_type = 'emprise')::int AS type,
      (SELECT count(*) FROM sensi.type_zone_publie WHERE type_code = 'EMPRISE')::int AS publie,
      (SELECT count(*) FROM zonage.zone_declaree)::int AS zones,
      (SELECT count(*) FROM zonage.profil_rattachement WHERE code_source = 'EMPRISE')::int AS profil,
      (to_regclass('zonage.lien_calcule_emprise') IS NOT NULL) AS partition`)).rows[0])
}
const RIEN = JSON.stringify({ type: 0, publie: 0, zones: 0, profil: 0, partition: false })

/**
 * Les liens `EMPRISE` attendus, calculés sans la couche : les observations précises dont la
 * géométrie rencontre l'emprise (règle D2-2), et les observations diluées dont l'unité est
 * contenue dans l'emprise ou partage avec elle au moins le seuil de la couche (contenance seule
 * pour le grain département).
 */
const ATTENDUS = `
  WITH e AS (SELECT geom FROM zonage.source_zone WHERE code_source = 'EMPRISE')
  SELECT p.id_synthese, 'exacte'::text AS appartenance
    FROM sensi.obs_publique p
    JOIN zonage.source_obs_geom o ON o.id_synthese = p.id_synthese, e
   WHERE p.sensi_grain = 'precis'
     AND ST_Intersects(o.geom, e.geom)
     AND (ST_GeometryType(o.geom) = 'ST_Point' OR NOT ST_Touches(o.geom, e.geom))
  UNION ALL
  SELECT p.id_synthese, 'diluee'::text
    FROM sensi.obs_publique p
    JOIN sensi.source_unites u ON u.id_area = p.unite_id_area, e
   WHERE p.sensi_grain <> 'precis'
     AND ST_Intersects(e.geom, u.geom) AND NOT ST_Touches(e.geom, u.geom)
     AND (ST_Covers(e.geom, u.geom)
          OR (p.sensi_grain <> 'departement' AND sensi.aire_m2(ST_Intersection(e.geom, u.geom)) >= sensi.seuil_unite_zone_m2()))`

const PUBLIES = `SELECT id_synthese, appartenance FROM diffusion.obs_zone_publique WHERE zone_type_code = 'EMPRISE'`

/** `EXCEPT ALL` dans les deux sens entre deux requêtes. */
async function ecarts(client: Client, a: string, b: string): Promise<{ enTrop: number; manquants: number; n: number }> {
  const r = (await client.query(`WITH a AS (${a}), b AS (${b})
      SELECT (SELECT count(*) FROM (SELECT * FROM a EXCEPT ALL SELECT * FROM b) x)::int AS en_trop,
             (SELECT count(*) FROM (SELECT * FROM b EXCEPT ALL SELECT * FROM a) x)::int AS manquants,
             (SELECT count(*) FROM a)::int AS n`)).rows[0]
  return { enTrop: r.en_trop, manquants: r.manquants, n: r.n }
}

/**
 * Story `backlog-territoires-6` (AC1 c) : la part de chaque zone publiée dans l'emprise publiée,
 * contre un oracle naïf (intersection avec l'emprise entière, sans subdivision), et des cas nommés de
 * la fixture : l'emprise est `COM:J0001,J0002`, le rectangle 600-620 km × 6900-6912 km.
 *
 * Story `backlog-territoires-9` : les surfaces se mesurent sur l'ellipsoïde (`sensi.aire_m2`), dans
 * la part comme dans l'oracle. Une maille à cheval valait 0,2 exactement en Lambert 93 ; sur
 * l'ellipsoïde, arêtes découpées à 1 km comme `sensi.geographie`, la bande de 2 km au sud de la
 * maille en vaut 0,200012569 et 0,200012576 (`controle_parts_fixture.out`, pyproj, dossier de mesure
 * `2026-10-15-couche-geography-herpeto`), que l'intersection garde ou non le sommet (608000, 6912000)
 * de la frontière de A et B. Une zone contenue, de bord ou disjointe garde 1 ou 0 exactement.
 */
const PARTS_NOMMEES: Array<[string, number, string]> = [
  ['10kmL93E060N691', 0.200012569377, 'à cheval'],
  ['10kmL93E061N691', 0.200012576217, 'à cheval'],
  ['J0003', 0, 'arête'],
  ['J0004', 0, 'arête'],
  ['10kmL93E062N690', 0, 'arête'],
  ['J0001', 1, 'contenue'],
  ['J0002', 1, 'contenue'],
  ['J-EPCI-1', 1, 'contenue'],
  ['J-ZN-1', 1, 'contenue'],
  ['10kmL93E060N690', 1, 'contenue'],
  ['10kmL93E061N690', 1, 'contenue'],
  ['J-ENS-1', 0, 'disjointe'],
  ['J-PNR-1', 0, 'disjointe'],
  ['J-RNN-1', 0, 'disjointe'],
]

async function partsSansEmprise(client: Client): Promise<{ zones: number; posees: number }> {
  const r = (await client.query(`SELECT count(*)::int AS zones, count(part_emprise)::int AS posees FROM diffusion.zonage_zone`)).rows[0]
  return { zones: r.zones, posees: r.posees }
}

async function verifierParts(client: Client, etape: Etape, a: Adaptateur): Promise<void> {
  // `mdv` : les zones font l'aller-retour 2154 → 4326 → 2154, les arêtes ne sont plus exactes.
  // L'oracle mesure la zone sur la même découpe que la part (commune plus reste, story 9) : sans
  // subdivision, contre l'emprise entière.
  const tolerance = a === 'web' ? 1e-9 : 1e-6
  const r = (await client.query(`
      WITH e AS (SELECT geom FROM diffusion.zonage_zone WHERE code_source = 'EMPRISE' AND code = 'INSTANCE')
      SELECT count(*)::int AS zones,
             count(*) FILTER (WHERE z.part_emprise IS NULL)::int AS nulles,
             count(*) FILTER (WHERE z.part_emprise < 0 OR z.part_emprise > 1)::int AS hors_bornes,
             coalesce(max(abs(z.part_emprise - o.commune / (o.commune + o.reste))), 0)::float8 AS ecart_max
        FROM diffusion.zonage_zone z, e,
             LATERAL (SELECT sensi.aire_m2(ST_Intersection(z.geom, e.geom)) AS commune,
                             sensi.aire_m2(ST_Difference(z.geom, e.geom)) AS reste) o`)).rows[0]
  etape(r.zones > 0 && r.nulles === 0 && r.hors_bornes === 0 && r.ecart_max <= tolerance,
    `AC1 (seuil) ${a} : part posée sur les ${r.zones} zones publiées, dans [0, 1], écart à l'oracle sans subdivision ${r.ecart_max} (tolérance ${tolerance})`)

  const parts = new Map<string, number>((await client.query(`SELECT code, part_emprise FROM diffusion.zonage_zone`)).rows
    .map((l) => [l.code as string, Number(l.part_emprise)]))
  const vus = PARTS_NOMMEES.filter(([code]) => parts.has(code))
  const faux = vus.filter(([code, attendu]) => Math.abs(parts.get(code)! - attendu) > tolerance)
  const genres = new Set(vus.map(([, , genre]) => genre))
  for (const [code, attendu, genre] of faux) console.log(`  ✗ ${code} (${genre}) : ${parts.get(code)} au lieu de ${attendu}`)
  // `mdv` ne publie que les zones de ses communes, mailles et EPCI : aucune zone disjointe n'y porte de lien.
  const genresExiges = a === 'web' ? ['à cheval', 'arête', 'contenue', 'disjointe'] : ['à cheval', 'arête', 'contenue']
  etape(faux.length === 0 && genresExiges.every((g) => genres.has(g)),
    `AC1 (seuil) ${a} : ${vus.length} zones nommées publiées (${vus.map(([c, v]) => `${c} ${v}`).join(', ')}), ${faux.length} écart(s)`)
}

/** Les étapes AC1, AC2 et AC4, dans l'ordre ; l'emprise est retirée à la fin, quoi qu'il arrive. */
export async function verifierEmprise(client: Client, etape: Etape, o: OptionsEmprise): Promise<void> {
  const { adaptateur: a } = o

  // ── AC1 : le contrat accueille une zone déclarée, et sans elle rien ne bouge ───────────────
  const colonnes = (await client.query(`SELECT column_name AS c, udt_name AS u FROM information_schema.columns
      WHERE table_schema = 'zonage' AND table_name = 'zone_declaree' ORDER BY ordinal_position`)).rows.map((r) => [r.c, r.u])
  etape(egal(colonnes, COLONNES_ZONE_DECLAREE), `AC1 (emprise) ${a} : colonnes de zonage.zone_declaree = COLONNES_ZONE_DECLAREE`)
  // Story backlog-territoires-9 : la zone déclarée a le SRID de la source, pas un 2154 écrit en dur.
  const srid = (await client.query(`SELECT Find_SRID('zonage', 'zone_declaree', 'geom') AS table, zonage.srid_source() AS source,
      (SELECT array_agg(DISTINCT ST_SRID(geom)) FROM zonage.source_zone WHERE provenance <> 'declaree') AS zones`)).rows[0]
  etape(srid.table === srid.source && egal(srid.zones, [srid.source]),
    `AC1 (emprise, story 9) ${a} : zonage.zone_declaree.geom en SRID ${srid.table}, celui de la source (zonage.srid_source() ${srid.source}, zones ${JSON.stringify(srid.zones)})`)
  const contraintes = (await client.query(`SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint
      WHERE conrelid IN ('zonage.zone_declaree'::regclass, 'zonage.type'::regclass) ORDER BY conname`)).rows
  const def = (nom: string) => String(contraintes.find((c) => c.conname === nom)?.def ?? '')
  etape(
    /id_zone < 0/.test(def('zone_declaree_id_zone_check')) &&
      /REFERENCES zonage\.type\(code_source\)/.test(def('zone_declaree_code_source_fkey')) &&
      /UNIQUE \(code_source, code\)/.test(def('zone_declaree_identite')) &&
      /'declaree'/.test(def('type_provenance_check')),
    `AC1 (emprise) ${a} : id_zone négatif, clé étrangère vers le registre, identité (code_source, code), provenance declaree admise`,
  )
  etape((await trace(client)) === RIEN && (await scalaire(client, `SELECT count(*) FROM zonage.source_zone WHERE provenance = 'declaree'`)) === '0',
    `AC1 (emprise) ${a} : aucune zone déclarée au départ, aucun type d'emprise`)
  const avant = await partsSansEmprise(client)
  etape(avant.zones > 0 && avant.posees === 0,
    `AC1 (seuil) ${a} : sans emprise, part_emprise NULL sur les ${avant.zones} zones publiées (${avant.posees} posée(s))`)

  let termine = false
  try {
    await etapesEmprise(client, etape, o)
    termine = true
  } finally {
    if (!termine) {
      console.log(`  ✗ ${a} : étape de l'emprise interrompue, emprise retirée`)
      await client.query('ROLLBACK').catch(() => undefined)
      await client.query('SELECT zonage.retirer_emprise()')
      await o.construire('fixture-emprise-remise')
    }
  }
}

async function etapesEmprise(client: Client, etape: Etape, o: OptionsEmprise): Promise<void> {
  const { adaptateur: a, parametres: p } = o
  const codes = async (type: string, n: number) =>
    (await client.query(`SELECT code FROM zonage.source_zone WHERE code_source = $1 AND provenance <> 'declaree' ORDER BY code LIMIT $2`,
      [type, n])).rows.map((r) => r.code as string)
  // `web` : les communes A et B, dont l'union est le rectangle de l'EPCI jouet ; `mdv` : deux communes par requête.
  const communes = a === 'web' ? ['J0001', 'J0002'] : await codes('COM', 2)
  const zones = `COM:${communes.join(',')}`

  // ── AC2 (a) : refus bruyants, rien n'est écrit ─────────────────────────────────────────────
  const refus: Array<[string, Record<string, string>, RegExp]> = [
    ['zones absentes', { appliquer: '1' }, /obligatoire/],
    ['entrée mal formée', { zones: 'COM', appliquer: '1' }, /mal formée/],
    ['type inconnu', { zones: 'XYZ:1', appliquer: '1' }, /« XYZ » sans zone/],
    ['code introuvable', { zones: `${zones},NOPE`, appliquer: '1' }, /introuvable\(s\) pour le type COM : NOPE/],
    ['emprise par elle-même', { zones: 'EMPRISE:INSTANCE', appliquer: '1' }, /par elle-même/],
    ['appliquer et retirer ensemble', { zones, appliquer: '1', retirer: '1' }, /ensemble/],
  ]
  for (const [nom, variables, motif] of refus) {
    const r = declarer(p, variables)
    etape(r.code !== 0 && motif.test(erreur(r)) && (await trace(client)) === RIEN,
      `AC2 (a) ${a} : ${nom}, refus (${erreur(r) || `code ${r.code}`}), rien n'est écrit`)
  }

  // ── AC2 (b), AC3 : répétition à sec, en session en lecture seule ────────────────────────────
  const sec = declarer(p, { zones }, true)
  const attenduDedans = String(await scalaire(client, `
      WITH e AS (SELECT zonage.union_emprise($1) AS geom)
      SELECT count(*) FROM zonage.source_obs_geom o, e
       WHERE ST_Intersects(o.geom, e.geom) AND (ST_GeometryType(o.geom) = 'ST_Point' OR NOT ST_Touches(o.geom, e.geom))`, [zones]))
  const ligne = sec.sortie.split('\n').find((l) => l.includes('|') && l.includes(`COM ${communes.length} `)) ?? ''
  if (sec.code !== 0) console.log(sec.sortie)
  etape(sec.code === 0 && ligne.includes(`COM ${communes.length}`) && new RegExp(`\\|\\s*${attenduDedans}\\s*\\|`).test(ligne) &&
      /rien n'est écrit/.test(sec.sortie) && (await trace(client)) === RIEN,
    `AC2 (b) ${a} : répétition à sec en lecture seule, ${attenduDedans} observation(s) dans l'emprise, rien n'est écrit (${ligne.replace(/\s+/g, ' ').trim()})`)

  // ── AC2 (c) : déclarer, puis rejouer à l'identique ─────────────────────────────────────────
  const d1 = declarer(p, { zones, appliquer: '1' })
  if (d1.code !== 0) console.log(d1.sortie)
  const zone = (await client.query(`SELECT id_zone, code, libelle, ST_Equals(geom, zonage.union_emprise($1)) AS meme_geom
      FROM zonage.zone_declaree WHERE code_source = 'EMPRISE'`, [zones])).rows
  const type = (await client.query(`SELECT id_type, code_source, libelle, libelle_singulier, famille, provenance
      FROM zonage.type WHERE id_type = 'emprise'`)).rows[0]
  etape(d1.code === 0 && /"etat": "declaree"/.test(d1.sortie) && zone.length === 1 && zone[0].id_zone === ZONE_EMPRISE.id_zone &&
      zone[0].code === ZONE_EMPRISE.code && zone[0].meme_geom === true && egal(type, TYPE_EMPRISE) &&
      (await trace(client)) === JSON.stringify({ type: 1, publie: 1, zones: 1, profil: 1, partition: false }),
    `AC2 (c) ${a} : emprise déclarée (zone ${zone[0]?.id_zone} ${zone[0]?.code}, union de ${zones}), type, publication et profil posés`)
  const empreinte1 = await scalaire(client, `SELECT zonage.empreinte_zones('EMPRISE')`)
  const d2 = declarer(p, { zones, appliquer: '1' })
  etape(d2.code === 0 && /"etat": "inchangee"/.test(d2.sortie) && (await scalaire(client, `SELECT zonage.empreinte_zones('EMPRISE')`)) === empreinte1 &&
      (await scalaire(client, 'SELECT count(*) FROM zonage.zone_declaree')) === '1',
    `AC2 (c) ${a} : rejouée avec les mêmes zones, géométrie non réécrite, empreinte des zones inchangée`)

  // La construction refuse tant que la passe EMPRISE n'est pas jouée.
  let refusConstruction = ''
  try {
    await o.construire('fixture-emprise-sans-passe')
  } catch (e) {
    refusConstruction = (e as Error).message
  }
  etape(/jamais rattaché\(s\) : EMPRISE/.test(refusConstruction),
    `AC2 (c) ${a} : construction refusée avant la passe EMPRISE (${refusConstruction || 'aucun refus'})`)

  // ── AC4 : liens et publication ──────────────────────────────────────────────────────────────
  const r1 = passeEmprise(p)
  if (r1.code !== 0) console.log(r1.sortie)
  etape(r1.code === 0, `AC4 ${a} : calculer_liens.sql -v code_source=EMPRISE par psql (code ${r1.code})`)
  await o.construire('fixture-emprise-1')
  const ratt = (await client.query(`SELECT provenance, nb_obs_manquantes, nb_zones FROM zonage.rattachement WHERE code_source = 'EMPRISE'`)).rows[0]
  const publie = (await client.query(`SELECT t.famille, t.nb_zones, z.provenance, z.code
      FROM diffusion.zonage_type t JOIN diffusion.zonage_zone z ON z.code_source = t.code_source WHERE t.id_type = 'emprise'`)).rows
  etape(ratt?.provenance === 'fabrication' && ratt?.nb_obs_manquantes === '0' && publie.length === 1 &&
      publie[0].famille === 'instance' && publie[0].nb_zones === 1 && publie[0].provenance === 'declaree' && publie[0].code === 'INSTANCE',
    `AC4 (a) ${a} : EMPRISE en fabrication, ${ratt?.nb_obs_manquantes} manquante(s) ; publiée (famille ${publie[0]?.famille}, ${publie[0]?.nb_zones} zone, provenance ${publie[0]?.provenance})`)
  const e4 = await ecarts(client, PUBLIES, ATTENDUS)
  const parAppartenance = (await client.query(`SELECT appartenance, count(*)::int AS n FROM diffusion.obs_zone_publique
      WHERE zone_type_code = 'EMPRISE' GROUP BY 1 ORDER BY 1`)).rows.map((r) => `${r.appartenance} ${r.n}`).join(', ')
  etape(e4.n > 0 && e4.enTrop === 0 && e4.manquants === 0,
    `AC4 (b) ${a} : liens publics EMPRISE (${parAppartenance}) = attendus calculés sans la couche, ${e4.enTrop} en trop, ${e4.manquants} manquant(s)`)
  const uniques = (await client.query(`SELECT count(*)::int AS n, count(DISTINCT id_synthese)::int AS d,
        count(*) FILTER (WHERE appartenance = 'diluee' AND unite_contenue IS FALSE)::int AS a_cheval
      FROM diffusion.obs_zone_publique WHERE zone_type_code = 'EMPRISE'`)).rows[0]
  etape(uniques.n === uniques.d,
    `AC4 (c) ${a} : une observation est liée une fois à l'emprise (${uniques.n} liens, ${uniques.d} observations, dont ${uniques.a_cheval} diluée(s) d'une unité à cheval sur le bord)`)
  await verifierParts(client, etape, a)

  // ── AC4 (d) : une emprise égale à une zone de la source a les liens publics de cette zone ──
  const equivalences: Array<[string, string]> = a === 'web' ? [['EPCI', 'J-EPCI-1'], ['PNR', 'J-PNR-1']] : [['EPCI', (await codes('EPCI', 1))[0]]]
  for (const [typeZone, code] of equivalences) {
    // Une zone dont la géométrie égale l'emprise en place (l'EPCI jouet de `web` est l'union des
    // communes A et B) la laisse inchangée : ni réécriture, ni refus. Sinon, elle la remplace, et
    // la construction refuse tant que la passe EMPRISE n'est pas rejouée (garde D2-7).
    const meme = (await scalaire(client, `SELECT ST_Equals(d.geom, zonage.union_emprise($1)) FROM zonage.zone_declaree d
        WHERE d.code_source = 'EMPRISE'`, [`${typeZone}:${code}`])) === true
    const dr = declarer(p, { zones: `${typeZone}:${code}`, appliquer: '1' })
    let refusFraicheur = ''
    try {
      await o.construire('fixture-emprise-perimee')
    } catch (e) {
      refusFraicheur = (e as Error).message
    }
    const attenduDeclaration = meme
      ? /"etat": "inchangee"/.test(dr.sortie) && refusFraicheur === ''
      : /"etat": "remplacee"/.test(dr.sortie) && /les zones ont changé depuis le rattachement calculé de EMPRISE/.test(refusFraicheur)
    const rp = passeEmprise(p)
    await o.construire(`fixture-emprise-${typeZone.toLowerCase()}`)
    const e = await ecarts(client, PUBLIES,
      `SELECT id_synthese, appartenance FROM diffusion.obs_zone_publique WHERE zone_type_code = '${typeZone}' AND zone_area_code = '${code}'`)
    etape(dr.code === 0 && attenduDeclaration && rp.code === 0 && e.n > 0 && e.enTrop === 0 && e.manquants === 0 &&
        (await scalaire(client, 'SELECT count(*) FROM zonage.zone_declaree')) === '1',
      `AC4 (d) ${a} : emprise redéclarée depuis ${typeZone}:${code} (${meme ? 'même géométrie, inchangée, aucun refus' : 'remplacée, construction refusée avant la passe'}), ${e.n} liens publics = ceux de la zone, ${e.enTrop} en trop, ${e.manquants} manquant(s)`)
  }

  // ── AC2 (d) : retirer, la couche revient à la référence ─────────────────────────────────────
  const rt = declarer(p, { retirer: '1' })
  await o.construire('fixture-emprise-retiree')
  const controle = await o.controleCouche()
  etape(rt.code === 0 && /"etat": "retiree"/.test(rt.sortie) && (await trace(client)) === RIEN && controle.ok &&
      (await scalaire(client, `SELECT count(*) FROM diffusion.obs_zone_publique WHERE zone_type_code = 'EMPRISE'`)) === '0',
    `AC2 (d) ${a} : emprise retirée (type, publication, zone, profil, partition), couche de référence (${controle.detail})`)
  const apres = await partsSansEmprise(client)
  etape(apres.zones > 0 && apres.posees === 0,
    `AC1 (seuil) ${a} : emprise retirée, part_emprise NULL sur les ${apres.zones} zones publiées (${apres.posees} posée(s))`)
  const rt2 = declarer(p, { retirer: '1' })
  etape(rt2.code === 0 && /"etat": "absente"/.test(rt2.sortie), `AC2 (d) ${a} : retirer une emprise absente ne fait rien`)
}

/**
 * AC5 : la VM `home_emprise`, jouée par `scripts/sensibilite/harnais_vms.ts` une fois les VMs
 * construites. Sans emprise, aucune ligne ; avec l'emprise de AC4 (deux communes), la ligne égale
 * le comptage direct sur la couche ; retirée, plus aucune ligne.
 */
export async function verifierHomeEmprise(
  client: Client,
  etape: Etape,
  p: ParametresHarnais,
  construire: (generation: string) => Promise<unknown>,
): Promise<void> {
  const lignes = async () => (await client.query(`SELECT code_source, total_obs_distinct::text AS obs, total_esp::text AS esp
      FROM web.home_emprise`)).rows
  const direct = async () => (await client.query(`SELECT count(DISTINCT z.id_synthese)::text AS obs, count(DISTINCT m.cd_ref_sp)::text AS esp
      FROM diffusion.obs_zone_publique z
      JOIN taxonomie.taxref t ON t.cd_nom = z.cd_nom
      JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref
      LEFT JOIN web.taxref_species_map m ON m.cd_ref = tref.cd_nom
     WHERE z.zone_type_code = 'EMPRISE' AND z.sensi_grain <> 'departement'
       AND date_trunc('month', z.date_min) = date_trunc('month', z.date_max)
       AND (z.statut_observation IS NULL OR z.statut_observation <> 'No')
       AND (z.statut_validation IS NULL OR z.statut_validation NOT IN ('3', '4', '5'))`)).rows[0]

  await client.query('REFRESH MATERIALIZED VIEW web.home_emprise')
  etape((await lignes()).length === 0, 'AC5 home_emprise sans emprise déclarée : aucune ligne (la route sert le chiffre par type)')

  let termine = false
  try {
    const d = declarer(p, { zones: 'COM:J0001,J0002', appliquer: '1' })
    const r = passeEmprise(p)
    if (d.code !== 0 || r.code !== 0) console.log(d.sortie, r.sortie)
    await construire('fixture-vms-emprise')
    await client.query('REFRESH MATERIALIZED VIEW web.home_emprise')
    const l = await lignes()
    const attendu = await direct()
    etape(l.length === 1 && l[0].code_source === 'EMPRISE' && l[0].obs === attendu.obs && l[0].esp === attendu.esp && Number(attendu.obs) > 0,
      `AC5 home_emprise avec l'emprise de deux communes : ${l[0]?.obs} observations, ${l[0]?.esp} espèces = comptage direct sur la couche (${attendu.obs}, ${attendu.esp})`)
    termine = true
  } finally {
    await client.query('SELECT zonage.retirer_emprise()')
    await construire('fixture-vms-emprise-retiree')
    await client.query('REFRESH MATERIALIZED VIEW web.home_emprise')
    if (termine) etape((await lignes()).length === 0, 'AC5 home_emprise après retrait de l\'emprise : aucune ligne')
  }
}
