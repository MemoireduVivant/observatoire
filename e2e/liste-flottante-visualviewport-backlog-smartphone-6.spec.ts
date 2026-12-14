// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-smartphone-6-liste-flottante-visualviewport` : AC4, AC5, AC6.
 *
 * Les listes portalisées de la barre de filtres d'une fiche territoire (grand gabarit) :
 * « Toutes les familles » (`CustomSelect`) et « Rechercher une espèce » (`SpeciesAutocomplete`).
 * API bouchonnées par `page.route`, sans base, projet `chromium`.
 *
 * ── Ce qu'elle prouve ────────────────────────────────────────────────────────
 *   - AC4 (négatif visuel) : à 1280 × 800, à la souris, la boîte de chaque liste (x, y, largeur)
 *     est celle du code d'avant la story, à 1 px près, et ne porte aucun `transform`.
 *   - AC5 : à 1024 × 520 puis 1280 × 600, un champ placé dans la moitié basse ouvre sa liste vers
 *     le haut, la liste tient dans le viewport et sa dernière option s'atteint en la faisant défiler.
 *   - AC6 : un `visualViewport` simulé (redéfini par `addInitScript`) qui rétrécit, liste ouverte,
 *     replace la liste dans la vue simulée.
 *
 * ⚠️ AC6 prouve le CÂBLAGE, pas le clavier : Chromium ne sait pas ouvrir un clavier virtuel.
 * Seul le gate sur tablette (AC7, manuel) prouve qu'une liste reste visible au-dessus du clavier.
 *
 * ── Relevés du code d'avant (commit 4fca0943, même harnais) ──────────────────
 *   1280 × 800, mocks par défaut :
 *     familles  : liste x 972,8, y 467, largeur 178,6 (vers le bas)
 *     espèces   : liste x 205,4, y 417, largeur 320 (vers le bas)
 *   AC5, champ placé 20 px sous la moitié, jeu de 40 espèces et 40 familles (y de la liste, bas) :
 *     1024 × 520, champ à 279,8 :
 *       familles : vers le bas, 321,8 → 579,8, déborde de 59,8 px ; dernière option 526,8 → 570,8, hors écran
 *       espèces  : vers le bas, 321,8 → 638,8, déborde de 118,8 px ; dernière option 580,3 → 633,8, hors écran
 *     1280 × 600, champ à 320 :
 *       familles : vers le haut, 58 → 316, tenait déjà (l'ancienne règle remontait au-delà de 280 px)
 *       espèces  : vers le bas, 362 → 679, déborde de 79 px ; dernière option 620,5 → 674, hors écran
 *   AC6 : la liste restait sous la vue simulée (familles 467 → 529 pour une vue qui s'arrête à 483).
 */
import { test, expect, type Page } from '@playwright/test'
import { mockTerritoireAPIs, MOCK_ZONE_CODE, MOCK_ZONE_NOM } from './helpers/mock-api'
import { memeChemin } from './helpers/memeChemin'

test.describe.configure({ timeout: 180_000 })

const TYPE = 'znieff'
const URL_FICHE = `/territoire/${TYPE}/${MOCK_ZONE_CODE}`

/** Un jeu assez long pour que les deux listes atteignent leur hauteur maximale (AC5). */
const N = 40
const taxon = (i: number) => {
  const cd = String(5000 + i)
  const n = String(i).padStart(2, '0')
  return {
    'Cd Nom': cd, 'CD REF (taxonomie)': cd,
    'Nom Valide': `Turdus exemplum${n}`, 'Nom Complet': `Turdus exemplum${n} L.`, 'Nom Vern': `Grive ${n}`,
    'Group1 Inpn': 'Oiseaux', 'Group2 Inpn': 'Passereaux', 'Group3 Inpn': '',
    'Ordre': 'Passeriformes', 'Famille': `Exemplidae${n}`, 'Classe': 'Aves',
    'Phylum': 'Chordata', 'Regne': 'Animalia',
    'Rang': '', 'Sous Famille': '', 'Tribu': '', 'URL': '', 'Gbif Id': '',
    'Afficher Niveau': '', 'Afficher Niveau good': '', 'Habitat': '',
  }
}
const LONGUE_TAXONOMIE = Array.from({ length: N }, (_, i) => taxon(i + 1))
const LONGUE_SYNTHESE = LONGUE_TAXONOMIE.map((t, i) => ({
  'Insee (Synthese!Insee)': MOCK_ZONE_CODE, 'An Obs': 2023, 'Cd Ref': t['Cd Nom'], 'Nb Obs': 10 + i,
}))

async function charger(page: Page, longue: boolean): Promise<string | null> {
  await mockTerritoireAPIs(page, TYPE, MOCK_ZONE_CODE)
  if (longue) {
    // La DERNIÈRE route enregistrée l'emporte (Playwright) : ces deux-là remplacent les mocks par défaut.
    const sur = (ep: string) => (u: URL) => memeChemin(u, `/api/territoires/${ep}`) && u.searchParams.get('code') === MOCK_ZONE_CODE
    await page.route((u) => sur('taxonomie')(new URL(u)), (r) => r.fulfill({ json: LONGUE_TAXONOMIE }))
    await page.route((u) => sur('synthese')(new URL(u)), (r) => r.fulfill({ json: LONGUE_SYNTHESE }))
  }
  await page.goto(URL_FICHE)
  await page.waitForLoadState('domcontentloaded')
  if (new URL(page.url()).pathname.startsWith('/acces')) {
    return 'barrière site_access active : poser le cookie obs_access (storageState), cf. e2e/README.md'
  }
  await expect(page.getByText(MOCK_ZONE_NOM).first()).toBeVisible({ timeout: 60_000 })
  await expect(familles(page)).toBeVisible({ timeout: 30_000 })
  await attendreStable(page)
  return null
}

/**
 * La fiche se met en place encore après l'apparition du champ (graphiques qui se montent : le
 * champ glisse de 437 à 425 px, et un clic trop tôt faisait défiler la page). On attend que le
 * champ et le défilement ne bougent plus sur trois relevés espacés de 300 ms.
 */
async function attendreStable(page: Page) {
  let avant = ''
  let stables = 0
  for (let i = 0; i < 60 && stables < 3; i++) {
    await page.waitForTimeout(300)
    const b = await familles(page).boundingBox()
    const now = `${b?.x}|${b?.y}|${await page.evaluate(() => window.scrollY)}|${await page.evaluate(() => document.documentElement.scrollHeight)}`
    stables = now === avant ? stables + 1 : 0
    avant = now
  }
}

const familles = (page: Page) => page.getByRole('combobox', { name: 'Toutes les familles' })
const especes = (page: Page) => page.getByRole('button', { name: /Rechercher une espèce/ })

interface Boite { x: number; y: number; w: number; h: number; bas: number; transform: string; bottom: string }

/** La liste portalisée ouverte : le dernier enfant de `body` en `fixed` au `z-index` 99999. */
function lireBoite(page: Page): Promise<Boite | null> {
  return page.evaluate(() => {
    const d = Array.from(document.querySelectorAll<HTMLElement>('body > div'))
      .filter((e) => e.style.position === 'fixed' && e.style.zIndex === '99999')
      .pop()
    if (!d) return null
    const r = d.getBoundingClientRect()
    return { x: r.x, y: r.y, w: r.width, h: r.height, bas: r.bottom, transform: d.style.transform, bottom: d.style.bottom }
  })
}

/** Fait défiler la liste ouverte jusqu'en bas ; rend le rectangle de sa dernière option. */
function derniereOption(page: Page): Promise<{ haut: number; bas: number } | null> {
  return page.evaluate(() => {
    const d = Array.from(document.querySelectorAll<HTMLElement>('body > div'))
      .filter((e) => e.style.position === 'fixed' && e.style.zIndex === '99999')
      .pop()
    const defile = d?.querySelector<HTMLElement>('.overflow-y-auto')
    if (!defile) return null
    defile.scrollTop = defile.scrollHeight
    const boutons = defile.querySelectorAll('button')
    const r = boutons[boutons.length - 1]?.getBoundingClientRect()
    return r ? { haut: r.top, bas: r.bottom } : null
  })
}

/** Place le haut du champ à `cible` px du haut du viewport, en faisant défiler la page. */
async function placerChamp(page: Page, champ: ReturnType<typeof familles>, cible: number): Promise<number> {
  for (let i = 0; i < 3; i++) {
    const b = await champ.boundingBox()
    if (!b) throw new Error('champ introuvable')
    if (Math.abs(b.y - cible) < 1) return b.y
    await page.evaluate((dy) => window.scrollBy(0, dy), b.y - cible)
    await page.waitForTimeout(150)
  }
  return (await champ.boundingBox())!.y
}

async function fermer(page: Page) {
  await page.keyboard.press('Escape')
  await page.mouse.click(2, 2)
  await page.waitForTimeout(150)
}

// ─── AC4 : la souris ne voit aucune différence ─────────────────────────────────

const AVANT_1280x800 = {
  familles: { x: 972.78, y: 467, w: 178.59 },
  especes: { x: 205.38, y: 417, w: 320 },
}

test('AC4 · 1280 × 800 : les listes s\'ouvrent où elles s\'ouvraient avant la story', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const raison = await charger(page, false)
  test.skip(raison !== null, raison ?? '')

  for (const [nom, champ] of [['familles', familles(page)], ['especes', especes(page)]] as const) {
    await champ.click()
    await page.waitForTimeout(250)
    const b = await lireBoite(page)
    expect(b, `${nom} : liste ouverte`).not.toBeNull()
    const avant = AVANT_1280x800[nom]
    expect(Math.abs(b!.x - avant.x), `${nom} : x ${b!.x} contre ${avant.x}`).toBeLessThanOrEqual(1)
    expect(Math.abs(b!.y - avant.y), `${nom} : y ${b!.y} contre ${avant.y}`).toBeLessThanOrEqual(1)
    expect(Math.abs(b!.w - avant.w), `${nom} : largeur ${b!.w} contre ${avant.w}`).toBeLessThanOrEqual(1)
    expect(b!.transform, `${nom} : aucun transform vers le bas`).toBe('')
    await fermer(page)
  }
})

// ─── AC5 : viewport court ─────────────────────────────────────────────────────

for (const vp of [{ width: 1024, height: 520 }, { width: 1280, height: 600 }]) {
  test(`AC5 · ${vp.width} × ${vp.height} : un champ dans la moitié basse ouvre vers le haut et tient dans le viewport`, async ({ page }) => {
    await page.setViewportSize(vp)
    const raison = await charger(page, true)
    test.skip(raison !== null, raison ?? '')
    // 20 px sous la moitié : assez bas pour que le dessous manque de place (D2), et dans la zone
    // où l'ancienne règle « le haut suffit » ouvrait encore vers le bas.
    const cible = Math.round(vp.height / 2) + 20

    const releves: Array<{ nom: string; y: number; b: Boite | null; der: { haut: number; bas: number } | null }> = []
    for (const [nom, champ] of [['familles', familles(page)], ['especes', especes(page)]] as const) {
      const y = await placerChamp(page, champ, cible)
      await champ.click()
      if (nom === 'especes') {
        await page.waitForTimeout(100)
        await page.keyboard.type('Turdus')
      }
      await page.waitForTimeout(300)
      const b = await lireBoite(page)
      const der = b ? await derniereOption(page) : null
      console.log(`[AC5 ${vp.width}x${vp.height}] ${nom} champ y=${y.toFixed(1)} liste y=${b?.y.toFixed(1)} bas=${b?.bas.toFixed(1)} h=${b?.h.toFixed(1)} derniere=${JSON.stringify(der)}`)
      releves.push({ nom, y, b, der })
      await fermer(page)
    }

    for (const { nom, y, b, der } of releves) {
      expect(y, `${nom} : champ dans la moitié basse`).toBeGreaterThan(vp.height / 2)
      expect(b, `${nom} : liste ouverte`).not.toBeNull()
      expect(b!.bas, `${nom} : la liste est au-dessus du champ`).toBeLessThanOrEqual(y)
      expect(b!.y, `${nom} : haut de la liste dans le viewport`).toBeGreaterThanOrEqual(0)
      expect(b!.bas, `${nom} : bas de la liste dans le viewport`).toBeLessThanOrEqual(vp.height)
      expect(b!.bottom, `${nom} : jamais posée par bottom (D3)`).toBe('')
      expect(der, `${nom} : dernière option rendue`).not.toBeNull()
      expect(der!.haut, `${nom} : dernière option atteignable`).toBeGreaterThanOrEqual(0)
      expect(der!.bas, `${nom} : dernière option atteignable`).toBeLessThanOrEqual(vp.height)
    }
  })
}

// ─── AC6 : viewport visuel simulé ─────────────────────────────────────────────

/**
 * Simule le clavier : la vraie `window.visualViewport` reçoit une hauteur propre (une propriété
 * d'instance masque l'accesseur du prototype), puis un `resize`. ⚠️ Pas un objet factice entier
 * posé par `addInitScript` : il manquait `pageTop`, et une bibliothèque de la page faisait alors
 * défiler la fiche (champ relevé à y = 0 au premier essai).
 */
function simulerHauteurVisible(page: Page, hauteur: number | null) {
  return page.evaluate((h) => {
    const vv = window.visualViewport
    if (!vv) throw new Error('visualViewport absent')
    if (h === null) delete (vv as unknown as Record<string, unknown>).height
    else Object.defineProperty(vv, 'height', { configurable: true, get: () => h })
    vv.dispatchEvent(new Event('resize'))
  }, hauteur)
}

test('AC6 · un visualViewport qui rétrécit, liste ouverte, la replace dans la vue simulée', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  const raison = await charger(page, false)
  test.skip(raison !== null, raison ?? '')

  for (const [nom, champ] of [['familles', familles(page)], ['especes', especes(page)]] as const) {
    await champ.click()
    await page.waitForTimeout(250)
    const avant = await lireBoite(page)
    const y = (await champ.boundingBox())!.y
    expect(avant, `${nom} : liste ouverte`).not.toBeNull()
    expect(avant!.y, `${nom} : vers le bas avant la simulation`).toBeGreaterThan(y)
    // « Clavier » : la vue visible s'arrête 20 px sous le champ.
    const basVue = Math.round(y + 58)
    await simulerHauteurVisible(page, basVue)
    await page.waitForTimeout(250)
    const apres = await lireBoite(page)
    console.log(`[AC6] ${nom} champ y=${y.toFixed(1)} vue bas=${basVue} avant y=${avant!.y.toFixed(1)} après y=${apres?.y.toFixed(1)} bas=${apres?.bas.toFixed(1)}`)
    expect(apres, `${nom} : toujours ouverte`).not.toBeNull()
    expect(apres!.bas, `${nom} : replacée au-dessus du champ, dans la vue simulée (bas ${basVue})`).toBeLessThanOrEqual(y)
    expect(apres!.y, `${nom} : haut dans la vue`).toBeGreaterThanOrEqual(0)
    await simulerHauteurVisible(page, null)
    await fermer(page)
  }
})
