// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * E2E de fumée du **bac à sable admin** (story `backlog-admin-01-bas-e2e-smoke`, S3-B0, AC-BAS-5).
 *
 * Parcourt le back-office comme un prospect ANONYME, sur un serveur dédié sans base
 * (`playwright.bas.config.ts`, `SANDBOX_ADMIN_ENABLED=true`). Quatre scénarios :
 *   S1 · les pages : les écrans ouverts répondent et portent le bandeau, les fermés n'apparaissent pas ;
 *   S2 · la capture : un réglage enregistré est refusé SANS ton d'erreur et part dans le lien ;
 *   S3 · le lien : « Voir le résultat » ouvre la page publique avec la couleur réglée ;
 *   S4 · la non-régression `features` : la surcharge des fiches survit à un réglage de « Présentation
 *        des fiches » (backlog-admin-14a : rejoué sur les nouvelles pages) ;
 *   S5 · le monde d'ouverture : la 307 de `/` change de cible et garde `preview=` (backlog-admin-04a) ;
 *   S6 · « Territoires » seul : l'accueil Espèces redirige, preview compris (backlog-admin-04a) ;
 *   S7 · le style de la carte voyage : l'accueil peint la rampe réglée (backlog-admin-05) ;
 *   S8 · un LOT refusé est capturé en entier : Espèces › Fiche espèce et taxon (backlog-admin-06, 14a) ;
 *   S9 · le brouillon survit au changement d'onglet : Partage, Territoires puis Espèces, un seul
 *        « Enregistrer » de la barre (backlog-admin-10, AC5, AC-BAS-5) ;
 *   S10 · un lot de deux clés part de la barre, et « Prévisualiser » l'ouvre : Boutons et filtres
 *        (backlog-admin-10, AC8, AC-BAS-5) ;
 *   S11 · un lien qui porte les règnes affichés est APPLIQUÉ par le serveur, pas rejeté en bloc
 *        (backlog-admin-04b, AC14) ;
 *   S14 · la version du logiciel est absente pour le visiteur anonyme, à l'écran comme dans la page
 *        servie (backlog-admin-22, D7) ;
 *   S15 · glisser à la souris un filtre de l'arbre est retenu, et le lien porte le nouvel ordre
 *        (backlog-bac-a-sable-admin-13, partie A) ;
 *   S16 · réordonner au clavier (Espace, flèches, Espace) est retenu et voyage, et en mode sections
 *        les flèches ne font pas sortir une ligne de sa section (backlog-bac-a-sable-admin-13, partie C) ;
 *   S17 · « Automatique » sur une base qui stocke le blanc voyage dans le lien
 *        (backlog-bac-a-sable-admin-13, partie D).
 *
 * Lancement : `npm run test:e2e:bas`. C'est la gate locale de toute story qui touche l'admin.
 *
 * ── Ce qui est simulé, et pourquoi ─────────────────────────────────────────────────────────────
 * Les deux LECTURES admin qui rendent 500 sans base (`GET /api/admin/config`, `stat-info`) sont
 * servies par `simulerLecturesAdmin` (voir `basHelpers.ts`). Les
 * ÉCRITURES ne le sont jamais : le 403 `sandbox_lecture_seule` du middleware est l'objet du test.
 * Les API publiques de la page atteinte en S3 sont servies par `mockHomeAPIs`.
 *
 * ── S2 : page → geste → effet attendu (navigation par monde, story backlog-admin-14a) ───────────
 * | Page                                   | Geste                                                   | Effet attendu              |
 * |----------------------------------------|---------------------------------------------------------|----------------------------|
 * | /admin                                 | aucun : tableau de bord (`SANS_GESTE`)                  | —                          |
 * | /admin/perimetre                       | type « Espèces » puis « Enregistrer » de la barre       | refus sans erreur, compteur + |
 * | /admin/fiches                          | Année de début à 2001, « Enregistrer »                  | refus sans erreur, compteur + |
 * | /admin/carte                           | 1er bloc du panneau Couches, « Enregistrer » de la barre | refus sans erreur, compteur + |
 * | /admin/partage                         | 1er interrupteur basculé, « Enregistrer » de la barre   | refus sans erreur, compteur + |
 * | /admin/textes                          | 1re case basculée, « Enregistrer »                      | refus sans erreur, compteur + |
 * | /admin/identite                        | titre SEO modifié, « Enregistrer » de la barre          | refus sans erreur, compteur + |
 * | /admin/couleurs                        | couleur d'accentuation, « Enregistrer » de la barre     | refus sans erreur, compteur + |
 * | /admin/territoires                     | 1er type décoché, « Enregistrer »                       | refus sans erreur, compteur + |
 * | /admin/territoires/carte-accueil       | 1er niveau de filtre décoché, « Enregistrer » de la barre | refus sans erreur, compteur + |
 * | /admin/territoires/graphiques          | 1er graphique décoché, « Enregistrer » de la barre      | refus sans erreur, compteur + |
 * | /admin/territoires/boutons-et-filtres  | 1re case basculée, « Enregistrer » de la barre          | refus sans erreur, compteur + |
 * | /admin/especes                         | 1er filtre de l'arbre et vue d'ouverture, la barre      | refus sans erreur, compteur + |
 * | /admin/especes/fiche                   | 1re action de graphique basculée, « Enregistrer »       | refus sans erreur, compteur + |
 * | /admin/especes/graphiques              | 1re visualisation décochée, « Enregistrer » de la barre | refus sans erreur, compteur + |
 * | /admin/fonctions-en-test               | 1er interrupteur basculé, « Enregistrer »               | refus sans erreur, compteur + |
 *
 * ⚠️ Carte : jusqu'à la story `backlog-admin-05`, le style choroplèthe vivait dans la table
 *    `choropleth_config`, non portable, et ce geste avait pour effet « le bandeau NOMME les
 *    palettes ». Il est devenu la clé `choropleth_style` : le geste compte, et S7 suit la rampe
 *    jusqu'à la carte publique.
 * ⚠️ L'accumulateur du bac à sable vit EN MÉMOIRE dans le layout admin : il survit à la navigation
 *    par les liens, pas à un `page.goto`. S2 part donc d'un compteur vide à chaque page, et S4
 *    navigue par la barre latérale.
 */
import { test, expect, type Page } from '@playwright/test'
import { mockHomeAPIs } from '../helpers/mock-api'
import { parsePreviewParam } from '../../src/lib/parsePreviewParam'
import { BUDGET_PARAM_URL } from '../../src/lib/previewCharge'
import {
  PAGES_OUVERTES,
  PAGES_FERMEES,
  simulerLecturesAdmin,
  bandeau,
  compteurBandeau,
  attendreLienPret,
  attendreRefusSansErreur,
  MESSAGE_REFUS_SANDBOX,
} from './basHelpers'

/**
 * Bascule la première case de l'écran. ⚠️ Plusieurs écrans portent une case `sr-only` dans un
 * `label` stylé en interrupteur : c'est le `label` qui reçoit le clic, comme pour un humain.
 */
const basculerPremiereCase = (page: Page) => page.locator('main label:has(input[type="checkbox"])').first().click()

/**
 * Bouton « Enregistrer » au nom EXACT (plusieurs écrans portent aussi « Enregistrer le … »).
 *
 * ⚠️ Hors de tout sous-arbre `inert` : l'aperçu de la page Couleurs montre un « Enregistrer » de
 * vignette (story backlog-admin-21, AC4), sous `inert`, donc absent de l'arbre d'accessibilité du
 * navigateur ; le moteur de rôles de Playwright, lui, n'applique pas `inert`.
 */
const enregistrer = (page: Page) =>
  page.getByRole('button', { name: 'Enregistrer', exact: true }).and(page.locator(':not([inert] *)'))

/**
 * Écrans ouverts SANS `h1` aujourd'hui, avec la story qui le leur donne. Le test exige l'ABSENCE
 * tant que l'écart est inscrit ici : le jour où la story le corrige, il rougit et rappelle de
 * retirer la ligne. (`/admin/editorial` en est sorti avec la story backlog-admin-14a : devenu
 * « Textes et messages », il porte son h1 et son fil d'Ariane.)
 */
const ECARTS_H1: Record<string, string> = {}

/** Écrans ouverts sans réglage à enregistrer, avec la raison : ils n'ont pas de geste en S2. */
const SANS_GESTE: Record<string, string> = {
  '/admin': 'Accueil : tableau de bord sans réglage (backlog-admin-14a, puis backlog-admin-15)',
}

type Effet = { type: 'compteur' } | { type: 'retrait-nomme'; libelle: string }
interface Geste {
  geste: (page: Page) => Promise<void>
  effet: Effet
}

/**
 * Un choix du radiogroup « Type d'application » de « Périmètre et accueil » (story backlog-admin-15 :
 * un radiogroup, plus trois boutons pressés ; la ligne « À l'ouverture » de la même carte porte
 * aussi un radio « Espèces », d'où le groupe nommé plutôt que la carte).
 */
const typeAppli = (page: Page, nom: RegExp) =>
  page.getByRole('radiogroup', { name: /Type d.application/ }).getByRole('radio', { name: nom })

/** Bascule la case et enregistre par le bouton exact : le geste de la plupart des écrans. */
const caseEtEnregistrer = async (page: Page) => {
  await basculerPremiereCase(page)
  await enregistrer(page).click()
}

const GESTES: Record<string, Geste> = {
  '/admin/perimetre': {
    geste: async (page) => {
      await typeAppli(page, /^Espèces$/).click()
      await enregistrer(page).click()
    },
    // ⚠️ Le bandeau ne NOMME pas un réglage capturé ordinaire (« Ce lien emporte 1 réglage »), il ne
    // nomme que le plus lourd au-delà du seuil ou ce qui ne voyage pas : que `app_mode` part bien
    // dans le lien est prouvé par S6 (charge lue dans la 307).
    effet: { type: 'compteur' },
  },
  '/admin/fiches': {
    geste: async (page) => {
      await page.getByLabel('Année de début par défaut').fill('2001')
      await enregistrer(page).click()
    },
    effet: { type: 'compteur' },
  },
  '/admin/carte': {
    geste: async (page) => {
      const blocs = page.getByRole('group', { name: /Blocs exposés/ })
      await blocs.locator('input[type="checkbox"]').first().click()
      // Story backlog-admin-13c : la barre enregistre la page entière.
      await enregistrer(page).click()
    },
    effet: { type: 'compteur' },
  },
  '/admin/partage': {
    geste: async (page) => {
      await page.locator('main').getByRole('switch').first().click()
      await enregistrer(page).click()
    },
    effet: { type: 'compteur' },
  },
  '/admin/textes': { geste: caseEtEnregistrer, effet: { type: 'compteur' } },
  '/admin/identite': {
    // Story backlog-admin-13a : plus de bouton par carte, la barre enregistre la page.
    geste: async (page) => {
      const carte = page.locator('.modern-card').filter({ has: page.getByRole('heading', { name: /SEO/ }) })
      await carte.locator('input[type="text"]').first().fill('Observatoire du bac à sable')
      await enregistrer(page).click()
    },
    effet: { type: 'compteur' },
  },
  '/admin/couleurs': {
    geste: async (page) => {
      // Story backlog-admin-25 (AC-BAS-5) : l'aperçu est visible et suit le brouillon, sur son
      // conteneur seul (story 21 : il porte les deux volets) ; `<html>` garde le thème enregistré.
      const scene = page.getByTestId('apercu-volets')
      await expect(scene).toBeVisible()
      const accentHtml = () =>
        page.evaluate(() => document.documentElement.style.getPropertyValue('--color-accent').trim().toLowerCase())
      const avantHtml = await accentHtml()
      await accentuation(page).fill('#c0392b')
      await expect
        .poll(() => scene.evaluate((e) => (e as HTMLElement).style.getPropertyValue('--color-accent').trim().toLowerCase()))
        .toBe('#c0392b')
      expect(await accentHtml()).toBe(avantHtml)
      await enregistrer(page).click()
    },
    effet: { type: 'compteur' },
  },
  '/admin/territoires': { geste: caseEtEnregistrer, effet: { type: 'compteur' } },
  '/admin/territoires/carte-accueil': {
    geste: async (page) => {
      const groupe = page.locator('fieldset').filter({ hasText: 'Niveaux de filtre taxonomique autorisés' })
      await groupe.locator('input[type="checkbox"]').first().click()
      // Story backlog-admin-13c : la barre enregistre la page entière.
      await enregistrer(page).click()
    },
    effet: { type: 'compteur' },
  },
  '/admin/territoires/graphiques': { geste: caseEtEnregistrer, effet: { type: 'compteur' } },
  '/admin/territoires/boutons-et-filtres': { geste: caseEtEnregistrer, effet: { type: 'compteur' } },
  '/admin/especes': {
    // Story backlog-admin-13c : une barre pour la page entière (panneau et composeur de l'arbre).
    // La case basculée est un filtre de l'arbre, la vue d'ouverture vient du composeur : un lot.
    geste: async (page) => {
      await basculerPremiereCase(page)
      await page.getByRole('radio', { name: 'Ouvrir sur « Tableau »' }).click()
      await expect(page.getByTestId('save-bar')).toContainText('2 modifications non enregistrées')
      await enregistrer(page).click()
    },
    effet: { type: 'compteur' },
  },
  '/admin/especes/fiche': {
    // Story backlog-admin-13c : les actions de la fiche sont des interrupteurs du kit.
    geste: async (page) => {
      await page.getByTestId('actions-especes-toggles').getByRole('switch').first().click()
      await enregistrer(page).click()
    },
    effet: { type: 'compteur' },
  },
  '/admin/especes/graphiques': { geste: caseEtEnregistrer, effet: { type: 'compteur' } },
  '/admin/fonctions-en-test': {
    geste: async (page) => {
      await page.getByRole('switch').first().click()
      await enregistrer(page).click()
    },
    effet: { type: 'compteur' },
  },
}

/** Story backlog-admin-25 : un réglage est un bloc `[data-reglage]` de sa section, plus une carte. */
function accentuation(page: Page) {
  return page.locator('[data-reglage="accent"] input[type="color"]')
}

test.beforeEach(async ({ page }) => {
  await simulerLecturesAdmin(page)
})

// ─── S1 : les pages ──────────────────────────────────────────────────────────────────────────

test.describe('S1 · pages du bac à sable', () => {
  test('la liste des écrans ouverts est dérivée et non vide', () => {
    // Garde contre une découverte à vide : sans elle, toute la suite passerait sur zéro page.
    expect(PAGES_OUVERTES).toContain('/admin')
    expect(PAGES_OUVERTES.length).toBeGreaterThanOrEqual(10)
    for (const f of PAGES_FERMEES) expect(PAGES_OUVERTES).not.toContain(f)
  })

  for (const chemin of PAGES_OUVERTES) {
    test(`${chemin} répond 200, porte le bandeau et son titre`, async ({ page }) => {
      const res = await page.goto(chemin)
      expect(res?.status()).toBe(200)
      expect(new URL(page.url()).pathname.replace(/\/$/, '')).toBe(chemin)
      await expect(bandeau(page)).toBeVisible()
      if (ECARTS_H1[chemin]) {
        await expect(page.locator('main h2').first()).toBeVisible()
        await expect(page.locator('h1'), `h1 apparu : retirer ${chemin} de ECARTS_H1`).toHaveCount(0)
      } else {
        await expect(page.locator('h1')).toHaveCount(1)
        await expect(page.locator('h1')).toBeVisible()
      }
    })
  }

  test('les écrans fermés sont absents de la navigation, et le groupe Sécurité vide n’est pas rendu', async ({ page }) => {
    await page.goto('/admin')
    await expect(bandeau(page)).toBeVisible()
    for (const chemin of PAGES_FERMEES) {
      await expect(page.locator(`a[href^="${chemin}"]`), `${chemin} est lié`).toHaveCount(0)
    }
    // Story backlog-admin-14a (AC-BAS-5) : un groupe vidé par le bac à sable n'a pas de titre.
    const titres = page.locator('aside nav h3')
    await expect(titres).toHaveText(['Général', 'Apparence', 'Territoires', 'Espèces', 'Fonctions et suivi'])
  })

  for (const chemin of PAGES_FERMEES) {
    test(`${chemin} ne rend pas son contenu et renvoie vers la connexion`, async ({ page }) => {
      await page.goto(chemin)
      await expect(page).toHaveURL(/\/admin\/login\/?$/)
      await expect(bandeau(page)).toHaveCount(0)
    })
  }
})

// ─── S2 : la capture ─────────────────────────────────────────────────────────────────────────

test.describe('S2 · un réglage enregistré est refusé sans erreur et capturé', () => {
  test('chaque écran ouvert a son geste dans le tableau', () => {
    // Un écran ajouté ou renommé sans geste ne serait jamais exercé : le dire ici.
    expect(PAGES_OUVERTES.filter((p) => !(p in GESTES) && !(p in SANS_GESTE))).toEqual([])
  })

  for (const [chemin, { geste, effet }] of Object.entries(GESTES)) {
    test(`${chemin} : ${effet.type === 'compteur' ? 'le compteur augmente' : 'le retrait est nommé'}`, async ({ page }) => {
      await page.goto(chemin)
      await expect(bandeau(page)).toBeVisible()
      // L'écran est chargé : un bouton ou un réglage est rendu. ⚠️ Depuis la story backlog-admin-10,
      // une page migrée à la barre n'a AUCUN bouton avant sa première modification (Partage).
      await expect(page.locator('main').locator('button, label').first()).toBeVisible()
      const avant = await compteurBandeau(page)

      await geste(page)
      await attendreRefusSansErreur(page)

      if (effet.type === 'compteur') {
        await expect.poll(() => compteurBandeau(page)).toBeGreaterThan(avant)
      } else {
        await expect(bandeau(page)).toContainText(`Ne voyage pas dans le lien : `)
        await expect(bandeau(page)).toContainText(effet.libelle)
      }
    })
  }
})

// ─── S3 : le lien et la page publique ────────────────────────────────────────────────────────

test('S3 · « Voir le résultat » ouvre la page publique avec la couleur réglée', async ({ page, context }) => {
  // Montés sur le CONTEXTE : ils couvrent la fenêtre ouverte par `window.open` dès sa première
  // requête. `mockHomeAPIs` n'appelle que `.route()`, que le contexte porte avec la même signature.
  await mockHomeAPIs(context as unknown as Page)

  await page.goto('/admin/couleurs')
  await accentuation(page).fill('#c0392b')
  await enregistrer(page).click()
  await attendreRefusSansErreur(page)
  await attendreLienPret(page)

  const [publique] = await Promise.all([
    context.waitForEvent('page'),
    bandeau(page).getByRole('button', { name: 'Voir le résultat' }).click(),
  ])
  await publique.waitForLoadState('domcontentloaded')

  const urlOuverte = new URL(publique.url())
  const preview = urlOuverte.searchParams.get('preview')
  expect(preview, `aucun preview dans ${publique.url()}`).not.toBeNull()
  expect(preview!.length).toBeLessThan(BUDGET_PARAM_URL)
  expect(parsePreviewParam(preview)?.theme?.accent_color).toBe('#c0392b')

  const accent = await publique.evaluate(() => document.documentElement.style.getPropertyValue('--color-accent'))
  expect(accent.trim().toLowerCase()).toBe('#c0392b')
})

test('S3b · « Statistiques non affichées » voyage dans le lien et arrive sur `<html>` (story admin-20)', async ({ page, context }) => {
  // AC-BAS-4 : le champ entre dans la section `theme` de la charge par le lot de la barre.
  // AC-BAS-6 : la page publique ouverte par le lien pose la variable que lisent les cases décochées.
  await mockHomeAPIs(context as unknown as Page)

  await page.goto('/admin/couleurs')
  const reglage = page.locator('[data-reglage="statsInactives"]')
  await expect(reglage).toBeVisible()
  await reglage.getByLabel('Statistiques non affichées : code hexadécimal').fill('#374151')
  // L'aperçu suit le brouillon : sa case décochée lit la variable posée sur la scène.
  await expect
    .poll(() =>
      page.getByTestId('apercu-volets').evaluate((e) => (e as HTMLElement).style.getPropertyValue('--color-stat-inactive').trim()),
    )
    .toBe('#374151')
  await enregistrer(page).click()
  await attendreRefusSansErreur(page)
  await attendreLienPret(page)

  const [publique] = await Promise.all([
    context.waitForEvent('page'),
    bandeau(page).getByRole('button', { name: 'Voir le résultat' }).click(),
  ])
  await publique.waitForLoadState('domcontentloaded')

  const charge = parsePreviewParam(new URL(publique.url()).searchParams.get('preview'))
  expect(charge?.theme?.stat_inactive_color).toBe('#374151')
  const variable = await publique.evaluate(() => document.documentElement.style.getPropertyValue('--color-stat-inactive'))
  expect(variable.trim().toLowerCase()).toBe('#374151')
})

test('S3c · « Couleur de chargement » voyage dans le lien et arrive sur `<html>` (story admin-18)', async ({ page, context }) => {
  // AC-BAS-4 : le champ entre dans la section `theme` de la charge par le lot de la barre.
  // AC-BAS-6 : la page publique ouverte par le lien pose la variable que lisent les roues.
  await mockHomeAPIs(context as unknown as Page)

  await page.goto('/admin/couleurs')
  const reglage = page.locator('[data-reglage="chargement"]')
  await expect(reglage).toBeVisible()
  // Champ absent : le sélecteur part de l'ambre en hex, l'aperçu de l'ambre de `@theme`.
  await expect(reglage.getByLabel('Couleur de chargement : code hexadécimal')).toHaveValue('#e17100')
  await reglage.getByLabel('Couleur de chargement : code hexadécimal').fill('#1d4ed8')
  // L'aperçu suit le brouillon : sa roue, un vrai `<Spinner>`, peint la couleur choisie.
  await expect
    .poll(() => page.getByTestId('apercu-roue').evaluate((e) => getComputedStyle(e).borderBottomColor))
    .toBe('rgb(29, 78, 216)')
  await enregistrer(page).click()
  await attendreRefusSansErreur(page)
  await attendreLienPret(page)

  const [publique] = await Promise.all([
    context.waitForEvent('page'),
    bandeau(page).getByRole('button', { name: 'Voir le résultat' }).click(),
  ])
  await publique.waitForLoadState('domcontentloaded')

  const charge = parsePreviewParam(new URL(publique.url()).searchParams.get('preview'))
  expect(charge?.theme?.spinner_color).toBe('#1d4ed8')
  const variable = await publique.evaluate(() => document.documentElement.style.getPropertyValue('--color-spinner'))
  expect(variable.trim().toLowerCase()).toBe('#1d4ed8')
})

/** Couleur calculée d'une sonde posée dans la page, bordure peinte avec `bordure` (même moteur, même conversion). */
async function couleurSonde(page: Page, bordure: string): Promise<string> {
  return page.evaluate((valeur) => {
    const sonde = document.createElement('div')
    sonde.style.border = '1px solid'
    sonde.style.borderColor = valeur
    document.body.appendChild(sonde)
    const calculee = getComputedStyle(sonde).borderTopColor
    sonde.remove()
    return calculee
  }, bordure)
}

test('S3d · « Bordure des champs » voyage dans le lien et arrive sur `<html>` (story admin-19)', async ({ page, context }) => {
  // AC4 : sans réglage, le déclencheur de l'aperçu (le vrai `FilterSheetTrigger`) a le contour
  //   doré d'avant, c'est-à-dire ce que compilait la classe de l'ambre 200 à 50 %.
  // AC-BAS-4 : le champ entre dans la section `theme` de la charge par le lot de la barre.
  // AC-BAS-6 : la page publique ouverte par le lien pose la variable que lisent les champs.
  await mockHomeAPIs(context as unknown as Page)

  await page.goto('/admin/couleurs')
  const reglage = page.locator('[data-reglage="bordureChamps"]')
  await expect(reglage).toBeVisible()
  const declencheur = page.getByTestId('apercu-declencheur')
  const bordure = () => declencheur.evaluate((e) => getComputedStyle(e).borderTopColor)
  expect(await bordure()).toBe(await couleurSonde(page, 'color-mix(in oklab, var(--color-amber-200) 50%, transparent)'))

  await expect(reglage.getByLabel('Bordure des champs : code hexadécimal')).toHaveValue('#fee685')
  await reglage.getByLabel('Bordure des champs : code hexadécimal').fill('#1d4ed8')
  // L'aperçu suit le brouillon, et l'alpha de la classe reste appliqué à la couleur choisie.
  const attendue = await couleurSonde(page, 'color-mix(in oklab, #1d4ed8 50%, transparent)')
  await expect.poll(bordure).toBe(attendue)
  await enregistrer(page).click()
  await attendreRefusSansErreur(page)
  await attendreLienPret(page)

  const [publique] = await Promise.all([
    context.waitForEvent('page'),
    bandeau(page).getByRole('button', { name: 'Voir le résultat' }).click(),
  ])
  await publique.waitForLoadState('domcontentloaded')

  const charge = parsePreviewParam(new URL(publique.url()).searchParams.get('preview'))
  expect(charge?.theme?.field_border_color).toBe('#1d4ed8')
  const variable = await publique.evaluate(() => document.documentElement.style.getPropertyValue('--color-field-border'))
  expect(variable.trim().toLowerCase()).toBe('#1d4ed8')
})

test('S3e · un accent « peu lisible » est annoncé, jamais bloqué, et voyage dans le lien (story admin-21)', async ({ page, context }) => {
  // AC1 à AC3 : le badge dit le ratio, « Enregistrer » reste actif, aucune confirmation.
  // AC-BAS-4 : le refus 403 alimente la charge, le thème peu lisible est porté dans le lien.
  // AC4 : le volet « Administration » de l'aperçu suit le brouillon (encre plus foncée que l'accent).
  await mockHomeAPIs(context as unknown as Page)

  await page.goto('/admin/couleurs')
  const badge = page.locator('[data-reglage="accent"]').getByTestId('badge-lisibilite')
  await accentuation(page).fill('#ffe600')
  await expect(badge).toHaveText('Peu lisible sur fond clair · 1,1:1 L’administration utilisera une teinte plus foncée.')
  expect(await accentuation(page).getAttribute('aria-describedby')).toBe(await badge.getAttribute('id'))

  const volets = page.getByTestId('apercu-volets')
  const encreAccent = () => volets.evaluate((e) => (e as HTMLElement).style.getPropertyValue('--color-accent-ink'))
  await expect.poll(encreAccent).toMatch(/^#[0-9a-f]{6}$/i)
  expect(await encreAccent()).not.toBe('#ffe600')
  expect(await volets.evaluate((e) => (e as HTMLElement).style.getPropertyValue('--color-on-accent'))).toBe('#1a1a1a')

  await expect(enregistrer(page)).toBeEnabled()
  await enregistrer(page).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await attendreRefusSansErreur(page)
  await attendreLienPret(page)

  const [publique] = await Promise.all([
    context.waitForEvent('page'),
    bandeau(page).getByRole('button', { name: 'Voir le résultat' }).click(),
  ])
  await publique.waitForLoadState('domcontentloaded')
  expect(parsePreviewParam(new URL(publique.url()).searchParams.get('preview'))?.theme?.accent_color).toBe('#ffe600')
  const accent = await publique.evaluate(() => document.documentElement.style.getPropertyValue('--color-accent'))
  expect(accent.trim().toLowerCase()).toBe('#ffe600')
})

test('S3f · l’aperçu et ses deux volets tiennent dans 180 px, de 1024 à 1440 px de large (story admin-21, AC4)', async ({ page }) => {
  // L'admin est conçue à partir de 1024 px (`NoteOrdinateur`, `lg:hidden`) : en dessous, le volet
  // « Administration » passe sous la scène (AC4) et l'aperçu ne tient plus dans sa hauteur.
  for (const largeur of [1024, 1152, 1280, 1440]) {
    await page.setViewportSize({ width: largeur, height: 900 })
    await page.goto('/admin/couleurs')
    const apercu = page.getByTestId('apercu-couleurs')
    await page.getByTestId('apercu-admin').waitFor()
    const [contenu, visible] = await apercu.evaluate((e) => [e.scrollHeight, e.clientHeight])
    expect(contenu, `${largeur} px : contenu ${contenu} px pour ${visible} px visibles`).toBeLessThanOrEqual(visible)
    const site = await page.getByTestId('apercu-site').boundingBox()
    const admin = await page.getByTestId('apercu-admin').boundingBox()
    expect(admin!.y, `${largeur} px : les deux volets côte à côte`).toBeCloseTo(site!.y, 0)
  }
})

// ─── S4 : la non-régression `features` ───────────────────────────────────────────────────────

test('S4 · la surcharge des fiches survit à un réglage de « Présentation des fiches »', async ({ page, context }) => {
  // ⚠️ Le défaut (l'accueil écrivait `features` en entier et écrasait `features.fiche` dans la
  // charge) est fermé par `backlog-admin-02-bas-features-chemin`. Story backlog-admin-14a : rejoué
  // sur les nouvelles pages, la surcharge posée sur « Fiche espèce et taxon », puis l'année de début
  // sur « Présentation des fiches » (clé logique `features_annee_debut`, qui s'empile sur la charge).
  await mockHomeAPIs(context as unknown as Page)

  await page.goto('/admin/especes/fiche')
  const toggles = page.getByTestId('actions-especes-toggles')
  await expect(toggles).toBeVisible()
  await toggles.getByRole('switch').first().click()
  await enregistrer(page).click()
  await attendreRefusSansErreur(page)

  // Navigation par la barre latérale : un `goto` viderait l'accumulateur.
  await page.getByRole('link', { name: 'Présentation des fiches', exact: true }).click()
  await expect(page.getByLabel('Année de début par défaut')).toBeVisible()
  await GESTES['/admin/fiches'].geste(page)
  await attendreLienPret(page)

  const [publique] = await Promise.all([
    context.waitForEvent('page'),
    bandeau(page).getByRole('button', { name: 'Voir le résultat' }).click(),
  ])
  await publique.waitForLoadState('domcontentloaded')
  const charge = parsePreviewParam(new URL(publique.url()).searchParams.get('preview'))
  expect(charge?.features, 'la charge ne porte plus `features`').toBeDefined()
  expect(charge?.features?.fiche, 'la surcharge `features.fiche` a été écrasée').toBeDefined()
  expect(Object.keys(charge!.features!.fiche!).length).toBeGreaterThan(0)
  expect(charge?.features?.default_year_start).toBe(2001)
})

// ─── S8 : un lot refusé est capturé en entier (backlog-admin-06, AC-BAS-5) ────────────────────

test('S8 · Espèces › Fiche espèce et taxon : le bandeau annonce TOUTES les sections du lot', async ({ page, context }) => {
  // La page enregistre jusqu'à quatre clés en UN lot (`saveMany`, une requête, un 403). Si le point
  // de capture n'en retenait qu'une, le bandeau annoncerait un réglage pour trois gestes. Lot
  // attendu ici : les filtres de la fiche, les réglages avancés des fiches, et la surcharge
  // `features_fiche` (le toggle basculé), traduite sous `features`. (Story backlog-admin-14a : les
  // filtres de l'arbre ont rejoint « Page Espèces », ils ne sont plus dans ce lot.) Story
  // backlog-admin-13c : la barre ne poste que ce qui a bougé, d'où un geste par section.
  await mockHomeAPIs(context as unknown as Page)
  const lots: unknown[] = []
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().includes('/api/admin/config/batch')) lots.push(r.postDataJSON())
  })

  await page.goto('/admin/especes/fiche')
  const toggles = page.getByTestId('actions-especes-toggles')
  await expect(toggles).toBeVisible()
  await toggles.getByRole('switch').first().click()
  const filtres = page.locator('.modern-card').filter({ has: page.getByRole('heading', { name: 'Filtres fiche taxon' }) })
  await filtres.locator('label:has(input[type="checkbox"])').first().click()
  await page.getByRole('radio', { name: /Priorité à la fluidité/ }).click()
  await enregistrer(page).click()
  await attendreRefusSansErreur(page)
  await attendreLienPret(page)

  // UNE requête pour tout le lot.
  expect(lots).toHaveLength(1)
  const cles = (lots[0] as { changes: { key: string }[] }).changes.map((c) => c.key).sort()
  expect(cles).toEqual(['features_fiche', 'fiche_config', 'filters_config_fiche'])
  // UN toast de refus, pas un par clé.
  await expect(page.getByText(MESSAGE_REFUS_SANDBOX, { exact: true })).toHaveCount(1)

  // Les deux sections portables voyagent ; `fiche_config` (non prévisualisable) est NOMMÉE.
  expect(await compteurBandeau(page)).toBe(2)
  await expect(bandeau(page)).toContainText('les réglages avancés des fiches')
  const [publique] = await Promise.all([
    context.waitForEvent('page'),
    bandeau(page).getByRole('button', { name: 'Voir le résultat' }).click(),
  ])
  await publique.waitForLoadState('domcontentloaded')
  const charge = parsePreviewParam(new URL(publique.url()).searchParams.get('preview'))
  expect(Object.keys(charge ?? {}).sort()).toEqual(['features', 'filters_config_fiche'])
  expect(Object.keys(charge!.features!.fiche ?? {}).length).toBeGreaterThan(0)
})

// ─── S5 · S6 : les réglages du périmètre se prévisualisent (backlog-admin-04a, AC14) ──────────
// Story backlog-admin-14a : la section « Type d'application » a quitté l'Accueil pour « Périmètre et
// accueil » (`/admin/perimetre`).

/** Enregistre par la barre, attend le refus neutre puis ouvre « Voir le résultat » (la racine `/`). */
async function enregistrerEtVoir(page: Page, context: import('@playwright/test').BrowserContext): Promise<Page> {
  await enregistrer(page).click()
  await attendreRefusSansErreur(page)
  await attendreLienPret(page)
  const [publique] = await Promise.all([
    context.waitForEvent('page'),
    bandeau(page).getByRole('button', { name: 'Voir le résultat' }).click(),
  ])
  await publique.waitForLoadState('domcontentloaded')
  return publique
}

test('S5 · changer le monde d’ouverture : la 307 de `/` change de cible et garde `preview=`', async ({ page, context }) => {
  await mockHomeAPIs(context as unknown as Page)
  await page.goto('/admin/perimetre')
  await expect(bandeau(page)).toBeVisible()
  // Sans base, le mode est `dual` et le monde d'ouverture `territoire` : on choisit Espèces.
  const groupe = page.getByRole('radiogroup', { name: /À l’ouverture/ })
  await groupe.getByRole('radio', { name: /Espèces/ }).click()
  const avant = await compteurBandeau(page)

  const publique = await enregistrerEtVoir(page, context)
  expect(await compteurBandeau(page)).toBeGreaterThan(avant)

  const url = new URL(publique.url())
  expect(url.pathname, `la racine n'a pas suivi le monde prévisualisé : ${publique.url()}`).toBe('/especes/')
  const previews = url.searchParams.getAll('preview')
  expect(previews, 'la 307 doit porter UN seul `preview`').toHaveLength(1)
  const charge = parsePreviewParam(previews[0]) as { default_world?: { world: string } } | null
  expect(charge?.default_world?.world).toBe('espece')
})

test('S6 · choisir « Territoires » seul : l’accueil Espèces redirige, preview compris', async ({ page, context }) => {
  await mockHomeAPIs(context as unknown as Page)
  await page.goto('/admin/perimetre')
  await expect(bandeau(page)).toBeVisible()
  await typeAppli(page, /^Territoires$/).click()

  const publique = await enregistrerEtVoir(page, context)
  const atterrissage = new URL(publique.url())
  expect(atterrissage.pathname).toBe('/territoires/')
  const preview = atterrissage.searchParams.get('preview')
  expect((parsePreviewParam(preview) as { app_mode?: { mode: string } } | null)?.app_mode?.mode).toBe('territoire')

  // Le visiteur tente l'accueil Espèces avec le même lien : le monde est coupé, il repart sur
  // Territoires SANS perdre son décor.
  // ⚠️ `/especes/` a un `loading.tsx` : la page STREAME, et la redirection de `assertMondeActif`
  // part donc côté client, après le premier HTML. On attend l'URL finale, comme le visiteur.
  await publique.goto(`/especes/?preview=${encodeURIComponent(preview!)}`)
  await publique.waitForURL(/\/territoires\//)
  const redirige = new URL(publique.url())
  expect(redirige.pathname).toBe('/territoires/')
  expect(redirige.searchParams.getAll('preview')).toEqual([preview])
})

// ─── S11 · les règnes affichés voyagent (backlog-admin-04b, AC14) ──────────────────────────────
//
// ⚠️ **Le geste « décocher un règne » n'est pas jouable ici, et c'est un fait du serveur, pas un
// oubli.** Les cases de « Règnes affichés » sont tirées de la base (`getRegnesPresents`, jamais une
// liste codée en dur) et n'apparaissent qu'à partir de deux règnes ; ce serveur tourne sans base
// (`DB_PORT: 9`), la liste est vide, l'écran n'a aucune case. La chaîne geste → 403 → accumulateur →
// bandeau → lien est prouvée avec le VRAI hook et le VRAI bandeau par
// `PerimetreAccueilClient.bas8.chaine.test.tsx` ; le filtrage serveur par
// `catalogue.apercuPerimetre.bas04b.test.ts`.
//
// Ce que ce scénario prouve, et que seul un vrai serveur peut prouver : la chaîne middleware →
// porte → schéma `.strict()` ACCEPTE la clé. Avant la story, un lien la portant était rejeté EN
// BLOC (`unrecognized_keys`) et la page affichait le bandeau de lien rejeté.

/** Charge au format historique (`encodeURIComponent` puis base64), celui que lit `parsePreviewParam`. */
const chargeHistorique = (objet: unknown) =>
  Buffer.from(encodeURIComponent(JSON.stringify(objet))).toString('base64')

const bandeauLienRejete = (page: Page) => page.getByText(/Ce lien de configuration n’a pas pu être appliqué/)

test('S11 · un lien qui porte les règnes affichés est appliqué, pas rejeté en bloc', async ({ page, context }) => {
  await mockHomeAPIs(context as unknown as Page)
  const perimetre = { perimetre_regnes: { regnes: ['Plantae'] } }

  // ⚠️ Contrôle anti-tautologie : le MÊME lien plus une clé inconnue est rejeté en bloc, et le
  // bandeau le dit. Sans ce contrôle, l'absence du bandeau ci-dessous ne prouverait rien (un
  // bandeau cassé, ou un preview ignoré, la donneraient aussi).
  await page.goto(`/territoires/?preview=${encodeURIComponent(chargeHistorique({ ...perimetre, cle_inconnue: true }))}`)
  await expect(bandeauLienRejete(page)).toBeVisible()

  const preview = chargeHistorique(perimetre)
  await page.goto(`/territoires/?preview=${encodeURIComponent(preview)}`)
  await expect(page.locator('main')).toBeVisible()
  await expect(bandeauLienRejete(page)).toHaveCount(0)
  // Le lien survit tel quel dans l'URL atteinte, prêt à être recopié.
  expect(parsePreviewParam(new URL(page.url()).searchParams.get('preview'))).toEqual(perimetre)
})

// ─── S7 · le style de la carte voyage jusqu'à l'accueil (backlog-admin-05, AC7) ───────────────

/** Le bloc de l'éditeur de style d'une analyse (`ChoroplethStyleEditor`, titré par son libellé). */
const editeurStyle = (page: Page, analyse: string) =>
  page.locator('div.space-y-4.rounded-xl').filter({ has: page.getByRole('heading', { name: analyse, exact: true, level: 3 }) })

/** `#rrggbb` → la forme que le navigateur rend pour un `style.background` (`rgb(r, g, b)`). */
const enRgb = (hex: string) =>
  `rgb(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)})`

/** Magma rééchantillonnée à 5 classes (stops 0, 2, 4, 6, 8 du catalogue) : ce que l'éditeur émet. */
const MAGMA_5 = ['#000004', '#51127c', '#b73779', '#fc8961', '#fcfdbf']

test('S7 · une rampe de bibliothèque et une rampe personnalisée voyagent, et l’accueil les peint', async ({ page, context }) => {
  await mockHomeAPIs(context as unknown as Page)
  // Story backlog-admin-14a : le style de la carte vit sur « Territoires › Carte d'accueil ».
  await page.goto('/admin/territoires/carte-accueil')
  await expect(bandeau(page)).toBeVisible()

  // Observations : une rampe de BIBLIOTHÈQUE (elle voyagera par son identifiant).
  const obs = editeurStyle(page, 'Observations')
  await obs.getByRole('button', { name: 'Bibliothèque', exact: true }).click()
  await obs.getByRole('radio', { name: /^Magma —/ }).click()

  // Espèces : une rampe PERSONNALISÉE (elle voyagera par ses couleurs).
  const especes = editeurStyle(page, 'Espèces')
  const couleurs = especes.locator('input[type="color"]')
  await couleurs.nth(0).fill('#ffeeaa')
  await couleurs.nth(1).fill('#220044')

  // La carte de l'accueil ne s'allume pas toute seule : on choisit aussi l'analyse ouverte par
  // défaut. Story backlog-admin-13c : sur une instance vierge, aucune n'est cochée, et c'est le
  // choix qui écrit le défaut ; la barre enregistre le style et le défaut en un lot.
  await page
    .locator('.modern-card')
    .filter({ has: page.getByRole('heading', { name: 'Choroplèthe par défaut' }) })
    .getByRole('button', { name: /Nombre d.observations/ })
    .click()
  await enregistrer(page).click()
  await attendreRefusSansErreur(page)
  await attendreLienPret(page)

  // AC7 : le style est COMPTÉ, et plus aucun aveu ne nomme les palettes comme non portables.
  await expect.poll(() => compteurBandeau(page)).toBeGreaterThanOrEqual(2)
  await expect(bandeau(page)).not.toContainText('Ne voyage pas dans le lien')
  await expect(bandeau(page)).not.toContainText('palettes')

  const reponseStyle = context.waitForEvent('response', (r) =>
    r.url().includes('/api/choropleth-ui') && r.url().includes('preview=')
  )
  const [publique] = await Promise.all([
    context.waitForEvent('page'),
    bandeau(page).getByRole('button', { name: 'Voir le résultat' }).click(),
  ])
  await publique.waitForLoadState('domcontentloaded')

  // Le lien porte la forme COMPACTE : l'identifiant pour la bibliothèque, les couleurs sinon.
  const charge = parsePreviewParam(new URL(publique.url()).searchParams.get('preview'))
  expect(charge?.choropleth_style?.obs?.ramp_id).toBe('magma')
  expect(charge?.choropleth_style?.species?.ramp?.[0]).toBe('#ffeeaa')
  expect(charge?.choropleth_style?.species?.ramp?.at(-1)).toBe('#220044')

  // La porte PUBLIQUE sert le style prévisualisé, déplié (aucune route `/api/admin` sollicitée).
  const style = (await (await reponseStyle).json()).choropleth_style
  expect(style.obs.ramp).toEqual(MAGMA_5)

  // …et l'accueil PEINT la rampe choisie. ⚠️ Lue sur le swatch du panneau « Couches », pas sur la
  // légende de la carte : la légende vit DANS la carte MapLibre, qui ne s'initialise pas dans ce
  // Chromium sans GPU (« Chargement de la carte… », constaté). Le swatch passe par le MÊME point de
  // résolution que la carte et la légende (`rampStopsFor`, puis `choroplethClasses`) : ses classes
  // extrêmes sont les extrémités de Magma, quel que soit leur nombre.
  await publique.getByRole('button', { name: /Couches/ }).first().click()
  const bande = publique.getByTestId('analyse-actions-row').locator('[data-swatch-stop]')
  await expect(bande.first()).toBeVisible()
  await expect.poll(() => bande.first().evaluate((el) => (el as HTMLElement).style.background)).toBe(enRgb(MAGMA_5[0]))
  await expect.poll(() => bande.last().evaluate((el) => (el as HTMLElement).style.background)).toBe(enRgb(MAGMA_5[4]))
})

// ─── S9 · S10 : la barre d'enregistrement et le brouillon (backlog-admin-10, AC-BAS-5) ─────────

/** La barre d'enregistrement de la page (`SaveBar`). */
const barre = (page: Page) => page.getByTestId('save-bar')

/** L'interrupteur d'une ligne de Partage, dans le panneau d'une surface. */
const interrupteurPartage = (page: Page, surface: 'territoire' | 'fiche', libelle: string) =>
  // Story backlog-admin-13c : un interrupteur du kit, nommé par son libellé EXACT (« QR code »
  // figure aussi dans la description de « Partager : l’essentiel »).
  page.getByTestId(`partage-panel-${surface}`).getByRole('switch', { name: libelle, exact: true })

/** Un onglet de monde (Territoires, Espèces) : le menu porte aussi un lien « Territoires ». */
const ongletMonde = (page: Page, nom: string) =>
  page.getByRole('navigation', { name: 'Mondes de l\'observatoire' }).getByRole('link', { name: nom, exact: true })

test('S9 · Partage : une modification survit au changement d’onglet, la barre enregistre les deux', async ({ page, context }) => {
  // Le brouillon vit dans le LAYOUT : Territoires → Espèces est une navigation douce `?monde=`, la
  // modification faite sous Territoires doit y survivre et partir dans le même lot.
  await mockHomeAPIs(context as unknown as Page)
  const lots: unknown[] = []
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().includes('/api/admin/config/batch')) lots.push(r.postDataJSON())
  })

  await page.goto('/admin/partage')
  await expect(page.getByTestId('partage-panel-territoire')).toBeVisible()
  await expect(barre(page)).toHaveCount(0)
  await interrupteurPartage(page, 'territoire', 'QR Code').click()
  await expect(barre(page)).toContainText('1 modification non enregistrée')

  // Changer d'onglet ne demande rien (AC7).
  await ongletMonde(page, 'Espèces').click()
  await expect(page.getByTestId('partage-panel-fiche')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await interrupteurPartage(page, 'fiche', 'Réseaux sociaux & email').click()
  await expect(barre(page)).toContainText('2 modifications non enregistrées')

  // Retour sous Territoires : la première modification est toujours là.
  await ongletMonde(page, 'Territoires').click()
  await expect(page.getByTestId('partage-panel-territoire')).toBeVisible()
  await expect(barre(page)).toContainText('2 modifications non enregistrées')

  await barre(page).getByRole('button', { name: 'Enregistrer', exact: true }).click()
  await attendreRefusSansErreur(page)
  await attendreLienPret(page)

  // UNE requête, UNE clé ; la barre a disparu, la bannière annonce UN réglage emporté. ⚠️ Elle ne
  // nomme une section qu'au-delà d'un seuil de poids (« Le plus lourd de ce qui voyage ») : c'est le
  // lien, lu ci-dessous, qui prouve que ce réglage est le menu de partage.
  expect(lots).toHaveLength(1)
  expect((lots[0] as { changes: { key: string }[] }).changes.map((c) => c.key)).toEqual(['share_config'])
  await expect(barre(page)).toHaveCount(0)
  expect(await compteurBandeau(page)).toBe(1)

  // Le lien porte les DEUX surfaces.
  const [publique] = await Promise.all([
    context.waitForEvent('page'),
    bandeau(page).getByRole('button', { name: 'Voir le résultat' }).click(),
  ])
  await publique.waitForLoadState('domcontentloaded')
  const charge = parsePreviewParam(new URL(publique.url()).searchParams.get('preview'))
  expect(Object.keys(charge ?? {})).toEqual(['share_config'])
  expect(charge?.share_config?.territoire?.options?.partager).not.toContain('qrcode')
  expect(charge?.share_config?.fiche?.options?.partager).not.toContain('social')

  // Plus rien à perdre : quitter la page ne demande aucune confirmation.
  await page.getByRole('link', { name: 'Textes et messages', exact: true }).click()
  await expect(page).toHaveURL(/\/admin\/textes/)
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('S10 · Boutons et filtres : une action et un filtre, un lot, et « Prévisualiser » porte les deux sections', async ({ page, context }) => {
  await mockHomeAPIs(context as unknown as Page)
  const lots: unknown[] = []
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().includes('/api/admin/config/batch')) lots.push(r.postDataJSON())
  })

  await page.goto('/admin/territoires/boutons-et-filtres')
  await expect(page.getByText('Actions pages territoire')).toBeVisible()
  // Story backlog-admin-13c : les actions sont des interrupteurs du kit.
  await page.getByRole('switch', { name: 'Partage de lien' }).click()
  await basculerPremiereCase(page)
  await expect(barre(page)).toContainText('2 modifications non enregistrées')

  // Quitter sans enregistrer demande confirmation ; « Rester » garde tout.
  await page.getByRole('link', { name: 'Textes et messages', exact: true }).click()
  const confirmation = page.getByRole('dialog', { name: 'Quitter sans enregistrer ?' })
  await expect(confirmation).toContainText('Vos 2 modifications seront perdues.')
  await page.keyboard.press('Escape')
  await expect(confirmation).toHaveCount(0)
  await expect(page).toHaveURL(/boutons-et-filtres/)

  // « Prévisualiser » capture le brouillon puis ouvre la page publique.
  const [publique] = await Promise.all([
    context.waitForEvent('page'),
    barre(page).getByRole('button', { name: 'Prévisualiser' }).click(),
  ])
  await publique.waitForLoadState('domcontentloaded')

  expect(lots).toHaveLength(1)
  expect((lots[0] as { changes: { key: string }[] }).changes.map((c) => c.key)).toEqual(['features_territoire', 'filters_config'])
  const charge = parsePreviewParam(new URL(publique.url()).searchParams.get('preview'))
  expect(Object.keys(charge ?? {}).sort()).toEqual(['features', 'filters_config'])
  // Défaut sans base : `share` à `false`, le geste l'allume.
  expect(charge?.features?.share).toBe(true)
  await expect(barre(page)).toHaveCount(0)
})

test('S12 · Page Espèces : replier et déplier une carte ne casse ni la capture ni le bandeau (story admin-14b)', async ({ page }) => {
  await page.goto('/admin/especes')
  await expect(bandeau(page)).toBeVisible()
  const avant = await compteurBandeau(page)

  await page.getByRole('radio', { name: 'Ouvrir sur « Tableau »' }).click()
  const titre = page.getByRole('button', { name: /^Vos représentations/ })
  await expect(titre).toHaveAttribute('aria-expanded', 'true')
  await titre.click()
  await expect(titre).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByRole('radio', { name: 'Ouvrir sur « Tableau »' })).toHaveCount(0)
  // Repliée, la carte dit qu'elle porte la modification que la barre compte.
  await expect(titre).toHaveAccessibleName('Vos représentations Modifiée, non enregistrée')
  await expect(barre(page)).toContainText('1 modification non enregistrée')
  await titre.click()
  await expect(page.getByRole('radio', { name: 'Ouvrir sur « Tableau »' })).toHaveAttribute('aria-checked', 'true')

  await enregistrer(page).click()
  await attendreRefusSansErreur(page)
  await expect.poll(() => compteurBandeau(page)).toBeGreaterThan(avant)
  await expect(bandeau(page)).toBeVisible()
})

// ─── S13 : Identité visuelle › Crédits et citation (story backlog-admin-16) ──────────────────

test('S13 · l’auteur de la citation voyage dans le lien, avec la carte SEO, et `/api/site-info` le sert (story admin-16)', async ({ page, context }) => {
  // AC-BAS-4 : un champ de chaque carte, UN objet `seo` dans la charge, crédits compris.
  // AC-BAS-5 : la route publique lue par la citation rend la valeur sous le lien de prévisualisation.
  await mockHomeAPIs(context as unknown as Page)
  await page.goto('/admin/identite')
  await page.getByLabel('Auteur de la citation').fill('Association du tenant')
  await page.getByPlaceholder('Mon Observatoire').first().fill('Observatoire du tenant')

  const publique = await enregistrerEtVoir(page, context)
  const preview = new URL(publique.url()).searchParams.get('preview')
  expect(preview, `aucun preview dans ${publique.url()}`).not.toBeNull()
  const charge = parsePreviewParam(preview)
  expect(charge?.seo?.citation_author).toBe('Association du tenant')
  expect(charge?.seo?.title).toBe('Observatoire du tenant')

  const reponse = await page.request.get(`/api/site-info/?preview=${encodeURIComponent(preview!)}`)
  expect(reponse.ok()).toBe(true)
  expect((await reponse.json()).citationAuthor).toBe('Association du tenant')
})

test('S13b · les trois crédits à 500 caractères tiennent sous le budget de la charge (story admin-16, AC-BAS-5)', async ({ page, context }) => {
  await mockHomeAPIs(context as unknown as Page)
  await page.goto('/admin/identite')
  // Texte pseudo-aléatoire et déterministe : une répétition se compresserait à presque rien et
  // ferait passer la mesure à vide.
  let graine = 16
  const texte = () =>
    Array.from({ length: 500 }, () => {
      graine = (graine * 1103515245 + 12345) % 2 ** 31
      return 'abcdefghijklmnopqrstuvwxyzéèàç ,.'[graine % 33]
    }).join('')
  const valeurs = { citation_author: texte(), data_provider: texte(), geo_attribution: texte() }
  await page.getByLabel('Auteur de la citation').fill(valeurs.citation_author)
  await page.getByLabel('Source des observations').fill(valeurs.data_provider)
  await page.getByLabel('Source des contours').fill(valeurs.geo_attribution)

  const publique = await enregistrerEtVoir(page, context)
  const preview = new URL(publique.url()).searchParams.get('preview')
  expect(preview!.length).toBeLessThan(BUDGET_PARAM_URL)
  expect(parsePreviewParam(preview)?.seo).toMatchObject(valeurs)
})

// ─── S14 : la version du logiciel est absente pour le visiteur anonyme (story backlog-admin-22) ──

test('S14 · le visiteur anonyme ne reçoit pas la version du logiciel, ni à l’écran ni dans la page (story admin-22, D7)', async ({ page }) => {
  // AC8 : le layout ne calcule ni ne passe la prop. Contrôle positif d'abord : le pied de menu est
  // bien rendu, sinon l'absence de la ligne serait vraie à vide.
  await page.goto('/admin/identite')
  await expect(page.getByRole('link', { name: 'Retour au site' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Copier la version du logiciel/ })).toHaveCount(0)

  // Absente du HTML et de la charge RSC servis, pas seulement masquée.
  const html = await (await page.request.get('/admin/identite/')).text()
  expect(html).toContain('Retour au site')
  expect(html).not.toContain('Copier la version du logiciel')
  expect(html).not.toMatch(/Version (?:[0-9a-f]{7}|\d+\.\d+\.\d+)/)
})

// ─── S15 : des gestes que l'écran acceptait sans rien retenir (backlog-bac-a-sable-admin-13) ───

/**
 * Glisse une poignée « Réordonner X » sur la ligne `vers`, à la souris, comme un humain.
 *
 * ⚠️ La poignée doit être DANS le viewport avant `mouse.down` (la batterie du 2026-10-31 s'y est
 * trompée une fois). Le premier pas franchit la contrainte d'activation du `PointerSensor` (5 px).
 */
async function glisserALaSouris(page: Page, de: import('@playwright/test').Locator, vers: import('@playwright/test').Locator) {
  await de.scrollIntoViewIfNeeded()
  const a = (await de.boundingBox())!
  const b = (await vers.boundingBox())!
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
  await page.mouse.down()
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2 - 10, { steps: 5 })
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 20 })
  await page.mouse.up()
}

test('S15 · glisser à la souris un filtre de l’arbre : le geste est retenu, le lien porte le nouvel ordre', async ({ page, context }) => {
  await mockHomeAPIs(context as unknown as Page)
  await page.goto('/admin/especes')
  const groupe = page.getByTestId('arbre-groupe-raccourcis')
  const poignee = (libelle: string) => groupe.getByRole('button', { name: `Réordonner Raccourci « ${libelle} »`, exact: true })
  await expect(poignee('En ce moment')).toBeVisible()
  await expect(barre(page)).toHaveCount(0)

  await glisserALaSouris(page, poignee('En ce moment'), poignee('Patrimoniales'))
  // ⚠️ Pas « 1 modification » : le compteur compte chaque `order` décalé (5 ici), comme sur les
  // autres listes qui réindexent (Territoires, Fiche). Écart consigné dans la story.
  await expect(barre(page)).toContainText(/modifications? non enregistrées?/)

  const publique = await enregistrerEtVoir(page, context)
  const charge = parsePreviewParam(new URL(publique.url()).searchParams.get('preview'))
  const arbre = charge?.filters_config_arbre ?? []
  expect(arbre.filter((i) => i.key.startsWith('raccourci_')).map((i) => i.key)).toEqual([
    'raccourci_en_ce_moment',
    'raccourci_patrimoniales',
    'raccourci_eee',
    'raccourci_non_revues',
    'raccourci_nouvelles',
  ])
  expect(arbre.map((i) => i.order)).toEqual(arbre.map((_, i) => i))
})

/**
 * La poignée « Réordonner X » d'une zone. ⚠️ Hors de tout sous-arbre `inert` : pendant l'animation
 * de dépôt, le clone du `DragOverlay` porte une poignée de même nom.
 */
const poigneeDe = (zone: import('@playwright/test').Locator, libelle: string) =>
  zone.getByRole('button', { name: `Réordonner ${libelle}`, exact: true }).and(zone.page().locator(':not([inert] *)'))

/**
 * Appuie sur une touche pendant un glisser au clavier, puis attend l'annonce que dnd-kit en fait.
 * ⚠️ Sans cette attente, les touches partent avant que dnd-kit ait mesuré la liste après la saisie,
 * et la flèche ne fait rien. L'annonce est aussi la preuve, en vrai navigateur, qu'elle est en
 * français et nomme la ligne par son libellé (AC18). À la saisie, « est saisie » est aussitôt
 * remplacée par l'annonce du survol : la ligne survolée est la ligne elle-même, à SA position.
 * (Avant le portail du clone, elle était annoncée trois rangs plus bas : la preuve du correctif.)
 */
async function toucheEtAnnonce(page: Page, touche: string, annonce: string | RegExp) {
  await page.keyboard.press(touche)
  await expect(page.locator('[id^="DndLiveRegion"]').filter({ hasText: annonce })).toHaveCount(1)
  // ⚠️ `KeyboardSensor.attach()` branche son écouteur de touches dans un `setTimeout`, APRÈS la
  // saisie : une flèche envoyée sur l'annonce même peut arriver avant lui et se perdre. Un humain
  // n'est jamais aussi rapide.
  await page.waitForTimeout(150)
}

/** Les poignées « Réordonner X » d'une zone, dans l'ordre affiché, nommées par leur libellé. */
const libellesPoignees = async (zone: import('@playwright/test').Locator) =>
  (
    await zone
      .getByRole('button', { name: /^Réordonner / })
      .and(zone.page().locator(':not([inert] *)'))
      .evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? ''))
  ).map((nom) => nom.replace(/^Réordonner /, ''))

test('S16 · réordonner au clavier sur Territoires : Espace, Flèche haut, Espace, et le lien porte le nouvel ordre', async ({ page, context }) => {
  await mockHomeAPIs(context as unknown as Page)
  await page.goto('/admin/territoires')
  const main = page.locator('main')
  await expect(main.getByRole('button', { name: /^Réordonner / }).first()).toBeVisible()
  const avant = await libellesPoignees(main)
  expect(avant.length).toBeGreaterThan(2)

  const poignee = poigneeDe(main, avant[1])
  await poignee.focus()
  await toucheEtAnnonce(page, 'Space', `La ligne « ${avant[1]} » est en position 2 sur ${avant.length}.`)
  await toucheEtAnnonce(page, 'ArrowUp', `La ligne « ${avant[1]} » est en position 1 sur ${avant.length}.`)
  await toucheEtAnnonce(page, 'Space', `La ligne « ${avant[1]} » est posée en position 1 sur ${avant.length}.`)
  // Le focus revient sur la poignée après le dépôt (`setActivatorNodeRef`).
  await expect(poignee).toBeFocused()
  await expect(barre(page)).toContainText(/modifications? non enregistrées?/)
  expect(await libellesPoignees(main)).toEqual([avant[1], avant[0], ...avant.slice(2)])

  const publique = await enregistrerEtVoir(page, context)
  const charge = parsePreviewParam(new URL(publique.url()).searchParams.get('preview'))
  expect(charge?.territories_config?.map((t) => t.label).slice(0, 2)).toEqual([avant[1], avant[0]])
})

test('S16b · Boutons et filtres : au clavier, une ligne bouge dans sa section et Flèche bas ne l’en fait pas sortir', async ({ page }) => {
  await page.goto('/admin/territoires/boutons-et-filtres')
  const section = (titre: string) => page.locator('h4', { hasText: titre }).locator('xpath=..')
  const parDefaut = section('Filtres par défaut')
  await expect(parDefaut.getByRole('button', { name: /^Réordonner / }).first()).toBeVisible()
  const avant = await libellesPoignees(parDefaut)
  const avances = await libellesPoignees(section('Filtres avancés'))
  expect(avant.length).toBeGreaterThan(1)

  // D'abord la preuve que le clavier agit : l'avant-dernière ligne descend d'un cran.
  const n = avant.length
  const ligne = avant.at(-2)!
  await poigneeDe(parDefaut, ligne).focus()
  await toucheEtAnnonce(page, 'Space', `La ligne « ${ligne} » est en position ${n - 1} sur ${n}.`)
  await toucheEtAnnonce(page, 'ArrowDown', `La ligne « ${ligne} » est en position ${n} sur ${n}.`)
  await toucheEtAnnonce(page, 'Space', `La ligne « ${ligne} » est posée en position ${n} sur ${n}.`)
  const echange = [...avant.slice(0, -2), avant.at(-1)!, avant.at(-2)!]
  await expect.poll(() => libellesPoignees(parDefaut)).toEqual(echange)

  // Puis la frontière : devenue la dernière, elle ne descend pas dans les filtres avancés.
  await expect(poigneeDe(parDefaut, ligne)).toBeFocused()
  await toucheEtAnnonce(page, 'Space', `La ligne « ${ligne} » est en position ${n} sur ${n}.`)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  // Rien à attendre quand le bornage tient (aucune annonce) : un délai fixe laisse à un glisser
  // NON borné le temps de passer dans l'autre section, pour que ce test le voie.
  await page.waitForTimeout(400)
  await toucheEtAnnonce(page, 'Space', `La ligne « ${ligne} » est posée en position ${n} sur ${n}.`)
  await expect.poll(() => libellesPoignees(parDefaut)).toEqual(echange)
  expect(await libellesPoignees(section('Filtres avancés'))).toEqual(avances)
})

test('S17 · « Automatique » sur une base qui stocke le blanc : le lien le retire, la page publique n’est plus en blanc', async ({ page, context }) => {
  // La base simulée (vue des écrans admin) force le blanc sur un accent clair.
  await page.unrouteAll({ behavior: 'ignoreErrors' })
  await simulerLecturesAdmin(page, (config) => ({
    ...config,
    theme: { ...(config.theme as Record<string, unknown>), accent_color: '#ffe600', on_accent_text: 'white' },
  }))
  await mockHomeAPIs(context as unknown as Page)
  await page.goto('/admin/couleurs')
  const automatique = page.getByRole('radio', { name: /^Automatique/ })
  await expect(page.getByRole('radio', { name: 'Blanc' })).toHaveAttribute('aria-checked', 'true')
  await automatique.click()
  await expect(automatique).toHaveAttribute('aria-checked', 'true')

  const publique = await enregistrerEtVoir(page, context)
  const theme = parsePreviewParam(new URL(publique.url()).searchParams.get('preview'))?.theme as Record<string, unknown>
  // ⛔ La preuve qui mord ici : le retrait voyage. Sans base côté serveur, la page publique fusionne
  // sur les défauts, où le blanc n'est pas stocké ; la fusion sur une base qui le stocke est prouvée
  // par `layout.preview.bas1.test.tsx`.
  expect(theme.on_accent_text).toBeNull()
  expect(theme.accent_color).toBe('#ffe600')
  const surAccent = await publique.evaluate(() => document.documentElement.style.getPropertyValue('--color-on-accent'))
  expect(surAccent.trim().toLowerCase()).not.toBe('#ffffff')
})
