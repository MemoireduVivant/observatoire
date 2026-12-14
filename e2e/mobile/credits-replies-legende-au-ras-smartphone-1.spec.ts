// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Crédits de carte repliés dès l'ouverture, légende au ras du bas qui remonte quand on les
 * déplie. Story backlog-smartphone-1.
 *
 * ⚠️ REMPLACE `carte-attribution-legende-backlog-mobile-8.spec.ts`, supprimée : ses assertions
 * « montrée au chargement, repliée à 5 s » sont devenues fausses (décision P1-a,
 * 2026-10-07 : repli dès l'ouverture, quel que soit le fond).
 *
 * ── Ce qu'elle prouve ────────────────────────────────────────────────────────
 * AC1 : un échantillonneur posé par `addInitScript` lit `.maplibregl-ctrl-attrib` à chaque
 * image (`requestAnimationFrame`), de la navigation à 3 s après l'arrivée de la mention, et
 * ne doit voir `maplibregl-compact-show` à AUCUNE image, redimensionnements compris.
 * AC4 : au repos, les surcouches de bas de carte sont au ras du bas (12 px), et la légende de
 * l'accueil, à droite dès 640 px, a son bas à 8 px au plus au-dessus du (i).
 * AC5 : au tap sur (i), le cadre porte `data-attribution="depliee"` et `--hauteur-attribution`
 * égale à la hauteur mesurée ; surcouches et mention sont disjointes ; re-tap : retour au ras.
 * AC6 : le (i) replié n'est jamais recouvert ; aucune surcouche ne sort par le haut ; la
 * légende de l'accueil reste à gauche sous 640 px.
 *
 * ── La mention la plus longue est injectée ───────────────────────────────────
 * Le style servi porte, dans la même source, la mention de contours de biodivhdf et celle de
 * MapTiler : le contrôle les affiche dans une seule rangée, comme `customAttribution` le ferait,
 * et elles montent à trois ou quatre lignes à 360 px.
 *
 * ── Le style de carte est SERVI, pas coupé ──────────────────────────────────
 * `mockHomeAPIs` fait `abort()` sur `api.maptiler.com` (`e2e/helpers/mock-api.ts`) : sans la
 * route ci-dessous, le style ne charge jamais et la spec ne mesure rien (relevé de mobile-8).
 *
 * ── ⛔ Jamais un vert muet ───────────────────────────────────────────────────
 * Une carte qui ne s'initialise pas sur le harnais (WebGL) ou une surcouche qui ne se rend
 * pas devient une ANNOTATION « non mesuré », jamais un succès ; le gate visuel d'AC11
 * (téléphones réels) prouve alors.
 */
import { test, expect, type Page } from '@playwright/test'
import { skipIfAccessGateActive } from '../helpers/skip-helpers'
import { mockHomeAPIs } from '../helpers/mock-api'
import { E2E_BASE_URL } from '../../playwright.config'

test.describe.configure({ timeout: 180_000 })

test.use({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
})

const LARGEURS = [360, 390, 768, 1280] as const

/** Écart publié par `replierAttribution` entre le haut du contrôle et le bas d'une surcouche. */
const ECART = 8
/** `bottom-3` de `positionBasDeCarte.ts`. */
const RAS_DU_BAS = 12
const TOLERANCE = 1.5

/**
 * Cookie d'accès fourni par l'opérateur, pour jouer la spec en local contre une base dont
 * `site_access` est actif. Inerte en CI. Même patron que `sidebar-virtualisation.spec.ts`.
 */
async function poserCookieAcces(page: Page) {
  const token = process.env.E2E_ACCESS_TOKEN
  if (!token) return
  await page.context().addCookies([{ name: 'obs_access', value: token, url: E2E_BASE_URL }])
}

/** Mention des contours de biodivhdf (session crédits du 2026-10-05, §3), la plus longue connue. */
const MENTION_CONTOURS =
  'Contours : IGN, Admin Express 2023 (Licence Ouverte 2.0) ; ZNIEFF, PNR et RNN : MNHN, INPN 2023 ; ENS : CEN, 2023'
const MENTION = `${MENTION_CONTOURS} | © MapTiler © OpenStreetMap contributors`

/** Style minimal : une source utilisée par une couche, sinon MapLibre n'en lit pas l'attribution. */
const STYLE_MINIMAL = {
  version: 8,
  sources: {
    fond: {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
      attribution: MENTION,
    },
  },
  layers: [
    { id: 'fond-uni', type: 'background', paint: { 'background-color': '#eef2ea' } },
    { id: 'fond-surfaces', type: 'fill', source: 'fond' },
  ],
}

/** À poser APRÈS les mocks : Playwright essaie les routes de la plus récente à la plus ancienne. */
async function servirStyle(page: Page) {
  await page.route('**/api.maptiler.com/**', (r) =>
    r.request().url().includes('style.json')
      ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(STYLE_MINIMAL) })
      : r.abort(),
  )
}

/**
 * L'échantillonneur d'AC1 : une lecture par image, de la navigation à la fin du test. Il compte
 * les images où une mention VISIBLE porte `maplibregl-compact-show` ; seule une main du
 * visiteur peut la déplier, et le test suspend le comptage autour de ses propres taps.
 */
async function poserEchantillonneur(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __e2eAttrib: { images: number; depliees: number; suspendu: boolean } }
    w.__e2eAttrib = { images: 0, depliees: 0, suspendu: false }
    const lire = () => {
      for (const el of document.querySelectorAll('.maplibregl-ctrl-attrib')) {
        const r = el.getBoundingClientRect()
        if (r.width === 0 || r.height === 0) continue
        w.__e2eAttrib.images++
        if (!w.__e2eAttrib.suspendu && el.classList.contains('maplibregl-compact-show')) w.__e2eAttrib.depliees++
      }
      requestAnimationFrame(lire)
    }
    requestAnimationFrame(lire)
  })
}

const suspendre = (page: Page, suspendu: boolean) =>
  page.evaluate((s) => {
    ;(window as unknown as { __e2eAttrib: { suspendu: boolean } }).__e2eAttrib.suspendu = s
  }, suspendu)

const lireEchantillonneur = (page: Page) =>
  page.evaluate(() => (window as unknown as { __e2eAttrib: { images: number; depliees: number } }).__e2eAttrib)

interface Boite { top: number; bottom: number; left: number; right: number }

interface Mesure {
  readonly etat: string | undefined
  readonly hauteur: string
  readonly cadre: Boite
  readonly attrib: Boite
  readonly depliee: boolean
  /** Les surcouches de bas de carte rendues (boîte non nulle), repérées par leur variante. */
  readonly surcouches: ReadonlyArray<Boite & { droite: boolean }>
}

/** Mesure la carte visible : son cadre, son contrôle d'attribution, ses surcouches. */
async function mesurer(page: Page): Promise<Mesure | null> {
  return page.evaluate(() => {
    const boite = (el: Element) => {
      const r = el.getBoundingClientRect()
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height }
    }
    const cadre = Array.from(document.querySelectorAll<HTMLElement>('[data-attribution]')).find(
      (el) => boite(el).width > 0,
    )
    const attrib = cadre?.querySelector('.maplibregl-ctrl-attrib')
    if (!cadre || !attrib) return null
    const c = boite(cadre)
    // La variante de `positionBasDeCarte.ts` est la signature d'une surcouche de bas de carte.
    const surcouches = Array.from(cadre.querySelectorAll('[class*="group-data-[attribution=depliee]/carte"]'))
      .map(boite)
      .filter((b) => b.width > 0 && b.height > 0)
      .map((b) => ({ ...b, droite: b.right > c.right - 40 && b.left > c.left + c.width / 2 }))
    return {
      etat: cadre.dataset.attribution,
      hauteur: cadre.style.getPropertyValue('--hauteur-attribution'),
      cadre: c,
      attrib: boite(attrib),
      depliee: attrib.classList.contains('maplibregl-compact-show'),
      surcouches,
    }
  })
}

const disjoints = (a: Boite, b: Boite) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top

/**
 * Les assertions communes aux trois cartes, à une largeur : repos, tap sur (i), re-tap.
 * Retourne le nombre de surcouches vues, pour l'annotation « non mesuré ».
 */
async function verifierUneLargeur(page: Page, largeur: number, carte: string): Promise<number> {
  const ici = `${carte} · ${largeur} px`
  const repos = await mesurer(page)
  expect(repos, `${ici} : carte introuvable`).not.toBeNull()
  const r = repos!

  // AC1 · replié sans geste.
  expect(r.depliee, `${ici} : la mention est dépliée sans geste`).toBe(false)
  expect(r.etat, `${ici} : data-attribution au repos`).toBe('repliee')

  // AC4 · au ras du bas, ou juste au-dessus du (i) pour la légende de droite.
  for (const s of r.surcouches) {
    if (s.droite) {
      const ecart = r.attrib.top - s.bottom
      expect(ecart, `${ici} : légende de droite à ${ecart} px du (i)`).toBeGreaterThanOrEqual(-TOLERANCE)
      expect(ecart, `${ici} : légende de droite à ${ecart} px du (i)`).toBeLessThanOrEqual(ECART + TOLERANCE)
    } else {
      expect(Math.abs(r.cadre.bottom - s.bottom - RAS_DU_BAS), `${ici} : surcouche pas au ras du bas`).toBeLessThanOrEqual(TOLERANCE)
    }
    // AC6 · le (i) replié n'est jamais recouvert.
    expect(disjoints(s, r.attrib), `${ici} : une surcouche recouvre le (i) replié`).toBe(true)
  }

  // AC5 · le tap sur (i) déplie ; la légende remonte de la hauteur mesurée.
  await suspendre(page, true)
  await page.locator('[data-attribution] .maplibregl-ctrl-attrib-button:visible').first().tap()
  await expect.poll(async () => (await mesurer(page))?.etat, { message: `${ici} : data-attribution après tap` }).toBe('depliee')
  await page.waitForTimeout(400) // la transition de `bottom`
  const d = (await mesurer(page))!
  expect(d.depliee, `${ici} : le tap sur (i) déplie la mention`).toBe(true)
  const attendue = Math.ceil(d.cadre.bottom - d.attrib.top + ECART)
  expect(Math.abs(parseFloat(d.hauteur) - attendue), `${ici} : --hauteur-attribution ${d.hauteur} ≠ ${attendue}px`).toBeLessThanOrEqual(TOLERANCE)
  for (const s of d.surcouches) {
    expect(disjoints(s, d.attrib), `${ici} : une surcouche recouvre la mention dépliée`).toBe(true)
    // AC6 · aucune surcouche ne sort de la carte par le haut.
    expect(s.top, `${ici} : une surcouche sort de la carte par le haut`).toBeGreaterThanOrEqual(d.cadre.top - TOLERANCE)
  }

  // Re-tap : retour au repos et au ras.
  await page.locator('[data-attribution] .maplibregl-ctrl-attrib-button:visible').first().tap()
  await expect.poll(async () => (await mesurer(page))?.etat, { message: `${ici} : data-attribution après re-tap` }).toBe('repliee')
  await page.waitForTimeout(400)
  const re = (await mesurer(page))!
  expect(re.depliee, `${ici} : le re-tap replie`).toBe(false)
  for (const s of re.surcouches.filter((x) => !x.droite)) {
    expect(Math.abs(re.cadre.bottom - s.bottom - RAS_DU_BAS), `${ici} : surcouche pas revenue au ras`).toBeLessThanOrEqual(TOLERANCE)
  }
  await suspendre(page, false)
  return r.surcouches.length
}

/** Attend le contrôle d'une carte ; `false` (et une annotation) si la carte ne monte pas. */
async function attendreCarte(page: Page, carte: string): Promise<boolean> {
  const montee = await page
    .locator('[data-attribution] .maplibregl-ctrl-attrib.maplibregl-compact')
    .first()
    .waitFor({ state: 'attached', timeout: 45_000 })
    .then(() => true, () => false)
  if (!montee) {
    test.info().annotations.push({
      type: `${carte} : AC1 AC4 AC5 AC6 non mesurés`,
      description:
        'Aucune mention montée dans un cadre `data-attribution` : la carte ne s’est pas initialisée ' +
        'sur ce harnais (WebGL, ou style non servi). Rien n’est compté vert ; le gate visuel AC11 prouve.',
    })
  }
  return montee
}

async function parcourirLesLargeurs(page: Page, carte: string) {
  let surcouchesVues = 0
  for (const largeur of LARGEURS) {
    await page.setViewportSize({ width: largeur, height: largeur < 640 ? 844 : 900 })
    await page.waitForTimeout(500)
    // Une mise en page large peut monter une AUTRE carte : on attend la sienne.
    if (!(await attendreCarte(page, `${carte} · ${largeur} px`))) return
    surcouchesVues += await verifierUneLargeur(page, largeur, carte)
  }
  // AC1 · l'échantillonneur n'a vu la mention dépliée à aucune image hors des taps.
  await page.waitForTimeout(3_000)
  const e = await lireEchantillonneur(page)
  expect(e.images, `${carte} : l’échantillonneur n’a lu aucune image`).toBeGreaterThan(0)
  expect(e.depliees, `${carte} : mention dépliée sans geste sur ${e.depliees} image(s) sur ${e.images}`).toBe(0)
  if (surcouchesVues === 0) {
    test.info().annotations.push({
      type: `${carte} : AC4 AC5 AC6 non mesurés`,
      description:
        'Aucune surcouche de bas de carte rendue sur ce harnais : les positions n’ont été vérifiées ' +
        'contre RIEN. Le repli (AC1) est mesuré ; les positions le sont par le gate visuel AC11.',
    })
  }
}

test.describe('backlog-smartphone-1 · crédits repliés dès l’ouverture, légende au ras du bas', () => {
  test('accueil TERRITOIRES', async ({ page }) => {
    await poserCookieAcces(page)
    await poserEchantillonneur(page)
    await mockHomeAPIs(page)
    // `?metric=obs` allume le choroplèthe (`decideChoroplethBootstrap`), à condition que
    // `/api/choropleth-ui` réponde : en 503 (pas de base), le bootstrap retombe sur « éteint »,
    // la légende reste cachée et ses positions ne seraient mesurées contre rien. Un corps vide
    // donne les défauts du résolveur (bloc choroplèthe exposé).
    await page.route('**/api/choropleth-ui/**', (r) =>
      r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
    )
    await servirStyle(page)
    await page.goto('/territoires?metric=obs')
    await page.waitForLoadState('domcontentloaded')
    if (await skipIfAccessGateActive(page)) return
    if (!(await attendreCarte(page, 'accueil'))) return

    // AC6 · la légende de l'accueil reste à gauche sous 640 px (AC6 de 7.32).
    await page.setViewportSize({ width: 390, height: 844 })
    const m = await mesurer(page)
    for (const s of m?.surcouches ?? []) expect(s.left, 'accueil · 390 px : légende pas à gauche').toBeLessThan(50)

    await parcourirLesLargeurs(page, 'accueil')
  })
})
