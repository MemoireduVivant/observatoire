// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * GOLDEN « la courbe des fiches compte chaque observation une seule fois » —
 * story `backlog-comptage-obs-distinctes-1-fiches` (AC3, AC5, AC6, AC9), étendu au CHEMIN FILTRÉ par
 * `backlog-comptage-obs-distinctes-3-fiches-filtrees` (AC18, AC27 : client ET serveur, contre l'étalon).
 *
 * ⛔ IL COMPARE À LA **COUCHE DE DIFFUSION**, JAMAIS À UNE AUTRE VM, et ce n'est pas un détail de
 * style. Une comparaison VM ↔ VM rougit dès que les deux ont été rafraîchies à des dates
 * différentes : mesuré le 2026-09-21, `observatoire_commune` (refresh du 15/09) rendait 43
 * là où la source en rendait 44 sur `Ischnodemus sabuleti` 2023 — un écart de refresh, pas
 * un défaut, mais impossible à distinguer d'un vrai bug si l'on compare deux VM entre elles.
 *
 * ⚠️ Depuis la story `backlog-sensibilite-5b` (C9), l'étalon est la couche (`diffusion.obs_diffusion`,
 * aux règles de `observatoire_espece_temporel`), et le golden se joue sous le COMPTE APPLICATION :
 * celui-ci ne lit plus la source (INV-012), un golden qui la lirait serait un faux rouge le jour de
 * la bascule. La comparaison de la couche à la source est le rôle de
 * `npm run concordance:conservation`, sous le compte de fabrication.
 *
 * ⛔ IL COMPARE **CHAQUE POINT DE SÉRIE**, JAMAIS LE SEUL TOTAL (AC5). Un contrôle sur les
 * totaux serait VERT pendant que la courbe reste fausse : c'est très exactement le mode
 * d'échec que cette story existe pour tuer — la déformation n'est pas uniforme dans le
 * temps, elle change même de SIGNE selon la décennie.
 *
 * ⚠️ LE PÉRIMÈTRE DE RÉFÉRENCE INCLUT LE SEMI-JOIN COMMUNE. `observatoire_commune` porte un
 * filtre implicite que sa clause `WHERE` ne montre pas : sa jointure interne sur les zones
 * écarte les observations rattachées à AUCUNE commune (120 078 sur 5 160 563, soit 2,33 %
 * mesurés sur la source, hors territoire de l'observatoire). Une référence calculée sans
 * lui compterait un autre univers, et l'écart mesuré ne serait plus le gonflement mais un
 * mélange de gonflement et de périmètre. ⛔ Ne pas le retirer « pour simplifier ».
 *
 * ⚠️ NON DESTRUCTIF : `SELECT` seuls. Aucune écriture, aucun DDL.
 *
 * Usage :
 *   npx tsx scripts/golden_comptage_obs_distinctes.ts            # rapport lisible
 *   npx tsx scripts/golden_comptage_obs_distinctes.ts --json     # + archive JSON datée, sous sorties/goldens/
 *
 * Code de sortie : 0 si TOUS les points concordent, 1 sinon (utilisable en contrôle).
 */
import { Client } from 'pg'
import fs from 'fs'
import path from 'path'

// ── .env.local façon maison (parité spikes voisins) ──────────────────────────
const envPath = path.join(__dirname, '..', '.env.local')
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const t = line.trim()
    if (!t || t.startsWith('#')) continue
    const i = t.indexOf('=')
    if (i === -1) continue
    const k = t.slice(0, i).trim()
    const v = t.slice(i + 1).trim().replace(/^["']|["']$/g, '')
    if (k && !(k in process.env)) process.env[k] = v
  }
}
const DB_SCHEMA = process.env.DB_SCHEMA ?? 'web'
const vm = (name: string) => `${DB_SCHEMA}.${name}`
const EN_JSON = process.argv.includes('--json')

/**
 * Filtres de la VM, recopiés à l'identique depuis `scripts/create_web_mv.sql`.
 *
 * ⚠️ DUPLIQUÉS À DESSEIN : le golden doit pouvoir contredire la VM. S'il importait sa
 * définition, il vérifierait que le code est égal à lui-même — la tautologie exacte qu'un
 * golden existe pour éviter.
 */
const FILTRES_COUCHE = `
        date_trunc('month', s.date_min) = date_trunc('month', s.date_max)
    AND (s.statut_observation IS NULL OR s.statut_observation <> 'No')
    AND (s.statut_validation IS NULL OR s.statut_validation NOT IN ('3', '4', '5'))
    AND EXISTS (
          SELECT 1
            FROM diffusion.obs_zone_publique z
           WHERE z.id_synthese = s.id_synthese
             AND z.zone_type_code = 'COM'
        )`

/** Les 5 taxons du golden — le cadrage nomme le Pinson (4564) et le Merle noir (4117). */
const ESPECES: ReadonlyArray<{ cdRef: number; nom: string }> = [
  { cdRef: 4564, nom: 'Pinson des arbres' },
  { cdRef: 4117, nom: 'Merle noir' },
  { cdRef: 3941, nom: 'Hirondelle rustique' },
  { cdRef: 4001, nom: 'Rougegorge familier' },
  { cdRef: 4525, nom: 'Moineau domestique' },
]

/** Rang supra vérifié (AC9). */
const RANG_TEMOIN = { rang: 'classe', nom: 'Aves' } as const

interface Ecart {
  surface: string
  cle: string
  vm: number | null
  couche: number | null
}

const n = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v))

async function main() {
  const c = new Client({
    host: process.env.DB_HOST,
    port: parseInt(process.env.DB_PORT ?? '5432', 10),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
  })
  await c.connect()
  // Le recalcul depuis la couche parcourt plusieurs millions de lignes : au-delà du
  // `statement_timeout` hérité (1 min sur une instance en service). `jit = off` : sur un
  // serveur dont le bitcode PostGIS est cassé, un gros plan fait tomber la session en FATAL
  // (le pool applicatif est protégé, pas les scripts).
  await c.query('SET statement_timeout = 0')
  await c.query('SET jit = off')

  const ecarts: Ecart[] = []
  const rapport: Record<string, unknown> = { date: new Date().toISOString(), schema: DB_SCHEMA }
  const log = (s = '') => console.log(s)

  log('═══ GOLDEN comptage d’observations distinctes ═══')
  log(`base=${process.env.DB_NAME}  schema=${DB_SCHEMA}`)

  // ─────────────────────────────────────────────────────────────── ESPÈCES
  const detailEspeces: unknown[] = []
  for (const { cdRef, nom } of ESPECES) {
    // (1) TOTAL : la VM contre la couche (AC3)
    const totalVm = await c.query(
      `SELECT SUM(nb_obs_distinct)::bigint AS v FROM ${vm('observatoire_espece_temporel')} WHERE cd_ref = $1`,
      [cdRef]
    )
    const totalSrc = await c.query(
      `       SELECT COUNT(DISTINCT s.id_synthese)::bigint AS v
         FROM diffusion.obs_diffusion s
         JOIN taxonomie.taxref t    ON t.cd_nom    = s.cd_nom
         JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref
        WHERE tref.cd_nom = $1 AND ${FILTRES_COUCHE}`,
      [cdRef]
    )
    // Ce que l'observatoire affichait AVANT la story (somme de rattachements).
    const totalAvant = await c.query(
      `SELECT COALESCE(SUM(nb_obs), 0)::bigint AS v FROM ${vm('observatoire_commune')} WHERE cd_ref = $1`,
      [cdRef]
    )
    const tVm = n(totalVm.rows[0]?.v)
    const tSrc = n(totalSrc.rows[0]?.v)
    const tAvant = n(totalAvant.rows[0]?.v)
    if (tVm !== tSrc) ecarts.push({ surface: `espece:${cdRef}:total`, cle: 'total', vm: tVm, couche: tSrc })

    // (2) SÉRIE ANNUELLE — POINT PAR POINT (AC5/AC6)
    const serieVm = await c.query(
      `SELECT an_obs::int AS k, SUM(nb_obs_distinct)::bigint AS v
         FROM ${vm('observatoire_espece_temporel')}
        WHERE cd_ref = $1 AND an_obs IS NOT NULL
        GROUP BY an_obs ORDER BY an_obs`,
      [cdRef]
    )
    const serieSrc = await c.query(
      `       SELECT EXTRACT(YEAR FROM s.date_min)::int AS k, COUNT(DISTINCT s.id_synthese)::bigint AS v
         FROM diffusion.obs_diffusion s
         JOIN taxonomie.taxref t    ON t.cd_nom    = s.cd_nom
         JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref
        WHERE tref.cd_nom = $1 AND ${FILTRES_COUCHE}
        GROUP BY 1 ORDER BY 1`,
      [cdRef]
    )
    const mVm = new Map(serieVm.rows.map((r) => [Number(r.k), Number(r.v)]))
    const mSrc = new Map(serieSrc.rows.map((r) => [Number(r.k), Number(r.v)]))
    // ⛔ UNION des clés, jamais l'intersection : une année PRÉSENTE d'un côté et ABSENTE de
    // l'autre est précisément le défaut qu'on cherche, et une intersection l'escamoterait.
    for (const an of new Set([...mVm.keys(), ...mSrc.keys()])) {
      const a = mVm.get(an) ?? null
      const b = mSrc.get(an) ?? null
      if (a !== b) ecarts.push({ surface: `espece:${cdRef}:annuel`, cle: String(an), vm: a, couche: b })
    }

    // (3) PHÉNO mensuelle — point par point
    const phenoVm = await c.query(
      `SELECT mois_obs::int AS k, SUM(nb_obs_distinct)::bigint AS v
         FROM ${vm('observatoire_espece_temporel')}
        WHERE cd_ref = $1 AND mois_obs IS NOT NULL GROUP BY mois_obs ORDER BY mois_obs`,
      [cdRef]
    )
    const phenoSrc = await c.query(
      `       SELECT EXTRACT(MONTH FROM s.date_min)::int AS k, COUNT(DISTINCT s.id_synthese)::bigint AS v
         FROM diffusion.obs_diffusion s
         JOIN taxonomie.taxref t    ON t.cd_nom    = s.cd_nom
         JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref
        WHERE tref.cd_nom = $1 AND ${FILTRES_COUCHE}
        GROUP BY 1 ORDER BY 1`,
      [cdRef]
    )
    const pVm = new Map(phenoVm.rows.map((r) => [Number(r.k), Number(r.v)]))
    const pSrc = new Map(phenoSrc.rows.map((r) => [Number(r.k), Number(r.v)]))
    for (const mo of new Set([...pVm.keys(), ...pSrc.keys()])) {
      const a = pVm.get(mo) ?? null
      const b = pSrc.get(mo) ?? null
      if (a !== b) ecarts.push({ surface: `espece:${cdRef}:pheno`, cle: String(mo), vm: a, couche: b })
    }

    const gonflement = tVm && tAvant ? ((tAvant - tVm) / tVm) * 100 : 0
    log('')
    log(`── ${nom} (cd_ref ${cdRef})`)
    log(`   servi (observations)    : ${tVm}`)
    log(`   couche (recalcul)       : ${tSrc}   ${tVm === tSrc ? '✔ écart nul' : '✘ ÉCART'}`)
    log(`   affiché avant la story  : ${tAvant}  (+${gonflement.toFixed(1)} % de rattachements)`)
    log(`   points de série vérifiés: ${new Set([...mVm.keys(), ...mSrc.keys()]).size} années + ${new Set([...pVm.keys(), ...pSrc.keys()]).size} mois`)
    detailEspeces.push({
      cdRef, nom, total_servi: tVm, total_couche: tSrc, total_avant: tAvant,
      annuel: [...mVm.entries()].sort((x, y) => x[0] - y[0]).map(([an, v]) => ({ an, v })),
    })
  }
  rapport.especes = detailEspeces

  // ──────────────────────────────────────────────────────── RANG SUPRA (AC9)
  const { rang, nom: nomTaxon } = RANG_TEMOIN
  const rangVm = await c.query(
    `SELECT an_obs::int AS k, SUM(nb_obs_distinct)::bigint AS v
       FROM ${vm('observatoire_taxon_temporel_distinct')}
      WHERE rang = $1 AND nom_taxon = $2 AND an_obs IS NOT NULL
      GROUP BY an_obs ORDER BY an_obs`,
    [rang, nomTaxon]
  )
  const rangSrc = await c.query(
    `     SELECT EXTRACT(YEAR FROM s.date_min)::int AS k, COUNT(DISTINCT s.id_synthese)::bigint AS v
       FROM diffusion.obs_diffusion s
       JOIN taxonomie.taxref t    ON t.cd_nom    = s.cd_nom
       JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref
      WHERE tref.classe = $1 AND ${FILTRES_COUCHE}
      GROUP BY 1 ORDER BY 1`,
    [nomTaxon]
  )
  const rVm = new Map(rangVm.rows.map((r) => [Number(r.k), Number(r.v)]))
  const rSrc = new Map(rangSrc.rows.map((r) => [Number(r.k), Number(r.v)]))
  for (const an of new Set([...rVm.keys(), ...rSrc.keys()])) {
    const a = rVm.get(an) ?? null
    const b = rSrc.get(an) ?? null
    if (a !== b) ecarts.push({ surface: `taxon:${rang}:${nomTaxon}:annuel`, cle: String(an), vm: a, couche: b })
  }
  const totalRangVm = [...rVm.values()].reduce((s, v) => s + v, 0)
  const totalRangSrc = [...rSrc.values()].reduce((s, v) => s + v, 0)
  log('')
  log(`── ${nomTaxon} (rang ${rang})`)
  log(`   servi / couche          : ${totalRangVm} / ${totalRangSrc}   ${totalRangVm === totalRangSrc ? '✔' : '✘ ÉCART'}`)
  log(`   points de série vérifiés: ${new Set([...rVm.keys(), ...rSrc.keys()]).size} années`)
  rapport.rang = {
    rang, nom: nomTaxon, total_servi: totalRangVm, total_couche: totalRangSrc,
    annuel: [...rVm.entries()].sort((x, y) => x[0] - y[0]).map(([an, v]) => ({ an, v })),
  }

  // ─────────────────────────────────── CHEMIN FILTRÉ — story comptage 3 (AC18, AC27)
  //
  // ⛔ Le côté « servi » est le CODE de l'application, importé tel quel : les builders SQL de la route
  // (mode dégradé et flux `/obs-distinctes`) et les sélecteurs PURS du navigateur (`deriveKpiFromRows`,
  // `redriveSurface`…) appliqués à la matière distincte. Le côté « couche » reste le recalcul
  // indépendant ci-dessus (`FILTRES_COUCHE`, dupliqué à dessein). Importés APRÈS le chargement de
  // `.env.local` : `vm()` lit `DB_SCHEMA` au chargement de son module.
  const cmp = await import('../src/lib/fiches/comptageObsDistinctes')
  const sel = await import('../src/lib/fiches/selectors')
  const eng = await import('../src/lib/fiches/redriveEngine')
  const der = await import('../src/lib/fiches/crossFilterDerive')
  const { EMPTY_FICHE_FILTERS } = await import('../src/lib/fiches/filterEngine')
  type Etat = import('../src/lib/fiches/types').FicheFilterState
  type Opts = import('../src/lib/taxonStatsQueries').StatsFilterOpts
  const geo = (p: Record<string, unknown>) => ({
    mois: [], anneeMin: null, anneeMax: null, annees: [], lieu: null,
    listeRouge: [], statutRegl: [], taxo: null, taxoCol: null, groupe: [], ...p,
  }) as unknown as NonNullable<Opts['filters']>
  const etat = (p: Partial<Etat>): Etat => ({ ...EMPTY_FICHE_FILTERS, ...p })
  const zoneCom = vm('observatoire_commune')

  /** Recalcul sur la COUCHE, observations distinctes, groupé par `k` (`'1'` = total). */
  async function source(perim: string, params: unknown[], cle: string, extra = ''): Promise<Map<number, number>> {
    const r = await c.query(
      `       SELECT ${cle} AS k, COUNT(DISTINCT s.id_synthese)::bigint AS v
         FROM diffusion.obs_diffusion s
         JOIN taxonomie.taxref t    ON t.cd_nom    = s.cd_nom
         JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref
        WHERE ${perim} AND ${FILTRES_COUCHE}${extra}
        GROUP BY 1`,
      params,
    )
    return new Map(r.rows.map((x) => [Number(x.k), Number(x.v)]))
  }
  const comparer = (surface: string, servi: Map<number, number>, src: Map<number, number>) => {
    for (const k of new Set([...servi.keys(), ...src.keys()])) {
      const a = servi.get(k) ?? null
      const b = src.get(k) ?? null
      if (a !== b) ecarts.push({ surface, cle: String(k), vm: a, couche: b })
    }
  }
  const total = (m: Map<number, number>) => [...m.values()].reduce((a, v) => a + v, 0)
  const parAn = (pts: ReadonlyArray<{ an_obs: number; nb_obs: number }>) => new Map(pts.map((p) => [p.an_obs, Number(p.nb_obs)]))
  const parMois = (pts: ReadonlyArray<{ mois_obs: number; nb_obs: number }>) => new Map(pts.map((p) => [p.mois_obs, Number(p.nb_obs)]))
  const filtre: Record<string, unknown> = {}
  log('')
  log('═══ CHEMIN FILTRÉ (story comptage 3) ═══')

  // ── Fiches ESPÈCE : 3741 depuis 2000, 3741 mai isolé, Pinson 4564 depuis 2000 (pente, AC3)
  const casEspece: Array<{ cdRef: number; nom: string; libelle: string; etat: Partial<Etat>; opts: Opts; extra: string }> = [
    { cdRef: 3741, nom: 'Bergeronnette printanière', libelle: 'depuis 2000', etat: { annee: { min: 2000, max: null } }, opts: { filters: geo({ anneeMin: 2000 }) }, extra: ' AND EXTRACT(YEAR FROM s.date_min) >= 2000' },
    { cdRef: 3741, nom: 'Bergeronnette printanière', libelle: 'mai isolé', etat: { temporal: 5 }, opts: { filters: geo({ mois: [5] }) }, extra: ' AND EXTRACT(MONTH FROM s.date_min) = 5' },
    { cdRef: 4564, nom: 'Pinson des arbres', libelle: 'depuis 2000', etat: { annee: { min: 2000, max: null } }, opts: { filters: geo({ anneeMin: 2000 }) }, extra: ' AND EXTRACT(YEAR FROM s.date_min) >= 2000' },
  ]
  const detailFiltre: unknown[] = []
  for (const k of casEspece) {
    const surface = `filtre:espece:${k.cdRef}:${k.libelle}`
    const st = etat(k.etat)
    // Client : matière distincte = `anMois` froid (le builder de la route), puis les sélecteurs purs.
    const anMois = (await c.query(cmp.buildEspeceAnMoisObsDistinctesSql(), [k.cdRef])).rows.map((x) => ({ an_obs: Number(x.an_obs), mois_obs: Number(x.mois_obs), nb_obs: Number(x.nb_obs) }))
    const distinct = sel.lignesDistinctesEspece({ kpi: { nb_obs: 1 }, anMois })
    const kpiClient = sel.deriveKpiFromRows([], st, undefined, distinct).nb_obs
    const annuelClient = parAn(eng.redriveSurface([], st, der.annuelFromRows, { distinct, excludeYearSelection: true }))
    // Serveur (mode dégradé) : le KPI filtré sans lieu, tel que la route l'émet.
    const qk = cmp.buildEspeceKpiObsDistinctesFiltreSql(zoneCom, 'insee', k.opts)
    const kpiServeur = Number(cmp.nbObsServi((await c.query(qk.sql, [k.cdRef, ...qk.extraParams])).rows[0]))
    const qa = cmp.buildAnnuelObsDistinctesFiltreSql({ kind: 'espece' }, { ...k.opts, filters: { ...k.opts.filters!, annees: [] } })
    const annuelServeur = new Map((await c.query(qa.sql, [k.cdRef, ...qa.extraParams])).rows.map((x) => [Number(x.an_obs), Number(x.nb_obs)]))
    // Couche + l'ancien calcul (somme des communes), pour montrer que le golden VOIT le défaut.
    const srcTotal = total(await source('tref.cd_nom = $1', [k.cdRef], '1', k.extra))
    const srcAnnuel = await source('tref.cd_nom = $1', [k.cdRef], 'EXTRACT(YEAR FROM s.date_min)::int', k.extra)
    const zoneExtra = k.opts.filters!.anneeMin !== null ? ` AND an_obs >= ${Number(k.opts.filters!.anneeMin)}` : ` AND mois_obs = ${Number(k.opts.filters!.mois[0])}`
    const avant = Number((await c.query(`SELECT COALESCE(SUM(nb_obs),0)::bigint AS v FROM ${zoneCom} WHERE cd_ref = $1${zoneExtra}`, [k.cdRef])).rows[0].v)
    comparer(`${surface}:kpi-client`, new Map([[1, kpiClient]]), new Map([[1, srcTotal]]))
    comparer(`${surface}:kpi-serveur`, new Map([[1, kpiServeur]]), new Map([[1, srcTotal]]))
    comparer(`${surface}:annuel-client`, annuelClient, srcAnnuel)
    comparer(`${surface}:annuel-serveur`, annuelServeur, srcAnnuel)
    if (avant === srcTotal) ecarts.push({ surface: `${surface}:detection`, cle: 'ancien calcul = couche ⇒ ce cas ne prouve rien', vm: avant, couche: srcTotal })
    log(`── ${k.nom} (${k.cdRef}) ${k.libelle} : client ${kpiClient} · serveur ${kpiServeur} · couche ${srcTotal} · ancien calcul ${avant}   ${kpiClient === srcTotal && kpiServeur === srcTotal ? '✔' : '✘'}`)
    if (k.cdRef === 4564) {
      const a14 = annuelClient.get(2014), a22 = annuelClient.get(2022)
      log(`   pente 2014 → 2022 : ${a14} → ${a22} (${a14 && a22 ? `+${(((a22 - a14) / a14) * 100).toFixed(1)} %` : 'n/a'})`)
    }
    detailFiltre.push({ cdRef: k.cdRef, cas: k.libelle, client: kpiClient, serveur: kpiServeur, couche: srcTotal, ancien_calcul: avant })
  }

  // ── Fiche TAXON Aves : depuis 2000, un groupe, un sous-taxon — serveur ET client (flux distinct)
  const casTaxon: Array<{ libelle: string; etat: Partial<Etat>; opts: Opts; extra: string; params: unknown[] }> = [
    { libelle: 'depuis 2000', etat: { annee: { min: 2000, max: null } }, opts: { filters: geo({ anneeMin: 2000 }) }, extra: ' AND EXTRACT(YEAR FROM s.date_min) >= 2000', params: [] },
    { libelle: 'depuis 2000, groupe Oiseaux', etat: { annee: { min: 2000, max: null }, groupe: ['Oiseaux'] }, opts: { filters: geo({ anneeMin: 2000 }), groupes: ['Oiseaux'] }, extra: " AND EXTRACT(YEAR FROM s.date_min) >= 2000 AND tref.group2_inpn = 'Oiseaux'", params: [] },
    { libelle: 'depuis 2000, ordre Passeriformes', etat: { annee: { min: 2000, max: null }, taxo: ['Passeriformes'], taxoCol: 'ordre' }, opts: { filters: geo({ anneeMin: 2000 }), taxo: { col: 'ordre', value: 'Passeriformes' } }, extra: " AND EXTRACT(YEAR FROM s.date_min) >= 2000 AND tref.ordre = 'Passeriformes'", params: [] },
  ]
  // Flux distinct Aves (AC18), composé par les builders de la route, sans sa garde de volume.
  const taxonsAves = (await c.query(cmp.buildObsDistinctesTaxonsSql(vm('observatoire_especes_catalogue'), 'classe', ''), ['Aves'])).rows
  const taxoParCd = new Map(taxonsAves.map((t) => [String(t.cd_ref), t]))
  const lignesAves = (await c.query(cmp.buildObsDistinctesLignesSql(), [taxonsAves.map((t) => Number(t.cd_ref))])).rows
  const fluxAves = lignesAves.map((l) => {
    const t = taxoParCd.get(String(l.cd_ref))
    return {
      type_territoire: '', code_zone: '', nom_zone: '', an_obs: Number(l.an_obs), mois_obs: Number(l.mois_obs),
      cd_ref: String(l.cd_ref), cd_ref_sp: t?.cd_ref_sp ?? null, nom_valide: t?.nom_valide ?? null, nom_vern: t?.nom_vern ?? null,
      group1_inpn: t?.group1_inpn ?? null, group2_inpn: t?.group2_inpn ?? null, ordre: t?.ordre ?? null, famille: t?.famille ?? null,
      classe: t?.classe ?? null, phylum: t?.phylum ?? null, regne: t?.regne ?? null, nb_obs: Number(l.nb_obs),
    }
  })
  const grainOpts = { taxoAccessor: sel.ficheTaxoAccessor('classe'), groupeAccessor: sel.ficheGroupeAccessor() }
  for (const k of casTaxon) {
    const surface = `filtre:taxon:classe:Aves:${k.libelle}`
    const st = etat(k.etat)
    const kpiClient = sel.deriveTaxonKpiFromRows([], st, grainOpts, undefined, fluxAves).nb_obs
    const annuelClient = parAn(eng.redriveSurface(fluxAves, st, der.annuelFromRows, { distinct: fluxAves, grainOpts, excludeYearSelection: true }))
    const phenoClient = parMois(eng.redriveSurface(fluxAves, st, der.phenoFromRows, { distinct: fluxAves, grainOpts, excludeAxis: 'mois' }))
    const qk = cmp.buildTaxonKpiObsDistinctesFiltreSql(zoneCom, 'insee', 'classe', k.opts)
    const kpiServeur = Number(cmp.nbObsServi((await c.query(qk.sql, ['Aves', ...qk.extraParams])).rows[0]))
    const perim: import('../src/lib/fiches/comptageObsDistinctes').PerimetreDistinct = { kind: 'taxon', rangCol: 'classe' }
    const qa = cmp.buildAnnuelObsDistinctesFiltreSql(perim, k.opts)
    const annuelServeur = new Map((await c.query(qa.sql, ['Aves', ...qa.extraParams])).rows.map((x) => [Number(x.an_obs), Number(x.nb_obs)]))
    const qp = cmp.buildPhenoObsDistinctesFiltreSql(perim, k.opts)
    const phenoServeur = new Map((await c.query(qp.sql, ['Aves', ...qp.extraParams])).rows.map((x) => [Number(x.mois_obs), Number(x.nb_obs)]))
    const srcAnnuel = await source('tref.classe = $1', ['Aves'], 'EXTRACT(YEAR FROM s.date_min)::int', k.extra)
    const srcPheno = await source('tref.classe = $1', ['Aves'], 'EXTRACT(MONTH FROM s.date_min)::int', k.extra)
    const srcTotal = total(srcAnnuel)
    comparer(`${surface}:kpi-client`, new Map([[1, kpiClient]]), new Map([[1, srcTotal]]))
    comparer(`${surface}:kpi-serveur`, new Map([[1, kpiServeur]]), new Map([[1, srcTotal]]))
    comparer(`${surface}:annuel-client`, annuelClient, srcAnnuel)
    comparer(`${surface}:annuel-serveur`, annuelServeur, srcAnnuel)
    comparer(`${surface}:pheno-client`, phenoClient, srcPheno)
    comparer(`${surface}:pheno-serveur`, phenoServeur, srcPheno)
    log(`── Aves ${k.libelle} : client ${kpiClient} · serveur ${kpiServeur} · couche ${srcTotal}   ${kpiClient === srcTotal && kpiServeur === srcTotal ? '✔' : '✘'}`)
    detailFiltre.push({ taxon: 'Aves', cas: k.libelle, client: kpiClient, serveur: kpiServeur, couche: srcTotal })
  }
  filtre.cas = detailFiltre

  // ── AC18 — le flux distinct est COMPLET : Σ par (an, mois) = VM de rang, au point près
  const vmRangAnMois = await c.query(
    `SELECT an_obs::int AS an, mois_obs::int AS mois, SUM(nb_obs_distinct)::bigint AS v
       FROM ${vm('observatoire_taxon_temporel_distinct')}
      WHERE rang = 'classe' AND nom_taxon = 'Aves' AND an_obs IS NOT NULL AND mois_obs IS NOT NULL
      GROUP BY 1, 2`,
  )
  const cleAM = (an: number, mois: number) => an * 100 + mois
  const fluxAM = new Map<number, number>()
  for (const l of fluxAves) fluxAM.set(cleAM(l.an_obs, l.mois_obs), (fluxAM.get(cleAM(l.an_obs, l.mois_obs)) ?? 0) + l.nb_obs)
  comparer('ac18:flux-aves:an×mois', fluxAM, new Map(vmRangAnMois.rows.map((x) => [cleAM(Number(x.an), Number(x.mois)), Number(x.v)])))
  log(`── AC18 flux Aves : ${fluxAves.length} lignes, ${taxonsAves.length} taxons, Σ ${total(fluxAM)} ; ${vmRangAnMois.rows.length} points (an × mois) comparés à la VM de rang`)
  filtre.ac18 = { lignes: fluxAves.length, taxons: taxonsAves.length, total: total(fluxAM), points: vmRangAnMois.rows.length }

  // ── Fait 6 rejoué — 0 observation portant plus d'un cd_ref (additivité sur cd_ref)
  const multi = await c.query(
    `SELECT COUNT(*)::bigint AS v FROM (
        SELECT s.id_synthese
          FROM diffusion.obs_diffusion s
          JOIN taxonomie.taxref t    ON t.cd_nom    = s.cd_nom
          JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref
         WHERE tref.classe = 'Aves'
         GROUP BY s.id_synthese
        HAVING COUNT(DISTINCT tref.cd_nom) > 1) x`,
  )
  const nMulti = Number(multi.rows[0].v)
  if (nMulti !== 0) ecarts.push({ surface: 'fait6:aves:multi-cd_ref', cle: 'observations à plusieurs cd_ref', vm: nMulti, couche: 0 })
  log(`── Fait 6 : ${nMulti} observation(s) Aves portant plus d’un cd_ref   ${nMulti === 0 ? '✔' : '✘'}`)
  filtre.fait6 = nMulti
  rapport.filtre = filtre

  // ─────────────────────────────────────────────────────────────── VERDICT
  rapport.ecarts = ecarts
  log('')
  log('═══════════════════════════════════════════════')
  if (ecarts.length === 0) {
    log('✔ VERT : tous les points concordent avec la couche.')
  } else {
    log(`✘ ROUGE — ${ecarts.length} point(s) en écart :`)
    for (const e of ecarts.slice(0, 40)) log(`   ${e.surface} [${e.cle}] : servi=${e.vm} couche=${e.couche}`)
    if (ecarts.length > 40) log(`   … et ${ecarts.length - 40} autres`)
  }

  if (EN_JSON) {
    const jour = new Date().toISOString().slice(0, 10)
    const dir = path.join(__dirname, '..', 'sorties', 'goldens', `${jour}-comptage`)
    fs.mkdirSync(dir, { recursive: true })
    const out = path.join(dir, 'golden-comptage-obs-distinctes.json')
    fs.writeFileSync(out, JSON.stringify(rapport, null, 2), 'utf8')
    log(`\nArchive : ${path.relative(path.join(__dirname, '..'), out)}`)
  }

  await c.end()
  process.exit(ecarts.length === 0 ? 0 : 1)
}

main().catch((e) => {
  console.error('ERREUR:', e instanceof Error ? e.message : e)
  process.exit(1)
})
