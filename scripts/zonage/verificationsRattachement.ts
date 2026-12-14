// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les étapes du rattachement par la fabrication sur la fixture F-diff (story
 * `backlog-territoires-2-rattachement-fabrication`, AC1 à AC7).
 *
 * Jouées par `scripts/sensibilite/harnais_fixture.ts` dans ses deux modes (`web`, `mdv`), après la
 * construction de référence (profil vide, tous les liens de la source). `calculer_liens.sql` et
 * `construire_couche.sql` passent par `psql`, comme sur une instance ; ce module ne se connecte à
 * rien d'autre : il reçoit le client du harnais, qui tient le verrou, joue la fixture et nettoie
 * ses schémas (`zonage.lien_calcule` et ses partitions partent avec le schéma `zonage`).
 *
 * Chaque étape remet la source dans son état : à la fin, profil vidé et liens de source restaurés,
 * la construction rend la couche de référence (AC6 d).
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { Client } from 'pg'
import { COLONNES_ZONAGE_COUVERTURE } from '../../src/lib/zonage/contratZonage'
import { jouerPsql, type SortiePsql } from '../sensibilite/psql'
import type { ParametresHarnais } from '../sensibilite/harnais_fixture'
import type { Adaptateur, Etape } from './verificationsZonage'

const RACINE = path.resolve(__dirname, '..', '..')
export const FICHIER_CALCULER_LIENS = path.join(RACINE, 'scripts', 'zonage', 'calculer_liens.sql')
const FICHIER_CONSTRUIRE = path.join(RACINE, 'scripts', 'sensibilite', 'construire_couche.sql')

/** Le profil de l'AC2 : `COM` reste en source, `M10` et `EPCI` perdent leurs liens de source. */
export const PROFIL_AC2 = ['COM', 'M10', 'EPCI'] as const
export const TYPES_CALCULES_AC2 = ['EPCI', 'M10'] as const

const scalaire = async (client: Client, sql: string, params: unknown[] = []): Promise<unknown> =>
  Object.values((await client.query(sql, params)).rows[0] ?? {})[0]

const egal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** La première ligne d'erreur d'une sortie `psql` (serveur en anglais ou en français). */
const erreur = (r: SortiePsql) => (r.sortie.split('\n').find((l) => /ERROR|ERREUR/.test(l)) ?? '').trim()

/**
 * La requête de la passe, relue entre `-- passe:debut` et `-- passe:fin` dans `calculer_liens.sql`,
 * le type en littéral : ce qu'on explique (AC2) et ce qu'on rejoue sous `enable = false` (AC4) est
 * le texte exact du script.
 */
export function requetePasse(texte: string, codeSource: string): string {
  const debut = texte.indexOf('-- passe:debut')
  const fin = texte.indexOf('-- passe:fin')
  if (debut < 0 || fin < debut) throw new Error('bloc passe:debut / passe:fin introuvable dans calculer_liens.sql')
  const m = texte.slice(debut, fin).match(/\bAS\s*\n([\s\S]*?);/)
  if (!m) throw new Error('requête de la passe introuvable entre passe:debut et passe:fin')
  return m[1].replace(/:'code_source'/g, `'${codeSource.replace(/'/g, "''")}'`)
}

/** Les écritures dans la source, par adaptateur : la fixture `web` (GeoNature) ou `mdv`. */
interface Source {
  /** Retire les liens de source des types, gardés dans `fixture.liens_retires` ; rend leur nombre. */
  retirerLiens(codes: readonly string[]): Promise<number>
  /** Remet les liens retirés ; rend leur nombre. */
  restaurerLiens(): Promise<number>
  retirerLien(idSynthese: number, idZone: number): Promise<number>
  ajouterLien(idSynthese: number, idZone: number): Promise<void>
  /** Une observation de plus, copie d'une observation existante ; rend son identifiant. */
  ajouterObservation(): Promise<number>
  retirerObservation(id: number): Promise<void>
  /** Déplace une zone d'un mètre (gardée dans `fixture.zone_sauvee`) ; `restaurerZone` la remet. */
  deplacerZone(idZone: number): Promise<number>
  restaurerZone(): Promise<number>
}

const OBS_AJOUTEE = 901

function source(client: Client, adaptateur: Adaptateur): Source {
  const garder = `CREATE TABLE IF NOT EXISTS fixture.liens_retires (id_synthese integer NOT NULL, id_zone integer NOT NULL)`
  const sauver = (table: string) => `DROP TABLE IF EXISTS fixture.zone_sauvee;
    CREATE TABLE fixture.zone_sauvee AS SELECT id_area AS id_zone, geom FROM ${table} WHERE id_area = $1`
  if (adaptateur === 'web') {
    return {
      async retirerLiens(codes) {
        await client.query(garder)
        return (await client.query(`WITH d AS (
            DELETE FROM gn_synthese.cor_area_synthese c
             USING ref_geo.l_areas a JOIN ref_geo.bib_areas_types t ON t.id_type = a.id_type
             WHERE c.id_area = a.id_area AND t.type_code = ANY($1)
            RETURNING c.id_synthese, c.id_area)
          INSERT INTO fixture.liens_retires SELECT id_synthese, id_area FROM d`, [codes])).rowCount ?? 0
      },
      async restaurerLiens() {
        const n = (await client.query(`INSERT INTO gn_synthese.cor_area_synthese (id_synthese, id_area)
            SELECT id_synthese, id_zone FROM fixture.liens_retires ON CONFLICT DO NOTHING`)).rowCount ?? 0
        await client.query('DELETE FROM fixture.liens_retires')
        return n
      },
      async retirerLien(idSynthese, idZone) {
        return (await client.query('DELETE FROM gn_synthese.cor_area_synthese WHERE id_synthese = $1 AND id_area = $2',
          [idSynthese, idZone])).rowCount ?? 0
      },
      async ajouterLien(idSynthese, idZone) {
        await client.query('INSERT INTO gn_synthese.cor_area_synthese (id_synthese, id_area) VALUES ($1, $2)', [idSynthese, idZone])
      },
      async ajouterObservation() {
        await client.query(`INSERT INTO gn_synthese.synthese
            (id_synthese, unique_id_sinp, id_source, id_nomenclature_sensitivity, cd_nom, nom_cite, the_geom_local,
             the_geom_point, "precision", date_min, date_max)
          SELECT $1::int, md5('fixture-f-diff-' || $1::int)::uuid, id_source, id_nomenclature_sensitivity, cd_nom, nom_cite,
                 the_geom_local, the_geom_point, "precision", date_min, date_max
            FROM gn_synthese.synthese WHERE id_synthese = 1`, [OBS_AJOUTEE])
        return OBS_AJOUTEE
      },
      async retirerObservation(id) {
        await client.query('DELETE FROM gn_synthese.cor_area_synthese WHERE id_synthese = $1', [id])
        await client.query('DELETE FROM gn_synthese.synthese WHERE id_synthese = $1', [id])
      },
      async deplacerZone(idZone) {
        for (const q of sauver('ref_geo.l_areas').split(';')) await client.query(q, q.includes('$1') ? [idZone] : [])
        return (await client.query('UPDATE ref_geo.l_areas SET geom = ST_Translate(geom, 1, 0) WHERE id_area = $1', [idZone])).rowCount ?? 0
      },
      async restaurerZone() {
        return (await client.query(`UPDATE ref_geo.l_areas a SET geom = z.geom FROM fixture.zone_sauvee z WHERE a.id_area = z.id_zone`)).rowCount ?? 0
      },
    }
  }
  return {
    async retirerLiens(codes) {
      await client.query(garder)
      return (await client.query(`WITH d AS (
          DELETE FROM mdv.cor_obs_areas c USING mdv.ref_geo a
           WHERE c.area_id = a.id_area AND a.type_code = ANY($1)
          RETURNING c.obs_id, c.area_id)
        INSERT INTO fixture.liens_retires SELECT obs_id, area_id FROM d`, [codes])).rowCount ?? 0
    },
    async restaurerLiens() {
      const n = (await client.query(`INSERT INTO mdv.cor_obs_areas (obs_id, area_id)
          SELECT id_synthese, id_zone FROM fixture.liens_retires ON CONFLICT DO NOTHING`)).rowCount ?? 0
      await client.query('DELETE FROM fixture.liens_retires')
      return n
    },
    async retirerLien(idSynthese, idZone) {
      return (await client.query('DELETE FROM mdv.cor_obs_areas WHERE obs_id = $1 AND area_id = $2', [idSynthese, idZone])).rowCount ?? 0
    },
    async ajouterLien(idSynthese, idZone) {
      await client.query('INSERT INTO mdv.cor_obs_areas (obs_id, area_id) VALUES ($1, $2)', [idSynthese, idZone])
    },
    async ajouterObservation() {
      await client.query(`INSERT INTO mdv.observation (id, gbif_id, cd_nom, cd_ref, date_obs, an_obs, mois_obs, geom, source, dataset_key, is_sensitive)
        SELECT $1::bigint, $1::bigint, cd_nom, cd_ref, date_obs, an_obs, mois_obs, geom, source, dataset_key, is_sensitive
          FROM mdv.observation ORDER BY id LIMIT 1`, [OBS_AJOUTEE])
      return OBS_AJOUTEE
    },
    async retirerObservation(id) {
      await client.query('DELETE FROM mdv.observation WHERE id = $1', [id])
    },
    async deplacerZone(idZone) {
      for (const q of sauver('mdv.ref_geo').split(';')) await client.query(q, q.includes('$1') ? [idZone] : [])
      return (await client.query('UPDATE mdv.ref_geo SET geom = ST_Translate(geom, 0.00001, 0) WHERE id_area = $1', [idZone])).rowCount ?? 0
    },
    async restaurerZone() {
      return (await client.query(`UPDATE mdv.ref_geo a SET geom = z.geom FROM fixture.zone_sauvee z WHERE a.id_area = z.id_zone`)).rowCount ?? 0
    },
  }
}

/** Les partitions de `zonage.lien_calcule`, par nom. */
async function partitions(client: Client): Promise<string[]> {
  return (await client.query(`SELECT c.relname AS p FROM pg_inherits i JOIN pg_class c ON c.oid = i.inhrelid
      WHERE i.inhparent = 'zonage.lien_calcule'::regclass ORDER BY 1`)).rows.map((r) => r.p as string)
}

interface LigneRattachement {
  code_source: string
  provenance: string
  nb_obs: string
  nb_obs_liees: string
  nb_obs_sans_lien: string
  nb_obs_manquantes: string
  nb_liens: string
  nb_zones: string
  empreinte_obs: string
}

async function rattachement(client: Client, code: string): Promise<LigneRattachement | undefined> {
  return (await client.query(`SELECT code_source, provenance, nb_obs, nb_obs_liees, nb_obs_sans_lien, nb_obs_manquantes,
        nb_liens, nb_zones, empreinte_obs FROM zonage.rattachement WHERE code_source = $1`, [code])).rows[0]
}

/** `EXCEPT` dans les deux sens entre deux requêtes de liens `(id_synthese, id_zone)`. */
async function ecartsLiens(client: Client, a: string, b: string): Promise<{ enTrop: number; manquants: number; n: number }> {
  const r = (await client.query(`WITH a AS (${a}), b AS (${b})
      SELECT (SELECT count(*) FROM (SELECT * FROM a EXCEPT SELECT * FROM b) x)::int AS en_trop,
             (SELECT count(*) FROM (SELECT * FROM b EXCEPT SELECT * FROM a) x)::int AS manquants,
             (SELECT count(*) FROM a)::int AS n`)).rows[0]
  return { enTrop: r.en_trop, manquants: r.manquants, n: r.n }
}

const liensCalcules = (code: string) =>
  `SELECT id_synthese, id_zone FROM zonage.lien_calcule WHERE code_source = '${code}'`

export interface OptionsRattachement {
  adaptateur: Adaptateur
  parametres: ParametresHarnais
  /** Construit la couche comme `construire_couche.sql` (garde du rattachement comprise). */
  construire: (generation: string) => Promise<unknown>
  /**
   * Ce que la couche doit rendre quand le rattachement calculé égale celui de la source : en `web`,
   * l'empreinte AC1 du passage de référence ; en `mdv`, les attendus (0 écart).
   */
  controleCouche: () => Promise<{ ok: boolean; detail: string }>
}

/** Une passe de `calculer_liens.sql` par `psql`, texte du fichier éventuellement modifié. */
function passe(p: ParametresHarnais, code: string, modifier?: (sql: string) => string): SortiePsql {
  let sql = readFileSync(FICHIER_CALCULER_LIENS, 'utf8')
  if (modifier) sql = modifier(sql)
  return jouerPsql(p, sql, { code_source: code })
}

/** Ce que la construction doit laisser intact quand elle refuse (AC6). */
async function etatServi(client: Client): Promise<string> {
  const r = (await client.query(`SELECT
      (SELECT string_agg(DISTINCT generation, ',') FROM diffusion.obs_diffusion) AS couche,
      (SELECT string_agg(DISTINCT generation, ',') FROM diffusion.zonage_zone) AS zonage,
      (SELECT md5(coalesce(string_agg(t::text, E'\\n' ORDER BY t::text), '')) FROM diffusion.zonage_couverture t) AS couverture`)).rows[0]
  return JSON.stringify(r)
}

/** Les étapes AC1 à AC7, dans l'ordre ; la source et le profil sont remis en état à la fin. */
export async function verifierRattachement(client: Client, etape: Etape, o: OptionsRattachement): Promise<void> {
  const { adaptateur, parametres: p } = o
  const src = source(client, adaptateur)
  const texte = readFileSync(FICHIER_CALCULER_LIENS, 'utf8')
  const date = String(await scalaire(client, 'SELECT date_reference::text FROM fixture.parametres'))
  const construirePsql = () => jouerPsql(p, readFileSync(FICHIER_CONSTRUIRE, 'utf8'), { date_reference: date })

  // ── AC1 et AC6 (d) sur le passage de référence ────────────────────────────────────────────────
  const colonnes = (await client.query(`SELECT column_name AS c, udt_name AS u FROM information_schema.columns
      WHERE table_schema = 'diffusion' AND table_name = 'zonage_couverture' ORDER BY ordinal_position`)).rows.map((r) => [r.c, r.u])
  if (!egal(colonnes, COLONNES_ZONAGE_COUVERTURE)) console.log(`  ✗ diffusion.zonage_couverture ${JSON.stringify(colonnes)}`)
  etape(egal(colonnes, COLONNES_ZONAGE_COUVERTURE), `AC1 (rattachement) ${adaptateur} : colonnes de diffusion.zonage_couverture = COLONNES_ZONAGE_COUVERTURE`)
  const strategie = await scalaire(client, `SELECT partstrat FROM pg_partitioned_table WHERE partrelid = 'zonage.lien_calcule'::regclass`)
  const cle = await scalaire(client, `SELECT a.attname FROM pg_partitioned_table t
      JOIN pg_attribute a ON a.attrelid = t.partrelid AND a.attnum = t.partattrs[0]
     WHERE t.partrelid = 'zonage.lien_calcule'::regclass`)
  etape(strategie === 'l' && cle === 'code_source', `AC1 (rattachement) ${adaptateur} : zonage.lien_calcule partitionnée par liste sur ${String(cle)} (${String(strategie)})`)
  etape(
    (await scalaire(client, 'SELECT count(*) FROM zonage.profil_rattachement')) === '0' &&
      (await scalaire(client, 'SELECT count(*) FROM diffusion.zonage_couverture')) === '0',
    `AC6 (d) ${adaptateur} : profil vide au passage de référence, diffusion.zonage_couverture vide`,
  )

  // Toute étape qui lève laisse sinon la source amputée pour la suite du harnais (AC6 de la couche).
  await client.query('DROP TABLE IF EXISTS fixture.liens_retires')
  let termine = false
  try {
    await etapesRattachement(client, etape, o, src, texte, construirePsql)
    termine = true
  } finally {
    if (!termine) {
      console.log(`  ✗ ${adaptateur} : étape du rattachement interrompue, source et profil remis en état`)
      await client.query('ROLLBACK').catch(() => undefined)
      await client.query('RESET enable_seqscan')
      await src.retirerObservation(OBS_AJOUTEE)
      if ((await scalaire(client, `SELECT to_regclass('fixture.zone_sauvee') IS NOT NULL`)) === true) await src.restaurerZone()
      if ((await scalaire(client, `SELECT to_regclass('fixture.liens_retires') IS NOT NULL`)) === true) await src.restaurerLiens()
      await client.query('DELETE FROM zonage.profil_rattachement')
    }
  }
}

async function etapesRattachement(
  client: Client,
  etape: Etape,
  o: OptionsRattachement,
  src: Source,
  texte: string,
  construirePsql: () => SortiePsql,
): Promise<void> {
  const { adaptateur, parametres: p } = o

  // ── AC2 : calculé égale source ────────────────────────────────────────────────────────────────
  const retires = await src.retirerLiens(TYPES_CALCULES_AC2)
  etape(retires > 0, `AC2 ${adaptateur} : ${retires} liens de source M10 et EPCI retirés (gardés pour comparaison)`)
  await client.query(`INSERT INTO zonage.profil_rattachement (code_source, ajoute_le, ajoute_par)
      SELECT x, (SELECT date_reference FROM fixture.parametres)::timestamptz, 'harnais F-diff' FROM unnest($1::text[]) x`, [PROFIL_AC2])
  for (const code of PROFIL_AC2) {
    const r = passe(p, code)
    if (r.code !== 0) console.log(r.sortie)
    etape(r.code === 0, `AC2 ${adaptateur} : calculer_liens.sql -v code_source=${code} par psql (code ${r.code})`)
  }
  await o.construire('fixture-rattachement-1')
  const lignes = (await client.query(`SELECT code_source, provenance, nb_obs_manquantes FROM zonage.rattachement ORDER BY 1`)).rows
  etape(
    egal(lignes.map((l) => `${l.code_source}:${l.provenance}`), ['COM:source', 'EPCI:fabrication', 'M10:fabrication']) &&
      lignes.every((l) => l.nb_obs_manquantes === '0'),
    `AC2 ${adaptateur} : provenances ${lignes.map((l) => `${l.code_source} ${l.provenance}`).join(', ')} ; manquantes ${lignes.map((l) => l.nb_obs_manquantes).join(', ')}`,
  )
  for (const code of TYPES_CALCULES_AC2) {
    const e = await ecartsLiens(client, liensCalcules(code),
      `SELECT r.id_synthese, r.id_zone FROM fixture.liens_retires r JOIN zonage.source_zone z ON z.id_zone = r.id_zone WHERE z.code_source = '${code}'`)
    etape(e.n > 0 && e.enTrop === 0 && e.manquants === 0,
      `AC2 ${adaptateur} : liens calculés ${code} (${e.n}) = liens retirés de la source, ${e.enTrop} en trop, ${e.manquants} manquant(s)`)
  }
  const servis = await scalaire(client, `SELECT count(*) FROM zonage.lien WHERE code_source = ANY($1) AND provenance = 'fabrication'`, [TYPES_CALCULES_AC2])
  etape(servis !== '0' && (await scalaire(client, `SELECT count(*) FROM zonage.lien WHERE code_source = ANY($1) AND provenance = 'source'`, [TYPES_CALCULES_AC2])) === '0',
    `AC2 ${adaptateur} : zonage.lien sert ${String(servis)} liens M10 et EPCI de la fabrication, aucun de la source`)
  const controle = await o.controleCouche()
  etape(controle.ok, `AC2 ${adaptateur} : couche construite sur les liens calculés, ${controle.detail}`)
  const couverture = (await client.query(`SELECT c.code_source, c.a_jour,
        c.generation = (SELECT DISTINCT generation FROM diffusion.obs_diffusion) AS meme
      FROM diffusion.zonage_couverture c ORDER BY 1`)).rows
  etape(egal(couverture.map((c) => c.code_source), ['COM', 'EPCI', 'M10']) && couverture.every((c) => c.meme && c.a_jour === true),
    `AC2 ${adaptateur} : diffusion.zonage_couverture publiée, ${couverture.length} types à jour, génération de la couche`)
  etape(egal(await partitions(client), ['lien_calcule_epci', 'lien_calcule_m10']),
    `AC5 ${adaptateur} : zonage.lien_calcule n'a de partition que pour M10 et EPCI (${(await partitions(client)).join(', ')})`)
  if (adaptateur === 'mdv') {
    // Parcours séquentiel interdit : prouve que l'expression indexée est celle de la vue, donc que
    // l'index est utilisable par la passe (sur la fixture, le planificateur préfère sinon tout lire).
    await client.query('SET enable_seqscan = off')
    let plan = ''
    try {
      plan = JSON.stringify((await client.query(`EXPLAIN (FORMAT JSON) ${requetePasse(texte, 'M10')}`)).rows[0]['QUERY PLAN'])
    } finally {
      await client.query('RESET enable_seqscan')
    }
    etape(/"Index Name":"observation_geom_2154_idx"/.test(plan), 'AC2 mdv : EXPLAIN de la passe M10, index d\'expression observation_geom_2154_idx sur les observations')
  }

  // ── AC7 : rejouable ───────────────────────────────────────────────────────────────────────────
  await client.query('DROP TABLE IF EXISTS fixture.liens_m10')
  await client.query(`CREATE TABLE fixture.liens_m10 AS ${liensCalcules('M10')}`)
  const avantM10 = await rattachement(client, 'M10')
  const r7 = passe(p, 'M10')
  const e7 = await ecartsLiens(client, liensCalcules('M10'), 'SELECT id_synthese, id_zone FROM fixture.liens_m10')
  const parts7 = (await partitions(client)).filter((x) => x === 'lien_calcule_m10').length
  const apresM10 = await rattachement(client, 'M10')
  etape(r7.code === 0 && e7.enTrop === 0 && e7.manquants === 0 && parts7 === 1 && egal(avantM10, apresM10),
    `AC7 ${adaptateur} : seconde passe M10, mêmes liens (${e7.enTrop} en trop, ${e7.manquants} manquant), ${parts7} partition, même ligne de zonage.rattachement`)

  // ── AC4 : D-T4, la règle ignore `enable` (base GeoNature : `mdv` n'a pas la colonne) ─────────
  // La passe complète par psql ne verrait pas l'`UPDATE` non validé : la requête de la passe, relue
  // dans le script, est rejouée dans la transaction.
  if (adaptateur === 'web') {
    const zone = await scalaire(client, `SELECT id_zone FROM zonage.lien_calcule WHERE code_source = 'M10'
        GROUP BY id_zone ORDER BY count(*) DESC, id_zone LIMIT 1`)
    await client.query('BEGIN')
    try {
      const n = (await client.query('UPDATE ref_geo.l_areas SET enable = false WHERE id_area = $1', [zone])).rowCount
      const e4 = await ecartsLiens(client, `SELECT id_synthese, id_zone FROM (${requetePasse(texte, 'M10')}) x`, liensCalcules('M10'))
      etape(n === 1 && e4.enTrop === 0 && e4.manquants === 0 && e4.n > 0,
        `AC4 web : zone M10 ${String(zone)} rattachée passée à enable = false, la passe M10 rend les mêmes ${e4.n} liens (${e4.enTrop} en trop, ${e4.manquants} manquant)`)
    } finally {
      await client.query('ROLLBACK')
    }
  }

  // ── AC3 : une source incomplète se voit ───────────────────────────────────────────────────────
  const choisi = (await client.query(`SELECT l.id_synthese, l.id_zone
      FROM zonage.source_lien l
      JOIN zonage.source_obs_geom o ON o.id_synthese = l.id_synthese
      JOIN zonage.source_zone z ON z.id_zone = l.id_zone
     WHERE l.code_source = 'COM' AND ST_GeometryType(o.geom) = 'ST_Point' AND ST_Contains(z.geom, o.geom)
       AND (SELECT count(*) FROM zonage.source_lien l2 WHERE l2.id_synthese = l.id_synthese AND l2.code_source = 'COM') = 1
     ORDER BY l.id_synthese LIMIT 1`)).rows[0] as { id_synthese: number; id_zone: number } | undefined
  if (!choisi) {
    etape(false, `AC3 ${adaptateur} : aucune observation ponctuelle intérieure à une seule commune dans la fixture`)
  } else {
    const avantCom = await rattachement(client, 'COM')
    const retire = await src.retirerLien(choisi.id_synthese, choisi.id_zone)
    try {
      const r3 = passe(p, 'COM')
      const apresCom = await rattachement(client, 'COM')
      const liensCom = await scalaire(client, `SELECT (SELECT count(*) FROM zonage.lien WHERE code_source = 'COM')
          - (SELECT count(*) FROM zonage.source_lien WHERE code_source = 'COM')`)
      const lieeAilleurs = await scalaire(client, `SELECT count(*) FROM zonage.lien WHERE code_source = 'COM' AND id_synthese = $1`, [choisi.id_synthese])
      etape(
        retire === 1 && r3.code === 0 && apresCom?.provenance === 'source' && apresCom.nb_obs_manquantes === '1' &&
          Number(apresCom.nb_obs_sans_lien) === Number(avantCom?.nb_obs_sans_lien) + 1 && liensCom === '0' && lieeAilleurs === '0' &&
          !(await partitions(client)).includes('lien_calcule_com'),
        `AC3 ${adaptateur} : lien COM de l'observation ${choisi.id_synthese} retiré, passe COM en ${apresCom?.provenance} : ` +
          `manquantes ${apresCom?.nb_obs_manquantes}, sans lien ${avantCom?.nb_obs_sans_lien} → ${apresCom?.nb_obs_sans_lien}, aucun lien COM ajouté`,
      )
    } finally {
      await src.ajouterLien(choisi.id_synthese, choisi.id_zone)
    }
    const r3b = passe(p, 'COM')
    etape(r3b.code === 0 && (await rattachement(client, 'COM'))?.nb_obs_manquantes === '0',
      `AC3 ${adaptateur} : lien remis, passe COM rejouée, manquantes 0`)
  }

  // ── AC5 : borné aux types servis, gardes d'entrée ─────────────────────────────────────────────
  const avant5 = JSON.stringify([await partitions(client), (await client.query('SELECT * FROM zonage.rattachement ORDER BY 1')).rows])
  const hors = passe(p, 'ZNIEFF1')
  etape(hors.code !== 0 && erreur(hors).includes('« ZNIEFF1 »') && erreur(hors).includes('profil'),
    `AC5 ${adaptateur} : passe sur un type hors profil refusée (${erreur(hors)})`)
  await client.query(`INSERT INTO zonage.type (id_type, code_source, libelle, libelle_singulier, famille, provenance)
      VALUES ('temoin_vide', 'TEMOIN-VIDE', 'Témoin', 'Témoin', 'administratif', 'source')`)
  await client.query(`INSERT INTO zonage.profil_rattachement VALUES ('TEMOIN-VIDE', (SELECT date_reference FROM fixture.parametres), 'harnais F-diff')`)
  let vide: SortiePsql
  try {
    vide = passe(p, 'TEMOIN-VIDE')
  } finally {
    await client.query(`DELETE FROM zonage.profil_rattachement WHERE code_source = 'TEMOIN-VIDE'`)
    await client.query(`DELETE FROM zonage.type WHERE code_source = 'TEMOIN-VIDE'`)
  }
  etape(vide.code !== 0 && erreur(vide).includes('« TEMOIN-VIDE »') && erreur(vide).includes('aucune zone'),
    `AC5 ${adaptateur} : passe sur un type sans zone refusée (${erreur(vide)})`)
  // Le contrat vidé par une vue temporaire de la session psql : la garde voit zéro observation.
  const sansObs = passe(p, 'M10', (sql) =>
    'CREATE TEMP VIEW obs_vide AS SELECT * FROM zonage.source_obs_geom WHERE false;\n' +
    sql.replace(/zonage\.source_obs_geom\b/g, 'pg_temp.obs_vide'))
  etape(sansObs.code !== 0 && erreur(sansObs).includes('« M10 »') && erreur(sansObs).includes('aucune observation'),
    `AC5 ${adaptateur} : passe sur un contrat sans observation refusée (${erreur(sansObs)})`)
  etape(JSON.stringify([await partitions(client), (await client.query('SELECT * FROM zonage.rattachement ORDER BY 1')).rows]) === avant5,
    `AC5 ${adaptateur} : les passes refusées n'ont touché ni les partitions ni zonage.rattachement`)

  // ── AC6 : refus bruyants à la construction, la couche précédente reste servie ────────────────
  let servi = await etatServi(client)
  const id = await src.ajouterObservation()
  let r6: SortiePsql
  try {
    r6 = construirePsql()
  } finally {
    await src.retirerObservation(id)
  }
  etape(r6.code !== 0 && erreur(r6).includes('les observations ont changé') && erreur(r6).includes('M10') && (await etatServi(client)) === servi,
    `AC6 (a) ${adaptateur} : observation ${id} ajoutée après la passe, construction refusée (${erreur(r6)}) ; couche et zonage servis intacts`)

  await client.query(`INSERT INTO zonage.profil_rattachement VALUES ('ZNIEFF1', (SELECT date_reference FROM fixture.parametres), 'harnais F-diff')`)
  try {
    r6 = construirePsql()
  } finally {
    await client.query(`DELETE FROM zonage.profil_rattachement WHERE code_source = 'ZNIEFF1'`)
  }
  etape(r6.code !== 0 && erreur(r6).includes('ZNIEFF1') && erreur(r6).includes('jamais rattaché') && (await etatServi(client)) === servi,
    `AC6 (b) ${adaptateur} : type du profil jamais rattaché, construction refusée (${erreur(r6)}) ; état servi intact`)

  const lien = (await client.query(`SELECT id_synthese, id_zone FROM zonage.lien_calcule WHERE code_source = 'M10'
      ORDER BY id_synthese, id_zone LIMIT 1`)).rows[0] as { id_synthese: number; id_zone: number }
  await src.ajouterLien(lien.id_synthese, lien.id_zone)
  try {
    r6 = construirePsql()
  } finally {
    await src.retirerLien(lien.id_synthese, lien.id_zone)
  }
  etape(r6.code !== 0 && erreur(r6).includes('le type M10') && erreur(r6).includes('porte 1 lien(s)') && (await etatServi(client)) === servi,
    `AC6 (c) ${adaptateur} : lien de source ajouté au type M10 calculé, construction refusée (${erreur(r6)}) ; état servi intact`)

  // Revue du 2026-10-14 : les zones entrent dans l'empreinte (D2-7).
  const deplacees = await src.deplacerZone(lien.id_zone)
  try {
    r6 = construirePsql()
  } finally {
    await src.restaurerZone()
  }
  etape(deplacees === 1 && r6.code !== 0 && erreur(r6).includes('les zones ont changé') && erreur(r6).includes('M10') && (await etatServi(client)) === servi,
    `AC6 (e) ${adaptateur} : zone M10 déplacée d'un mètre après la passe, construction refusée (${erreur(r6)}) ; état servi intact`)

  // Revue du 2026-10-14 : une partition détachée vide le type, la garde le refuse.
  await client.query('ALTER TABLE zonage.lien_calcule DETACH PARTITION zonage.lien_calcule_epci')
  try {
    r6 = construirePsql()
  } finally {
    await client.query(`ALTER TABLE zonage.lien_calcule ATTACH PARTITION zonage.lien_calcule_epci FOR VALUES IN ('EPCI')`)
  }
  etape(r6.code !== 0 && erreur(r6).includes('le type EPCI') && erreur(r6).includes('0 lien(s) calculé(s)') && (await etatServi(client)) === servi,
    `AC6 (f) ${adaptateur} : partition EPCI détachée, construction refusée (${erreur(r6)}) ; état servi intact`)

  // Revue du 2026-10-14 : la couverture d'un type de la source dit si elle est à jour.
  const id2 = await src.ajouterObservation()
  let aJour: Record<string, unknown> = {}
  try {
    for (const code of TYPES_CALCULES_AC2) passe(p, code)
    r6 = construirePsql()
    aJour = Object.fromEntries((await client.query('SELECT code_source, a_jour FROM diffusion.zonage_couverture ORDER BY 1')).rows
      .map((r) => [r.code_source, r.a_jour]))
  } finally {
    await src.retirerObservation(id2)
    for (const code of TYPES_CALCULES_AC2) passe(p, code)
  }
  etape(r6.code === 0 && egal(aJour, { COM: false, EPCI: true, M10: true }),
    `AC6 (g) ${adaptateur} : observation ajoutée, M10 et EPCI recalculés, COM (source) non : construction acceptée, a_jour ${JSON.stringify(aJour)}`)
  servi = await etatServi(client)

  // Revue du 2026-10-14 : un type de la source vidé de ses liens refuse la construction (D2-4).
  const retiresCom = await src.retirerLiens(['COM'])
  r6 = construirePsql()
  etape(retiresCom > 0 && r6.code !== 0 && erreur(r6).includes('le type COM') && erreur(r6).includes('plus aucun lien') && (await etatServi(client)) === servi,
    `AC6 (h) ${adaptateur} : ${retiresCom} liens COM retirés de la source, construction refusée (${erreur(r6)}) ; état servi intact`)

  // Retour à la référence : liens de source remis, profil vidé, la construction par psql passe et
  // ne publie aucune couverture ; la couche redevient celle de référence.
  const remis = await src.restaurerLiens()
  await client.query('DELETE FROM zonage.profil_rattachement')
  r6 = construirePsql()
  if (r6.code !== 0) console.log(r6.sortie)
  const fin = await o.controleCouche()
  etape(
    r6.code === 0 && remis === retires + retiresCom && (await scalaire(client, 'SELECT count(*) FROM zonage.rattachement')) === '0' &&
      (await scalaire(client, 'SELECT count(*) FROM diffusion.zonage_couverture')) === '0' &&
      (await scalaire(client, `SELECT count(*) FROM zonage.lien WHERE provenance = 'fabrication'`)) === '0' && fin.ok,
    `AC6 (d) ${adaptateur} : ${remis} liens remis, profil vidé, construire_couche.sql passe, couverture vide, aucun lien calculé servi ; ${fin.detail}`,
  )
}
