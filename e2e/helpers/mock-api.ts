// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

import type { Page } from '@playwright/test'
import { memeChemin } from './memeChemin'
import crypto from 'crypto'
import { E2E_BASE_URL } from '../../playwright.config'

// ─── Données de test réalistes ───────────────────────────────────────────────

export const MOCK_ZONE_CODE = 'FR220080001'
export const MOCK_ZONE_NOM  = 'Marais de la Somme'
export const MOCK_COMMUNE   = { insee: '80001', nom: 'Abbeville', nb_obs: 1200, nb_esp: 350 }
/**
 * Une commune sans observation, telle que la liste de l'accueil la reçoit en `zones_affichees =
 * referentiel` (story `backlog-zones-vides-2-communes`) : sa carte n'a pas de bouton de fiche.
 * Servie après Abbeville (tri par nom), pour que `.first()` des specs reste Abbeville.
 */
export const MOCK_COMMUNE_VIDE = { insee: '62879', nom: 'Warluzel', nb_obs: 0, nb_esp: 0 }

export const MOCK_GLOBAL_STATS = { totalObs: 125_000, totalEsp: 1_850 }

export const MOCK_SYNTHESE = [
  { 'Insee (Synthese!Insee)': MOCK_ZONE_CODE, 'An Obs': 2023, 'Cd Ref': '4001', 'Nb Obs': 100 },
  { 'Insee (Synthese!Insee)': MOCK_ZONE_CODE, 'An Obs': 2022, 'Cd Ref': '4002', 'Nb Obs': 30  },
]

export const MOCK_PHENO = [
  { 'Insee (Pheno!Mois!Insee)': MOCK_ZONE_CODE, 'Mois Obs': 5, 'CD REF (pheno!mois!insee)': '4001', 'Nb Donnees': 60 },
  { 'Insee (Pheno!Mois!Insee)': MOCK_ZONE_CODE, 'Mois Obs': 6, 'CD REF (pheno!mois!insee)': '4001', 'Nb Donnees': 40 },
]

export const MOCK_PHENO_ANNUEL = [
  { an_obs: 2021, mois_obs: 5, nb_obs: 20 },
  { an_obs: 2022, mois_obs: 6, nb_obs: 35 },
  { an_obs: 2023, mois_obs: 4, nb_obs: 50 },
]

const makeTax = (cdRef: string, nomValide: string, nomVern: string) => ({
  'Cd Nom': cdRef, 'CD REF (taxonomie)': cdRef,
  'Nom Valide': nomValide, 'Nom Complet': `${nomValide} L.`, 'Nom Vern': nomVern,
  'Group1 Inpn': 'Oiseaux', 'Group2 Inpn': 'Passereaux', 'Group3 Inpn': '',
  'Ordre': 'Passeriformes', 'Famille': 'Turdidae', 'Classe': 'Aves',
  'Phylum': 'Chordata', 'Regne': 'Animalia',
  // 'Url Inpn' supprimé Story 8-9 (D27) — champ retiré de l'interface Taxonomie en 8-8.
  'Rang': '', 'Sous Famille': '', 'Tribu': '', 'URL': '', 'Gbif Id': '',
  'Afficher Niveau': '', 'Afficher Niveau good': '', 'Habitat': '',
})

export const MOCK_TAXONOMIE = [
  makeTax('4001', 'Turdus merula', 'Merle noir'),
  makeTax('4002', 'Passer domesticus', 'Moineau domestique'),
]

export const MOCK_STATUTS = {
  listesRouges: [
    { 'CD NOM (lists!rouges)': '4001', 'Code Statut': 'LC', 'Label Statut': 'Préoccupation mineure', 'Lb Adm Tr': 'France', 'Lb Type Statut': 'LR Europe' },
  ],
  statuts: [],
}

export const MOCK_TERRITOIRE_STATS = [
  { code: MOCK_ZONE_CODE, nom: MOCK_ZONE_NOM, nb_obs: 5_000, nb_esp: 420 },
]

// Mock minimal pour les routes territoires non-data : retournent une collection vide.
const EMPTY_FEATURES = { type: 'FeatureCollection', features: [] }

// ─── Preview admin config (clean defaults) ───────────────────────────────────
//
// Story 7-33 — Override le `getAdminConfigCached()` server-side via `?preview=`
// (cf. src/app/territoire/[type]/[code]/page.tsx:41 et src/app/page.tsx:15).
// Pipeline `parsePreviewParam` : base64 → JSON.parse → Zod.strict → spread sur DEFAULT_ADMIN_CONFIG.
//
// Avec :
//   - `stats_config: []` + `territories_config: []` → le store retombe sur les defaults
//     du registre (`adminEnabledStats=null`, tous les types territoire dispo, `visibleStats`
//     suit `defaultVisible` du registre).
//   - `features.share/download/comparison/...` activés → les boutons et modales testées
//     (Partager, Exporter, Comparaison) sont rendus côté UI.
//
// Indispensable pour stabiliser les tests qui regardent les stats inactives, la liste
// des territoires, ou les composants conditionnels sur features (sinon le state DB de
// dev pollue les assertions).
// NB — Limitation `withCleanPreview` (documentée code review 2026-05-04) :
// Le gate `site_access` est évalué dans `src/app/layout.tsx:72-84` qui utilise
// `getAdminConfigCached()` directement et n'applique PAS `parsePreviewParam` (le
// `?preview=` n'est lu que dans `page.tsx` et `territoire/[type]/[code]/page.tsx`).
// Conséquence : si l'admin DB locale a `site_access.enabled=true`, toutes les pages
// publiques redirigent vers `/acces` AVANT que la page elle-même applique le preview.
// → L'opérateur DOIT désactiver le gate via `/admin/securite` avant la passe E2E
// (cf. e2e/README.md "Procédure pré-merge"). Pas de fix test-only possible sans
// modifier `src/app/layout.tsx` (garde « tests seulement » bloquante en Story 7-33). Repris Epic 8.
export const CLEAN_PREVIEW_PAYLOAD = {
  stats_config: [],
  territories_config: [],
  features: {
    share: true,
    download: true,
    comparison: true,
    quick_copy: true,
    chart_info: true,
    chart_fullscreen: true,
    chart_table: true,
    chart_data_export: true,
    chart_png_export: true,
    chart_embed: true,
    show_incomplete_year: true,
    default_year_start: null,
    show_header_kpis: true,
  },
}
export const CLEAN_ADMIN_PREVIEW = Buffer
  .from(encodeURIComponent(JSON.stringify(CLEAN_PREVIEW_PAYLOAD)), 'binary')
  .toString('base64')

/**
 * Concatène `?preview=<clean>` à un path. Préserve les params existants (utilise `?` ou `&`).
 *
 * Le base64 standard contient `+`, `/`, `=` qui ne sont pas URL-safe : `+` est décodé
 * en espace par `URLSearchParams`, ce qui ferait échouer la regex serveur
 * `PREVIEW_BASE64_RE` (cf. src/lib/parsePreviewParam.ts) → fallback DB silencieux. On
 * URL-encode le base64 pour blinder le pipeline contre tout payload futur dont le
 * base64 contiendrait `+/=` (le payload actuel évite ces chars par chance).
 */
export function withCleanPreview(path: string): string {
  const sep = path.includes('?') ? '&' : '?'
  return `${path}${sep}preview=${encodeURIComponent(CLEAN_ADMIN_PREVIEW)}`
}

// ─── Helper de mock ──────────────────────────────────────────────────────────

function fulfill(route: Parameters<Parameters<Page['route']>[1]>[0], body: unknown, status = 200) {
  return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
}

// URL matcher : compare uniquement le pathname (ignore query string + origin).
// Plus robuste que les globs Playwright qui n'acceptent pas `?` dans le pattern
// (cause-racine D3 deferred-work : `'**/api/data/global-stats'` ne matchait pas
// `/api/data/global-stats?type=com`).
//
// ⛔ **B2 — tolérant à la barre finale, par le helper PARTAGÉ** (`memeChemin`, D9) : depuis que
// les call-sites portent leur barre (`trailingSlash: true`), un `===` strict cessait
// d'intercepter — sans rougir, puisque la requête partait alors vers une API absente en E2E.
// Ne PAS « corriger » en recopiant la barre ici : le prochain call-site à la perdre rendrait le
// mock aveugle de la même façon, dans l'autre sens.
function pathMatcher(pathname: string) {
  return (url: URL) => memeChemin(url, pathname)
}

/**
 * Monte les mocks API pour la page d'accueil.
 * À appeler avant `page.goto('/')`.
 */
export async function mockHomeAPIs(page: Page) {
  // Stats globales (avec query `?type=com`)
  await page.route(url => pathMatcher('/api/data/global-stats')(new URL(url)),
    r => fulfill(r, MOCK_GLOBAL_STATS))

  // Stats communes
  await page.route(url => pathMatcher('/api/communes/stats')(new URL(url)),
    r => fulfill(r, [{ ...MOCK_COMMUNE, nb_obs: MOCK_COMMUNE.nb_obs, nb_esp: MOCK_COMMUNE.nb_esp }]))

  // Sidebar (home) utilise loadTerritoireStats('com') → mock avec format commune.
  // Cf. src/components/Sidebar.tsx:136 (premier mount) et :199 (changement type).
  // Pour le type 'com' on renvoie [{code, nom, nb_obs, nb_esp}] depuis MOCK_COMMUNE.
  await page.route(url => pathMatcher('/api/territoires/stats')(new URL(url)),
    r => {
      const u = new URL(r.request().url())
      const type = u.searchParams.get('type')
      if (type === 'com') {
        return fulfill(r, [
          { code: MOCK_COMMUNE.insee, nom: MOCK_COMMUNE.nom, nb_obs: MOCK_COMMUNE.nb_obs, nb_esp: MOCK_COMMUNE.nb_esp },
          { code: MOCK_COMMUNE_VIDE.insee, nom: MOCK_COMMUNE_VIDE.nom, nb_obs: 0, nb_esp: 0 },
        ])
      }
      return fulfill(r, [])
    })

  // Bloquer les tuiles cartographiques (pas nécessaires aux tests)
  await page.route('**/api.maptiler.com/**', r => r.abort())
  await page.route('**/*.pbf', r => r.abort())

  // Contours en tuiles (story backlog-contours-4, AC8). Les tuiles : tout chemin sous
  // `/api/territoires/tuiles/` sauf la table, 200 et corps vide (une tuile sans feature). Le
  // matcher exclut la table lui-même : l'ordre d'enregistrement ne décide de rien.
  await page.route(url => estTuileDeContours(new URL(url)),
    r => r.fulfill({ status: 200, contentType: 'application/vnd.mapbox-vector-tile', body: '' }))
  // La table : cohérente avec `territoires/stats` (Abbeville, Warluzel sans observation) pour les
  // communes, vide pour les autres types. La carte ne la demande que si la page lui passe une
  // version (`withVersionTuiles`) ; sinon, une carte sans contours, sans requête de table (story
  // backlog-contours-7-retrait, D7-4 : plus de chemin GeoJSON). Aucune spec ne lit une zone de la
  // carte (relevé de la story 7) : la plupart tournent sans version.
  // ⚠️ La table à un code (`?code=`, story backlog-contours-5, D5-11) : la page territoire et l'image
  // d'export la demandent toujours. Le 404 nommé de l'instance sans VM : page et image sans contour,
  // en silence (D7-4).
  await page.route(url => pathMatcher('/api/territoires/tuiles/table')(new URL(url)),
    r => {
      const u = new URL(r.request().url())
      if (u.searchParams.has('code')) {
        return fulfill(r, { error: 'Contours en tuiles indisponibles', reason: 'contours-absents' }, 404)
      }
      const type = u.searchParams.get('type') ?? 'com'
      return fulfill(r, tableContoursMock(type, u.searchParams.get('v') ?? MOCK_VERSION_TUILES))
    })
  // La boîte et le point d'une zone sélectionnée (mode tuiles), au contrat de la route.
  await page.route(url => pathMatcher('/api/territoires/bbox')(new URL(url)), r => fulfill(r, MOCK_BBOX))
}

/** La version des contours en tuiles posée par `withVersionTuiles` (forme `<bascule>-<oid>`). */
export const MOCK_VERSION_TUILES = '1-e2e'

/** La réponse de `/api/territoires/bbox/` (D4-11) : la boîte, et un point intérieur. */
export const MOCK_BBOX = { minLng: 1.75, minLat: 50.05, maxLng: 1.9, maxLat: 50.15, point: [1.83, 50.1] }

export function tableContoursMock(type: string, v: string) {
  return {
    v,
    type,
    paliers: { min: 3, max: 12 },
    emprise: type === 'com' ? [1.75, 50.05, 1.9, 50.15] : null,
    zones: type === 'com'
      ? [
          { id: 1, code: MOCK_COMMUNE.insee, nom: MOCK_COMMUNE.nom },
          { id: 2, code: MOCK_COMMUNE_VIDE.insee, nom: MOCK_COMMUNE_VIDE.nom, sans_obs: true },
        ]
      : [],
  }
}

function estTuileDeContours(url: URL): boolean {
  return url.pathname.startsWith('/api/territoires/tuiles/') && !memeChemin(url, '/api/territoires/tuiles/table')
}

/**
 * Sert à la page d'accueil une version de contours en tuiles, sans base (story backlog-contours-4,
 * AC8) : le cookie signé du bypass serveur (`obs_e2e_bypass`) et le cookie de la version, que
 * `versionTuilesE2E` (src/lib/e2eBypass.ts) ne lit que si la signature est valide. À appeler avant
 * `page.goto`. Lève sans `OBS_E2E_BYPASS_SECRET`, comme `withFicheBypass` : jamais de skip muet.
 */
export async function withVersionTuiles(page: Page, version = MOCK_VERSION_TUILES): Promise<void> {
  const secret = process.env.OBS_E2E_BYPASS_SECRET
  if (!secret) throw new Error('[withVersionTuiles] OBS_E2E_BYPASS_SECRET non défini (playwright.config.ts, secrets CI).')
  const token = crypto.createHmac('sha256', secret).update('obs_e2e_bypass_v1').digest('hex')
  const commun = { url: E2E_BASE_URL, httpOnly: false, secure: false, sameSite: 'Lax' as const }
  await page.context().addCookies([
    { name: 'obs_e2e_bypass', value: token, ...commun },
    { name: 'obs_e2e_version_tuiles', value: version, ...commun },
  ])
}

/**
 * Monte les mocks API pour une fiche territoire (type/code).
 * Inclut tous les endpoints `useTerritoireData` (5) + endpoints carte/charts
 * (calendar, funnel, points, badge, bbox, choropleth, geodata, gpkg, taxo-groups)
 * pour éviter les 404 pendant l'hydratation des dashboards.
 */
export async function mockTerritoireAPIs(page: Page, type: string, code: string) {
  await mockHomeAPIs(page)

  const matchTerritoire = (endpoint: string) =>
    (url: URL) => memeChemin(url, `/api/territoires/${endpoint}`) &&
                  url.searchParams.get('type') === type &&
                  url.searchParams.get('code') === code

  const matchTerritoireType = (endpoint: string) =>
    (url: URL) => memeChemin(url, `/api/territoires/${endpoint}`) &&
                  url.searchParams.get('type') === type

  await page.route(url => matchTerritoireType('stats')(new URL(url)),    r => fulfill(r, MOCK_TERRITOIRE_STATS))
  await page.route(url => matchTerritoire('synthese')(new URL(url)),     r => fulfill(r, MOCK_SYNTHESE))
  await page.route(url => matchTerritoire('pheno')(new URL(url)),        r => fulfill(r, MOCK_PHENO))
  await page.route(url => matchTerritoire('pheno-annuel')(new URL(url)), r => fulfill(r, MOCK_PHENO_ANNUEL))
  await page.route(url => matchTerritoire('taxonomie')(new URL(url)),    r => fulfill(r, MOCK_TAXONOMIE))
  await page.route(url => matchTerritoire('statuts')(new URL(url)),      r => fulfill(r, MOCK_STATUTS))
  // Endpoints chart auxiliaires — réponses minimales pour éviter les 404 et le hang réseau.
  await page.route(url => matchTerritoire('calendar')(new URL(url)),     r => fulfill(r, []))
  await page.route(url => matchTerritoire('funnel')(new URL(url)),       r => fulfill(r, { species: { total: 0, fresh: 0, recent: 0, old: 0, ancient: 0 }, observations: { total: 0, fresh: 0, recent: 0, old: 0, ancient: 0 } }))
  await page.route(url => matchTerritoire('points')(new URL(url)),       r => fulfill(r, EMPTY_FEATURES))
  await page.route(url => matchTerritoireType('bbox')(new URL(url)),     r => fulfill(r, MOCK_BBOX))
  await page.route(url => matchTerritoireType('badge')(new URL(url)),    r => fulfill(r, []))
  await page.route(url => matchTerritoire('choropleth')(new URL(url)),   r => fulfill(r, []))
  await page.route(url => matchTerritoire('geodata')(new URL(url)),      r => fulfill(r, EMPTY_FEATURES))
  await page.route(url => matchTerritoire('taxo-groups')(new URL(url)),  r => fulfill(r, []))
}
