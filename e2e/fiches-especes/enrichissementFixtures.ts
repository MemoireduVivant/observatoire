// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Fixtures + helper de mock des routes d'enrichissement Epic 13 (story 13-6).
 *
 * ── Pourquoi ce module ? ─────────────────────────────────────────────────────
 * Le duo « En quelques mots » scindé (`FicheEnQuelquesMotsDuo`, story 16-10 — issu
 * de l'ancien bloc 13-5) assemble la carte de répartition mondiale (13-4) et le
 * carrousel de photos (13-3) à partir de deux routes CLIENT mockables par `page.route` :
 *   - `/api/especes/[cd_ref]/repartition`  + `/api/taxons/[rang]/[cd_ref]/repartition`
 *   - `/api/especes/[cd_ref]/media`         + `/api/taxons/[rang]/[cd_ref]/media`
 *
 * `mockEspeceClientAPIs` / `mockTaxonClientAPIs` (fixtures.ts) ne couvrent PAS ces
 * deux routes (ajoutées à l'Epic 13). Ce helper les complète — il s'appelle APRÈS
 * elles (Playwright : le dernier handler enregistré gagne ; ici les chemins ne se
 * recouvrent pas, mais l'ordre reste celui de la recette). À combiner toujours avec
 * `withFicheBypass(page)` (garde SSR sans DB) AVANT le `page.goto`.
 *
 * ── Trois jeux (D2) ──────────────────────────────────────────────────────────
 *   - nominal  : répartition N pays + ≥2 photos (carte + carrousel) ;
 *   - dégradé  : `[]` répartition / `[]` photos (lignes conditionnelles masquées) ;
 *   - vide     : `{ pays: [] }` / `{ photos: [] }` = fallback `42P01` côté serveur
 *                (instance non seedée). Le comportement serveur 42P01→[] est testé
 *                en UNITAIRE dans 13-2/13-3 ; ici on vérifie le RENDU dégradé.
 *
 * ── Images chargeables sans réseau (AC1/AC2) ─────────────────────────────────
 * Les `<img>` du carrousel pointent normalement vers des URLs S3 iNat hotlinkées.
 * En E2E on les remplace par des **data-URI SVG** (chargées localement, jamais en
 * échec) — sinon l'`onError` du carrousel retirerait la slide et basculerait sur
 * l'état sans-photo, faussant les parcours nominaux. L'état « photo morte au
 * runtime » (AC3-bis) est exercé séparément via `killImage` sur une URL http réelle.
 */

import type { Page, Route } from '@playwright/test'
import { cheminSeTerminePar } from '../helpers/memeChemin'

/** Pays observé — forme exacte d'une entrée `pays[]` du payload route 13-2. */
export interface PaysFixture {
  country_code: string
  nb_occ: number
}

/** Photo — forme exacte d'une entrée `photos[]` du payload route 13-3 (`MediaPhoto`). */
export interface PhotoFixture {
  url: string
  license: string | null
  attribution: string | null
  author: string | null
  source_url: string | null
}

/**
 * Espèce fille illustrée — forme exacte d'une entrée `especes[]` du payload route
 * 18-23 (`/api/taxons/[rang]/[cd_ref]/enfants-media`, story 18-24). `nom` =
 * `COALESCE(vern, nom_valide)` côté serveur (jamais null), `photo` = la default_photo.
 */
export interface EnfantMediaFixture {
  cd_ref: number
  nom: string
  nom_valide: string
  nb_obs: number
  photo: PhotoFixture
}

/**
 * Image data-URI SVG distincte par couleur — chargeable sans réseau (l'`<img>` ne
 * lèvera jamais `onError`). Couleur encodée pour produire des URLs distinctes (clé
 * React + mapping des dots).
 */
export function svgDataUri(fill: string): string {
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='40' height='30'>` +
    `<rect width='100%' height='100%' fill='${fill}'/></svg>`
  return `data:image/svg+xml,${encodeURIComponent(svg)}`
}

/** URL d'image hotlinkée volontairement morte (coupée par `killImage`) — exerce
 *  l'`onError` du carrousel (AC3-bis, l'état dégradé le plus probable en prod). */
export const DEAD_PHOTO_URL = 'https://inaturalist-open-data.example/dead/photo.jpg'

// ─── Jeux de données (D2) ────────────────────────────────────────────────────

/** Répartition nominale : 3 pays (wording « observée dans 3 pays »). */
export const REPARTITION_NOMINAL: PaysFixture[] = [
  { country_code: 'FR', nb_occ: 1200 },
  { country_code: 'BE', nb_occ: 300 },
  { country_code: 'ES', nb_occ: 90 },
]

/** Répartition vide : `[]` (table absente / instance non seedée → ligne masquée). */
export const REPARTITION_VIDE: PaysFixture[] = []

/** Carrousel nominal : 2 photos d'auteurs/licences distincts (attribution par slide). */
export const PHOTOS_NOMINAL: PhotoFixture[] = [
  {
    url: svgDataUri('#2d5016'),
    license: 'cc-by-nc',
    attribution: '(c) Alice, some rights reserved',
    author: 'Alice',
    source_url: 'https://www.inaturalist.org/photos/111',
  },
  {
    url: svgDataUri('#a76528'),
    license: 'cc0',
    attribution: 'Bob',
    author: 'Bob',
    source_url: 'https://www.inaturalist.org/photos/222',
  },
]

/** Carrousel vide : `[]` (aucune photo → carrousel masqué, état sans-photo digne). */
export const PHOTOS_VIDE: PhotoFixture[] = []

/** Une seule photo dont l'URL est morte (404/abort) → bascule état sans-photo digne. */
export const PHOTOS_UNE_MORTE: PhotoFixture[] = [
  {
    url: DEAD_PHOTO_URL,
    license: 'cc-by',
    attribution: 'Carol',
    author: 'Carol',
    source_url: 'https://www.inaturalist.org/photos/333',
  },
]

/**
 * Galerie d'espèces filles nominale (story 18-24) : 2 espèces distinctes, chacune
 * 1 photo (data-URI SVG chargeable), nom vernaculaire présent → légende vern + binôme.
 * `nbEspecesTotal` (cf. `ENFANTS_TOTAL_NOMINAL`) > 2 ⇒ micro-label « N illustrées sur M ».
 */
export const ENFANTS_NOMINAL: EnfantMediaFixture[] = [
  {
    cd_ref: 1882,
    nom: 'Pisaure admirable',
    nom_valide: 'Pisaura mirabilis',
    nb_obs: 1234,
    photo: {
      url: svgDataUri('#2d5016'),
      license: 'cc-by-nc',
      attribution: '(c) Alice, some rights reserved',
      author: 'Alice',
      source_url: 'https://www.inaturalist.org/photos/111',
    },
  },
  {
    cd_ref: 1883,
    nom: 'Dolomède des marais',
    nom_valide: 'Dolomedes fimbriatus',
    nb_obs: 567,
    photo: {
      url: svgDataUri('#a76528'),
      license: 'cc0',
      attribution: 'Bob',
      author: 'Bob',
      source_url: 'https://www.inaturalist.org/photos/222',
    },
  },
]

/** Total d'espèces filles du taxon (illustrées ou non) — micro-label « N sur M ». */
export const ENFANTS_TOTAL_NOMINAL = 42

// ─── Helper de mock des routes d'enrichissement ──────────────────────────────

export interface EnrichissementMocks {
  /** Pays observés. `undefined`/`[]` ⇒ `{ pays: [], nb_pays: 0 }` (fallback 42P01). */
  repartition?: PaysFixture[]
  /** Photos. `undefined`/`[]` ⇒ `{ photos: [] }` (fallback 42P01). */
  media?: PhotoFixture[]
  /**
   * Galerie d'espèces filles TAXON (story 18-24). `undefined`/`[]` ⇒
   * `{ especes: [], nbEspecesTotal: 0 }` (fallback 42P01 / non seedé). Pour une fiche
   * ESPÈCE, cette route n'est jamais appelée (le duo lit `/media`).
   */
  enfants?: EnfantMediaFixture[]
  /** Total d'espèces filles (micro-label « N sur M »). Défaut = `enfants.length`. */
  enfantsTotal?: number
}

/**
 * Mocke les routes d'enrichissement des deux surfaces (espèce + taxon) : le match
 * porte sur le suffixe du `pathname` (`…/repartition`, `…/media`, `…/enfants-media`),
 * donc le même helper couvre `/api/especes/*` et `/api/taxons/*`. La route
 * `/enfants-media` (story 18-24) n'est consommée que par la fiche TAXON ; on la mocke
 * systématiquement (défaut vide) pour qu'aucun test taxon ne tape la vraie route. À
 * appeler APRÈS `mockEspeceClientAPIs` / `mockTaxonClientAPIs`, AVANT le `page.goto`.
 */
export async function mockEnrichissementAPIs(
  page: Page,
  mocks: EnrichissementMocks = {},
): Promise<void> {
  const json = (body: unknown) => (route: Route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })

  const pays = mocks.repartition ?? []
  const photos = mocks.media ?? []
  const especes = mocks.enfants ?? []
  const nbEspecesTotal = mocks.enfantsTotal ?? especes.length

  await page.route(
    (url) => cheminSeTerminePar(url, '/repartition'),
    json({ pays, nb_pays: pays.length }),
  )
  // `/enfants-media` enregistrée AVANT `/media` : son suffixe (`-media`) ne recoupe
  // pas `/media` (`…/enfants-media`.endsWith('/media') === false), mais on garde la
  // route la plus spécifique en premier par hygiène.
  await page.route(
    (url) => cheminSeTerminePar(url, '/enfants-media'),
    json({ especes, nbEspecesTotal }),
  )
  await page.route((url) => cheminSeTerminePar(url, '/media'), json({ photos }))
}

/**
 * Coupe une URL d'image hotlinkée (404 simulé via `abort`) → déclenche l'`onError`
 * de l'`<img>` du carrousel (AC3-bis). À enregistrer AVANT le `goto`.
 */
export async function killImage(page: Page, url: string): Promise<void> {
  await page.route(url, (route) => route.abort())
}
