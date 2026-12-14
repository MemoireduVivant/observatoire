// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * GOLDEN du lot comptage — story `backlog-comptage-especes-1-lot-comptage` (NR-1 à NR-6,
 * AC10, AC16, D6, D8).
 *
 * ⛔ IL COMPARE À LA **SOURCE**, JAMAIS À UNE AUTRE VM (AC37). La référence de chaque
 * assertion est RECALCULÉE depuis `gn_synthese.synthese` et `taxonomie.taxref` à chaque run :
 *   - le comptage d'observations est un `COUNT(DISTINCT id_synthese)` sur la source, au
 *     périmètre des VMs (mêmes filtres, recopiés à dessein, semi-join commune compris) ;
 *   - le repli sous-espèce → espèce est RE-DÉRIVÉ de `taxref.cd_sup` par la même récursion que
 *     `create_web_taxref_species_map.sql` — jamais lu dans `taxref_species_map`, qui est l'objet
 *     vérifié, pas l'étalon ;
 *   - aucun littéral de la base de mesure n'est écrit ici : 9 555, 947, 3 471 950 sont ce que
 *     la base RENDAIT le jour de la mesure, pas ce qu'elle doit rendre. Un golden qui compare un
 *     nombre gelé à lui-même prouve que le nombre n'a pas bougé, pas qu'il est juste.
 *
 * ⚠️ DEUX CÔTÉS, ET L'UN TRAVERSE LE CODE LIVRÉ. Les assertions de la liste (NR-1, NR-2, NR-4,
 * NR-5) lisent les ROUTES du serveur (`--base-url`, défaut `http://localhost:3000`), décodées
 * comme le client les décode. Les goldens précédents comparaient du SQL à du SQL : ils
 * prouvaient la VM deux fois, et les défauts de ce lot vivaient ENTRE le SQL et l'affichage.
 *
 * ⚠️ LE CACHE (F6). La route catalogue est derrière un `unstable_cache` de 24 h. Le golden
 * vérifie d'abord que la route sert l'état de la VM ; sinon il s'arrête en INDÉTERMINÉ et dit
 * pourquoi, au lieu de rendre un verdict sur des données de la veille.
 *
 * ⚠️ NON DESTRUCTIF : `SELECT` et `GET` seuls. Aucune écriture, aucun DDL.
 *
 * Usage :
 *   npx tsx scripts/golden_lot_comptage.ts [--base-url http://localhost:3000] [--json] [--sans-routes]
 *     [--ligne-de-base <fichier.json>]
 * La ligne de base (NR-5 composition) est un relevé JSON antérieur de la même base : `instance`
 * nomme la base mesurée, `P3.echantillon` porte pour `Aves` la liste `B_liste_fiche_route_cd_refs`.
 * Sans elle, la composition n'est pas comparée et le constat le dit.
 * Code de sortie : 0 tout vert · 1 au moins un rouge · 2 indéterminé (cache, VM absente).
 */
import { Client } from 'pg'
import fs from 'fs'
import path from 'path'
import { decoderCatalogue } from '../src/lib/especes/catalogueCompact'
import { cleEspece } from '../src/lib/especeComptable'
import { buildFicheSpeciesRepr } from '../src/lib/fiches/selectors'
import type { EspeceCatalogue } from '../src/types/espece-catalogue'
import { entetesBadge, estRefusBarriere, MESSAGE_BARRIERE } from './badgeAcces'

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
const S = process.env.DB_SCHEMA ?? 'web'
const vm = (n: string) => `${S}.${n}`
const iUrl = process.argv.indexOf('--base-url')
const BASE_URL = iUrl > -1 ? process.argv[iUrl + 1] : 'http://localhost:3000'
const EN_JSON = process.argv.includes('--json')
/** Assertions de VM seules, sans les routes : instance dont le code servi n'est pas encore celui du lot. */
const SANS_ROUTES = process.argv.includes('--sans-routes')
const iLigneDeBase = process.argv.indexOf('--ligne-de-base')
const valeurLigneDeBase = iLigneDeBase > -1 ? process.argv[iLigneDeBase + 1] : undefined
if (iLigneDeBase > -1 && (!valeurLigneDeBase || valeurLigneDeBase.startsWith('--'))) {
  console.error('--ligne-de-base attend un fichier JSON')
  process.exit(2)
}
const LIGNE_DE_BASE = valeurLigneDeBase ?? null

/**
 * Périmètre de la source, recopié de `scripts/create_web_mv_espece_temporel.sql`.
 * ⚠️ DUPLIQUÉ À DESSEIN (patron `golden_comptage_obs_distinctes.ts`) : un golden qui importerait
 * la définition vérifierait que le code est égal à lui-même.
 */
const SOURCE_OBS = `
  WITH nomenc AS (
    SELECT COALESCE(ref_nomenclatures.get_id_nomenclature('STATUT_OBS',   'No'), -1) AS id_no,
           COALESCE(ref_nomenclatures.get_id_nomenclature('STATUT_VALID', '3'),  -1) AS id_v3,
           COALESCE(ref_nomenclatures.get_id_nomenclature('STATUT_VALID', '4'),  -1) AS id_v4,
           COALESCE(ref_nomenclatures.get_id_nomenclature('STATUT_VALID', '5'),  -1) AS id_v5
  )
  SELECT s.id_synthese, tref.cd_nom AS cd_ref, EXTRACT(YEAR FROM s.date_min)::int AS an_obs
    FROM gn_synthese.synthese s
    JOIN taxonomie.taxref t    ON t.cd_nom    = s.cd_nom
    JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref
    , nomenc n
   WHERE date_trunc('month', s.date_min) = date_trunc('month', s.date_max)
     AND (s.id_nomenclature_observation_status IS NULL OR s.id_nomenclature_observation_status <> n.id_no)
     AND (s.id_nomenclature_valid_status IS NULL
          OR s.id_nomenclature_valid_status <> ALL (ARRAY[n.id_v3, n.id_v4, n.id_v5]))
     AND EXISTS (
           SELECT 1 FROM gn_synthese.cor_area_synthese cas
             JOIN ref_geo.l_areas a           ON a.id_area = cas.id_area
             JOIN ref_geo.bib_areas_types bat ON bat.id_type = a.id_type AND bat.type_code = 'COM'
            WHERE cas.id_synthese = s.id_synthese)`

/** Repli infra-spécifique → espèce, re-dérivé de TaxRef (≡ create_web_taxref_species_map.sql). */
const REPLI_TAXREF = `
  WITH RECURSIVE anc AS (
    SELECT t.cd_ref, t.cd_nom AS node_cd, t.cd_sup, t.id_rang, 1 AS depth
      FROM taxonomie.taxref t
     WHERE t.cd_nom = t.cd_ref AND t.cd_nom = ANY($1::int[])
    UNION ALL
    SELECT a.cd_ref, p.cd_nom, p.cd_sup, p.id_rang, a.depth + 1
      FROM anc a JOIN taxonomie.taxref p ON p.cd_nom = a.cd_sup AND p.cd_nom = p.cd_ref
     WHERE a.id_rang NOT IN ('ES', 'AGES') AND a.depth < 30
  )
  SELECT cd_ref, node_cd AS cd_ref_sp FROM anc WHERE id_rang IN ('ES', 'AGES')`

type Verdict = 'VERT' | 'ROUGE' | 'INDETERMINE'
const resultats: { id: string; verdict: Verdict; detail: string }[] = []
function constat(id: string, ok: boolean, detail: string) {
  resultats.push({ id, verdict: ok ? 'VERT' : 'ROUGE', detail })
  console.log(`  ${ok ? '✓' : '✗'} ${id} — ${detail}`)
}
function indetermine(id: string, detail: string) {
  resultats.push({ id, verdict: 'INDETERMINE', detail })
  console.log(`  ? ${id} — ${detail}`)
}

async function get<T>(u: string): Promise<T> {
  const r = await fetch(`${BASE_URL}${u}`, { headers: entetesBadge() })
  // AC8 (backlog-acces-instance-privee-1) : une barrière active arrête le golden, en le disant.
  if (await estRefusBarriere(r)) {
    console.error(MESSAGE_BARRIERE)
    process.exit(2)
  }
  if (!r.ok) throw new Error(`${u} → ${r.status}`)
  return (await r.json()) as T
}

async function colonnes(c: Client, rel: string): Promise<Set<string>> {
  const r = await c.query(
    `SELECT attname FROM pg_attribute WHERE attrelid = to_regclass($1) AND attnum > 0 AND NOT attisdropped`,
    [rel]
  )
  return new Set(r.rows.map((x: { attname: string }) => x.attname))
}

;(async () => {
  const c = new Client({
    host: process.env.DB_HOST,
    port: parseInt(process.env.DB_PORT ?? '5432', 10),
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
  })
  await c.connect()
  await c.query('SET jit = off')
  await c.query('SET statement_timeout = 0')
  const q = async <T = Record<string, unknown>>(s: string, p: unknown[] = []) => (await c.query(s, p)).rows as T[]
  const t0 = Date.now()
  console.log('='.repeat(76))
  console.log(`GOLDEN lot comptage — schéma=${S} · base=${process.env.DB_NAME} · routes=${BASE_URL}`)
  console.log('='.repeat(76))

  // ── 0. Le schéma est-il celui du lot ? ─────────────────────────────────────
  const colsCat = await colonnes(c, vm('observatoire_especes_catalogue'))
  const colsRangs = await colonnes(c, vm('observatoire_taxon_rangs'))
  const colsEsp = await colonnes(c, vm('observatoire_taxon_especes'))
  const manquantes = [
    ...['nb_obs_distinct', 'nb_obs_sp', 'nb_communes_sp', 'est_repr'].filter((x) => !colsCat.has(x)).map((x) => `observatoire_especes_catalogue.${x}`),
    ...(colsRangs.has('nb_obs_distinct') ? [] : ['observatoire_taxon_rangs.nb_obs_distinct']),
    ...(colsEsp.has('nb_obs_distinct') ? [] : ['observatoire_taxon_especes.nb_obs_distinct']),
  ]
  constat('SCHEMA', manquantes.length === 0, manquantes.length ? `colonnes manquantes : ${manquantes.join(', ')}` : 'les 6 colonnes du lot sont présentes')
  const temporelAbsente = (await q(`SELECT to_regclass($1) AS r`, [vm('observatoire_taxon_temporel')]))[0].r
  constat('D9', temporelAbsente === null, temporelAbsente === null ? 'observatoire_taxon_temporel absente' : 'observatoire_taxon_temporel ENCORE présente en base (DROP non joué)')

  // ── 1. La source : observations distinctes par cd_ref, et par (cd_ref, année) ──
  console.log('\n── Source (gn_synthese), recalcul complet …')
  const parCdRef = new Map<number, number>()
  const parCdRefAn = new Map<string, number>()
  for (const r of await q<{ cd_ref: number; an_obs: number; n: string }>(
    `SELECT cd_ref, an_obs, COUNT(DISTINCT id_synthese) AS n FROM (${SOURCE_OBS}) o GROUP BY cd_ref, an_obs`
  )) {
    const cd = Number(r.cd_ref)
    parCdRef.set(cd, (parCdRef.get(cd) ?? 0) + Number(r.n))
    parCdRefAn.set(`${cd}|${r.an_obs}`, Number(r.n))
  }
  const totalSource = [...parCdRef.values()].reduce((a, b) => a + b, 0)
  console.log(`   ${parCdRef.size} taxons, ${totalSource} observations distinctes (${Math.round((Date.now() - t0) / 1000)} s)`)
  const cdRefs = [...parCdRef.keys()]
  const repli = new Map<number, number>()
  for (const r of await q<{ cd_ref: number; cd_ref_sp: number }>(REPLI_TAXREF, [cdRefs])) repli.set(Number(r.cd_ref), Number(r.cd_ref_sp))
  const taxo = new Map<number, { regne: string; phylum: string; classe: string; ordre: string; famille: string; lb_nom: string }>()
  for (const r of await q<{ cd_nom: number; regne: string | null; phylum: string | null; classe: string | null; ordre: string | null; famille: string | null; lb_nom: string }>(
    `SELECT cd_nom, regne, phylum, classe, ordre, famille, lb_nom FROM taxonomie.taxref WHERE cd_nom = ANY($1::int[])`, [cdRefs]
  )) {
    taxo.set(Number(r.cd_nom), {
      regne: r.regne ?? '', phylum: r.phylum ?? '', classe: r.classe ?? '', ordre: r.ordre ?? '', famille: r.famille ?? '', lb_nom: r.lb_nom,
    })
  }
  // Périmètre de règnes du tenant, lu là où l'application le lit (clé admin, jamais un littéral).
  const perimRow = (await q<{ value: { regnes?: string[] } }>(`SELECT value FROM ${vm('admin_config')} WHERE key = 'perimetre_regnes'`).catch(() => []))[0]
  const regnes = perimRow?.value?.regnes ?? []
  const dansPerimetre = (cd: number) => regnes.length === 0 || regnes.includes(taxo.get(cd)?.regne ?? '')
  console.log(`   périmètre de règnes : ${regnes.length ? regnes.join(', ') : 'libre'}`)

  // Groupes de repli (clé espèce, ou le taxon lui-même s'il n'est pas une espèce).
  const groupeDe = (cd: number): string => (repli.has(cd) ? `sp:${repli.get(cd)}` : `ns:${cd}`)
  const groupes = new Map<string, number[]>()
  for (const cd of cdRefs) {
    const g = groupeDe(cd)
    const arr = groupes.get(g)
    if (arr) arr.push(cd)
    else groupes.set(g, [cd])
  }
  const reprDe = (membres: number[], sp: number | null): number =>
    sp !== null && membres.includes(sp) ? sp : Math.min(...membres)

  // ── 2. La VM catalogue : T-c, AC10 ─────────────────────────────────────────
  console.log('\n── VM catalogue (AC10, T-c)')
  if (manquantes.some((m) => m.startsWith('observatoire_especes_catalogue'))) {
    indetermine('AC10', 'VM catalogue d’ancien schéma : les assertions de dénombrement ne peuvent pas tourner')
  } else {
    const [tc1] = await q<{ n: number }>(`SELECT count(*)::int AS n FROM ${vm('observatoire_especes_catalogue')} WHERE cd_ref_sp IS NULL AND NOT est_repr`)
    constat('T-c-1', tc1.n === 0, `lignes non-espèce à est_repr = false : ${tc1.n} (attendu 0 — sinon elles disparaissent de la liste, F3)`)
    const [tc2] = await q<{ s: string; nulls: number }>(
      `SELECT SUM(nb_obs_sp)::bigint AS s, count(*) FILTER (WHERE nb_obs_distinct IS NULL)::int AS nulls FROM ${vm('observatoire_especes_catalogue')} WHERE est_repr`
    )
    const totalCatalogueSource = cdRefs.reduce((a, cd) => a + (parCdRef.get(cd) ?? 0), 0)
    constat('T-c-2', Number(tc2.s) === totalCatalogueSource, `SUM(nb_obs_sp) WHERE est_repr = ${tc2.s} · source = ${totalCatalogueSource}`)
    constat('F2', tc2.nulls === 0, `lignes à nb_obs_distinct NULL : ${tc2.nulls}`)

    // NR-6 : parité est_repr ↔ buildFicheSpeciesRepr sur TOUTES les lignes de la VM.
    const lignes = await q<{ cd_ref: number; cd_ref_sp: number | null; est_repr: boolean }>(
      `SELECT cd_ref, cd_ref_sp, est_repr FROM ${vm('observatoire_especes_catalogue')}`
    )
    const repr = buildFicheSpeciesRepr(lignes.map((l) => ({ cd_ref: String(l.cd_ref), cd_ref_sp: l.cd_ref_sp === null ? null : String(l.cd_ref_sp) })))
    const attendus = new Set(repr.values())
    let divergents = 0
    let comparees = 0
    for (const l of lignes) {
      if (l.cd_ref_sp === null) continue
      comparees++
      if (attendus.has(String(l.cd_ref)) !== l.est_repr) divergents++
    }
    constat('NR-6', divergents === 0, `${comparees} lignes-espèces comparées à buildFicheSpeciesRepr, ${divergents} divergente(s), ${repr.size} représentants`)

    // NR-3 : nb_communes_sp = UNION des communes du groupe, recalculée depuis la source.
    const [gomph] = await q<{ cd_ref: number }>(`SELECT cd_ref FROM taxonomie.taxref WHERE lb_nom = 'Gomphocerippus brunneus' AND cd_nom = cd_ref AND id_rang = 'ES'`)
    if (!gomph) indetermine('NR-3', 'Gomphocerippus brunneus absent de TaxRef sur cette instance')
    else {
      const membres = groupes.get(`sp:${gomph.cd_ref}`) ?? []
      if (membres.length === 0) {
        // Pas observée sur cette instance (une base d'amphibiens et de reptiles) : rien à prouver ici,
        // et un rouge serait un faux rouge. NR-3 est porté par les instances qui l'observent.
        indetermine('NR-3', 'Gomphocerippus brunneus non observé sur cette instance')
      } else {
      const [u] = await q<{ n: number }>(
        `SELECT COUNT(DISTINCT a.area_code)::int AS n
           FROM (${SOURCE_OBS}) o
           JOIN gn_synthese.cor_area_synthese cas ON cas.id_synthese = o.id_synthese
           JOIN ref_geo.l_areas a ON a.id_area = cas.id_area
           JOIN ref_geo.bib_areas_types bat ON bat.id_type = a.id_type AND bat.type_code = 'COM'
          WHERE o.cd_ref = ANY($1::int[])`, [membres]
      )
      const [v] = await q<{ n: number; nb_communes: number }>(
        `SELECT nb_communes_sp AS n, nb_communes FROM ${vm('observatoire_especes_catalogue')} WHERE est_repr AND cd_ref_sp = $1`, [gomph.cd_ref]
      )
      constat('NR-3', v !== undefined && Number(v.n) === u.n,
        `Gomphocerippus brunneus (${membres.length} taxons repliés) : nb_communes_sp = ${v?.n ?? 'absent'} · union source = ${u.n} · (commune de l’espèce seule = ${v?.nb_communes ?? '?'})`)
      }
    }
  }

  // ── 3. La route catalogue, décodée comme le client (NR-1, NR-2, NR-4, D6) ──
  console.log('\n── Route /api/especes/catalogue (NR-1, NR-2, NR-4, D6)')
  if (SANS_ROUTES) indetermine('ROUTES', '--sans-routes : NR-1, NR-2, NR-4, D6 et NR-5 non joués (code servi d’avant le lot)')
  else {
  const feed: EspeceCatalogue[] = decoderCatalogue(await get('/api/especes/catalogue/'))
  const [attenduVm] = manquantes.length
    ? [{ l: -1 }]
    : await q<{ l: number }>(`SELECT count(*)::int AS l FROM ${vm('observatoire_especes_catalogue')} WHERE est_repr`)
  const feedCompteur = new Set<number>()
  let feedObs = 0
  let feedCards = 0
  for (const e of feed) {
    const k = cleEspece(e.cd_ref, e.cd_ref_sp)
    if (k !== null) { feedCompteur.add(k); feedCards++ }
    feedObs += e.nb_obs ?? 0
  }
  if (manquantes.length === 0 && feed.length > attenduVm.l) {
    indetermine('CACHE', `la route sert ${feed.length} lignes, la VM n’en a que ${attenduVm.l} à est_repr : cache d’avant la bascule (F6). Invalider (POST /api/admin/revalidate-catalogue, ou redémarrer le serveur de dev) puis rejouer.`)
  } else {
    // NR-1 : total servi = observations distinctes de la source dans le périmètre.
    const obsPerimetre = cdRefs.filter(dansPerimetre).reduce((a, cd) => a + (parCdRef.get(cd) ?? 0), 0)
    constat('NR-1', feedObs === obsPerimetre, `/especes sert ${feedObs} observations · source au périmètre = ${obsPerimetre}`)
    // D6 : l'écart avec /territoires est DÉRIVÉ (hors périmètre de règnes), jamais écrit.
    const glob = await get<{ totalObs: number }>('/api/data/global-stats/')
    const obsHors = cdRefs.filter((cd) => !dansPerimetre(cd)).reduce((a, cd) => a + (parCdRef.get(cd) ?? 0), 0)
    constat('D6', glob.totalObs - feedObs === obsHors,
      `/territoires ${glob.totalObs} − /especes ${feedObs} = ${glob.totalObs - feedObs} · hors périmètre de règnes (source) = ${obsHors}`)
    // NR-2 : les cards (lignes-espèces servies) = le compteur = les espèces de la source.
    // ⚠️ DEUX constats, parce qu'ils peuvent diverger pour deux raisons différentes, dont une
    // extérieure à ce lot. NR-2a est la promesse du lot (la liste dit ce que le compteur annonce).
    // NR-2b compare la FRONTIÈRE « espèce » servie à celle que TaxRef dicte (`ES` + `AGES`,
    // re-dérivée ici) : elle rougit si `taxref_species_map` a été construite sur une définition
    // périmée : mesuré sur une base régionale réelle, `ES` seul, 3 taxons `AGES` observés
    // comptés comme non-espèces (dette `D-SPECIES-MAP-AGES`).
    const especesSource = new Set(cdRefs.filter((cd) => dansPerimetre(cd) && repli.has(cd)).map((cd) => repli.get(cd)))
    constat('NR-2a', feedCards === feedCompteur.size, `cards ${feedCards} · compteur ${feedCompteur.size}`)
    const [defMap] = await q<{ v: string }>(`SELECT pg_get_viewdef(to_regclass($1)) AS v`, [vm('taxref_species_map')])
    const mapSansAges = defMap?.v ? !/AGES/.test(defMap.v) : false
    constat('NR-2b', feedCompteur.size === especesSource.size,
      `compteur ${feedCompteur.size} · espèces source (ES + AGES) ${especesSource.size}` +
        (mapSansAges ? ' · ⚠️ taxref_species_map STOCKÉE sans AGES : définition périmée (D-SPECIES-MAP-AGES)' : ''))
    // NR-4 : top 20 servi (ordre de la liste : nb_obs DESC, cd_ref) contre top 20 source.
    const topServi = feed
      .filter((e) => cleEspece(e.cd_ref, e.cd_ref_sp) !== null)
      .sort((a, b) => (b.nb_obs ?? 0) - (a.nb_obs ?? 0) || a.cd_ref - b.cd_ref)
      .slice(0, 20)
      .map((e) => `${e.cd_ref}:${e.nb_obs}`)
    const topSource = [...groupes.entries()]
      .filter(([g, m]) => g.startsWith('sp:') && m.some(dansPerimetre))
      .map(([g, m]) => {
        const sp = Number(g.slice(3))
        return { cd: reprDe(m, sp), n: m.reduce((a, cd) => a + (parCdRef.get(cd) ?? 0), 0) }
      })
      .sort((a, b) => b.n - a.n || a.cd - b.cd)
      .slice(0, 20)
      .map((x) => `${x.cd}:${x.n}`)
    const divergeA = topServi.findIndex((x, i) => x !== topSource[i])
    constat('NR-4', divergeA === -1,
      divergeA === -1 ? 'top 20 servi ≡ top 20 source, ordre et valeurs' : `premier écart au rang ${divergeA + 1} : servi ${topServi[divergeA]} · source ${topSource[divergeA]}`)
  }

  }

  // ── 4. taxon_rangs : les 4 orphelins (AC16) et un échantillon nommé ─────────
  console.log('\n── VM observatoire_taxon_rangs (AC16, D11)')
  if (!colsRangs.has('nb_obs_distinct')) indetermine('AC16', 'colonne nb_obs_distinct absente')
  else {
    const RANGS = ['phylum', 'classe', 'ordre', 'famille'] as const
    const cibles: { rang: (typeof RANGS)[number]; nom: string }[] = [
      ...RANGS.map((rang) => ({ rang, nom: '' })),
      { rang: 'classe', nom: 'Aves' }, { rang: 'classe', nom: 'Insecta' }, { rang: 'famille', nom: 'Acrididae' },
    ]
    for (const { rang, nom } of cibles) {
      const [v] = await q<{ d: string | null }>(`SELECT nb_obs_distinct AS d FROM ${vm('observatoire_taxon_rangs')} WHERE rang = $1 AND nom_taxon = $2`, [rang, nom])
      const src = cdRefs.filter((cd) => (taxo.get(cd)?.[rang] ?? '') === nom).reduce((a, cd) => a + (parCdRef.get(cd) ?? 0), 0)
      if (!v) { constat(`AC16 ${rang}='${nom}'`, src === 0, `aucune ligne en VM · source = ${src}`); continue }
      constat(`AC16 ${rang}='${nom}'`, v.d !== null && Number(v.d) === src, `nb_obs_distinct = ${v.d ?? 'NULL'} · source = ${src}`)
    }
  }

  // ── 5. taxon_especes et la liste de la fiche Aves (D8, NR-5) ───────────────
  console.log('\n── VM observatoire_taxon_especes et liste de la fiche Aves (D8, NR-5)')
  if (!colsEsp.has('nb_obs_distinct')) indetermine('D8', 'colonne nb_obs_distinct absente de observatoire_taxon_especes')
  else {
    const lignes = await q<{ cd_ref: number; an_obs: number; d: string | null }>(
      `SELECT cd_ref, an_obs, nb_obs_distinct AS d FROM ${vm('observatoire_taxon_especes')} WHERE rang = 'classe' AND nom_taxon = 'Aves'`
    )
    let ecarts = 0
    for (const l of lignes) if (l.d === null || Number(l.d) !== (parCdRefAn.get(`${l.cd_ref}|${l.an_obs}`) ?? 0)) ecarts++
    constat('D8 grain', ecarts === 0, `Aves : ${lignes.length} lignes (cd_ref × année) comparées à la source, ${ecarts} écart(s)`)
  }
  const [aves] = await q<{ cd_ref: number }>(`SELECT MIN(cd_ref) AS cd_ref FROM taxonomie.taxref WHERE lb_nom = 'Aves' AND cd_nom = cd_ref AND id_rang = 'CL'`)
  if (SANS_ROUTES) {
    // déjà signalé par le constat ROUTES
  } else if (aves?.cd_ref) {
    const liste = await get<{ especes: { cd_ref: string; nb_obs: number }[] }>(`/api/taxons/classe/${aves.cd_ref}/especes/`)
    const somme = liste.especes.reduce((a, e) => a + Number(e.nb_obs), 0)
    const srcEspeces = cdRefs.filter((cd) => taxo.get(cd)?.classe === 'Aves' && repli.has(cd)).reduce((a, cd) => a + (parCdRef.get(cd) ?? 0), 0)
    constat('NR-5 volume', somme === srcEspeces, `liste Aves : ${liste.especes.length} espèces, somme servie ${somme} · source (taxons-espèces d’Aves) ${srcEspeces}`)
    const baselinePath = LIGNE_DE_BASE
    const [{ base }] = await q<{ base: string }>('SELECT current_database() AS base')
    const b = baselinePath && fs.existsSync(baselinePath) ? JSON.parse(fs.readFileSync(baselinePath, 'utf8')) : null
    if (b && !String(b.instance ?? '').includes(base)) {
      // La ligne de base est celle d'UNE base. Comparée à une autre, elle rougit sur la seule
      // différence de faune entre deux territoires : 504 oiseaux sur l'une, 301 sur l'autre,
      // « 203 sortis ».
      indetermine('NR-5 composition', `ligne de base capturée sur une autre base (${b.instance}) ; base courante : ${base}`)
    } else if (b) {
      const avant: number[] = b.P3.echantillon.find((x: { nom: string }) => x.nom === 'Aves')?.B_liste_fiche_route_cd_refs ?? []
      const apres = liste.especes.map((e) => Number(e.cd_ref))
      const a = new Set(avant), p = new Set(apres)
      const sortis = avant.filter((x) => !p.has(x)), entres = apres.filter((x) => !a.has(x))
      constat('NR-5 composition', sortis.length === 0 && entres.length === 0,
        `mêmes membres qu’à la ligne de base (${avant.length}) : ${sortis.length} sorti(s), ${entres.length} entré(s). ⚠️ L’ORDRE change, par construction : la liste est triée sur la mesure servie.`)
    } else indetermine('NR-5 composition', baselinePath
      ? `ligne de base introuvable : ${baselinePath}`
      : 'aucune ligne de base fournie (--ligne-de-base <fichier.json>) : composition non comparée')
  } else indetermine('NR-5', 'Aves absent de TaxRef sur cette instance')

  // ── Verdict ────────────────────────────────────────────────────────────────
  const rouges = resultats.filter((r) => r.verdict === 'ROUGE').length
  const indet = resultats.filter((r) => r.verdict === 'INDETERMINE').length
  console.log('\n' + '='.repeat(76))
  console.log(`VERDICT : ${rouges === 0 && indet === 0 ? '✅ VERT' : rouges ? `❌ ${rouges} ROUGE(S)` : `❔ ${indet} INDÉTERMINÉ(S)`} — ${resultats.length} constats, ${Math.round((Date.now() - t0) / 1000)} s`)
  console.log('='.repeat(76))
  if (EN_JSON) {
    const dir = path.join(__dirname, '..', 'sorties', 'goldens', 'lot-comptage')
    fs.mkdirSync(dir, { recursive: true })
    const f = path.join(dir, `golden-${process.env.DB_NAME}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`)
    fs.writeFileSync(f, JSON.stringify({ base: process.env.DB_NAME, schema: S, base_url: BASE_URL, horodatage: new Date().toISOString(), resultats }, null, 2) + '\n')
    console.log(`→ ${f}`)
  }
  await c.end()
  process.exit(rouges ? 1 : indet ? 2 : 0)
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
