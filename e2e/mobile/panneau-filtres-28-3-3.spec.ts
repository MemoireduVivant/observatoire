// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-3.3 — le panneau de filtres plein écran, sur un vrai navigateur à 390 px.
 *
 * ── Depuis backlog-bandeau-3 (D3-9, D3-10) ──────────────────────────────────────────────
 * Sur la page territoire, sous 1024 px, les filtres sont dans le MENU DE LA PAGE : le bouton
 * « Menu » ouvre le menu plein écran, « Modifier les filtres » ouvre l'écran « Filtres » (le
 * corps de la feuille d'avant, le même), et ses lignes ouvrent les écrans de choix au niveau 3.
 * Les preuves de 28-3.3 tiennent sur ce chemin : le nombre du pied est celui du bandeau KPI, le
 * filtre s'applique sans brouillon, Escape dépile, l'URL ne bouge pas, le pied est atteignable.
 * Le pied du menu dit « Voir N observations » (D-S26, 2026-10-17 : il ramène à la
 * page) ; la feuille de la comparaison garde « Fermer · N ».
 *
 * ── Ce que cette spec prouve, et que les tests unitaires ne peuvent pas prouver ──────────
 * jsdom n'a ni `:hover`, ni portails empilés, ni focus perdu, ni débordement. Or les trois
 * risques réels de cette story sont exactement là :
 *  - les onze contrôles territoire PORTALISENT leur listbox sur `document.body`
 *    (`zIndex: 99999`, hors du sous-arbre de `FocusLock`) — un clic-extérieur naïf fermerait
 *    le panneau à chaque sélection ;
 *  - un pied `sticky` mal posé sort de l'écran ;
 *  - `returnFocus` de `react-focus-lock` ne se vérifie qu'avec un vrai focus.
 *
 * ── Le `--grep-invert` de la CI ne porte PAS sur ce projet ───────────────────────────────
 * Le seul `--grep-invert` du dépôt (`.github/workflows/e2e.yml:213`) s'applique à
 * `--project=chromium`, dont le `testIgnore` exclut déjà tout ce qui vit sous le dossier
 * mobile ; l'étape mobile lance `--project=mobile` nu. La convention de nommage est tout de
 * même respectée (aucun titre ne contient `POST-INTERACTION`, `home (/)`, `territoire
 * (/territoire/com`, ni la paire `comparaison territoire … barre de filtres`) parce qu'elle
 * reste juste pour toute spec qui migrerait vers `chromium`.
 *
 * ── Un seul `goto`, tout le parcours ────────────────────────────────────────────────────
 * Le serveur E2E est un `npm run dev` : la première visite paie la compilation webpack de
 * tout l'arbre. Chaque `test()` Playwright ouvre sa propre page, donc son propre chargement —
 * d'où deux tests seulement, et non huit.
 *
 * ⛔ `collectOverflowers(page)` est appelé NU : `overflowDetecteurCablage.test.ts` (rideau R4)
 * n'autorise qu'un seul fichier du dépôt à lui passer un second argument.
 */
import { test, expect, type Page } from '@playwright/test'
import { collectOverflowers, formaterCoupables } from './_fixtures/overflow'
import { ROUTES_VISITEUR, raisonDeSkip } from './_fixtures/routes'

test.describe.configure({ timeout: 120_000 })

test.use({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2,
})

const ROUTE = ROUTES_VISITEUR.find((r) => r.id === 'fiche-territoire')!

/** Les chiffres tels qu'ils sont PEINTS, espace fine insécable comprise. */
function nombresDe(texte: string): string[] {
  return texte.match(/\d[\d\s  ]*/g)?.map((n) => n.replace(/[\s  ]/g, '')) ?? []
}

/**
 * La valeur de la carte « Observations » du bandeau KPI.
 *
 * ⚠️ **Deux pièges, tous deux mesurés le 2026-09-05, et tous deux SILENCIEUX** — le premier
 * jet de cette spec les a rencontrés et rendait un test vert qui ne comparait rien.
 *  1. Le libellé était peint en MAJUSCULES par CSS (`uppercase`), et `getByText` lit le texte
 *     RENDU : `getByText('Observations', { exact: true })` ne matchait donc jamais. D'où
 *     `/^observations$/i`. Depuis backlog-mobile-5 (D6), le libellé est en casse de phrase ;
 *     l'insensibilité à la casse reste, elle ne coûte rien si la peinture change encore.
 *  2. Sans l'ancrage `^…$`, le premier match n'est pas la carte KPI mais le bouton du pied
 *     lui-même (« Fermer · 130 observations ») — la spec se comparait à elle-même.
 *
 * Le libellé est ensuite remonté de DEUX niveaux (`span` → rangée icône+libellé → carte), puis
 * on lit le premier `div` de la carte : c'est la structure de `KpiCard`
 * (`src/components/kpi/KpiCard.tsx`, partagée avec les fiches depuis backlog-mobile-5), qui ne
 * porte aucun `data-testid`. ⛔ Ne pas lui en ajouter un pour
 * la commodité d'une spec : ce serait du markup de production ajouté pour un test.
 */
async function kpiObservations(page: Page): Promise<string | null> {
  // ⚠️ **Attendre l'ATTACHEMENT, sinon ce helper est une COURSE** (mesuré le 2026-09-06) : le
  // bandeau KPI n'est peint qu'une fois les données du mock arrivées, et il n'existe PAS encore
  // à l'instant où le panneau s'ouvre (0 match avant, 2 après). Sans cette attente, la
  // comparaison passait par chance — et échouait en accusant l'absence du bandeau.
  await page
    .getByText(/^observations$/i)
    .first()
    .waitFor({ state: 'attached', timeout: 25_000 })
    .catch(() => undefined)

  // ⚠️ On balaie TOUS les libellés « Observations » et on retient la première carte qui porte
  // réellement un nombre. Prendre `.first()` en aveugle rendait `null` dès que l'ordre DOM
  // plaçait devant un libellé sans valeur — et le test échouait alors en accusant l'ABSENCE du
  // bandeau, là où la vraie faute était une divergence de chiffres. Un message d'échec qui
  // désigne le mauvais coupable envoie chercher le défaut au mauvais endroit.
  const libelles = page.getByText(/^observations$/i)
  for (let i = 0; i < (await libelles.count()); i++) {
    const valeur = libelles.nth(i).locator('xpath=../..').locator('div').first()
    if ((await valeur.count()) === 0) continue
    const n = nombresDe((await valeur.textContent()) ?? '')[0]
    if (n !== undefined) return n
  }
  return null
}

test('le panneau de filtres plein écran : ouvrir, filtrer, lire le compte, fermer', async ({ page }) => {
  const skip = raisonDeSkip(ROUTE)
  test.skip(skip !== null, skip ?? '')
  await ROUTE.preparer(page)

  const declencheur = page.getByTestId('menu-page-trigger')
  await expect(declencheur).toBeVisible({ timeout: 25_000 })

  // ── AC14 : aucun débordement, panneau FERMÉ (l'état de départ doit être sain).
  const avant = await collectOverflowers(page)
  expect(avant, formaterCoupables(avant, 'panneau de filtres FERMÉ @390')).toHaveLength(0)

  // ── AC15 : l'URL est capturée AVANT toute interaction.
  // ⚠️ Hors `map=` : la carte du territoire ÉCRIT `?map=` à son montage (« l'URL dit toujours ce
  // que la carte montre », `ObsMap.tsx`), quelques secondes après le chargement et sans aucun
  // filtre (mesuré le 2026-10-10, backlog-smartphone-5). Ce n'est pas un filtre : le compter
  // faisait de ce contrôle une course contre le montage de la carte.
  const sansCarte = (url: string) => {
    const p = new URL(url).searchParams
    p.delete('map')
    return p.toString()
  }
  const urlAvant = page.url()
  const searchAvant = sansCarte(urlAvant)

  await declencheur.click()
  const panneau = page.getByRole('dialog')
  await expect(panneau).toBeVisible()

  // ── AC14 : aucun débordement, panneau OUVERT.
  const ouvert = await collectOverflowers(page)
  expect(ouvert, formaterCoupables(ouvert, 'panneau de filtres OUVERT @390')).toHaveLength(0)

  // ── AC9, puis D-S26 (backlog-bandeau-3) : le pied du menu porte « Voir N observations ».
  const pied = page.getByTestId('filter-sheet-close-footer')
  await expect(pied).toBeVisible()
  const textePied = (await pied.textContent()) ?? ''
  expect(textePied).toMatch(/^Voir /)
  expect(textePied).toMatch(/observations?$/)

  // ── AC10 : le N du pied est CELUI de la carte « Observations » du bandeau KPI.
  const nPied = nombresDe(textePied)[0]
  const nBandeau = await kpiObservations(page)
  expect(nBandeau, "la carte « Observations » du bandeau KPI doit être présente — sans elle, cette comparaison serait un no-op silencieux").not.toBeNull()
  expect(nPied).toBe(nBandeau)

  // ── AC8 + AC10 : le filtre s'applique IMMÉDIATEMENT et le N du pied SUIT, panneau ouvert.
  //
  // ⚠️ **Le filtre choisi doit RETRANCHER quelque chose**, sinon l'assertion est vide de sens.
  // Le premier jet de cette spec cochait le dropdown taxonomique — or les deux taxons du mock
  // portent le même `Group2 Inpn` (« Passereaux ») : le compte restait à 130 avant comme après,
  // et le test était vert sans rien prouver. La borne d'année, elle, coupe réellement : le mock
  // porte 2022 (30 obs) et 2023 (100 obs), donc « depuis 2023 » fait passer 130 à 100.
  // backlog-bandeau-3 : les contrôles sont dans l'écran « Filtres » du menu.
  await panneau.getByTestId('menu-filtres-modifier').click()
  const ecranFiltres = page.getByTestId('menu-filtres-ecran')
  await expect(ecranFiltres).toBeVisible()
  const anneeDebut = ecranFiltres.locator('input[type="number"]').first()
  await expect(anneeDebut).toBeVisible()
  await anneeDebut.fill('2023')

  // Le pied change AVANT toute fermeture — c'est l'AC « application immédiate », et c'est la
  // seule façon de prouver qu'il n'existe aucun état brouillon. Le Retour de l'écran « Filtres »
  // dit le même nombre (smartphone-5, D6).
  await expect(pied).toHaveText(/100/, { timeout: 5_000 })
  await expect(ecranFiltres.getByRole('button', { name: /^Retour · 100 observations$/ })).toBeVisible()
  await expect(panneau).toBeVisible()
  await expect(page.getByTestId('menu-page-trigger-count')).toHaveCount(1)

  // ── Et le bandeau KPI a suivi le MÊME chiffre : les deux ne peuvent pas diverger.
  expect(await kpiObservations(page)).toBe(nombresDe((await pied.textContent()) ?? '')[0])

  // ── Un menu de la feuille ne ferme PAS le panneau. Depuis backlog-smartphone-5, ce n'est plus
  //    une listbox portalisée (hors du `FocusLock`, `zIndex: 99999`) mais une LIGNE qui ouvre un
  //    écran de choix DANS la feuille : même exigence (choisir une valeur laisse le panneau
  //    ouvert), sur le contrat d'aujourd'hui.
  //    « Règnes », comme l'ancien premier combobox : ses options sont là sans saisie (un écran
  //    à recherche est vide avant la première frappe, et le clic ne prouverait rien).
  //    ⚠️ Pas « Mois d'observation » : un mois coché fait passer la carte du territoire en points
  //    (`?map=points`), ce qui ferait mentir le contrôle d'adresse d'AC15 plus bas.
  const ligneRegnes = ecranFiltres.getByRole('button', { name: /^Règnes : / })
  await expect(ligneRegnes).toBeVisible()
  await ligneRegnes.click()
  const ecranDeChoix = page.getByTestId('ecran-de-choix')
  const options = ecranDeChoix.getByRole('option')
  await expect(options.first()).toBeVisible()
  await options.first().click()
  await expect(panneau).toBeVisible()

  // ── Fermeture par Escape, qui DÉPILE (backlog-smartphone-5, D6 de la story 4) : le premier
  //    referme l'écran de choix s'il est resté ouvert (choix multiple), le suivant le panneau.
  //    Avant, un seul Escape emportait le panneau avec la listbox restée ouverte : c'était le
  //    comportement mesuré, consigné ici comme un défaut, et que l'écran de choix corrige.
  if (await ecranDeChoix.count()) {
    await page.keyboard.press('Escape')
    await expect(ecranDeChoix).toHaveCount(0)
    await expect(panneau).toBeVisible()
  }
  // backlog-bandeau-3 : un niveau de plus, l'écran « Filtres », puis le menu.
  await page.keyboard.press('Escape')
  await expect(ecranFiltres).toHaveCount(0)
  await expect(panneau).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(panneau).toHaveCount(0)

  // ── AC15 : l'URL n'a pas bougé, `?stats=` compris.
  expect(sansCarte(page.url())).toBe(searchAvant)
})

test('le panneau se ferme par Escape et rend le focus au declencheur', async ({ page }) => {
  const skip = raisonDeSkip(ROUTE)
  test.skip(skip !== null, skip ?? '')
  await ROUTE.preparer(page)

  const declencheur = page.getByTestId('menu-page-trigger')
  await expect(declencheur).toBeVisible({ timeout: 25_000 })
  await declencheur.click()
  await expect(page.getByRole('dialog')).toBeVisible()

  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // `returnFocus` de `react-focus-lock` : le focus revient sur l'élément déclencheur — ce que
  // jsdom ne peut pas prouver.
  await expect(declencheur).toBeFocused()
})

/**
 * ⛔ Le bouton du pied n'était cliqué dans AUCUN navigateur — sa seule preuve était un test
 * jsdom, c'est-à-dire l'environnement dont l'en-tête de ce fichier dit qu'il ignore la
 * géométrie, le `sticky` et les contextes d'empilement. Or c'est « la seule sortie du panneau »
 * au sens de la story, et le défaut trouvé par le détecteur d'overflow (`ClearAllButton` qui le
 * poussait 128,03 px hors de l'écran) portait précisément sur son ATTEIGNABILITÉ. Un bouton
 * hors cadre ou peint sous une couche laisserait toute la suite verte.
 */
test('le bouton du pied ferme le panneau, et il est réellement cliquable à 390', async ({ page }) => {
  const skip = raisonDeSkip(ROUTE)
  test.skip(skip !== null, skip ?? '')
  await ROUTE.preparer(page)

  const declencheur = page.getByTestId('menu-page-trigger')
  await expect(declencheur).toBeVisible({ timeout: 25_000 })
  await declencheur.click()
  const panneau = page.getByRole('dialog')
  await expect(panneau).toBeVisible()

  const pied = page.getByTestId('filter-sheet-close-footer')
  // Entièrement DANS le cadre : la borne droite du bouton ne dépasse pas la largeur du viewport.
  const boite = await pied.boundingBox()
  expect(boite, 'le bouton du pied doit avoir une boîte mesurable').not.toBeNull()
  expect(boite!.x + boite!.width, 'le bouton du pied déborde à droite').toBeLessThanOrEqual(390)
  expect(boite!.x, 'le bouton du pied déborde à gauche').toBeGreaterThanOrEqual(0)
  // Cible tactile ≥ 44 px (R4 de l'Epic).
  expect(boite!.height).toBeGreaterThanOrEqual(44)

  await pied.click()
  await expect(panneau).toHaveCount(0)
  await expect(declencheur).toHaveAttribute('aria-expanded', 'false')
})
