// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Harnais des routes de lecture fine sur la fixture F-diff (story `backlog-sensibilite-5a`, AC0,
 * AC3, AC4, AC8), puis des lecteurs agrégés (story `backlog-sensibilite-5b`, AC0 à AC4, C4 :
 * calendrier, mailles par grille, totaux multi-zones, journalier de repli ; `story5b()` plus bas).
 *
 *   npx tsx scripts/sensibilite/harnais_routes.ts
 *
 * Mêmes options, même base, même verrou et même garde-fou que `harnais_fixture.ts` (`--connexion`,
 * `--base`, `--env`). Il joue la fixture et la couche, puis appelle les VRAIS handlers des routes
 * (`GET(new Request(url), { params })`) sur `sensi_fixture`, à travers `src/lib/db.ts` :
 *   1. AC0, rouge d'abord : les routes d'avant la story (fichiers du commit `COMMIT_ROUTES_SOURCE`,
 *      lus par `git show`) contre les attendus écrits à la main (`fixture/attendus-routes.json`).
 *      Elles lisent la source de la fixture et DOIVENT différer : vert voudrait dire que le harnais
 *      ne voit pas la source, et rien de ce qui suit ne prouverait quoi que ce soit.
 *   2. AC3 : les routes livrées contre les mêmes attendus, zéro écart.
 *   3. AC4 : une espèce (un taxon supra) sans observation diffusée rend, surface par surface,
 *      exactement la réponse d'un inconnu (statut, en-têtes hors `Date`, corps).
 *   4. AC8 : `EXPLAIN` de chaque requête de l'accesseur sous `enable_seqscan = off`.
 *
 * ⚠️ Deux doublures, et seulement deux, posées AVANT tout import de `src/` : `next/headers`
 * (`headers()` lève hors d'une requête Next ; la doublure rend des en-têtes vides, donc aucun
 * aperçu) et `next/cache` (`unstable_cache` lève sans cache incrémental ; la doublure appelle la
 * fonction). Tout le reste est le code livré : barrière (table `web.admin_config` vide, donc
 * désactivée), périmètre de règnes (libre), SQL, pool.
 *
 * Le harnais ajoute à la fixture, dans sa seule session, quatre taxons supra et la famille de
 * 9000004 (`taxons_du_harnais` des attendus), la colonne `lb_auteur` de TaxRef et une
 * `taxonomie.v_bdc_status` vide à toutes ses colonnes (la route `identite` les lit ; la vue de
 * `schema_min.sql` n'en porte qu'une partie) et, pour l'étape 1 seulement, une `web.observatoire_commune` réduite aux
 * colonnes que lisait la garde « données limitées » d'avant, construite depuis la source comme
 * l'était la VM d'avant la story 4. Aucune observation n'est ajoutée.
 */
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import type { Client } from 'pg'
import {
  connecterHarnais,
  construireCouche,
  jouerCouche,
  jouerFichier,
  nettoyer,
  parametresHarnais,
  verifierTerrainVierge,
} from './harnais_fixture'

const RACINE = path.resolve(__dirname, '..', '..')

/** Commit des routes qui lisaient la source, juste avant la story (`baseline_commit`). */
export const COMMIT_ROUTES_SOURCE = '30fbb217'

/** Les quatre routes migrées, par clé de la table des attendus. */
const ROUTES = {
  especesPoints: 'src/app/api/especes/[cd_ref]/points/route.ts',
  especesObservations: 'src/app/api/especes/[cd_ref]/observations/route.ts',
  taxonsPoints: 'src/app/api/taxons/[rang]/[cd_ref]/points/route.ts',
  territoiresPoints: 'src/app/api/territoires/points/route.ts',
} as const

type CleRoute = keyof typeof ROUTES
type Handler = (req: Request, ctx?: { params: Promise<Record<string, string>> }) => Promise<Response>
type Routes = Record<CleRoute, Handler>

interface CasPoints {
  cd_ref: number
  rang?: string
  requete: string
  points: number[]
  ordre?: number[]
  nb_non_ponctuelles: number
  absentes: number[]
}
interface CasObservations {
  cd_ref: number
  observations: number[]
  absentes: number[]
}
interface CasZone {
  type: string
  code: string
  points: number[]
  nb_non_ponctuelles: number
  non_ponctuelles: [number, number, string, number][]
}
interface AttendusRoutes {
  taxons_du_harnais: { cd_nom: number; id_rang: string; lb_nom: string }[]
  especes_points: CasPoints[]
  taxons_points: CasPoints[]
  especes_observations: CasObservations[]
  territoires_points: CasZone[]
  jamais_dans_un_territoire: number[]
  existence: {
    espece_non_diffusee: number
    espece_inconnue: number
    especes_diffusees: number[]
    supra_non_diffuses: { rang: string; cd_ref: number }[]
    supra_inconnu: { rang: string; cd_ref: number }
    supra_diffuse: { rang: string; cd_ref: number }
  }
}

export function lireAttendusRoutes(): AttendusRoutes {
  return JSON.parse(readFileSync(path.join(__dirname, 'fixture', 'attendus-routes.json'), 'utf8'))
}

// ── Doublures de Next, posées avant tout import de `src/` ──────────────────────────────────────

function doubler(module: string, exports: Record<string, unknown>): void {
  const chemin = require.resolve(module)
  require.cache[chemin] = { id: chemin, filename: chemin, loaded: true, exports } as unknown as NodeJS.Module
}

function doublerNext(): void {
  doubler('next/headers', {
    headers: async () => new Headers(),
    cookies: async () => ({ get: () => undefined, getAll: () => [], has: () => false }),
  })
  doubler('next/cache', {
    unstable_cache: (f: unknown) => f,
    revalidateTag: () => {},
    revalidatePath: () => {},
  })
}

// ── Préparation de la base ─────────────────────────────────────────────────────────────────────

async function preparer(client: Client, attendus: AttendusRoutes): Promise<void> {
  await verifierTerrainVierge(client)
  await jouerFichier(client, 'schema_min.sql')
  await jouerFichier(client, 'donnees.sql')
  await jouerCouche(client)
  const resume = await construireCouche(client, 'harnais-routes')
  console.log(`✓ couche construite (${JSON.stringify((resume as { par_grain?: unknown }).par_grain ?? resume)})`)
  await client.query(`CREATE SCHEMA IF NOT EXISTS web;
    CREATE TABLE IF NOT EXISTS web.admin_config (key text PRIMARY KEY, value jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now());
    ALTER TABLE taxonomie.taxref ADD COLUMN IF NOT EXISTS lb_auteur text;
    DROP VIEW IF EXISTS taxonomie.v_bdc_status;
    CREATE TABLE taxonomie.v_bdc_status (
      cd_ref integer, cd_type_statut text, code_statut text, label_statut text, cd_sig text, lb_type_statut text,
      regroupement_type text, rq_statut text, cd_doc integer, full_citation text, doc_url text, niveau_admin text,
      cd_iso3166_2 text)`)
  for (const t of attendus.taxons_du_harnais) {
    await client.query(
      `INSERT INTO taxonomie.taxref (cd_nom, id_rang, cd_ref, lb_nom, nom_valide, regne)
       VALUES ($1, $2, $1, $3, $3, $4)`,
      [t.cd_nom, t.id_rang, t.lb_nom, t.id_rang === 'KD' ? t.lb_nom : null],
    )
  }
  // La famille de 9000004 seule : un taxon supra dont toutes les observations sont non diffusées.
  await client.query(`UPDATE taxonomie.taxref SET famille = 'Quattuoridae' WHERE cd_nom = 9000004`)
  console.log('✓ taxons du harnais, admin_config vide, v_bdc_status vide')
}

/** La VM d'avant la story 4, réduite à ce que lisait la garde d'avant : construite depuis la source. */
async function poserVmCommuneDAvant(client: Client): Promise<void> {
  await client.query(`CREATE TABLE web.observatoire_commune AS
    SELECT a.area_code AS insee, tref.cd_nom AS cd_ref, count(*)::int AS nb_obs
      FROM gn_synthese.synthese s
      JOIN gn_synthese.cor_area_synthese c ON c.id_synthese = s.id_synthese
      JOIN ref_geo.l_areas a ON a.id_area = c.id_area
      JOIN ref_geo.bib_areas_types b ON b.id_type = a.id_type AND b.type_code = 'COM'
      JOIN taxonomie.taxref t ON t.cd_nom = s.cd_nom
      JOIN taxonomie.taxref tref ON tref.cd_nom = t.cd_ref
     GROUP BY 1, 2`)
}

// ── Appels ─────────────────────────────────────────────────────────────────────────────────────

interface Reponse {
  statut: number
  entetes: Record<string, string>
  texte: string
  corps: unknown
}

async function appeler(h: Handler, url: string, params?: Record<string, string>): Promise<Reponse> {
  const r = await h(new Request(`http://harnais${url}`), params ? { params: Promise.resolve(params) } : undefined)
  const texte = await r.text()
  const entetes = Object.fromEntries([...r.headers.entries()].filter(([k]) => k !== 'date'))
  let corps: unknown = null
  try {
    corps = JSON.parse(texte)
  } catch {
    corps = texte
  }
  return { statut: r.status, entetes, texte, corps }
}

interface FeatureCollection {
  features?: { properties: { id: number; a: number; m: number; r?: string } }[]
  meta?: { nb_non_ponctuelles?: unknown; non_ponctuelles?: unknown }
  observations?: { id: number }[]
  error?: string
}

const ensemble = (ids: number[]) => [...ids].sort((a, b) => a - b).join(',')

function ecartsPoints(nom: string, r: Reponse, cas: { points: number[]; nb_non_ponctuelles: number; absentes: number[]; ordre?: number[] }): string[] {
  const out: string[] = []
  const fc = r.corps as FeatureCollection
  if (r.statut !== 200 || !Array.isArray(fc?.features)) return [`${nom} : ${r.statut} ${r.texte.slice(0, 160)}`]
  const ids = fc.features.map((f) => f.properties.id)
  if (ensemble(ids) !== ensemble(cas.points)) out.push(`${nom} : points [${ensemble(ids)}], attendus [${ensemble(cas.points)}]`)
  if (cas.ordre && ids.join(',') !== cas.ordre.join(',')) out.push(`${nom} : ordre [${ids.join(',')}], attendu [${cas.ordre.join(',')}]`)
  const fuites = ids.filter((i) => cas.absentes.includes(i))
  if (fuites.length) out.push(`${nom} : observation(s) non diffusée(s) dessinée(s) [${fuites.join(',')}]`)
  const nb = fc.meta?.nb_non_ponctuelles
  if (nb !== cas.nb_non_ponctuelles) out.push(`${nom} : meta.nb_non_ponctuelles = ${JSON.stringify(nb)}, attendu ${cas.nb_non_ponctuelles}`)
  return out
}

async function jouerTable(routes: Routes, attendus: AttendusRoutes): Promise<string[]> {
  const ecarts: string[] = []
  for (const c of attendus.especes_points) {
    const r = await appeler(routes.especesPoints, `/api/especes/${c.cd_ref}/points/${c.requete}`, { cd_ref: String(c.cd_ref) })
    ecarts.push(...ecartsPoints(`especes/${c.cd_ref}/points${c.requete}`, r, c))
  }
  for (const c of attendus.taxons_points) {
    const r = await appeler(routes.taxonsPoints, `/api/taxons/${c.rang}/${c.cd_ref}/points/${c.requete}`, {
      rang: String(c.rang),
      cd_ref: String(c.cd_ref),
    })
    ecarts.push(...ecartsPoints(`taxons/${c.rang}/${c.cd_ref}/points${c.requete}`, r, c))
  }
  for (const c of attendus.especes_observations) {
    const nom = `especes/${c.cd_ref}/observations`
    const r = await appeler(routes.especesObservations, `/api/especes/${c.cd_ref}/observations/`, { cd_ref: String(c.cd_ref) })
    const corps = r.corps as FeatureCollection
    if (r.statut !== 200 || !Array.isArray(corps?.observations)) {
      ecarts.push(`${nom} : ${r.statut} ${r.texte.slice(0, 160)}`)
      continue
    }
    const ids = corps.observations.map((o) => o.id)
    if (ids.join(',') !== c.observations.join(',')) ecarts.push(`${nom} : [${ids.join(',')}], attendu [${c.observations.join(',')}]`)
    const fuites = ids.filter((i) => c.absentes.includes(i))
    if (fuites.length) ecarts.push(`${nom} : observation(s) non diffusée(s) listée(s) [${fuites.join(',')}]`)
  }
  for (const c of attendus.territoires_points) {
    const nom = `territoires/points ${c.type} ${c.code}`
    const r = await appeler(routes.territoiresPoints, `/api/territoires/points?type=${c.type}&code=${encodeURIComponent(c.code)}`)
    const avant = ecarts.length
    ecarts.push(...ecartsPoints(nom, r, { ...c, absentes: attendus.jamais_dans_un_territoire }))
    if (ecarts.length > avant && r.statut !== 200) continue
    const v = (r.corps as FeatureCollection).meta?.non_ponctuelles
    if (JSON.stringify(v) !== JSON.stringify(c.non_ponctuelles)) {
      ecarts.push(`${nom} : meta.non_ponctuelles = ${JSON.stringify(v)}, attendu ${JSON.stringify(c.non_ponctuelles)}`)
    }
  }
  return ecarts
}

// ── Chargement des routes ──────────────────────────────────────────────────────────────────────

async function routesLivrees(): Promise<Routes> {
  const out = {} as Routes
  for (const [cle, fichier] of Object.entries(ROUTES) as [CleRoute, string][]) {
    out[cle] = (await import(path.join(RACINE, fichier))).GET
  }
  return out
}

/** Les routes d'avant, écrites dans un dossier temporaire : leurs imports `@/` visent le code livré. */
async function routesDAvant(dossier: string): Promise<Routes> {
  const out = {} as Routes
  for (const [cle, fichier] of Object.entries(ROUTES) as [CleRoute, string][]) {
    const r = spawnSync('git', ['show', `${COMMIT_ROUTES_SOURCE}:${fichier}`], { cwd: RACINE, encoding: 'utf8' })
    if (r.status !== 0) throw new Error(`git show ${COMMIT_ROUTES_SOURCE}:${fichier} : ${r.stderr}`)
    const cible = path.join(dossier, cle, 'route.ts')
    mkdirSync(path.dirname(cible), { recursive: true })
    writeFileSync(cible, r.stdout)
    out[cle] = (await import(cible)).GET
  }
  return out
}

// ── AC4 : la réponse d'un inconnu ──────────────────────────────────────────────────────────────

function memeReponse(a: Reponse, b: Reponse): boolean {
  return a.statut === b.statut && JSON.stringify(a.entetes) === JSON.stringify(b.entetes) && a.texte === b.texte
}

async function existence(routes: Routes, attendus: AttendusRoutes, etape: (ok: boolean, t: string) => void): Promise<void> {
  const { getEspeceIdentite, getTaxonIdentite, getTaxonLbNom } = await import(path.join(RACINE, 'src/lib/especeServerData'))
  const identite: Handler = (await import(path.join(RACINE, 'src/app/api/especes/[cd_ref]/identite/route'))).GET
  const gpkg: Handler = (await import(path.join(RACINE, 'src/app/api/especes/[cd_ref]/gpkg/route'))).GET
  const e = attendus.existence
  const nd = String(e.espece_non_diffusee)
  const inc = String(e.espece_inconnue)

  etape(
    (await getEspeceIdentite(e.espece_non_diffusee)) === null && (await getEspeceIdentite(e.espece_inconnue)) === null,
    `getEspeceIdentite : null pour ${nd} (non diffusée) comme pour ${inc} (inconnue)`,
  )
  for (const cd of e.especes_diffusees) {
    etape((await getEspeceIdentite(cd)) !== null, `getEspeceIdentite : ${cd} (diffusée) a une fiche`)
  }
  const surfaces: [string, Handler, (cd: string) => string][] = [
    ['identite', identite, (cd) => `/api/especes/${cd}/identite/`],
    ['gpkg', gpkg, (cd) => `/api/especes/${cd}/gpkg/`],
    ['points', routes.especesPoints, (cd) => `/api/especes/${cd}/points/`],
    ['observations', routes.especesObservations, (cd) => `/api/especes/${cd}/observations/`],
  ]
  for (const [nom, h, url] of surfaces) {
    const a = await appeler(h, url(nd), { cd_ref: nd })
    const b = await appeler(h, url(inc), { cd_ref: inc })
    etape(memeReponse(a, b), `/${nom} : ${nd} rend exactement la réponse de ${inc} (${a.statut}, ${a.texte.slice(0, 70)})`)
  }
  const id = await appeler(identite, `/api/especes/${e.especes_diffusees[0]}/identite/`, { cd_ref: String(e.especes_diffusees[0]) })
  etape(id.statut === 200, `/identite : ${e.especes_diffusees[0]} (diffusée) rend ${id.statut}`)

  const i = e.supra_inconnu
  const refInconnu = await appeler(routes.taxonsPoints, `/api/taxons/${i.rang}/${i.cd_ref}/points/`, { rang: i.rang, cd_ref: String(i.cd_ref) })
  for (const s of e.supra_non_diffuses) {
    etape(
      (await getTaxonIdentite(s.rang, s.cd_ref)) === null && (await getTaxonLbNom(s.rang, s.cd_ref)) === null,
      `getTaxonIdentite et getTaxonLbNom : null pour ${s.rang} ${s.cd_ref}`,
    )
    const r = await appeler(routes.taxonsPoints, `/api/taxons/${s.rang}/${s.cd_ref}/points/`, { rang: s.rang, cd_ref: String(s.cd_ref) })
    etape(memeReponse(r, refInconnu), `taxons/${s.rang}/${s.cd_ref}/points rend exactement la réponse de ${i.cd_ref} (inconnu)`)
  }
  etape((await getTaxonIdentite(i.rang, i.cd_ref)) === null, `getTaxonIdentite : null pour ${i.rang} ${i.cd_ref} (inconnu)`)
  const d = e.supra_diffuse
  etape((await getTaxonIdentite(d.rang, d.cd_ref)) !== null, `getTaxonIdentite : ${d.rang} ${d.cd_ref} (diffusé) a une fiche`)
}

// ── AC8 : plans de l'accesseur ─────────────────────────────────────────────────────────────────

/**
 * Volume synthétique de la vérification des plans, posé dans une transaction ANNULÉE : sur 35
 * observations, tout index se vaut et le planificateur en prend un au hasard (mesuré le
 * 2026-10-10 : le GiST de `geom_point` servait de filtre « non nul »). 200 000 observations
 * `precis` d'autres taxons (hors TaxRef, donc jamais jointes), rattachées à une autre zone, et les
 * deux index de TaxRef que porte une base GeoNature (relevés sur une base réelle le 2026-10-10) :
 * `i_taxref_cd_ref` et `i_taxref_hierarchy`.
 */
const VOLUME_SYNTHETIQUE = `
  CREATE INDEX i_taxref_cd_ref ON taxonomie.taxref USING btree (cd_ref);
  CREATE INDEX i_taxref_hierarchy ON taxonomie.taxref USING btree (regne, phylum, classe, ordre, famille);
  INSERT INTO sensi.obs_publique (id_synthese, id_source, cd_nom, cd_ref, date_min, date_max, sensi_grain,
                                  geom, geom_point, generation)
  SELECT 10000000 + g, 11, 9500000 + g % 5000, 9500000 + g % 5000,
         timestamp '2020-01-01' + g * interval '1 hour', timestamp '2020-01-01' + g * interval '1 hour',
         'precis', ST_SetSRID(ST_MakePoint(610000, 6910000), 2154), ST_SetSRID(ST_MakePoint(2.0, 49.0), 4326),
         'harnais-routes-volume'
    FROM generate_series(1, 200000) g;
  INSERT INTO sensi.obs_zone_exacte (id_synthese, zone_id_area, zone_type_code, zone_area_code)
  SELECT 10000000 + g, 999, 'COM', 'J9999' FROM generate_series(1, 200000) g;
  ANALYZE sensi.obs_publique;
  ANALYZE sensi.obs_zone_exacte;
  ANALYZE taxonomie.taxref;
  ANALYZE ref_geo.l_areas;
`

async function plans(client: Client, etape: (ok: boolean, t: string) => void): Promise<void> {
  const L = await import(path.join(RACINE, 'src/lib/sensibilite/lectureObservations'))
  const libre = { regnes: [] as string[] }
  const restreint = { regnes: ['Animalia'] }
  const sansFiltre = { mois: [], anneeMin: null, anneeMax: null, annees: [] }
  const espece = { kind: 'espece', groupe: [9000001] }
  const groupe = { kind: 'espece', groupe: [9000001, 9000002] }
  const supra = { kind: 'supra', colonne: 'famille', valeur: 'Jouetidae' }
  const zone = { typeCode: 'COM', areaCode: 'J0001' }
  const PAR_TAXON = [/obs_publique_cd_ref_idx/]
  const requetes: [string, { sql: string; params: unknown[] }, RegExp[]][] = [
    ['sqlPointsTaxon (espèce)', L.sqlPointsTaxon({ predicat: espece, filtresTemps: sansFiltre, perimetre: libre, limite: 25001 }), PAR_TAXON],
    ['sqlPointsTaxon (groupe, mois, règnes)', L.sqlPointsTaxon({ predicat: groupe, filtresTemps: { ...sansFiltre, mois: [3] }, perimetre: restreint, limite: 25001 }), PAR_TAXON],
    ['sqlPointsTaxon (supra)', L.sqlPointsTaxon({ predicat: supra, filtresTemps: sansFiltre, perimetre: libre, limite: 25001 }), PAR_TAXON],
    ['sqlNonPonctuellesTaxon', L.sqlNonPonctuellesTaxon({ predicat: espece, filtresTemps: sansFiltre, perimetre: libre }), PAR_TAXON],
    ['sqlObservationsTaxon', L.sqlObservationsTaxon({ predicat: espece, perimetre: libre, limite: 5 }), PAR_TAXON],
    ['sqlGardeDonneesLimitees', L.sqlGardeDonneesLimitees({ predicat: espece, perimetre: libre, seuil: 5 }), PAR_TAXON],
    ['sqlExisteDiffusee (espèce)', L.sqlExisteDiffusee(espece, libre), PAR_TAXON],
    ['sqlExisteDiffusee (supra)', L.sqlExisteDiffusee(supra, restreint), PAR_TAXON],
    ['sqlPointsZone', L.sqlPointsZone({ zone, perimetre: libre, limite: 25001 }), [/obs_zone_exacte_zone_idx/]],
    ['sqlNonPonctuellesZone', L.sqlNonPonctuellesZone({ zone, perimetre: restreint }), [/obs_zone_exacte_zone_idx/, /unite_zone_zone_idx/]],
  ]
  await client.query('BEGIN')
  try {
    await client.query(VOLUME_SYNTHETIQUE)
    await client.query('SET LOCAL enable_seqscan = off')
    for (const [nom, q, index] of requetes) {
      const plan = (await client.query(`EXPLAIN ${q.sql}`, q.params)).rows.map((r) => r['QUERY PLAN'] as string).join('\n')
      const manquants = index.filter((re) => !re.test(plan)).map((re) => re.source)
      const parcours = /Seq Scan on (obs_publique|obs_zone_exacte|unite_zone)\b/.test(plan)
      etape(
        manquants.length === 0 && !parcours,
        `AC8 ${nom} : ${manquants.length ? `index absent du plan (${manquants.join(', ')})` : `parcours d’index (${index.map((re) => re.source).join(', ')})`}` +
          (parcours ? ', parcours séquentiel de la couche' : ''),
      )
      if (manquants.length || parcours) console.log(plan)
    }
  } finally {
    await client.query('ROLLBACK')
  }
}

// ── Story 5b : lecteurs agrégés ────────────────────────────────────────────────────────────────

/** Commit d'avant la story 5b : calendrier, comptes de mailles et journalier lisaient la source. */
export const COMMIT_AVANT_5B = 'a577150e'

const ROUTES_5B = {
  calendrier: 'src/app/api/territoires/calendar/route.ts',
  mailles: 'src/app/api/territoires/mailles/route.ts',
  especesJournalier: 'src/app/api/especes/[cd_ref]/journalier/route.ts',
  taxonsJournalier: 'src/app/api/taxons/[rang]/[cd_ref]/journalier/route.ts',
} as const
type CleRoute5b = keyof typeof ROUTES_5B
type Routes5b = Record<CleRoute5b, Handler>

/**
 * Modules de `src/lib/` où vivait le SQL d'avant, pris au même commit que les routes d'avant
 * (`nomenclatureIds.ts` : supprimé par la story, le calendrier d'avant le lisait).
 */
const MODULES_AVANT_5B = [
  'src/lib/territoireMaillesQuery.ts',
  'src/lib/fiches/journalierService.ts',
  'src/lib/taxonStatsQueries.ts',
  'src/lib/nomenclatureIds.ts',
]

interface AttendusRoutes5b {
  calendrier: { type: string; code: string; jours: [string, number][] }[]
  mailles_route: { type: string; code: string; mailles: Record<string, number>; nb_non_representees: number }[]
  mailles_grilles: { type: string; code: string; grille: string; mailles: Record<string, number>; nb_non_representees: number }[]
  journalier: { route: 'especes' | 'taxons'; cd_ref: number; rang?: string; jours: [string, number][] }[]
  totaux: {
    global_stats: { type: string; totalObs: number; somme_des_zones: number }
    epci: { code: string; nb_obs: number; somme_des_zones: number }
    especes_stats: { cd_ref: number; requete: string; nb_obs: number; somme_des_zones: number }[]
    taxons_stats: { rang: string; cd_ref: number; requete: string; nb_obs: number; somme_des_zones: number | null }[]
    catalogue: { cd_ref: number; nb_obs: number }[]
    q3_lieux_multiples: { cd_ref: number; requete: string }
  }
}

/**
 * Réécrit les imports d'un fichier copié au commit d'avant : un module de `MODULES_AVANT_5B` vise
 * sa copie, un import relatif d'un module de `src/lib/` vise le code livré par son alias `@/`.
 */
function reecrireImports(source: string, origine: string, cible: string, dossier: string): string {
  return source.replace(/(from\s+['"])([^'"]+)(['"])/g, (tout, avant: string, spec: string, apres: string) => {
    let vise: string
    if (spec.startsWith('@/')) vise = `src/${spec.slice(2)}`
    else if (spec.startsWith('.')) vise = path.posix.normalize(path.posix.join(path.posix.dirname(origine), spec))
    else return tout
    if (MODULES_AVANT_5B.includes(`${vise}.ts`)) {
      let r = path.relative(path.dirname(cible), path.join(dossier, vise)).split(path.sep).join('/')
      if (!r.startsWith('.')) r = `./${r}`
      return `${avant}${r}${apres}`
    }
    return spec.startsWith('.') ? `${avant}@/${vise.slice(4)}${apres}` : tout
  })
}

async function routes5bDAvant(dossier: string): Promise<Routes5b> {
  for (const f of [...MODULES_AVANT_5B, ...Object.values(ROUTES_5B)]) {
    const r = spawnSync('git', ['show', `${COMMIT_AVANT_5B}:${f}`], { cwd: RACINE, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
    if (r.status !== 0) throw new Error(`git show ${COMMIT_AVANT_5B}:${f} : ${r.stderr}`)
    const cible = path.join(dossier, f)
    mkdirSync(path.dirname(cible), { recursive: true })
    writeFileSync(cible, reecrireImports(r.stdout, f, cible, dossier))
  }
  const out = {} as Routes5b
  for (const [cle, f] of Object.entries(ROUTES_5B) as [CleRoute5b, string][]) out[cle] = (await import(path.join(dossier, f))).GET
  return out
}

async function routes5bLivrees(): Promise<Routes5b> {
  const out = {} as Routes5b
  for (const [cle, f] of Object.entries(ROUTES_5B) as [CleRoute5b, string][]) out[cle] = (await import(path.join(RACINE, f))).GET
  return out
}

/** Les VMs de l'ensemble, construites par leurs scripts de création, comme au provisioning. */
async function construireVms(p: ReturnType<typeof parametresHarnais>): Promise<void> {
  const { jouerPsql } = await import('./harnais_vms')
  const { ENSEMBLE_BASCULE } = await import('../vms/bascule')
  for (const e of ENSEMBLE_BASCULE) {
    const r = jouerPsql(p, readFileSync(path.join(RACINE, 'scripts', e.script), 'utf8'))
    if (r.code !== 0) throw new Error(`scripts/${e.script} : ${r.sortie}`)
  }
}

const memesJours = (a: unknown, b: [string, number][]) =>
  JSON.stringify((a as { day?: string; date_iso?: string; value?: number; nb_obs?: number }[]).map((d) => [d.day ?? d.date_iso, Number(d.value ?? d.nb_obs)])) ===
  JSON.stringify(b)

async function jouerCalendrierEtMailles(routes: Routes5b, attendus: AttendusRoutes5b): Promise<string[]> {
  const ecarts: string[] = []
  for (const c of attendus.calendrier) {
    for (const metrique of ['obs', 'especes']) {
      const nom = `territoires/calendar ${c.type} ${c.code} ${metrique}`
      const r = await appeler(routes.calendrier, `/api/territoires/calendar?type=${c.type}&code=${encodeURIComponent(c.code)}&metric=${metrique}`)
      const days = (r.corps as { days?: unknown }).days
      if (r.statut !== 200 || !Array.isArray(days)) ecarts.push(`${nom} : ${r.statut} ${r.texte.slice(0, 160)}`)
      else if (!memesJours(days, c.jours)) ecarts.push(`${nom} : ${JSON.stringify(days)}, attendu ${JSON.stringify(c.jours)}`)
    }
  }
  for (const m of attendus.mailles_route) {
    const nom = `territoires/mailles ${m.type} ${m.code}`
    const r = await appeler(routes.mailles, `/api/territoires/mailles?type=${m.type}&code=${encodeURIComponent(m.code)}`)
    const fc = r.corps as { features?: { properties: { code: string; nb_obs: number } }[]; meta?: { nb_non_representees?: unknown } }
    if (r.statut !== 200 || !Array.isArray(fc.features)) {
      ecarts.push(`${nom} : ${r.statut} ${r.texte.slice(0, 160)}`)
      continue
    }
    const servies = Object.fromEntries(fc.features.map((f) => [f.properties.code, f.properties.nb_obs]).sort())
    const attendues = Object.fromEntries(Object.entries(m.mailles).sort())
    if (JSON.stringify(servies) !== JSON.stringify(attendues)) ecarts.push(`${nom} : ${JSON.stringify(servies)}, attendu ${JSON.stringify(attendues)}`)
    if (fc.meta?.nb_non_representees !== m.nb_non_representees) {
      ecarts.push(`${nom} : meta.nb_non_representees = ${JSON.stringify(fc.meta?.nb_non_representees)}, attendu ${m.nb_non_representees}`)
    }
  }
  return ecarts
}

/** AC3 : le constructeur des comptes, appelé pour chaque grille (C1), contre l'oracle. */
async function jouerGrilles(client: Client, attendus: AttendusRoutes5b): Promise<string[]> {
  const L = await import(path.join(RACINE, 'src/lib/sensibilite/lectureObservations'))
  const { getTerritoireConfig } = await import(path.join(RACINE, 'src/lib/territoireConfig'))
  const ecarts: string[] = []
  for (const g of attendus.mailles_grilles) {
    const opts = { zone: { typeCode: getTerritoireConfig(g.type).areaTypeCode, areaCode: g.code }, grille: g.grille, perimetre: { regnes: [] } }
    const c = L.sqlComptesMaillesZone(opts)
    const n = L.sqlNonRepresenteesMailles(opts)
    const comptes = Object.fromEntries(
      (await client.query<{ maille: string; nb_obs: string }>(c.sql, c.params)).rows.map((x) => [x.maille, Number(x.nb_obs)] as const).sort(),
    )
    const nr = (await client.query<{ n: number }>(n.sql, n.params)).rows[0].n
    const attendues = Object.fromEntries(Object.entries(g.mailles).sort())
    const nom = `constructeur ${g.grille} ${g.type} ${g.code}`
    if (JSON.stringify(comptes) !== JSON.stringify(attendues)) ecarts.push(`${nom} : ${JSON.stringify(comptes)}, attendu ${JSON.stringify(attendues)}`)
    if (nr !== g.nb_non_representees) ecarts.push(`${nom} : nb_non_representees = ${nr}, attendu ${g.nb_non_representees}`)
  }
  return ecarts
}

async function jouerJournalier(routes: Routes5b, attendus: AttendusRoutes5b): Promise<string[]> {
  const ecarts: string[] = []
  for (const j of attendus.journalier) {
    const nom = j.route === 'especes' ? `especes/${j.cd_ref}/journalier` : `taxons/${j.rang}/${j.cd_ref}/journalier`
    const r =
      j.route === 'especes'
        ? await appeler(routes.especesJournalier, `/api/especes/${j.cd_ref}/journalier/`, { cd_ref: String(j.cd_ref) })
        : await appeler(routes.taxonsJournalier, `/api/taxons/${j.rang}/${j.cd_ref}/journalier/`, { rang: String(j.rang), cd_ref: String(j.cd_ref) })
    const jours = (r.corps as { journalier?: unknown }).journalier
    if (r.statut !== 200 || !Array.isArray(jours)) ecarts.push(`${nom} : ${r.statut} ${r.texte.slice(0, 160)}`)
    else if (!memesJours(jours, j.jours)) ecarts.push(`${nom} : ${JSON.stringify(jours)}, attendu ${JSON.stringify(j.jours)}`)
  }
  return ecarts
}

/** AC1 : la somme du calendrier d'une zone (métrique obs) égale `SUM(nb_obs)` de sa VM zonale. */
async function reconciliationCalendrierVm(client: Client, routes: Routes5b, attendus: AttendusRoutes5b, etape: (ok: boolean, t: string) => void): Promise<void> {
  const { getTerritoireConfig } = await import(path.join(RACINE, 'src/lib/territoireConfig'))
  for (const c of attendus.calendrier) {
    const config = getTerritoireConfig(c.type)
    const r = await appeler(routes.calendrier, `/api/territoires/calendar?type=${c.type}&code=${encodeURIComponent(c.code)}&metric=obs`)
    const somme = ((r.corps as { days?: { value: number }[] }).days ?? []).reduce((t, d) => t + Number(d.value), 0)
    const filtre = config.typeCol && config.typeVal ? ` AND ${config.typeCol} = $2` : ''
    const vmSomme = Number(
      (await client.query(`SELECT COALESCE(SUM(nb_obs), 0) AS n FROM ${config.vm} WHERE ${config.codeCol} = $1${filtre}`, config.typeVal ? [c.code, config.typeVal] : [c.code])).rows[0].n,
    )
    etape(r.statut === 200 && somme === vmSomme && somme > 0, `AC1 calendrier ${c.type} ${c.code} : somme ${somme}, SUM(nb_obs) de ${config.vm} ${vmSomme}`)
  }
}

/** AC2 : une observation diluée dans plusieurs zones compte une fois dans chaque total servi. */
async function totauxMultiZones(client: Client, attendus: AttendusRoutes5b, etape: (ok: boolean, t: string) => void): Promise<void> {
  const h = async (f: string): Promise<Handler> => (await import(path.join(RACINE, f))).GET
  const t = attendus.totaux
  const sommeCommunes = async (cdRef: number, mois?: number) =>
    Number(
      (await client.query(`SELECT COALESCE(SUM(nb_obs), 0) AS n FROM web.observatoire_commune WHERE cd_ref = $1 AND ($2::int IS NULL OR mois_obs = $2)`, [cdRef, mois ?? null])).rows[0].n,
    )

  const gs = await appeler(await h('src/app/api/data/global-stats/route.ts'), `/api/data/global-stats?type=${t.global_stats.type}`)
  const rattachements = Number((await client.query(`SELECT total_obs FROM web.home_global_stats WHERE area_type = $1`, [t.global_stats.type])).rows[0].total_obs)
  etape(
    (gs.corps as { totalObs?: number }).totalObs === t.global_stats.totalObs && rattachements === t.global_stats.somme_des_zones,
    `AC2 accueil (global-stats ${t.global_stats.type}) : totalObs ${(gs.corps as { totalObs?: number }).totalObs}, attendu ${t.global_stats.totalObs} (somme des rattachements : ${rattachements})`,
  )

  const syn = await appeler(await h('src/app/api/territoires/synthese/route.ts'), `/api/territoires/synthese?type=epci&code=${t.epci.code}`)
  const sommeClient = ((syn.corps as { 'Nb Obs': number }[]) ?? []).reduce((s, r) => s + Number(r['Nb Obs']), 0)
  const st = await appeler(await h('src/app/api/territoires/stats/route.ts'), `/api/territoires/stats?type=epci`)
  const ligne = ((st.corps as { code: string; nb_obs: number }[]) ?? []).find((r) => r.code === t.epci.code)
  const ab = Number((await client.query(`SELECT SUM(nb_obs) AS n FROM web.observatoire_commune WHERE insee IN ('J0001', 'J0002')`)).rows[0].n)
  etape(
    sommeClient === t.epci.nb_obs && Number(ligne?.nb_obs) === t.epci.nb_obs && ab === t.epci.somme_des_zones,
    `AC2 page EPCI : lignes de synthese sommées ${sommeClient}, territoire_stats_summary ${ligne?.nb_obs}, attendu ${t.epci.nb_obs} (A + B : ${ab})`,
  )

  const especesStats = await h('src/app/api/especes/[cd_ref]/stats/route.ts')
  const kpiEspece = async (cdRef: number, requete: string) =>
    (await appeler(especesStats, `/api/especes/${cdRef}/stats/${requete}`, { cd_ref: String(cdRef) })).corps as { kpi?: { nb_obs?: number | string } }
  for (const e of t.especes_stats) {
    const servi = Number((await kpiEspece(e.cd_ref, e.requete)).kpi?.nb_obs)
    const mois = /mois=(\d+)/.exec(e.requete)
    const somme = await sommeCommunes(e.cd_ref, mois ? Number(mois[1]) : undefined)
    etape(servi === e.nb_obs && somme === e.somme_des_zones, `AC2 fiche espèce ${e.cd_ref}${e.requete} : nb_obs ${servi}, attendu ${e.nb_obs} (somme des communes : ${somme})`)
  }

  const taxonsStats = await h('src/app/api/taxons/[rang]/[cd_ref]/stats/route.ts')
  for (const e of t.taxons_stats) {
    const r = await appeler(taxonsStats, `/api/taxons/${e.rang}/${e.cd_ref}/stats/${e.requete}`, { rang: e.rang, cd_ref: String(e.cd_ref) })
    const servi = Number((r.corps as { kpi?: { nb_obs?: number | string } }).kpi?.nb_obs)
    etape(servi === e.nb_obs, `AC2 fiche taxon ${e.rang} ${e.cd_ref}${e.requete} : nb_obs ${servi}, attendu ${e.nb_obs}`)
  }

  const cat = await appeler(await h('src/app/api/especes/catalogue/route.ts'), '/api/especes/catalogue')
  const { decoderCatalogue } = await import(path.join(RACINE, 'src/lib/especes/catalogueCompact'))
  const especes = decoderCatalogue(cat.corps) as { cd_ref: number | string; nb_obs: number | string }[]
  for (const e of t.catalogue) {
    const servi = Number(especes.find((x) => Number(x.cd_ref) === e.cd_ref)?.nb_obs)
    etape(servi === e.nb_obs, `AC2 catalogue ${e.cd_ref} : nb_obs ${servi}, attendu ${e.nb_obs}`)
  }

  // Preuve de mutation : un KPI espèce qui somme observatoire_commune (le repli 42P01, retenu
  // tel quel par C7) rend la valeur gonflée, et la vérification ci-dessus la refuse. La VM
  // temporelle est renommée le temps de l'appel (des VMs en dépendent : pas de suppression).
  const cas = t.especes_stats[0]
  await client.query('ALTER MATERIALIZED VIEW web.observatoire_espece_temporel RENAME TO observatoire_espece_temporel_cachee')
  let mute: number
  try {
    mute = Number((await kpiEspece(cas.cd_ref, cas.requete)).kpi?.nb_obs)
  } finally {
    await client.query('ALTER MATERIALIZED VIEW web.observatoire_espece_temporel_cachee RENAME TO observatoire_espece_temporel')
  }
  etape(mute !== cas.nb_obs && mute === cas.somme_des_zones, `AC2 mutation (KPI espèce par somme des communes) : ${mute}, refusé (attendu ${cas.nb_obs}) ; famille C7 « repli 42P01 » : +${mute - cas.nb_obs}`)

  // C7, famille « plusieurs lieux » (décision Q3) : mesurée, non changée.
  const q3 = Number((await kpiEspece(t.q3_lieux_multiples.cd_ref, t.q3_lieux_multiples.requete)).kpi?.nb_obs)
  console.log(`  · C7 plusieurs lieux (Q3) : ${t.q3_lieux_multiples.cd_ref}${t.q3_lieux_multiples.requete} → ${q3} (observations distinctes de l'espèce : ${cas.nb_obs})`)
}

/** C4 : couche absente ⇒ 503 nommé ; `geom_simplified` absente ⇒ repli INV-005 inchangé. */
async function coucheAbsente(client: Client, routes: Routes5b, etape: (ok: boolean, t: string) => void): Promise<void> {
  const cal = () => appeler(routes.calendrier, '/api/territoires/calendar?type=com&code=J0001&metric=especes')
  const mai = () => appeler(routes.mailles, '/api/territoires/mailles?type=com&code=J0001')
  await client.query('ALTER VIEW diffusion.obs_zone_publique RENAME TO obs_zone_publique_cachee')
  try {
    for (const [nom, f] of [['calendrier', cal], ['mailles', mai]] as const) {
      const r = await f()
      etape(
        r.statut === 503 && (r.corps as { error?: string }).error === 'diffusion_indisponible' && r.entetes['cache-control'] === 'no-store',
        `C4 ${nom}, couche absente : ${r.statut} ${r.texte.slice(0, 60)}`,
      )
    }
  } finally {
    await client.query('ALTER VIEW diffusion.obs_zone_publique_cachee RENAME TO obs_zone_publique')
  }
  await client.query('ALTER MATERIALIZED VIEW web.geom_simplified RENAME TO geom_simplified_cachee')
  try {
    const r = await mai()
    etape(r.statut === 200 && JSON.stringify((r.corps as { features?: unknown[] }).features) === '[]', `C4 mailles, geom_simplified absente : ${r.statut}, FeatureCollection vide (INV-005)`)
  } finally {
    await client.query('ALTER MATERIALIZED VIEW web.geom_simplified_cachee RENAME TO geom_simplified')
  }
  await client.query('ALTER MATERIALIZED VIEW web.taxref_species_map RENAME TO taxref_species_map_cachee')
  try {
    const r = await cal()
    etape(r.statut === 500, `C4 calendrier especes, taxref_species_map absente : ${r.statut} (INV-005 : une relation hors couche reste un 500)`)
  } finally {
    await client.query('ALTER MATERIALIZED VIEW web.taxref_species_map_cachee RENAME TO taxref_species_map')
  }
}

/**
 * Volume synthétique des plans de la 5b. ⚠️ Celui de la 5a range ses 200 000 observations dans UNE
 * zone et n'en dilue aucune : la statistique de `zone_id_area` dit alors qu'une zone pèse un
 * vingtième de la table, et une requête qui filtre la zone par un paramètre inconnu au plan
 * (`ANY($1)`, zone résolue par `ref_geo`) parcourt toute la couche ; côté dilué, une poignée
 * d'unités rend gratuit un merge join qui lit `obs_publique` sans condition. Mesuré le 2026-10-10
 * sur le calendrier. Une base réelle compte ses zones par milliers et des millions d'observations
 * diluées : ici, 100 000 observations `precis` réparties sur 2 000 communes et 500 mailles 10 km
 * (une ligne exacte de chaque type, comme toute observation précise), et 100 000 observations
 * `maille10` réparties sur 2 000 unités, identifiants entrelacés avec les vraies (un merge join sur
 * `obs_publique_unite_idx` ne peut plus s'arrêter avant les lignes synthétiques). Seuls des
 * `EXPLAIN` sont joués, dans une transaction annulée : le volume change les statistiques, jamais
 * un résultat comparé aux attendus.
 */
const VOLUME_SYNTHETIQUE_ZONES = `
  CREATE INDEX i_taxref_cd_ref ON taxonomie.taxref USING btree (cd_ref);
  CREATE INDEX i_taxref_hierarchy ON taxonomie.taxref USING btree (regne, phylum, classe, ordre, famille);
  INSERT INTO sensi.obs_publique (id_synthese, id_source, cd_nom, cd_ref, date_min, date_max, sensi_grain,
                                  unite_id_area, unite_type_code, unite_area_code, geom, geom_point, generation)
  SELECT 10000000 + g, 11, 9500000 + g % 5000, 9500000 + g % 5000,
         timestamp '2020-01-01' + g * interval '1 hour', timestamp '2020-01-01' + g * interval '1 hour',
         CASE WHEN g % 2 = 0 THEN 'precis' ELSE 'maille10' END,
         CASE WHEN g % 2 = 0 THEN NULL ELSE g % 2000 END,
         CASE WHEN g % 2 = 0 THEN NULL ELSE 'M10' END,
         CASE WHEN g % 2 = 0 THEN NULL ELSE 'U' || (200000 + g % 2000) END,
         CASE WHEN g % 2 = 0 THEN ST_SetSRID(ST_MakePoint(610000, 6910000), 2154) END,
         CASE WHEN g % 2 = 0 THEN ST_SetSRID(ST_MakePoint(2.0, 49.0), 4326) END,
         'harnais-routes-volume'
    FROM generate_series(1, 200000) g;
  INSERT INTO sensi.obs_zone_exacte (id_synthese, zone_id_area, zone_type_code, zone_area_code)
  SELECT 10000000 + g, 100000 + g % 2000, 'COM', 'J' || (100000 + g % 2000)
    FROM generate_series(1, 200000) g WHERE g % 2 = 0
  UNION ALL
  SELECT 10000000 + g, 300000 + g % 500, 'M10', 'M' || (300000 + g % 500)
    FROM generate_series(1, 200000) g WHERE g % 2 = 0;
  ANALYZE sensi.obs_publique;
  ANALYZE sensi.obs_zone_exacte;
  ANALYZE taxonomie.taxref;
  ANALYZE ref_geo.l_areas;
`

/** AC4 : plans des requêtes migrées, sous le volume synthétique et `enable_seqscan = off`. */
async function plans5b(client: Client, etape: (ok: boolean, t: string) => void): Promise<void> {
  const L = await import(path.join(RACINE, 'src/lib/sensibilite/lectureObservations'))
  const libre = { regnes: [] as string[] }
  const restreint = { regnes: ['Animalia'] }
  const zone = { typeCode: 'COM', areaCode: 'J0001' }
  const filtres = { grille: 'M10', perimetre: restreint, filtres: { mois: [3], anneeMin: 2020, anneeMax: null, annees: [] }, cdRefs: [9000001, 9000002] }
  // La zone se lit par son index sur la branche exacte (la plus volumineuse), et `unite_zone` par
  // un de ses index sur la branche diluée.
  // ⚠️ Sur la branche diluée, lire `unite_zone` en entier puis la fusionner avec
  // `obs_publique_unite_idx` est un choix de COÛT : la vue ne compte que quelques centaines de
  // lignes sur la fixture, et une vue matérialisée ne se gonfle pas dans une transaction. Sur une
  // base réelle, la vue compte des centaines de milliers de lignes et le coût tranche ; la latence
  // de la démo est mesurée à la mise en base (T11, seuil de 1,5 fois l'actuelle).
  const PAR_ZONE = [/obs_zone_exacte_zone_idx/, /unite_zone_(?:zone_idx|pk)/]
  // Sous `enable_seqscan = off`, un parcours complet prend la forme d'un index lu SANS condition
  // d'index : interdit sur la table publiée et sur les liens exacts (`obs_publique_pk`,
  // `obs_zone_exacte_pk`), où il lirait toutes les observations de l'instance.
  const COUCHE_LUE_EN_ENTIER =
    /Seq Scan on (obs_publique|obs_zone_exacte|unite_zone)\b|Index (?:Only )?Scan using (?:obs_publique_pk|obs_zone_exacte_pk) on \w+ \w+\s+\(cost=[^)]*\)\n(?!\s+Index Cond)/
  const requetes: [string, { sql: string; params: unknown[] }, RegExp[], RegExp][] = [
    ['sqlCalendrierZone (obs)', L.sqlCalendrierZone({ zone, metrique: 'obs', perimetre: libre }), PAR_ZONE, COUCHE_LUE_EN_ENTIER],
    ['sqlCalendrierZone (especes, règnes)', L.sqlCalendrierZone({ zone, metrique: 'especes', perimetre: restreint }), PAR_ZONE, COUCHE_LUE_EN_ENTIER],
    ['sqlComptesMaillesZone (sans filtre)', L.sqlComptesMaillesZone({ zone, grille: 'M10', perimetre: libre }), PAR_ZONE, COUCHE_LUE_EN_ENTIER],
    ['sqlComptesMaillesZone (filtres, règnes)', L.sqlComptesMaillesZone({ zone, ...filtres }), PAR_ZONE, COUCHE_LUE_EN_ENTIER],
    ['sqlNonRepresenteesMailles', L.sqlNonRepresenteesMailles({ zone, ...filtres }), PAR_ZONE, COUCHE_LUE_EN_ENTIER],
    ['sqlJournalierCouche (espèce)', L.sqlJournalierCouche({ predicat: { kind: 'espece', groupe: [9000001] }, perimetre: libre }), [/obs_publique_cd_ref_idx/], /Seq Scan on obs_publique\b/],
    ['sqlJournalierCouche (supra, règnes)', L.sqlJournalierCouche({ predicat: { kind: 'supra', colonne: 'famille', valeur: 'Jouetidae' }, perimetre: restreint }), [/obs_publique_cd_ref_idx/], /Seq Scan on obs_publique\b/],
  ]
  await client.query('BEGIN')
  try {
    await client.query(VOLUME_SYNTHETIQUE_ZONES)
    await client.query('SET LOCAL enable_seqscan = off')
    for (const [nom, q, index, interdit] of requetes) {
      const plan = (await client.query(`EXPLAIN ${q.sql}`, q.params)).rows.map((r) => r['QUERY PLAN'] as string).join('\n')
      const manquants = index.filter((re) => !re.test(plan)).map((re) => re.source)
      const parcours = interdit.test(plan)
      etape(
        manquants.length === 0 && !parcours,
        `AC4 ${nom} : ${manquants.length ? `index absent du plan (${manquants.join(', ')})` : `parcours d’index (${index.map((re) => re.source).join(', ')})`}` +
          (parcours ? ', parcours séquentiel' : ''),
      )
      if (manquants.length || parcours) console.log(plan)
    }
  } finally {
    await client.query('ROLLBACK')
  }
}

async function story5b(client: Client, p: ReturnType<typeof parametresHarnais>, dossier: string, etape: (ok: boolean, t: string) => void): Promise<void> {
  const attendus = lireAttendusRoutes() as unknown as AttendusRoutes5b
  console.log('\n5. Story 5b : VMs de l’ensemble, construites par leurs scripts.')
  await construireVms(p)
  console.log('✓ VMs construites')

  console.log(`\n6. AC0 (5b), rouge d'abord : calendrier et mailles du commit ${COMMIT_AVANT_5B}, qui lisent la source.`)
  const avant = await routes5bDAvant(path.join(dossier, '5b'))
  const ecartsAvant = await jouerCalendrierEtMailles(avant, attendus)
  for (const e of ecartsAvant) console.log(`  · ${e}`)
  etape(ecartsAvant.length > 0, `calendrier et mailles d'avant : ${ecartsAvant.length} écart(s) aux attendus (attendu : au moins un)`)

  console.log('\n7. AC3 (5b) : calendrier et mailles livrés, constructeur des comptes pour chaque grille.')
  const livrees = await routes5bLivrees()
  const ecarts = [...(await jouerCalendrierEtMailles(livrees, attendus)), ...(await jouerGrilles(client, attendus))]
  for (const e of ecarts) console.log(`  · ${e}`)
  etape(ecarts.length === 0, `calendrier, mailles et grilles livrés : ${ecarts.length} écart(s) aux attendus`)

  console.log('\n8. AC1 : calendrier de chaque zone contre sa VM zonale.')
  await reconciliationCalendrierVm(client, livrees, attendus, etape)

  console.log('\n9. AC2 : totaux multi-zones (INV-013).')
  await totauxMultiZones(client, attendus, etape)

  console.log('\n10. C4 : couche absente et relations hors couche.')
  await coucheAbsente(client, livrees, etape)

  console.log('\n11. Journalier de repli (VM calendrier_densite retirée) : avant, puis livré.')
  await client.query('DROP MATERIALIZED VIEW web.observatoire_calendrier_densite')
  const jAvant = await jouerJournalier(avant, attendus)
  for (const e of jAvant) console.log(`  · ${e}`)
  etape(jAvant.length > 0, `journalier de repli d'avant : ${jAvant.length} écart(s) aux attendus (attendu : au moins un)`)
  const jLivre = await jouerJournalier(livrees, attendus)
  for (const e of jLivre) console.log(`  · ${e}`)
  etape(jLivre.length === 0, `journalier de repli livré : ${jLivre.length} écart(s) aux attendus`)

  console.log('\n12. AC4 : plans des requêtes migrées (enable_seqscan = off).')
  await plans5b(client, etape)
}

// ── Principal ──────────────────────────────────────────────────────────────────────────────────

async function principal(): Promise<number> {
  doublerNext()
  const attendus = lireAttendusRoutes()
  const p = parametresHarnais()
  Object.assign(process.env, {
    DB_HOST: p.host,
    DB_PORT: String(p.port),
    DB_NAME: p.database,
    DB_USER: p.user,
    DB_PASSWORD: p.password,
    DB_SCHEMA: 'web',
  })
  const { client, base } = await connecterHarnais()
  console.log(`Harnais des routes sur ${base}.\n`)
  let echecs = 0
  const etape = (ok: boolean, texte: string) => {
    if (!ok) echecs++
    console.log(`${ok ? '✓' : '✗'} ${texte}`)
  }
  // Dans le dépôt, pas dans le dossier temporaire du système : les imports de modules (`next/server`)
  // se résolvent depuis le fichier importé. Ignoré par git, supprimé dans `finally`.
  const dossier = mkdtempSync(path.join(__dirname, '.routes-avant-'))
  let pool: { end(): Promise<void> } | null = null
  try {
    await client.query('SET jit = off')
    await preparer(client, attendus)
    pool = (await import(path.join(RACINE, 'src/lib/db'))).default

    console.log(`\n1. AC0, rouge d'abord : routes du commit ${COMMIT_ROUTES_SOURCE}, qui lisent la source.`)
    await poserVmCommuneDAvant(client)
    const avant = await jouerTable(await routesDAvant(dossier), attendus)
    await client.query('DROP TABLE web.observatoire_commune')
    for (const e of avant) console.log(`  · ${e}`)
    etape(avant.length > 0, `routes d'avant : ${avant.length} écart(s) aux attendus (attendu : au moins un)`)

    console.log('\n2. AC3 : routes livrées.')
    const apres = await jouerTable(await routesLivrees(), attendus)
    for (const e of apres) console.log(`  · ${e}`)
    etape(apres.length === 0, `routes livrées : ${apres.length} écart(s) aux attendus`)

    console.log("\n3. AC4 : la réponse d'un inconnu.")
    await existence(await routesLivrees(), attendus, etape)

    console.log('\n4. AC8 : plans des requêtes de l’accesseur (enable_seqscan = off).')
    await plans(client, etape)

    await story5b(client, p, dossier, etape)
  } catch (err) {
    echecs++
    console.error('✗ arrêt du harnais :', err)
  } finally {
    rmSync(dossier, { recursive: true, force: true })
    if (pool) await pool.end()
    await nettoyer(client)
    await client.end()
    console.log('\nSchémas de la fixture supprimés.')
  }
  console.log(echecs === 0 ? '\nVERT : 0 échec(s).' : `\nROUGE : ${echecs} échec(s).`)
  return echecs === 0 ? 0 : 1
}

if (require.main === module) {
  principal().then(
    (code) => process.exit(code),
    (err) => {
      console.error(err)
      process.exit(1)
    },
  )
}
