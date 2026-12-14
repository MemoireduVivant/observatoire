// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-3.5 — la modale « Partager / Exporter » en FEUILLE, côté TERRITOIRE, sur un vrai
 * navigateur. Pendant fiche espèce : `e2e/mobile/modale-partager-28-3-5.spec.ts`.
 *
 * ⚠️ Revirement daté (backlog-smartphone-3, 2026-10-08, P8-1 à P8-5, P6-1) : sous 1024 px, la
 * feuille n'est plus BASSE et plafonnée à 85 % mais PLEIN ÉCRAN ; la rangée de filtres n'est plus
 * bornée (elle vit dans le seul corps qui défile) ; le tap hors feuille n'existe plus (la feuille
 * couvre tout) ; le second niveau est un ÉCRAN SUIVANT ; l'AC négatif passe de 768 à 1024 px. Le
 * premier test est réécrit à ce contrat avec les sondes de `../mobile/_fixtures/feuillePartager.ts`,
 * les mêmes que la spec mobile de la story ; ce qui suit garde le contexte de 28-3.5.
 *
 * ── Pourquoi ce fichier vit dans `e2e/preview/` (story `backlog-e2e-reprise-5-mobile-responsive`) ──
 * Les deux tests ci-dessous vivaient dans `e2e/mobile/`, sur le serveur de la suite principale.
 * Ils y sont rouges depuis BAS-1 (2026-09-03), et ce n'est pas une affaire de géométrie : le
 * partage territoire est coupé par `DEFAULT_ADMIN_CONFIG` (`features.share: false`), la suite
 * tourne sans base, et `?preview=` n'y est opérant que sous `SANDBOX_ADMIN_ENABLED`. Le bouton
 * « Partager / Exporter » n'existait donc pas ; les deux tests attendaient 30 s un déclencheur
 * absent (mesuré le 2026-10-05). Même cause, même remède que la story
 * `backlog-e2e-reprise-1-preview-inerte` : le serveur bac à sable, où `withCleanPreview` allume
 * le partage. Le test fiche reste dans `e2e/mobile/` : il exige le cookie de contournement, que
 * ce serveur ne porte pas (voir `playwright.preview.config.ts`).
 *
 * ⚠️ **Le doigt est posé par `test.use`, pas par un projet.** `playwright.preview.config.ts` n'a
 * qu'un projet `chromium` ; le projet `mobile` de la suite principale ne se recopie pas ici
 * (rideau R1 de `projets-playwright.guard.test.ts`). Les quatre options ci-dessous sont celles
 * du projet `mobile`, et ce sont elles qui comptent pour la feuille : largeur, `isMobile`,
 * `hasTouch` (donc `(pointer: coarse)`).
 *
 * ── Ce que cette spec prouve, et que les tests unitaires ne peuvent pas prouver ──────────
 * jsdom ne calcule aucun layout : il ne sait rien de l'ancrage au bas du viewport, de la
 * hauteur réelle d'une feuille `max-h-[85dvh]`, du budget de chrome, ni des contextes
 * d'empilement. Voir l'en-tête du pendant fiche pour le détail des quatre risques de 28-3.5.
 *
 * ⛔ `collectOverflowers(page)` est appelé NU : `overflowDetecteurCablage.test.ts` (rideau R4)
 * n'autorise qu'un seul fichier du dépôt à lui passer un second argument.
 *
 * ⚠️ **Les tiroirs sont DÉPLIÉS avant le balayage de débordement.** Un balayage tiroirs repliés
 * est vert et VIDE : les 1 140 px de dépassement mesurés en T0 n'existent qu'à l'état déplié.
 *
 * ⛔ **Les onglets bêta ne sont PAS couverts ici** : ce serveur ne pose aucun `BETA_*`, et le gate
 * est fail-safe OFF (INV-001). Leur empilement (D13) se prouve unitairement.
 */
import { test, expect, type Page } from '@playwright/test'
import { collectOverflowers, formaterCoupables } from '../mobile/_fixtures/overflow'
import { mockTerritoireAPIs, MOCK_ZONE_CODE, MOCK_ZONE_NOM, withCleanPreview } from '../helpers/mock-api'
import { attendreAnimations, defilerCorpsEnBas, sonderFeuille, verifierBarreCollee, verifierFeuille } from '../mobile/_fixtures/feuillePartager'

test.describe.configure({ timeout: 120_000 })

test.use({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2,
})

/** La fiche territoire du harnais : celle de `ROUTES_VISITEUR` (`fiche-territoire`). */
const URL_TERRITOIRE = `/territoire/znieff/${MOCK_ZONE_CODE}`

/**
 * ⛔ **SEPT filtres actifs, posés par l'URL, et c'est la correction la plus importante qu'ait
 * apportée la revue adverse de cette story.** L'AC12 bis, celui que la story désigne comme « le
 * vrai gain », était enfermé dans un `if (await bandeau.count())` qui valait **zéro** : la route
 * territoire navigue vers `/territoire/znieff/<code>` **sans aucun paramètre**, donc
 * `hasActiveFilters` est faux (`ShareContext`), donc `shareMode` bascule sur `'full'`, donc le
 * bandeau de pastilles n'est **jamais rendu**, et tout le bloc était sauté **en silence**. La
 * garde censée prouver le remède mesurait le cas ZÉRO filtre. C'est très exactement le mode
 * d'échec que la story nomme deux fois (« un test qui ne mesurerait que le cas à UN filtre
 * serait vert des deux côtés du correctif », « une garde qui ne défile pas jusqu'à l'élément est
 * verte et vide »), aggravé d'un cran.
 *
 * ⛔ **SEPT, et non les « huit » de l'AC12 bis : le chiffre a été établi par la mesure, en trois
 * temps, et chaque écart a une cause nommée.** Le jeu de clés a été choisi en observant ce que le
 * store RETIENT, pas ce que l'URL propose.
 *   1. Un premier jeu mêlait quatre rangs taxonomiques (`selectedRegne`, `selectedPhylum`,
 *      `selectedClasse`, `selectedGroupe`) et n'a rendu que **4 pastilles sur 8** : le store
 *      applique un `lineageReset` — poser un rang remet à `null` les rangs voisins de la lignée
 *      (`filtersSlice`). Un seul rang taxonomique subsiste donc ici.
 *   2. Un second jeu ajoutait `selectedRedListCategory=VU` et `selectedStatutReglementaire=PN` :
 *      **6 sur 8**. Ces valeurs n'existent pas dans le jeu MOCKÉ, et le nettoyage automatique de
 *      `FilterBar` (post-`applyFiltersFromURL`) retire un filtre dont la valeur est absente des
 *      données chargées. Même sort pour `selectedGroup2`, essayé ensuite.
 *   3. Les sept ci-dessus survivent toutes, mesurées.
 * ⛔ Aucune clé de la cascade choroplèthe (`group2`, `ordre`, `famille`, `cd_ref`) : elles sont
 * interceptées AVANT la boucle générique et neutraliseraient leurs homologues `selected*`.
 *
 * ⚠️ **Le compte exact est asserté, et c'est lui qui a révélé les deux mécanismes ci-dessus.**
 * Une garde qui se serait contentée de « au moins une pastille » aurait mesuré la moitié de ce
 * qu'elle annonçait, sans jamais le dire. Sept faisaient déborder le `max-h-20` du bandeau de
 * 28-3.5 ; depuis backlog-smartphone-3 (D4), le bandeau n'est plus borné et c'est l'inverse qui se
 * prouve à bandeau chargé : aucun second ascenseur, le bandeau défile avec le corps.
 */
const FILTRES_CHARGES = new URLSearchParams({
  selectedGroupe: 'Oiseaux',
  selectedMois: '3',
  selectedAnnee: '2015',
  selectedEspece: '12345',
  selectedDate: '2020-05-03',
  anneeDebut: '2000',
  anneeFin: '2024',
}).toString()

/** Ce que le store retient réellement de l'URL ci-dessus, mesuré. Voir la docstring. */
const NB_PASTILLES_ATTENDUES = 7

/**
 * Charge la fiche territoire, partage ALLUMÉ par `withCleanPreview`, avec ou sans filtres.
 *
 * ⚠️ Ne passe PAS par `ROUTES_VISITEUR.preparer` : celui-ci navigue vers l'URL nue, et une
 * configuration passée par `?preview=` ne survit pas à une navigation qui ne la porte pas. Les
 * repères attendus sont les siens : le `<main>`, puis le nom de la zone MOCKÉE, qui ne peut
 * venir que de `/api/territoires/stats`.
 */
async function chargerTerritoire(page: Page, filtres?: string) {
  await mockTerritoireAPIs(page, 'znieff', MOCK_ZONE_CODE)
  await page.goto(withCleanPreview(filtres ? `${URL_TERRITOIRE}?${filtres}` : URL_TERRITOIRE))
  await page.waitForLoadState('domcontentloaded')
  await expect(page.getByRole('main').first()).toBeVisible({ timeout: 30_000 })
  await page.getByText(MOCK_ZONE_NOM).first().waitFor({ state: 'attached', timeout: 25_000 })
}

/** Ouvre la modale depuis la page territoire et attend qu'elle soit peinte. */
async function ouvrirDepuisTerritoire(page: Page) {
  const declencheur = page.getByTitle('Partager / Exporter').first()
  await expect(declencheur).toBeVisible({ timeout: 30_000 })
  await declencheur.click()
  const dialog = page.getByRole('dialog').first()
  await expect(dialog).toBeVisible()
  return dialog
}

/** Le panneau blanc de la feuille — ciblé depuis un enfant réel, pas par un testid de complaisance. */
function panneauDe(page: Page) {
  return page.locator('.sidebar-overlay-solid').filter({ has: page.getByTestId('share-tab-content') }).first()
}

test('feuille de partage à 390 : plein écran, un seul défilement, bandeau chargé et écran suivant', async ({ page }) => {
  await chargerTerritoire(page, FILTRES_CHARGES)

  const dialog = await ouvrirDepuisTerritoire(page)
  await attendreAnimations(dialog)
  const vp = page.viewportSize()!

  // ── AC2, AC3, AC4, AC12 (backlog-smartphone-3) — la feuille au repos, bandeau CHARGÉ ─────
  verifierFeuille(await sonderFeuille(page))

  // ── AC22 — aucun ancêtre du dialog n'est un containing block ──────────────────────────
  const ancetresFautifs = await page.evaluate(() => {
    const fautifs: string[] = []
    let el = document.querySelector('[role="dialog"]')?.parentElement ?? null
    while (el) {
      const cs = getComputedStyle(el)
      const props = [
        ['backdrop-filter', cs.backdropFilter],
        ['transform', cs.transform],
        ['filter', cs.filter],
        ['perspective', cs.perspective],
      ] as const
      for (const [nom, val] of props) {
        if (val && val !== 'none') fautifs.push(`${el.tagName}.${el.className} → ${nom}: ${val}`)
      }
      el = el.parentElement
    }
    return fautifs
  })
  expect(ancetresFautifs, `un ancêtre du dialog crée un containing block :\n${ancetresFautifs.join('\n')}`)
    .toEqual([])

  // ── AC19 — les deux cibles tactiles du chrome ────────────────────────────────────────
  const croix = (await page.getByRole('button', { name: 'Fermer le partage' }).boundingBox())!
  expect(croix.width, 'croix « Fermer » sous 44 px').toBeGreaterThanOrEqual(44)
  expect(croix.height, 'croix « Fermer » sous 44 px').toBeGreaterThanOrEqual(44)
  // ⛔ La garde de non-vacuité passe AVANT la mesure : les filtres sont posés par l'URL.
  const croixPastilles = page.getByRole('button', { name: /^Retirer le filtre/ })
  await expect(croixPastilles, 'aucune pastille de filtre : la mesure serait vide').toHaveCount(NB_PASTILLES_ATTENDUES)
  const bCroix = (await croixPastilles.first().boundingBox())!
  expect(bCroix.width, 'croix de pastille sous 24 px').toBeGreaterThanOrEqual(24)
  expect(bCroix.height, 'croix de pastille sous 24 px').toBeGreaterThanOrEqual(24)

  // ── AC4 (backlog-smartphone-3) — le bandeau CHARGÉ n'a plus de borne ni d'ascenseur ───
  // Revirement de l'AC12 bis de 28-3.5 : le bandeau vit dans le corps qui défile, sept filtres
  // poussent le contenu plus bas, sans second ascenseur. La sonde l'a déjà vérifié (aucun
  // défilant hors du corps) ; on vérifie ici qu'il n'est pas borné et qu'il est DANS le corps.
  const bandeau = page.getByTestId('share-filtres-actifs')
  const borne = await bandeau.evaluate((el) => ({
    maxH: getComputedStyle(el).maxHeight,
    overflow: getComputedStyle(el).overflowY,
    dansLeCorps: !!el.closest('[data-testid="share-feuille-corps"]'),
  }))
  expect(borne.maxH, 'le bandeau de filtres est encore borné').toBe('none')
  expect(borne.overflow, 'le bandeau de filtres défile encore seul').toBe('visible')
  expect(borne.dansLeCorps, 'le bandeau ne défile pas avec le contenu').toBe(true)

  // ── AC4, AC5 — en bas du corps, les onglets restent collés, l'Étage 0 a défilé ─────────
  const s = await sonderFeuille(page)
  const copier = dialog.getByRole('button', { name: /Copier le lien/ }).first()
  const avant = (await copier.boundingBox())!.y
  const bas = await defilerCorpsEnBas(page)
  if (bas.scrollTop > 0) {
    verifierBarreCollee(bas, s.basEntete)
    const apres = (await copier.boundingBox())!.y
    expect(Math.abs(avant - bas.scrollTop - apres), '« Copier le lien » est resté collé').toBeLessThanOrEqual(1)
  } else {
    test.info().annotations.push({ type: 'non mesuré', description: 'AC5 : le corps ne déborde pas à 390 avec ce jeu' })
  }
  await page.getByTestId('share-feuille-corps').evaluate((c) => { c.scrollTop = 0 })

  // ── AC8 — le pied sobre, entièrement dans le viewport ─────────────────────────────────
  const pied = page.getByTestId('share-sheet-footer')
  await expect(pied).toBeVisible()
  const boutonPied = pied.getByRole('button', { name: 'Fermer' })
  const mPied = await boutonPied.evaluate((b) => ({
    h: b.getBoundingClientRect().height, bas: b.getBoundingClientRect().bottom,
    droite: b.getBoundingClientRect().right, fond: getComputedStyle(b).backgroundImage,
  }))
  expect(mPied.bas, 'le pied sort par le bas du viewport').toBeLessThanOrEqual(vp.height + 1)
  expect(mPied.droite, 'le bouton du pied déborde à droite').toBeLessThanOrEqual(vp.width)
  expect(mPied.h, 'le bouton du pied est sous 44 px').toBeGreaterThanOrEqual(44)
  expect(mPied.fond, 'le pied est en dégradé').toBe('none')

  // ── AC7 — l'écran suivant couvre le VIEWPORT, sans transform résiduel ─────────────────
  const tiroir = page.getByRole('button', { name: /QR code et réseaux sociaux/ }).first()
  await expect(tiroir).toBeVisible()
  await tiroir.click()
  const niveau2 = page.getByTestId('feuille-niveau-2')
  await expect(niveau2).toBeVisible()
  await attendreAnimations(niveau2)
  const m2 = await niveau2.evaluate((e) => {
    const r = e.getBoundingClientRect()
    return { l: r.width, h: r.height, haut: r.top, transform: getComputedStyle(e).transform, role: e.getAttribute('role') }
  })
  expect(Math.abs(m2.l - vp.width), 'l’écran suivant ne fait pas la largeur du viewport').toBeLessThanOrEqual(1)
  expect(Math.abs(m2.h - vp.height), 'l’écran suivant ne fait pas la hauteur du viewport').toBeLessThanOrEqual(1)
  expect(m2.haut).toBeLessThanOrEqual(1)
  expect(m2.transform, 'transform résiduel : bloc conteneur volé à ses descendants fixed').toBe('none')
  expect(m2.role, 'l’écran suivant est un dialog').toBeNull()

  // ── AC23 (G1) — zéro coupable de débordement, CHAQUE tiroir ouvert ───────────────────
  const coupablesN2 = await collectOverflowers(page)
  expect(coupablesN2, `débordement, écran suivant ouvert :\n${formaterCoupables(coupablesN2)}`).toEqual([])
  await niveau2.getByRole('button', { name: 'Retour' }).click()
  await expect(niveau2).toBeHidden()

  const tiroirs = page.getByTestId('partager-tiroirs').getByRole('button')
  const n = await tiroirs.count()
  expect(n, 'aucun tiroir rendu : le balayage serait vert et vide').toBeGreaterThan(0)
  for (let i = 0; i < n; i++) {
    await tiroirs.nth(i).click()
    await expect(niveau2).toBeVisible()
    await attendreAnimations(niveau2)
    const c = await collectOverflowers(page)
    expect(c, `débordement, tiroir ${i} ouvert :\n${formaterCoupables(c)}`).toEqual([])
    await niveau2.getByRole('button', { name: 'Retour' }).click()
    await expect(niveau2).toBeHidden()
  }

  // ── ex-AC17 — plus de tap hors feuille : un appui en haut de l'écran ne ferme rien ─────
  // La feuille couvre le viewport (F4) : le point qui fermait hier tombe aujourd'hui sur l'en-tête.
  await page.mouse.click(vp.width / 2, 20)
  await expect(dialog).toBeVisible()
})

/**
 * backlog-smartphone-3 (P8-3) : 768 px est désormais une FEUILLE (gabarit `moyen`). L'AC négatif
 * est donc pris au premier gabarit `large`, 1024 px.
 */
test('AC négatif — à 1024 px la modale reste CENTRÉE, sans pied ni feuille', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 900 })
  await chargerTerritoire(page)

  await ouvrirDepuisTerritoire(page)
  const panneau = panneauDe(page)
  const boite = (await panneau.boundingBox())!

  // ⛔ Centrée : l'écart au bas du viewport n'est PAS nul, et il vaut l'écart au haut.
  const ecartHaut = boite.y
  const ecartBas = 900 - (boite.y + boite.height)
  expect(ecartBas, 'la modale touche le bas : elle est passée en feuille au gabarit `large`')
    .toBeGreaterThan(1)
  expect(Math.abs(ecartHaut - ecartBas), 'la modale n’est pas centrée verticalement').toBeLessThanOrEqual(2)

  // Aucun pied, aucun coin haut arrondi asymétrique.
  await expect(page.getByTestId('share-sheet-footer')).toHaveCount(0)
  const rayons = await panneau.evaluate((el) => {
    const cs = getComputedStyle(el)
    return [cs.borderTopLeftRadius, cs.borderBottomLeftRadius]
  })
  expect(rayons[0], 'coins asymétriques au gabarit `large`').toBe(rayons[1])
  expect(rayons[0], 'la modale du bureau a perdu ses coins arrondis').toBe('24px')
})
