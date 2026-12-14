// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-smartphone-3 — sous 1024 px, Partager est une FEUILLE PLEIN ÉCRAN : `EnteteFeuille`
 * (« Partager », territoire en sous-titre), un seul corps qui défile où seuls les onglets collent,
 * un pied « Fermer » sobre, et chaque tiroir ouvre un ÉCRAN SUIVANT dans la même feuille.
 *
 * ── Ce que cette spec prouve, et que l'unitaire ne peut pas ────────────────────────────────
 * jsdom ne calcule aucun layout : la boîte de la feuille contre le viewport, le défilement réel
 * (un `overflow-y` calculé, pas une classe), le collage de la barre d'onglets après défilement,
 * l'absence de `transform` une fois l'entrée de l'écran suivant finie, le QR code visible sans
 * recouvrement, et le cycle de Tab dans un seul `FocusLock`.
 *
 * ── Les deux surfaces, et pourquoi le territoire peut être « non mesuré » ici ──────────────
 * Fiche espèce : servie par le cookie de contournement (`OBS_E2E_BYPASS_SECRET`). Fiche
 * territoire : le partage y est coupé par `DEFAULT_ADMIN_CONFIG` sur le serveur SANS base de la
 * CI ; il n'existe que sous `?preview=`, sur le serveur bac à sable. Quand le déclencheur
 * n'apparaît pas, le test sort en `skip` NOMMÉ « non mesuré », jamais en vert muet, et le
 * territoire est mesuré par `e2e/preview/modale-partager-territoire-28-3-5.spec.ts`, réécrit au
 * même contrat avec les mêmes sondes (`_fixtures/feuillePartager.ts`).
 *
 * ⛔ Les onglets bêta (PDF, Fiche synthèse) ne sont pas servis ici (INV-001, serveur nu) : ils se
 * mesurent en local avec `BETA_PDF=1 BETA_FICHE_SYNTHESE=1` (AC11, journal de développement).
 * ⛔ `collectOverflowers(page)` est appelé NU (rideau R4 de `overflowDetecteurCablage.test.ts`).
 * ⛔ Un seul `goto` par test : le serveur E2E est un `next dev`, chaque visite paie sa compilation.
 */
import { test, expect, type Locator, type Page } from '@playwright/test'
import { collectOverflowers, formaterCoupables } from './_fixtures/overflow'
import { ROUTES_VISITEUR, raisonDeSkip, type RouteVisiteur } from './_fixtures/routes'
import { attendreAnimations, defilerCorpsEnBas, sonderFeuille, verifierBarreCollee, verifierFeuille } from './_fixtures/feuillePartager'

test.describe.configure({ timeout: 120_000 })

const SURFACES: ReadonlyArray<{ route: RouteVisiteur; declencheur: (p: Page) => Locator }> = [
  { route: ROUTES_VISITEUR.find((r) => r.id === 'fiche-espece')!, declencheur: (p) => p.getByRole('button', { name: 'Partager cette fiche' }) },
  { route: ROUTES_VISITEUR.find((r) => r.id === 'fiche-territoire')!, declencheur: (p) => p.getByTitle('Partager / Exporter') },
]

/** Prépare la surface et ouvre la feuille, ou sort en `skip` nommé si la surface ne monte pas. */
async function ouvrir(page: Page, surface: (typeof SURFACES)[number]) {
  const skip = raisonDeSkip(surface.route)
  test.skip(skip !== null, skip ?? '')
  await surface.route.preparer(page)
  test.skip(page.url().includes('/acces'), `non mesuré : ${surface.route.libelle} redirigée vers /acces (site_access)`)
  const declencheur = surface.declencheur(page).first()
  const present = await declencheur.waitFor({ state: 'visible', timeout: 8_000 }).then(() => true, () => false)
  test.skip(
    !present,
    `non mesuré : aucun bouton de partage sur ${surface.route.libelle} (partage coupé sans base ; ` +
      'mesuré par e2e/preview/modale-partager-territoire-28-3-5.spec.ts)',
  )
  await declencheur.click()
  const dialog = page.getByRole('dialog').first()
  await expect(dialog).toBeVisible()
  await attendreAnimations(dialog)
  return dialog
}

for (const surface of SURFACES) {
  test.describe(surface.route.libelle, () => {
    test('à 390 : feuille plein écran, un seul défilement, écran suivant et QR code', async ({ page }) => {
      const dialog = await ouvrir(page, surface)

      // ── AC2, AC3, AC4, AC12 — la feuille au repos ─────────────────────────────────────
      verifierFeuille(await sonderFeuille(page))
      const croix = (await page.getByRole('button', { name: 'Fermer le partage' }).boundingBox())!
      expect(croix.width, 'X sous 44 px').toBeGreaterThanOrEqual(44)
      expect(croix.height, 'X sous 44 px').toBeGreaterThanOrEqual(44)

      // ── AC8 — le pied sobre ───────────────────────────────────────────────────────────
      const pied = page.getByTestId('share-sheet-footer').getByRole('button', { name: 'Fermer' })
      const mesurePied = await pied.evaluate((b) => ({
        h: b.getBoundingClientRect().height,
        bas: b.getBoundingClientRect().bottom,
        fond: getComputedStyle(b).backgroundImage,
      }))
      expect(mesurePied.h, 'pied sous 44 px').toBeGreaterThanOrEqual(44)
      expect(mesurePied.fond, 'pied en dégradé').toBe('none')
      expect(mesurePied.bas, 'le pied sort par le bas').toBeLessThanOrEqual(page.viewportSize()!.height)

      // ── AC4 — onglet Données : toujours un seul défilement ────────────────────────────
      const donnees = dialog.getByRole('button', { name: 'Données', exact: true })
      if (await donnees.count()) {
        await donnees.click()
        verifierFeuille(await sonderFeuille(page))
        await dialog.getByRole('button', { name: 'Partager', exact: true }).click()
      }

      // ── AC6, AC7 — l'écran suivant ────────────────────────────────────────────────────
      const tiroirs = page.getByTestId('partager-tiroirs').getByRole('button')
      const n = await tiroirs.count()
      expect(n, 'aucun tiroir rendu : la mesure serait verte et vide').toBeGreaterThan(0)
      const qr = page.getByRole('button', { name: /QR code et réseaux sociaux/ })
      const tiroir = (await qr.count()) ? qr.first() : tiroirs.first()
      await tiroir.scrollIntoViewIfNeeded()
      const scrollAvant = await page.getByTestId('share-feuille-corps').evaluate((c) => c.scrollTop)
      await tiroir.tap()

      const ecran = page.getByTestId('feuille-niveau-2')
      await expect(ecran).toBeVisible()
      await attendreAnimations(ecran)
      const m = await ecran.evaluate((e) => {
        const r = e.getBoundingClientRect()
        const cs = getComputedStyle(e)
        const svg = e.querySelector('svg[height="120"]')
        const rq = svg?.getBoundingClientRect()
        const entete = e.querySelector('h2')!.closest('div')!.getBoundingClientRect()
        const auCentre = rq ? document.elementFromPoint(rq.x + rq.width / 2, rq.y + rq.height / 2) : null
        return {
          rect: [r.x, r.y, r.width, r.height],
          transform: cs.transform,
          translate: cs.translate,
          role: e.getAttribute('role'),
          focus: document.activeElement === e,
          premierBouton: (e.querySelector('button')?.textContent ?? '').trim(),
          auCentreDeLEcran: e.contains(document.elementFromPoint(innerWidth / 2, innerHeight / 2)),
          qr: rq ? { haut: rq.top, bas: rq.bottom, sousEntete: rq.top >= entete.bottom - 0.5, centreEstLeQr: !!auCentre && svg!.contains(auCentre) } : null,
        }
      })
      const vp = page.viewportSize()!
      expect(Math.abs(m.rect[2] - vp.width), `écran suivant ${m.rect}`).toBeLessThanOrEqual(1)
      expect(Math.abs(m.rect[3] - vp.height), `écran suivant ${m.rect}`).toBeLessThanOrEqual(1)
      expect(m.transform, 'transform résiduel sur l’écran suivant').toBe('none')
      expect(m.translate, 'translate résiduel sur l’écran suivant').toBe('none')
      expect(m.role, 'l’écran suivant est un dialog').toBeNull()
      expect(m.focus, 'le focus n’est pas sur l’écran suivant').toBe(true)
      expect(m.premierBouton).toBe('Retour')
      expect(m.auCentreDeLEcran, 'le premier niveau perce sous l’écran suivant').toBe(true)
      await expect(ecran.getByRole('button', { name: /Fermer|Terminé/ })).toHaveCount(0)
      if (await qr.count()) {
        expect(m.qr, 'QR code absent de son tiroir').not.toBeNull()
        expect(m.qr!.sousEntete, 'le QR passe sous l’en-tête').toBe(true)
        expect(m.qr!.bas, 'le QR sort par le bas').toBeLessThanOrEqual(vp.height)
        expect(m.qr!.centreEstLeQr, 'un autre élément recouvre le QR').toBe(true)
      } else {
        test.info().annotations.push({ type: 'non mesuré', description: 'QR code : tiroir absent de la composition servie' })
      }

      // Tab ne quitte jamais l'écran suivant (un seul FocusLock, premier niveau inerte).
      for (let i = 0; i < 10; i++) {
        await page.keyboard.press('Tab')
        expect(await ecran.evaluate((e) => e.contains(document.activeElement)), `Tab n° ${i + 1} sort de l’écran`).toBe(true)
      }
      const c1 = await collectOverflowers(page)
      expect(c1, `débordement, écran suivant ouvert :\n${formaterCoupables(c1)}`).toEqual([])

      // « Retour » : même position de défilement, focus sur le bouton du tiroir.
      await ecran.getByRole('button', { name: 'Retour' }).tap()
      await expect(ecran).toBeHidden()
      expect(await page.getByTestId('share-feuille-corps').evaluate((c) => c.scrollTop)).toBe(scrollAvant)
      await expect(tiroir).toBeFocused()

      // Chaque tiroir ouvert, aucun débordement.
      for (let i = 0; i < n; i++) {
        await tiroirs.nth(i).tap()
        await expect(ecran).toBeVisible()
        // ⚠️ Balayer APRÈS la glissade : pendant l'entrée, l'écran est décalé vers la droite et le
        // détecteur le compterait comme un débordement (mesuré, faux rouge).
        await attendreAnimations(ecran)
        const c = await collectOverflowers(page)
        expect(c, `débordement, tiroir ${i} ouvert :\n${formaterCoupables(c)}`).toEqual([])
        await ecran.getByRole('button', { name: 'Retour' }).tap()
        await expect(ecran).toBeHidden()
      }

      // Escape : un appui ferme l'écran suivant seul, le suivant ferme la feuille.
      await tiroir.tap()
      await expect(ecran).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(ecran).toBeHidden()
      await expect(dialog).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(dialog).toBeHidden()
    })

    test('à 768 puis en paysage 844 × 390 : feuille plein écran, onglets collés, Étage 0 sur le même plan', async ({ page }) => {
      await page.setViewportSize({ width: 768, height: 1024 })
      const dialog = await ouvrir(page, surface)
      verifierFeuille(await sonderFeuille(page))
      await expect(page.getByTestId('share-sheet-footer')).toBeVisible()

      // Paysage téléphone : gabarit `moyen`, désormais en feuille (P8-3). Le contenu y déborde :
      // c'est l'état où le seul scroller se prouve (témoin anti-vacuité).
      await page.setViewportSize({ width: 844, height: 390 })
      await expect(dialog).toBeVisible()
      verifierFeuille(await sonderFeuille(page), { corpsDoitDefiler: true })

      // AC4, AC5 — en bas du corps : la barre d'onglets reste collée sous l'en-tête, et
      // « Copier le lien » a défilé avec le contenu (P8-1 : il n'est plus collant).
      // ⚠️ Mesuré par son DÉPLACEMENT, égal au défilement : « hors du viewport » ne se vérifie que
      // si le contenu déborde de plus que la position du bouton, ce qui dépend de la composition
      // servie (la fiche espèce a moins de tiroirs que le territoire).
      const s = await sonderFeuille(page)
      const copier = dialog.getByRole('button', { name: /Copier le lien/ }).first()
      const avant = (await copier.boundingBox())!.y
      const bas = await defilerCorpsEnBas(page)
      expect(bas.scrollTop, 'le corps n’a pas défilé').toBeGreaterThan(0)
      verifierBarreCollee(bas, s.basEntete)
      const apres = (await copier.boundingBox())!.y
      expect(Math.abs(avant - bas.scrollTop - apres), '« Copier le lien » est resté collé au lieu de défiler').toBeLessThanOrEqual(1)
    })
  })
}

test.describe('AC1 négatif — à 1280 px, la modale du bureau n’a pas bougé', () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false })

  test(`${SURFACES[0].route.libelle} : modale centrée, titre complet, tiroirs en place, Étage 0 collant, sans pied`, async ({ page }) => {
    const dialog = await ouvrir(page, SURFACES[0])
    const panneau = page.locator('.sidebar-overlay-solid').filter({ has: page.getByTestId('share-tab-content') }).first()
    const m = await panneau.evaluate((p) => {
      const r = p.getBoundingClientRect()
      return { haut: r.top, bas: innerHeight - r.bottom, rayon: getComputedStyle(p).borderTopLeftRadius }
    })
    expect(m.bas, 'la modale touche le bas').toBeGreaterThan(1)
    expect(Math.abs(m.haut - m.bas), 'la modale n’est pas centrée').toBeLessThanOrEqual(2)
    expect(m.rayon).toBe('24px')
    await expect(dialog).toHaveAccessibleName(/^Partager \/ Exporter/)
    await expect(page.getByTestId('share-sheet-footer')).toHaveCount(0)
    await expect(page.getByTestId('share-feuille-corps')).toHaveCount(0)
    const etage0 = page.getByTestId('partager-body').locator(':scope > div').first()
    expect(await etage0.evaluate((e) => getComputedStyle(e).position)).toBe('sticky')
    await page.getByTestId('partager-tiroirs').getByRole('button').first().click()
    await expect(page.getByTestId('feuille-niveau-2')).toHaveCount(0)
  })
})
