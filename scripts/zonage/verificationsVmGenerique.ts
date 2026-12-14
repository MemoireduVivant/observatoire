// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La VM générique sur la fixture F-diff (story `backlog-territoires-4-vm-generique`, AC2 à AC5 et
 * AC7), jouée par `scripts/sensibilite/harnais_vms.ts` après les preuves de la bascule.
 *
 *   1. AC7 : profil vide, la VM générique est vide et l'accueil ne porte que ses 7 lignes, égales
 *      à l'oracle écrit à la main avant la story, colonne `nb_zones` en plus ;
 *   2. AC3, AC4, AC5 : `DEP` et `M5` inscrits au registre, `M5` au profil et rattaché, `DEP` hors
 *      profil, un type témoin au profil sans aucun lien publié (`LOIN`, une zone loin de toute
 *      observation), `EPCI` et `PNR` au profil pour AC2. Couche, bascule, puis les lignes de chaque
 *      type, les satellites avant / après, et un refus de `zonage_generation` provoqué ;
 *   3. AC2 : une variante de contrôle du script, texte lu dans le dépôt et seul le bloc
 *      `zonage-historiques` remplacé, contre `observatoire_epci` et `observatoire_protection` (PNR),
 *      `EXCEPT` dans les deux sens, puis ses contre-épreuves (la dilution, exigée ; le filtre
 *      mono-mois et les statuts, cités : F-diff n'a aucun cas qu'ils retirent dans l'EPCI ou le PNR) ;
 *   4. retour à la référence : profil vidé, registre, référentiel et partitions remis, bascule.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { Client } from 'pg'
import { jouerPsql } from '../sensibilite/psql'
import type { ParametresHarnais } from '../sensibilite/harnais_fixture'
import { FICHIER_CALCULER_LIENS } from './verificationsRattachement'

type Etape = (ok: boolean, texte: string) => void

/** Ce que le harnais des VMs prête à cette étape (ses fonctions vivent dans `harnais_vms.ts`). */
export interface OutilsVmGenerique {
  parametres: ParametresHarnais
  /** Joue `refresh_all_web_mv.sql` par `psql`, avec l'option des sources en `defaut` de F-diff. */
  jouerBascule: (modifier?: (sql: string) => string) => Promise<{ code: number; sortie: string; verdict: string | null; controles: Record<string, { etat?: string; detail?: string } & Record<string, unknown>> }>
  empreinteVms: () => Promise<string>
  construire: (generation: string) => Promise<unknown>
  /** Écarts des VMs servies avec l'oracle écrit à la main (`fixture/attendus.json`). */
  ecartsOracle: () => Promise<number>
}

const RACINE = path.resolve(__dirname, '..', '..')
const FICHIER_VM = path.join(RACINE, 'scripts', 'create_web_mv_zonage.sql')
const HISTORIQUES = `'com', 'znieff', 'ens', 'pnr', 'rnn', 'epci', 'mailles'`
const COLONNES_CONTROLE = 'code_zone, nom_zone, an_obs, mois_obs, cd_ref, cd_ref_sp, nom_valide, nb_obs, nb_obs_diluees, nb_obs_signalees, grain_dilue, grains_signales'

const scalaire = async (client: Client, sql: string, params: unknown[] = []) => Object.values((await client.query(sql, params)).rows[0] ?? {})[0]
const lignes = async (client: Client, sql: string) => (await client.query(sql)).rows.map((r) => JSON.stringify(r))

/** Les lignes de `a` absentes de `b`, et inversement (multiensembles, comme `EXCEPT ALL`). */
function ecartsListes(a: string[], b: string[]): { enMoins: string[]; enPlus: string[] } {
  const reste = new Map<string, number>()
  for (const x of b) reste.set(x, (reste.get(x) ?? 0) + 1)
  const enMoins: string[] = []
  for (const x of a) {
    const n = reste.get(x) ?? 0
    if (n > 0) reste.set(x, n - 1)
    else enMoins.push(x)
  }
  const enPlus = [...reste].flatMap(([x, n]) => Array<string>(n).fill(x))
  return { enMoins, enPlus }
}

/** Les satellites, lignes des 7 types historiques seulement (AC5, statu quo). */
async function satellitesHistoriques(client: Client): Promise<Record<string, string[]>> {
  return {
    home_global_stats: await lignes(client, `SELECT area_type, total_obs, total_obs_distinct, total_esp FROM web.home_global_stats
        WHERE area_type IN (${HISTORIQUES}) ORDER BY 1`),
    territoire_stats_summary: await lignes(client, `SELECT area_type, code, nom, nb_obs, nb_esp FROM web.territoire_stats_summary
        WHERE area_type IN (${HISTORIQUES}) ORDER BY 1, 2`),
    geom_simplified: await lignes(client, `SELECT area_type_code, area_code, area_name, geometry_json::text AS g FROM web.geom_simplified
        WHERE area_type_code IN ('COM', 'ZNIEFF1', 'ENS', 'PNR', 'RNN', 'EPCI', 'M10') ORDER BY 1, 2`),
  }
}

async function compteGeomParType(client: Client): Promise<string> {
  return (await client.query(`SELECT area_type_code, count(*)::int AS n FROM web.geom_simplified GROUP BY 1 ORDER BY 1`)).rows
    .map((r) => `${r.area_type_code} ${r.n}`).join(', ')
}

function passe(p: ParametresHarnais, code: string): { code: number; sortie: string } {
  return jouerPsql(p, readFileSync(FICHIER_CALCULER_LIENS, 'utf8'), { code_source: code })
}

/** Le script de la VM, cible renommée, seul le bloc `zonage-historiques` remplacé (AC2). */
export function varianteDeControle(sql: string, modifier: (s: string) => string = (s) => s): string {
  const debut = sql.indexOf('-- zonage-historiques:debut')
  const fin = sql.indexOf('-- zonage-historiques:fin')
  if (debut < 0 || fin < debut) throw new Error('bloc zonage-historiques introuvable dans create_web_mv_zonage.sql')
  const bloc = sql.slice(debut, fin)
  if (!bloc.includes(HISTORIQUES)) throw new Error(`bloc zonage-historiques inattendu : ${bloc}`)
  // Plus aucun type exclu : la VM construit aussi les historiques du profil.
  let out = sql.slice(0, debut) + bloc.replace(HISTORIQUES, `'__aucun__'`) + sql.slice(fin)
  out = out.replace(/\bweb\.observatoire_zonage\b/g, 'web.observatoire_zonage_controle').replace(/\bidx_ozg_/g, 'idx_ozgc_')
  return modifier(out)
}

async function controleEpciPnr(client: Client): Promise<Record<string, { enMoins: number; enPlus: number }>> {
  const r: Record<string, { enMoins: number; enPlus: number }> = {}
  for (const [type, servie] of [['epci', 'web.observatoire_epci'], ['pnr', `web.observatoire_protection WHERE type_zone = 'PNR'`]] as const) {
    const sql = `SELECT
        (SELECT count(*) FROM (SELECT ${COLONNES_CONTROLE} FROM web.observatoire_zonage_controle WHERE type_zone = '${type}'
                               EXCEPT SELECT ${COLONNES_CONTROLE} FROM ${servie}) x)::int AS en_moins,
        (SELECT count(*) FROM (SELECT ${COLONNES_CONTROLE} FROM ${servie}
                               EXCEPT SELECT ${COLONNES_CONTROLE} FROM web.observatoire_zonage_controle WHERE type_zone = '${type}') x)::int AS en_plus`
    const l = (await client.query(sql)).rows[0]
    r[type] = { enMoins: l.en_moins, enPlus: l.en_plus }
  }
  return r
}

export async function verifierVmGenerique(client: Client, etape: Etape, o: OutilsVmGenerique): Promise<void> {
  const p = o.parametres
  const SOURCES_EN_DEFAUT_OK = (r: { code: number; verdict: string | null; controles: Record<string, { etat?: string }> }) =>
    r.code === 0 && (r.verdict === 'ok' || (r.verdict === 'inconclusive' &&
      Object.entries(r.controles).filter(([, c]) => c?.etat === 'inconclusive').every(([k]) => k === 'droits')))

  // ── 1. AC7 : profil vide ───────────────────────────────────────────────────────────────────
  await o.construire('fixture-vg-1')
  let r = await o.jouerBascule()
  const nbZonage = Number(await scalaire(client, 'SELECT count(*) FROM web.observatoire_zonage'))
  const accueil = (await client.query('SELECT area_type, nb_zones FROM web.home_global_stats ORDER BY 1')).rows
  const ecarts0 = await o.ecartsOracle()
  etape(
    SOURCES_EN_DEFAUT_OK(r) && nbZonage === 0 && accueil.length === 7 && accueil.every((l) => l.nb_zones !== null) && ecarts0 === 0,
    `AC7 profil vide : bascule ${r.verdict}, VM générique ${nbZonage} ligne(s), accueil ${accueil.length} lignes avec nb_zones (${accueil.map((l) => `${l.area_type} ${l.nb_zones}`).join(', ')}), ${ecarts0} écart(s) avec l'oracle d'avant la story`,
  )
  const avant = await satellitesHistoriques(client)
  const geomAvant = await compteGeomParType(client)

  // AC7, couche d'avant la story backlog-territoires-1 : le zonage publié absent (simulé en
  // renommant la vue le temps du passage), la bascule refuse avant toute construction, en nommant
  // la relation, et les VMs servies restent intactes.
  let servies = await o.empreinteVms()
  r = await o.jouerBascule((sql) => sql.replace('DO $couche$', 'ALTER VIEW diffusion.zonage_couverture RENAME TO zonage_couverture_absente;\nDO $couche$'))
  await client.query('ALTER VIEW IF EXISTS diffusion.zonage_couverture_absente RENAME TO zonage_couverture')
  const refus = r.sortie.split('\n').find((l) => /ERROR/.test(l)) ?? ''
  etape(
    r.code !== 0 && refus.includes('Zonage publié absent (diffusion.zonage_couverture)') && (await o.empreinteVms()) === servies,
    `AC7 couche sans zonage publié : bascule refusée avant toute construction (${refus.trim()}) ; VMs servies intactes`,
  )

  // ── 2. Registre, référentiel témoin, profil ────────────────────────────────────────────────
  await client.query(`INSERT INTO ref_geo.bib_areas_types (id_type, type_name, type_code) VALUES (90, 'Témoin loin', 'LOIN')`)
  await client.query(`INSERT INTO ref_geo.l_areas (id_area, id_type, area_name, area_code, geom, enable) VALUES
      (901, 90, 'Zone loin de tout', 'J-LOIN', ST_GeomFromText('MULTIPOLYGON(((700000 7000000,701000 7000000,701000 7001000,700000 7001000,700000 7000000)))', 2154), true)`)
  await client.query(`INSERT INTO sensi.type_zone_publie (type_code) VALUES ('LOIN') ON CONFLICT DO NOTHING`)
  await client.query(`INSERT INTO zonage.type (id_type, code_source, libelle, libelle_singulier, famille, provenance) VALUES
      ('loin', 'LOIN', 'Témoin loin', 'Témoin loin', 'administratif', 'source')`)
  // `dep` est déjà au registre : le bloc `types-catalogue` de `zonage.sql` l'y inscrit, la fixture
  // portant deux départements (story backlog-territoires-8, D8T-1). Le vérifier plutôt que l'insérer.
  const depInscrit = Number(await scalaire(client, `SELECT count(*) FROM zonage.type WHERE id_type = 'dep' AND code_source = 'DEP' AND famille = 'administratif'`))
  etape(depInscrit === 1, `AC3 dep au registre par le bloc types-catalogue, sans insertion du harnais (${depInscrit})`)
  // `m5` est déjà au registre : le bloc `types-grilles` de `zonage.sql` l'y inscrit, la fixture
  // portant seize mailles M5 (story backlog-territoires-7, D7-2). Le vérifier plutôt que l'insérer.
  const m5Inscrit = Number(await scalaire(client, `SELECT count(*) FROM zonage.type WHERE id_type = 'm5' AND code_source = 'M5' AND famille = 'grille'`))
  etape(m5Inscrit === 1, `AC3 m5 au registre par le bloc types-grilles, sans insertion du harnais (${m5Inscrit})`)
  const profil = ['M5', 'LOIN', 'EPCI', 'PNR']
  await client.query(`INSERT INTO zonage.profil_rattachement (code_source, ajoute_le, ajoute_par)
      SELECT x, (SELECT date_reference FROM fixture.parametres)::timestamptz, 'harnais F-diff, VM générique' FROM unnest($1::text[]) x`, [profil])
  let passesOk = true
  for (const code of profil) {
    const rp = passe(p, code)
    if (rp.code !== 0) {
      passesOk = false
      console.log(rp.sortie)
    }
  }
  const provenances = (await client.query('SELECT code_source, provenance, nb_liens FROM zonage.rattachement ORDER BY 1')).rows
  etape(passesOk, `AC3 profil ${profil.join(', ')} rattaché par calculer_liens.sql (${provenances.map((l) => `${l.code_source} ${l.provenance} ${l.nb_liens} liens`).join(', ')}) ; DEP inscrit au registre, hors profil`)

  try {
    await o.construire('fixture-vg-2')
    r = await o.jouerBascule()
    etape(
      SOURCES_EN_DEFAUT_OK(r) && ['dependances', 'structure_zonales', 'reconciliation_par_type', 'zonage_generation'].every((k) => r.controles[k]?.etat === 'ok'),
      `AC4 bascule avec la VM générique : verdict ${r.verdict} ; dependances ${r.controles.dependances?.etat}, structure_zonales ${r.controles.structure_zonales?.etat}, reconciliation_par_type ${r.controles.reconciliation_par_type?.etat} (M5 ${JSON.stringify(r.controles.reconciliation_par_type?.M5)}), zonage_generation ${r.controles.zonage_generation?.etat}${r.code !== 0 ? `\n${r.sortie}` : ''}`,
    )

    // ── AC3 : seulement les types construits ─────────────────────────────────────────────────
    const parType = Object.fromEntries((await client.query('SELECT type_zone, count(*)::int AS n FROM web.observatoire_zonage GROUP BY 1')).rows.map((l) => [l.type_zone, l.n]))
    const loin = (await client.query(`SELECT total_obs, total_obs_distinct, total_esp, nb_zones FROM web.home_global_stats WHERE area_type = 'loin'`)).rows[0]
    const m5 = (await client.query(`SELECT total_obs_distinct, nb_zones FROM web.home_global_stats WHERE area_type = 'm5'`)).rows[0]
    const m5Direct = (await client.query(`SELECT count(DISTINCT z.id_synthese)::int AS obs, count(DISTINCT z.zone_area_code)::int AS zones
        FROM diffusion.obs_zone_publique z JOIN taxonomie.taxref t ON t.cd_nom = z.cd_nom JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref
       WHERE z.zone_type_code = 'M5' AND z.sensi_grain <> 'departement'
         AND date_trunc('month', z.date_min) = date_trunc('month', z.date_max)
         AND (z.statut_observation IS NULL OR z.statut_observation <> 'No')
         AND (z.statut_validation IS NULL OR z.statut_validation NOT IN ('3', '4', '5'))`)).rows[0]
    const sansDep = (await client.query(`SELECT count(*)::int AS n FROM web.home_global_stats WHERE area_type = 'dep'`)).rows[0].n
    const nomsHorsContrat = Number(await scalaire(client, `SELECT count(*) FROM web.observatoire_zonage o
        WHERE NOT EXISTS (SELECT 1 FROM diffusion.zonage_zone zz WHERE zz.code_source = 'M5' AND zz.code = o.code_zone AND zz.libelle = o.nom_zone)`))
    etape(
      (parType.m5 ?? 0) > 0 && Object.keys(parType).join(',') === 'm5' && sansDep === 0 && nomsHorsContrat === 0,
      `AC3 VM générique : lignes par type ${JSON.stringify(parType)} (m5 seul ; ni dep hors profil, ni loin sans lien, ni epci/pnr historiques) ; ${nomsHorsContrat} nom hors contrat`,
    )
    etape(
      loin !== undefined && Number(loin.total_obs) === 0 && Number(loin.total_obs_distinct) === 0 && loin.total_esp === 0 && loin.nb_zones === 0,
      `AC3 type au profil sans lien publié (LOIN) : ligne d'accueil ${JSON.stringify(loin)}, aucune ligne dans la VM`,
    )
    etape(
      m5 !== undefined && Number(m5.total_obs_distinct) === m5Direct.obs && m5.nb_zones === m5Direct.zones,
      `AC5 accueil m5 : total_obs_distinct ${m5?.total_obs_distinct} = comptage distinct sur la couche (${m5Direct.obs}), nb_zones ${m5?.nb_zones} = ${m5Direct.zones}`,
    )

    // ── AC5 : satellites, historiques inchangés, branche générique ajoutée ──────────────────
    const apres = await satellitesHistoriques(client)
    for (const vm of Object.keys(avant)) {
      const e = ecartsListes(avant[vm], apres[vm])
      etape(avant[vm].length > 0 && e.enMoins.length === 0 && e.enPlus.length === 0,
        `AC5 ${vm} : ${avant[vm].length} lignes historiques, EXCEPT avant/après ${e.enMoins.length} / ${e.enPlus.length}`)
    }
    const geomApres = await compteGeomParType(client)
    const geomM5 = Number(await scalaire(client, `SELECT count(*) FROM web.geom_simplified WHERE area_type_code = 'M5'`))
    const tssM5 = Number(await scalaire(client, `SELECT count(*) FROM web.territoire_stats_summary WHERE area_type = 'm5'`))
    const zonesM5 = Number(await scalaire(client, `SELECT count(DISTINCT code_zone) FROM web.observatoire_zonage WHERE type_zone = 'm5'`))
    etape(
      geomM5 === zonesM5 && tssM5 === zonesM5 && !/LOIN|DEP/.test(geomApres),
      `AC5 geom_simplified par type : avant « ${geomAvant} », après « ${geomApres} » ; territoire_stats_summary m5 ${tssM5} zones = VM ${zonesM5}`,
    )

    // ── AC4 : refus de zonage_generation, VMs servies intactes ──────────────────────────────
    const generation = String(await scalaire(client, 'SELECT DISTINCT generation FROM zonage.publie_type'))
    servies = await o.empreinteVms()
    r = await o.jouerBascule((sql) => sql.replace('DO $sonde$', `UPDATE zonage.publie_type SET generation = 'fixture-intrus';\nDO $sonde$`))
    await client.query('UPDATE zonage.publie_type SET generation = $1', [generation])
    etape(
      r.code !== 0 && r.controles.zonage_generation?.etat === 'echec' && (await o.empreinteVms()) === servies,
      `AC4 bascule refusée, zonage republié à part : zonage_generation ${r.controles.zonage_generation?.etat} (${r.controles.zonage_generation?.detail}) ; VMs servies intactes`,
    )

    // ── AC2 : variante de contrôle par des types historiques ────────────────────────────────
    const texte = readFileSync(FICHIER_VM, 'utf8')
    let rv = jouerPsql(p, varianteDeControle(texte))
    const controle = await controleEpciPnr(client)
    const lignesControle = (await client.query(`SELECT type_zone, count(*)::int AS n FROM web.observatoire_zonage_controle GROUP BY 1 ORDER BY 1`)).rows
    etape(
      rv.code === 0 && lignesControle.some((l) => l.type_zone === 'epci' && l.n > 0) && lignesControle.some((l) => l.type_zone === 'pnr' && l.n > 0) &&
        Object.values(controle).every((c) => c.enMoins === 0 && c.enPlus === 0),
      `AC2 variante de contrôle (bloc zonage-historiques seul remplacé) : ${lignesControle.map((l) => `${l.type_zone} ${l.n}`).join(', ')} ; EXCEPT epci ${controle.epci.enMoins} / ${controle.epci.enPlus}, pnr ${controle.pnr.enMoins} / ${controle.pnr.enPlus}${rv.code !== 0 ? `\n${rv.sortie}` : ''}`,
    )
    // Contre-épreuves : la variante mutée doit différer des VMs servies, sinon l'égalité ci-dessus ne
    // prouve rien. ⚠️ Mesuré sur F-diff le 2026-10-15 : aucune observation n'y est à cheval sur deux
    // mois, et l'absence (CAS-32) comme l'invalide (CAS-33) sont dans la commune D, hors de l'EPCI et
    // du PNR ; retirer le filtre mono-mois ou les filtres de statut n'y change aucune ligne (cités,
    // non exigés). La mutation exigée touche ce que F-diff porte dans ces deux zones : la dilution.
    const mutations: Array<{ nom: string; exigee: boolean; motifs: Array<[string, string]> }> = [
      { nom: 'filtre mono-mois retiré', exigee: false, motifs: [["AND date_trunc('month', z.date_min) = date_trunc('month', z.date_max)", '']] },
      { nom: 'filtres de statut retirés', exigee: false, motifs: [
        ["AND (z.statut_observation IS NULL OR z.statut_observation <> 'No')", ''],
        ["AND (z.statut_validation IS NULL OR z.statut_validation NOT IN ('3', '4', '5'))", ''],
      ] },
      { nom: 'nb_obs_diluees compté sur les exactes', exigee: true, motifs: [
        ["FILTER (WHERE z.appartenance = 'diluee'))::integer AS nb_obs_diluees", "FILTER (WHERE z.appartenance = 'exacte'))::integer AS nb_obs_diluees"],
      ] },
    ]
    const rendus: string[] = []
    let contreOk = true
    for (const m of mutations) {
      rv = jouerPsql(p, varianteDeControle(texte, (sql) => m.motifs.reduce((acc, [de, vers]) => {
        if (!acc.includes(de)) throw new Error(`motif introuvable dans la variante : ${de}`)
        return acc.replace(de, vers)
      }, sql)))
      const c = await controleEpciPnr(client)
      const ecart = Object.values(c).reduce((n, x) => n + x.enMoins + x.enPlus, 0)
      if (rv.code !== 0 || (m.exigee && ecart === 0)) contreOk = false
      rendus.push(`${m.nom} : epci ${c.epci.enMoins} / ${c.epci.enPlus}, pnr ${c.pnr.enMoins} / ${c.pnr.enPlus}${m.exigee ? '' : ' (cité)'}`)
    }
    etape(contreOk, `AC2 contre-épreuves sur la variante, EXCEPT non vide exigé : ${rendus.join(' ; ')}`)
    await client.query('DROP MATERIALIZED VIEW IF EXISTS web.observatoire_zonage_controle')
  } finally {
    // ── 4. Retour à la référence ─────────────────────────────────────────────────────────────
    await client.query('DROP MATERIALIZED VIEW IF EXISTS web.observatoire_zonage_controle')
    await client.query('DELETE FROM zonage.profil_rattachement')
    for (const code of ['m5', 'loin', 'epci', 'pnr']) await client.query(`DROP TABLE IF EXISTS zonage.lien_calcule_${code}`)
    await o.construire('fixture-vg-3')
    // `m5` reste : il appartient au bloc `types-grilles`, rejoué à chaque passage de `zonage.sql`.
    await client.query(`DELETE FROM zonage.type WHERE id_type IN ('dep', 'loin')`)
    await client.query(`DELETE FROM sensi.type_zone_publie WHERE type_code = 'LOIN'`)
    await client.query('DELETE FROM ref_geo.l_areas WHERE id_area = 901')
    await client.query('DELETE FROM ref_geo.bib_areas_types WHERE id_type = 90')
    await o.construire('fixture-vg-4')
  }
  r = await o.jouerBascule()
  const fin = {
    zonage: Number(await scalaire(client, 'SELECT count(*) FROM web.observatoire_zonage')),
    couverture: Number(await scalaire(client, 'SELECT count(*) FROM diffusion.zonage_couverture')),
    accueil: Number(await scalaire(client, 'SELECT count(*) FROM web.home_global_stats')),
    ecarts: await o.ecartsOracle(),
  }
  etape(
    SOURCES_EN_DEFAUT_OK(r) && fin.zonage === 0 && fin.couverture === 0 && fin.accueil === 7 && fin.ecarts === 0,
    `AC3/AC7 retour à la référence, profil vidé : bascule ${r.verdict}, VM générique ${fin.zonage} ligne(s), couverture ${fin.couverture}, accueil ${fin.accueil} lignes, ${fin.ecarts} écart(s) avec l'oracle`,
  )
}
