// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Fixtures partagées + helpers de mock pour les tests E2E fiche espèce.
 * Story 8-9 (AC1).
 *
 * ── Pourquoi des mocks `page.route()` ? ──────────────────────────────────────
 * Le harnais E2E du repo (cf. e2e/helpers/mock-api.ts) ne dépend PAS d'un accès
 * DB GeoNature : chaque endpoint `/api/*` est intercepté côté navigateur et
 * rempli avec une réponse stable. On reprend cette convention ici.
 *
 * ── Limite structurelle des fiches espèce (LEVÉE en Story 9-2) ───────────────
 * La page `/espece/[cd_ref]/page.tsx` est un **Server Component** qui appelle
 * `getEspeceIdentite(cdRef)` AVANT le rendu et renvoie `notFound()` si le taxon
 * est absent (garde route serveur, Story 8-1 AC6/AC7). Cette requête s'exécute
 * DANS le serveur Next — `page.route()` (qui n'intercepte que le trafic
 * navigateur) ne peut PAS la mocker.
 *
 * Story 9-2 lève cette limite avec un **bypass serveur signé** :
 *   - Appeler `withFicheBypass(page)` AVANT `page.goto('/espece/...')`.
 *   - Un cookie `obs_e2e_bypass` signé HMAC est posé sur la page.
 *   - Le serveur Next consulte `resolveFicheBypass` en tête de
 *     `getEspeceIdentite` et retourne une identité fixture sans DB.
 *   - La fiche se rend normalement en CI sans connexion à une base.
 *   - Inerte si `OBS_E2E_BYPASS_SECRET` est absent (prod/dev normal).
 *
 * ── Migration des specs Epic 8 ───────────────────────────────────────────────
 *   Avant (Epic 8) : `skipIfFicheUnavailable()` → skip si DB absente.
 *   Après (Story 9-2+) : `withFicheBypass(page)` → fiche rendue sans DB.
 *   La spec `fiche-donnees-limitees.spec.ts` a été migrée comme preuve (AC6).
 *
 * Les `cd_ref` ci-dessous ont été validés stables sur une base réelle
 * (cf. story 8-9).
 */
import crypto from 'crypto'
import type { Locator, Page, Response } from '@playwright/test'
import { E2E_BASE_URL } from '../../playwright.config'
import { cheminNormalise, memeChemin } from '../helpers/memeChemin'

// ─── Fixtures espèces ────────────────────────────────────────────────────────

export interface CdRefAncetresFixture {
  regne: number
  phylum: number
  classe: number
  ordre: number
  famille: number
}

export interface EspeceFixture {
  cdRef: number
  nomVern: string
  nomScientifique: string
  /** Métadonnées taxonomiques utilisées pour construire les mocks territoire + asserter le fil d'Ariane. */
  taxo: {
    regne: string
    phylum: string
    classe: string
    ordre: string
    famille: string
    group1: string
    group2: string
  }
  /**
   * cd_ref des rangs ancêtres (validés sur une base réelle le 2026-06-03, Story 9-9 AC11) —
   * alimente le mock `/api/especes/{cd}/identite` pour rendre le fil d'Ariane
   * cliquable et permettre le drill-down espèce → famille (AC4 bidirectionnel).
   */
  cdRefAncetres: CdRefAncetresFixture
}

export const FIXTURES_ESPECES = {
  /** Renard roux — mammifère commun, présent sur la plupart des communes (> 1k obs sur une base réelle). */
  vulpesVulpes: {
    cdRef: 60585,
    nomVern: 'Renard roux',
    nomScientifique: 'Vulpes vulpes',
    taxo: { regne: 'Animalia', phylum: 'Chordata', classe: 'Mammalia', ordre: 'Carnivora', famille: 'Canidae', group1: 'Mammifères', group2: 'Mammifères' },
    cdRefAncetres: { regne: 183716, phylum: 185694, classe: 186206, ordre: 186212, famille: 186214 },
  },
  /** Loutre d'Europe — espèce patrimoniale (protégée + LR), ~1.5k obs. */
  lutraLutra: {
    cdRef: 60630,
    nomVern: "Loutre d'Europe",
    nomScientifique: 'Lutra lutra',
    taxo: { regne: 'Animalia', phylum: 'Chordata', classe: 'Mammalia', ordre: 'Carnivora', famille: 'Mustelidae', group1: 'Mammifères', group2: 'Mammifères' },
    cdRefAncetres: { regne: 183716, phylum: 185694, classe: 186206, ordre: 186212, famille: 186215 },
  },
  /** Pigeon ramier — ubiquiste (> 50k obs) → exerce l'auto-fallback mailles côté carte. */
  pigeonRamier: {
    cdRef: 3424,
    nomVern: 'Pigeon ramier',
    nomScientifique: 'Columba palumbus',
    taxo: { regne: 'Animalia', phylum: 'Chordata', classe: 'Aves', ordre: 'Columbiformes', famille: 'Columbidae', group1: 'Oiseaux', group2: 'Oiseaux' },
    cdRefAncetres: { regne: 183716, phylum: 185694, classe: 185961, ordre: 186073, famille: 186076 },
  },
} as const satisfies Record<string, EspeceFixture>

// ─── Fixtures taxons supra (Story 9-9, AC11) ─────────────────────────────────
//
// cd_ref VALIDÉS sur une base réelle le 2026-06-03 (SELECT … FROM taxonomie.taxref
// WHERE cd_nom = cd_ref AND lb_nom IN (…)). Servis SANS DB par le bypass serveur
// (resolveFicheBypass, e2eBypass.ts) qui porte aussi la lignée ancêtre → fil
// d'Ariane cliquable en E2E. Les routes de données `/api/taxons/*` sont, elles,
// mockées via `mockTaxonClientAPIs` (page.route).

export interface TaxonSupraFixture {
  rang: 'regne' | 'phylum' | 'classe' | 'ordre' | 'famille'
  cdRef: number
  lbNom: string
  /**
   * Nom français de l'arbre du vivant (TAXON_LABELS_FR, story 18-43). Le `<h1>`
   * de la carte de titre affiche ce libellé seul (pas de sous-titre latin dans
   * l'en-tête). Assertions h1 → utiliser `nomFr`.
   */
  nomFr: string
}

export const FIXTURES_TAXONS_SUPRA = {
  /** Lignée Mammalia cohérente (règne→famille) pour les parcours par-rang + bidirectionnel. */
  animalia: { rang: 'regne', cdRef: 183716, lbNom: 'Animalia', nomFr: 'Animaux' },
  chordata: { rang: 'phylum', cdRef: 185694, lbNom: 'Chordata', nomFr: 'Chordés' },
  mammalia: { rang: 'classe', cdRef: 186206, lbNom: 'Mammalia', nomFr: 'Mammifères' },
  carnivora: { rang: 'ordre', cdRef: 186212, lbNom: 'Carnivora', nomFr: 'Carnivores' },
  canidae: { rang: 'famille', cdRef: 186214, lbNom: 'Canidae', nomFr: 'Canidés' },
  /** Familles des autres espèces fixtures. */
  mustelidae: { rang: 'famille', cdRef: 186215, lbNom: 'Mustelidae', nomFr: 'Mustélidés' },
  columbidae: { rang: 'famille', cdRef: 186076, lbNom: 'Columbidae', nomFr: 'Columbidés' },
  /** Classe Aves (variété d'embranchement Oiseaux). */
  aves: { rang: 'classe', cdRef: 185961, lbNom: 'Aves', nomFr: 'Oiseaux' },
} as const satisfies Record<string, TaxonSupraFixture>

/**
 * cd_ref **incohérent** pour exercer le 404 taxon (AC1) : 99001 n'a qu'une
 * entrée `kind:'espece'` dans le bypass (pas de `kind:'taxon'`) → la garde SSR
 * `getTaxonIdentite` ne le résout pas → `notFound()`.
 */
export const CD_REF_TAXON_INCOHERENT = 99001

export const FIXTURES_TERRITOIRES = {
  /** Commune Baie de Somme (Saint-Valery / 80021) — réutilisée dans tout le repo. */
  baieDeSomme: { type: 'com', code: '80021' },
  /**
   * PNR — le code n'a pas besoin d'être réel : les APIs territoire sont mockées
   * via `mockTerritoireWithSpecies(page, 'pnr', code, …)`, qui matche exactement
   * ce couple type+code. Pour une passe sur DB réelle, remplacer par un code PNR stable.
   */
  marquenterre: { type: 'pnr', code: 'FR8000007' },
} as const

/** Encode la query `?from=` telle que `<FicheTaxonLink>` la produit (encodeURIComponent). */
export function expectedFromQuery(type: string, code: string): string {
  return `from=${encodeURIComponent(`/territoire/${type}/${code}`)}`
}

// ─── Bypass serveur signé (Story 9-2, AC5) ───────────────────────────────────

/**
 * Pose le cookie signé `obs_e2e_bypass` qui débloque la garde SSR fiche
 * (espèce ET taxon) en CI. À appeler AVANT `page.goto('/espece/...')`.
 *
 * Requiert `OBS_E2E_BYPASS_SECRET` dans l'env Playwright (playwright.config.ts
 * l'injecte depuis `process.env`). La spec lève une erreur explicite si le
 * secret est absent pour éviter un skip silencieux.
 *
 * Usage :
 * ```ts
 * await withFicheBypass(page)
 * await mockEspeceClientAPIs(page, cdRef, { ... })
 * await page.goto(`/espece/${cdRef}`)
 * ```
 */
export async function withFicheBypass(page: Page): Promise<void> {
  const secret = process.env.OBS_E2E_BYPASS_SECRET
  if (!secret) {
    throw new Error(
      "[withFicheBypass] OBS_E2E_BYPASS_SECRET non défini. " +
      "Vérifier playwright.config.ts ou les variables d'env CI."
    )
  }
  const token = crypto
    .createHmac('sha256', secret)
    .update('obs_e2e_bypass_v1')
    .digest('hex')
  // Origine dérivée de E2E_BASE_URL (source de vérité unique partagée avec le
  // baseURL Playwright et le webServer) plutôt que `localhost:3000` codé en dur :
  // si le baseURL bascule sur un port non-standard, `addCookies` suit la bonne
  // origine au lieu d'échouer silencieusement.
  await page.context().addCookies([
    {
      name: 'obs_e2e_bypass',
      value: token,
      url: E2E_BASE_URL,
      httpOnly: false,
      secure: false,
      sameSite: 'Lax',
    },
  ])
  await mockCubesTaxonVidesParDefaut(page)
}

/**
 * Cubes lazy de la fiche taxon (statuts 16-2, structure 16-3, journalier 16-1) servis VIDES, en
 * PRIORITÉ LA PLUS BASSE.
 *
 * Le hook `useFicheTaxonData` les charge en `Promise.all` (16-7, `396e33b0`) : un seul cube en échec
 * les annule TOUS. Depuis le seed taxon de 18-3 (2026-06-19), des visus affichées par défaut
 * consomment `/structure` ; une spec qui ne servait que `/statuts` voyait donc `/structure` partir au
 * serveur sans base, répondre 500, et emporter le cube de statuts qu'elle avait servi (waffle, listes
 * rouges et filtre Liste rouge absents). Mesuré le 2026-10-05 (backlog-e2e-reprise-2-fiches).
 *
 * ⚠️ Posés ICI et pas dans `mockTaxonClientAPIs` : Playwright essaie les routes de la DERNIÈRE
 * enregistrée à la première. Douze specs servent leurs cubes AVANT d'appeler `mockTaxonClientAPIs` ;
 * un défaut posé là les aurait écrasées. `withFicheBypass` étant appelé en tête, ses routes passent
 * après toutes les autres : une spec qui sert un cube garde la main, quel que soit son ordre d'appel.
 */
async function mockCubesTaxonVidesParDefaut(page: Page): Promise<void> {
  const vides: Record<string, unknown> = {
    statuts: { especes: [] },
    structure: { especes: [], saisonnaliteGroupe: [] },
    journalier: { journalier: [] },
  }
  await page.route(
    (url) => /^\/api\/taxons\/[^/]+\/\d+\/(statuts|structure|journalier)$/.test(cheminNormalise(url)),
    (route) => {
      const cube = cheminNormalise(route.request().url()).split('/').pop() as string
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(vides[cube]) })
    },
  )
}

// ─── Construction des payloads territoire mockés ─────────────────────────────

/** Une ligne taxonomie au format exact attendu par `/api/territoires/taxonomie`. */
function buildTaxonomieRow(esp: EspeceFixture) {
  const cd = String(esp.cdRef)
  return {
    'Cd Nom': cd, 'CD REF (taxonomie)': cd,
    'Nom Valide': esp.nomScientifique, 'Nom Complet': `${esp.nomScientifique} L.`, 'Nom Vern': esp.nomVern,
    'Group1 Inpn': esp.taxo.group1, 'Group2 Inpn': esp.taxo.group2, 'Group3 Inpn': '',
    'Ordre': esp.taxo.ordre, 'Famille': esp.taxo.famille, 'Classe': esp.taxo.classe,
    'Phylum': esp.taxo.phylum, 'Regne': esp.taxo.regne,
    'Rang': '', 'Sous Famille': '', 'Tribu': '', 'URL': '', 'Gbif Id': '',
    'Afficher Niveau': '', 'Afficher Niveau good': '', 'Habitat': '',
  }
}

export interface SpeciesSeed extends EspeceFixture {
  nbObs?: number
  anObs?: number
  /** Code statut liste rouge (CR/EN/VU/NT/DD) → rend l'espèce patrimoniale. */
  lrCode?: string
}

/**
 * Monte les mocks d'une page territoire dont les tables d'espèces contiennent
 * exactement les `species` fournies. Surcharge synthese / taxonomie / statuts
 * de `mockTerritoireAPIs` (les routes enregistrées en dernier gagnent côté
 * Playwright). À appeler avant `page.goto`.
 */
export async function mockTerritoireWithSpecies(
  page: Page,
  type: string,
  code: string,
  species: SpeciesSeed[],
): Promise<void> {
  const { mockTerritoireAPIs } = await import('../helpers/mock-api')
  await mockTerritoireAPIs(page, type, code)

  const synthese = species.map((s) => ({
    'Insee (Synthese!Insee)': code, 'An Obs': s.anObs ?? 2023, 'Cd Ref': String(s.cdRef), 'Nb Obs': s.nbObs ?? 50,
  }))
  const taxonomie = species.map(buildTaxonomieRow)
  const listesRouges = species
    .filter((s) => s.lrCode)
    .map((s) => ({
      'CD NOM (lists!rouges)': String(s.cdRef),
      'Code Statut': s.lrCode!, 'Label Statut': s.lrCode!, 'Lb Adm Tr': 'France', 'Lb Type Statut': 'LR France',
    }))

  const matchTerritoire = (endpoint: string) => (url: URL) =>
    memeChemin(url, `/api/territoires/${endpoint}`) &&
    url.searchParams.get('type') === type &&
    url.searchParams.get('code') === code

  const fulfillJson = (body: unknown) => (route: import('@playwright/test').Route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })

  await page.route((url) => matchTerritoire('synthese')(new URL(url)), fulfillJson(synthese))
  await page.route((url) => matchTerritoire('taxonomie')(new URL(url)), fulfillJson(taxonomie))
  await page.route((url) => matchTerritoire('statuts')(new URL(url)), fulfillJson({ listesRouges, statuts: [] }))
}

// ─── Mocks des endpoints client de la fiche espèce ───────────────────────────

export interface EspeceStatsOverride {
  nbObs?: number
  nbCommunes?: number
  anMin?: number
  anMax?: number
  pheno?: Array<{ mois_obs: number; nb_obs: number }>
  topType?: string
  topItems?: Array<{ code_zone: string; nom_zone: string; nb_obs: number }>
}

function buildStatsPayload(o: EspeceStatsOverride) {
  return {
    kpi: {
      nb_obs: o.nbObs ?? 1200,
      nb_communes: o.nbCommunes ?? 42,
      an_min: o.anMin ?? 1998,
      an_max: o.anMax ?? 2024,
    },
    pheno: o.pheno ?? Array.from({ length: 12 }, (_, i) => ({ mois_obs: i + 1, nb_obs: (i + 1) * 10 })),
    topTerritoires: {
      type: o.topType ?? 'com',
      items: o.topItems ?? [
        { code_zone: '80021', nom_zone: 'Saint-Valery-sur-Somme', nb_obs: 320 },
        { code_zone: '80004', nom_zone: 'Abbeville', nb_obs: 210 },
      ],
    },
  }
}

/**
 * Mocke les endpoints **client** de la fiche (`/stats`, `/points`, `/mailles`,
 * `/observations`, `/identite`) + bloque les tuiles carto. Ne mocke PAS la garde
 * serveur `/identite` SSR — utiliser `withFicheBypass(page)` pour ça (Story 9-2).
 */
/** Construit un payload `/api/especes/{cd}/identite` à partir d'une fixture espèce. */
function buildEspeceIdentitePayload(esp: EspeceFixture) {
  return {
    identite: {
      cd_ref: String(esp.cdRef),
      lb_nom: esp.nomScientifique,
      nom_complet: `${esp.nomScientifique} L.`,
      nom_vern: esp.nomVern,
      lb_auteur: 'L.',
      group1_inpn: esp.taxo.group1,
      group2_inpn: esp.taxo.group2,
      regne: esp.taxo.regne,
      phylum: esp.taxo.phylum,
      classe: esp.taxo.classe,
      ordre: esp.taxo.ordre,
      famille: esp.taxo.famille,
      genre: esp.nomScientifique.split(' ')[0] ?? null,
      cdRefAncetres: esp.cdRefAncetres,
    },
    statuts: [],
  }
}

export async function mockEspeceClientAPIs(
  page: Page,
  cdRef: number,
  opts: {
    stats?: EspeceStatsOverride
    observations?: Array<{ id: number; date: string | null; an: number | null; mois: number | null; jour: number | null; observateur: string }>
    statsStatus?: number
    /**
     * Si fournie, mocke `/identite` avec la lignée ancêtre de la fixture →
     * fil d'Ariane espèce CLIQUABLE (drill-down vers la famille, AC4). Sans
     * cette option, `/identite` n'est pas mocké (la route SSR/DB s'applique).
     */
    espece?: EspeceFixture
  } = {},
): Promise<void> {
  const base = `/api/especes/${cdRef}`
  const json = (body: unknown, status = 200) => (route: import('@playwright/test').Route) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

  // Matcher TOLÉRANT au slash final : les call-sites fiche ciblent l'URL canonique
  // `…/stats/` (anti-308, story skeleton-iso-layout) — on normalise donc le pathname.
  // ⚠️ B2 (D9) — la normalisation vit désormais dans `e2e/helpers/memeChemin.ts`, PARTAGÉE avec
  // `mock-api.ts` et les specs mobiles : c'est ce patron-ci, éprouvé par 25 specs, qui a été
  // extrait, pas un nouveau.
  const samePath = (url: string, p: string) => memeChemin(url, p)

  const empty = { type: 'FeatureCollection', features: [] }

  if (opts.espece) {
    await page.route((url) => samePath(url, `${base}/identite`), json(buildEspeceIdentitePayload(opts.espece)))
  }
  await page.route((url) => samePath(url, `${base}/stats`), json(buildStatsPayload(opts.stats ?? {}), opts.statsStatus ?? 200))
  await page.route((url) => samePath(url, `${base}/points`), json(empty))
  await page.route((url) => samePath(url, `${base}/mailles`), json(empty))
  await page.route((url) => samePath(url, `${base}/observations`), json({ observations: opts.observations ?? [] }))

  // Bloque les tuiles MapLibre (inutiles aux assertions, évitent le hang réseau).
  await page.route('**/api.maptiler.com/**', (r) => r.abort())
  await page.route('**/*.pbf', (r) => r.abort())
}

// ─── Mocks des endpoints client de la fiche taxon supra (Story 9-9) ──────────

export interface TaxonStatsOverride {
  nbObs?: number
  nbEspeces?: number
  nbZones?: number
  anMin?: number
  anMax?: number
  pheno?: Array<{ mois_obs: number; nb_obs: number }>
  topType?: string
  topItems?: Array<{ code_zone: string; nom_zone: string; nb_obs: number }>
  /** Drapeau « taxon trop volumineux » (KPI 17-2) — mode dégradé end-to-end (story 17-7, T4). */
  donneesVolumineuses?: boolean
  /**
   * Évolution annuelle `(an_obs)` (story 16-1) — CHAMP REQUIS du contrat `TaxonStatsPayload`
   * (route `/stats` ligne 217, jamais omis ; fallback `[]` si VM absente). Le binding taxon
   * fait confiance au contrat (`clipAnnuelByYear(stats.annuel,…)` SANS `?? []`, contrairement
   * à l'espèce) ⇒ omettre `annuel` du mock le fait crasher dès qu'un défaut année est posé.
   * Défaut `[]` (≡ fallback route) pour que tout mock taxon soit contract-compliant.
   */
  annuel?: Array<{ an_obs: number; nb_obs: number; nb_especes: number }>
  /**
   * Rythme de découverte `(premier_an)` (story 18-58) — CHAMP REQUIS du contrat `TaxonStatsPayload`
   * (route `/stats`, jamais omis ; fallback `[]` si VM absente). Le binding sert
   * `clipAnnuelByYear(stats.decouvertes,…)` SANS `?? []` ⇒ omettre le ferait crasher. Défaut `[]`.
   */
  decouvertes?: Array<{ an_obs: number; nb_especes: number }>
  /** Densité annuelle par mois `(an_obs × mois_obs)` (story 16-1) — défaut `[]` (contrat). */
  anMois?: Array<{ an_obs: number; mois_obs: number; nb_obs: number }>
}

/** Une espèce descendante mockée pour le bloc D2 « Espèces de ce taxon ». */
export interface TaxonEspeceSeed {
  cdRef: number
  nomVern?: string | null
  nomValide?: string | null
  group2?: string | null
  nbObs: number
  lrCode?: string | null
  protege?: boolean
  znieff?: boolean
}

function buildTaxonStatsPayload(o: TaxonStatsOverride) {
  return {
    kpi: {
      nb_obs: o.nbObs ?? 4200,
      nb_especes: o.nbEspeces ?? 12,
      an_min: o.anMin ?? 1998,
      an_max: o.anMax ?? 2024,
      nb_zones: o.nbZones ?? 38,
    },
    // Mode dégradé volume (story 17-7) — drapeau KPI lu AVANT le gros fetch grain-ligne.
    ...(o.donneesVolumineuses ? { donneesVolumineuses: true } : {}),
    pheno: o.pheno ?? Array.from({ length: 12 }, (_, i) => ({ mois_obs: i + 1, nb_obs: (i + 1) * 8 })),
    // Champs requis du contrat (jamais omis par la route réelle) — défaut `[]` = fallback VM absente.
    annuel: o.annuel ?? [],
    decouvertes: o.decouvertes ?? [],
    anMois: o.anMois ?? [],
    topTerritoires: {
      type: o.topType ?? 'com',
      items: o.topItems ?? [
        { code_zone: '80021', nom_zone: 'Saint-Valery-sur-Somme', nb_obs: 420 },
        { code_zone: '80004', nom_zone: 'Abbeville', nb_obs: 260 },
      ],
    },
  }
}

const LR_MENACE = new Set(['CR', 'EN', 'VU', 'NT'])

function buildTaxonEspecesPayload(especes: TaxonEspeceSeed[]) {
  const items = especes.map((e) => ({
    cd_ref: String(e.cdRef),
    nom_vern: e.nomVern ?? null,
    nom_valide: e.nomValide ?? null,
    group2_inpn: e.group2 ?? null,
    nb_obs: e.nbObs,
    lrCode: e.lrCode ?? null,
    protege: e.protege ?? false,
    znieff: e.znieff ?? false,
  }))
  const parCategorie: Record<string, number> = {}
  let nbLR = 0
  for (const e of especes) {
    if (e.lrCode) {
      parCategorie[e.lrCode] = (parCategorie[e.lrCode] ?? 0) + 1
      if (LR_MENACE.has(e.lrCode.toUpperCase())) nbLR += 1
    }
  }
  return {
    especes: items,
    statutsAgreges: {
      nbTotal: especes.length,
      nbLR,
      parCategorie,
      nbProtegees: especes.filter((e) => e.protege).length,
      nbZnieff: especes.filter((e) => e.znieff).length,
    },
  }
}

/**
 * Mocke les endpoints **client** d'une fiche taxon supra (`/stats`, `/especes`,
 * `/mailles`) + bloque les tuiles carto. La garde SSR `/taxon/[rang]/[id]` est
 * débloquée par `withFicheBypass(page)` (qui sert aussi la lignée ancêtre du fil).
 *
 * Usage :
 * ```ts
 * await withFicheBypass(page)
 * await mockTaxonClientAPIs(page, 'famille', 186214, { especes: [...] })
 * await page.goto('/taxon/famille/186214')
 * ```
 */
export async function mockTaxonClientAPIs(
  page: Page,
  rang: string,
  cdRef: number,
  opts: {
    stats?: TaxonStatsOverride
    especes?: TaxonEspeceSeed[]
    statsStatus?: number
    /** Mock de la route `/description` (section « À propos », story 10-14/10-16). Si
     * omis, la route n'est pas interceptée (la section reste masquée — état nominal). */
    description?: {
      text?: string | null
      dateGeoMa?: number | null
      dateGeoMaEnd?: number | null
      dateGeoLabel?: string | null
    }
    /**
     * Sous-taxa enfants directs (story prep-postepic17-8) servis par la route
     * `/enfants` → bloc « Sous-groupes de ce(tte) {rang} » (navigation descendante).
     * TOUJOURS intercepté (défaut `[]` ⇒ bloc absent, parité specs existantes) ;
     * fournir une liste pour exercer la présence du bloc (ex. Aves → ordres).
     */
    enfants?: Array<{ nom: string; cdRef: number; nbObs: number; nbEspeces: number }>
  } = {},
): Promise<void> {
  const base = `/api/taxons/${rang}/${cdRef}`
  const json = (body: unknown, status = 200) => (route: import('@playwright/test').Route) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })

  // Matcher TOLÉRANT au slash final (anti-308, story skeleton-iso-layout) — cf. mockEspeceClientAPIs.
  const samePath = (url: string, p: string) => new URL(url).pathname.replace(/\/+$/, '') === p

  const empty = { type: 'FeatureCollection', features: [] }

  await page.route((url) => samePath(url, `${base}/stats`), json(buildTaxonStatsPayload(opts.stats ?? {}), opts.statsStatus ?? 200))
  await page.route((url) => samePath(url, `${base}/especes`), json(buildTaxonEspecesPayload(opts.especes ?? [])))
  await page.route((url) => samePath(url, `${base}/mailles`), json(empty))
  // Bloc descente (prep-postepic17-8) — toujours intercepté pour éviter un round-trip
  // serveur sans DB ; défaut `[]` ⇒ bloc absent (parité specs existantes).
  await page.route((url) => samePath(url, `${base}/enfants`), json({ enfants: opts.enfants ?? [] }))
  // Flux DISTINCT (story `backlog-comptage-obs-distinctes-3-fiches-filtrees`, `ad635436`) — chargé
  // AVEC le grain-ligne, sous le même `Promise.all` (`useFicheObsFiltrables`) : tant qu'il ne répond
  // pas, la matière grain-ligne n'est pas posée et la fiche reste sur sa version statique. Non
  // intercepté, il part au serveur sans base, qui compile la route puis répond 500 : la fiche finit
  // bien par se re-dériver, mais après que les specs ont lu le graphe. Toujours intercepté, servi
  // `indisponible` : c'est le repli documenté de la route (somme des lignes de commune), donc les
  // chiffres que les specs attendent depuis la story 17-5.
  await page.route((url) => samePath(url, `${base}/obs-distinctes`), json({ indisponible: true }))

  if (opts.description) {
    const d = opts.description
    await page.route(
      (url) => samePath(url, `${base}/description`),
      json({
        description: d.text ?? null,
        source_url: 'https://fr.wikipedia.org/wiki/test',
        date_geo_ma: d.dateGeoMa ?? null,
        date_geo_ma_end: d.dateGeoMaEnd ?? null,
        date_geo_label: d.dateGeoLabel ?? null,
      }),
    )
  }

  await page.route('**/api.maptiler.com/**', (r) => r.abort())
  await page.route('**/*.pbf', (r) => r.abort())
}

// ─── Chip entonnoir (P7) ─────────────────────────────────────────────────────

/**
 * Les chips entonnoir (`FilterCountBadgeView`, pastille portant l'icône `Filter` de lucide) sous un
 * scope donné. Sur une fiche, la seule source de cette icône est le chip de filtre.
 *
 * La classe lue est `lucide-funnel`, celle du nom canonique : `Filter` est un alias de `Funnel`, et
 * `lucide-filter` n'existait pas en 0.511 (quatre specs y trouvaient zéro chip, leurs « 0 chip »
 * passaient à vide). Le sélecteur vit ici, une seule fois ; `classesIconesLucide.test.ts` rougit
 * si une montée le fait mourir.
 */
export function chipsEntonnoir(scope: Page | Locator): Locator {
  return scope.locator('svg.lucide-funnel')
}

// ─── Cube de statuts « sentinelle » ──────────────────────────────────────────

/**
 * Sert un cube `/statuts` qui franchit la porte de masse (5 espèces à statut ≥
 * `STATUS_MASS_GATE_MIN_SPECIES`) : les cartes de statuts par défaut de la fiche taxon
 * (« Statuts réglementaires », « Évolution des listes rouges »…) sont alors composées.
 *
 * Les specs de portage 18-4x/18-5x les utilisent comme SENTINELLE de la composition finale
 * (`ficheComposeStatsOrder` ne tourne qu'une fois tous les cubes arrivés ; toggler une carte
 * avant ferait « sauter » le toggle). Elles ne servaient pourtant aucun cube de statuts : leur
 * sentinelle n'apparaissait qu'avec une vraie base derrière le serveur. Sans base, et depuis que
 * la mention de remplacement sous le seuil a disparu (`backlog-statuts-c3`, `316f0ea1`,
 * 2026-08-05), elle n'apparaissait plus du tout (mesuré le 2026-10-05, backlog-e2e-reprise-2-fiches).
 *
 * Les `cd_ref` (9001…9005) n'appartiennent à aucune fixture de grain : le cube ne sert qu'à
 * composer les cartes de statuts, il ne doit rien re-dériver ailleurs.
 */
export async function mockCubeStatutsSentinelle(page: Page, rang: string, cdRef: number): Promise<void> {
  const especes = ['9001', '9002', '9003', '9004', '9005'].map((cd_ref) => ({
    cd_ref, group2_inpn: 'Oiseaux', lrCode: 'VU', protege: true, znieff: false,
    annees: [{ an_obs: 2020, nb_obs: 10 }, { an_obs: 2022, nb_obs: 12 }],
  }))
  await page.route(
    (url) => memeChemin(url, `/api/taxons/${rang}/${cdRef}/statuts`),
    (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ especes }) }),
  )
}
