// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests E2E — virtualisation de la liste des territoires
 * (story `backlog-perf-sidebar-virtualisation`, AC-4 / AC-5 / AC-7 / AC-8 / AC-10).
 *
 * Sans base de données : la fixture de 2 457 zones est servie par `page.route()`, comme
 * toute la suite. C'est ce que les tests unitaires ne peuvent PAS prouver — jsdom ne
 * calcule aucun layout, donc il n'y a là-bas ni fenêtre réelle, ni ascenseur, ni
 * `scrollHeight`. Ici, c'est un vrai moteur de rendu qui répond.
 *
 * ⚠️ Ce fichier ne mesure AUCUNE performance. Il prouve le MONTAGE (combien de nœuds
 * entrent dans le DOM) et l'ATTEIGNABILITÉ (la dernière commune est-elle accessible).
 * Les chiffres de TBT/LCP sont hors CI, à la main, et consignés dans le fichier de
 * story (AC-6) : un seuil de perf sur runner GitHub partagé clignote, et un test qui
 * clignote finit en `skip` en trois semaines.
 */
import { test, expect } from '@playwright/test'
import type { Page } from '@playwright/test'
import { mockHomeAPIs, withCleanPreview } from './helpers/mock-api'
import { skipIfAccessGateActive } from './helpers/skip-helpers'
import { memeChemin } from './helpers/memeChemin'
import { E2E_BASE_URL } from '../playwright.config'

/** Volumétrie RÉELLE du type `com` sur l'instance mesurée — pas un chiffre rond. */
const NB_ZONES = 2457
const ZONES = Array.from({ length: NB_ZONES }, (_, i) => ({
  code: String(60000 + i),
  nom: `Commune ${String(i).padStart(4, '0')}`,
  nb_obs: 10 + i,
  nb_esp: 3 + (i % 40),
}))

/**
 * Sert la grosse fixture APRÈS `mockHomeAPIs` — le dernier `page.route()` enregistré
 * gagne, donc l'ordre n'est pas cosmétique : inversé, la liste retomberait sur
 * l'unique commune de `mockHomeAPIs` et tous les plafonds de ce fichier passeraient
 * en ne prouvant plus rien.
 */
async function servirGrosseListe(page: Page) {
  await mockHomeAPIs(page)
  await page.route(
    url => memeChemin(url, '/api/territoires/stats'),
    r => {
      const type = new URL(r.request().url()).searchParams.get('type')
      return r.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(type === 'com' ? ZONES : []),
      })
    }
  )
}

/** Le conteneur scrollable : le parent du spacer virtuel. */
function conteneurScroll(page: Page) {
  return page.locator('[data-testid="zone-list"]').locator('xpath=..')
}

/**
 * Pose le cookie d'accès si l'opérateur en fournit la valeur — pour pouvoir jouer
 * cette suite en local SANS toucher à `admin_config['site_access']`, qui est partagé
 * avec les instances déployées sur la même base.
 *
 * ⚠️ Inerte en CI (variable absente), où le gate est de toute façon désactivé faute de
 * base. Ce n'est pas un contournement : c'est exactement le cookie qu'un opérateur
 * obtient en saisissant le mot de passe sur `/acces`. Sans la variable, le
 * comportement historique (`skipIfAccessGateActive`) est strictement conservé.
 *
 *   E2E_ACCESS_TOKEN=$(node -e "…hmac(AUTH_SECRET, 'obs:access:v<version>')…") npx playwright test
 */
async function poserCookieAcces(page: Page) {
  const token = process.env.E2E_ACCESS_TOKEN
  if (!token) return
  // ⚠️ `E2E_BASE_URL` et non une constante recopiée : c'est la source de vérité unique
  // du baseURL (cf. playwright.config.ts). Un port codé en dur ferait cibler
  // `addCookies` sur la mauvaise origine — échec SILENCIEUX, le cookie n'est jamais
  // envoyé et le test se contente de se skipper.
  await page.context().addCookies([{ name: 'obs_access', value: token, url: E2E_BASE_URL }])
}

async function ouvrirListe(page: Page): Promise<boolean> {
  await poserCookieAcces(page)
  await servirGrosseListe(page)
  await page.goto(withCleanPreview('/territoires/'))
  if (await skipIfAccessGateActive(page)) return false
  await page.locator('[data-testid="zone-row"]').first().waitFor({ timeout: 30_000 })
  return true
}

test.describe('Sidebar — liste des territoires virtualisée', () => {
  test('AC-4 — 2 457 zones servies, au plus 30 lignes et moins de 2 000 paths', async ({ page }) => {
    if (!await ouvrirListe(page)) return

    // Baseline mesurée le 2026-07-28 : 2 457 lignes montées, 19 656 `<path>` — soit
    // 100 % des paths de la page (aucun graphique n'était en cause).
    expect(await page.locator('[data-testid="zone-row"]').count()).toBeLessThanOrEqual(30)
    expect(await page.locator('[data-testid="zone-row"]').count()).toBeGreaterThanOrEqual(5)

    const paths = await page.evaluate('document.querySelectorAll("svg path").length')
    expect(paths).toBeLessThan(2000)

    // ⚠️ TÉMOIN POSITIF — sans lui, ce test resterait vert si la page ne servait que
    // 30 zones au lieu de 2 457, ce qui viderait les deux plafonds ci-dessus de tout
    // sens. Le rôle était tenu par le compteur textuel `zone-count`, RETIRÉ le
    // 2026-07-29 (arbitrage produit) ; la hauteur réservée par le spacer prouve
    // exactement la même chose — 2 457 × 86 px — et ne dépend d'aucun affichage.
    const hauteurSpacer = await page.locator('[data-testid="zone-list"]').evaluate(
      el => (el as HTMLElement).getBoundingClientRect().height
    )
    expect(hauteurSpacer).toBeGreaterThan(200_000)
  })

  test('AC-5 — scrollé tout en bas, la DERNIÈRE zone est visible et cliquable', async ({ page }) => {
    if (!await ouvrirListe(page)) return
    const sc = conteneurScroll(page)

    // ⚠️ PIÈGE N°1 DE LA VIRTUALISATION : un `getTotalSize()` faux rend la fin de liste
    // INATTEIGNABLE. La liste a l'air complète, l'ascenseur a l'air normal, et les
    // 2 400 dernières communes n'existent plus pour l'utilisateur.
    await sc.evaluate(el => { el.scrollTop = el.scrollHeight - el.clientHeight })

    const derniere = page.getByText(ZONES[NB_ZONES - 1].nom, { exact: false })
    await expect(derniere).toBeVisible()
    // ⚠️ Le clic vise le BOUTON de sélection, pas le texte (2026-10-05, story
    // `backlog-e2e-reprise-5-mobile-responsive`). Le contenu de la ligne est `pointer-events-none`
    // (patron PREP-2) : c'est le bouton en surcouche `absolute inset-0` qui reçoit tout clic sur la
    // ligne. Cliquer le `<span>` faisait attendre Playwright 30 s sur « intercepts pointer
    // events », alors qu'un doigt, lui, atteint bien le bouton. C'est aussi le nom accessible
    // qu'un lecteur d'écran annonce.
    await page.getByRole('button', { name: `Sélectionner ${ZONES[NB_ZONES - 1].nom}` }).click()
    // Sélectionnée ⇒ son bouton overlay porte l'état pressé.
    // ⚠️ `aria-pressed` est sur le `<button>` INTERNE, pas sur la ligne (patron PREP-2,
    // correctif de revue 2026-07-29) : la ligne est un `<div>` sans rôle, c'est ce qui
    // lève `nested-interactive`. Un sélecteur
    // `[data-testid="zone-row"][aria-pressed="true"]` ne matcherait plus rien.
    await expect(
      page.locator('[data-testid="zone-row"]:has(button[aria-pressed="true"])')
    ).toContainText(ZONES[NB_ZONES - 1].nom)
  })

  test('AC-5 bis — la hauteur réservée est celle des 2 457 lignes, pas des lignes montées', async ({ page }) => {
    if (!await ouvrirListe(page)) return
    const hauteur = await page.locator('[data-testid="zone-list"]').evaluate(
      el => (el as HTMLElement).getBoundingClientRect().height
    )
    // 2 457 × 86 px. Tolérance large : on veut distinguer « des dizaines de milliers de
    // px » de « quelques centaines », pas valider un arrondi sous-pixel.
    expect(hauteur).toBeGreaterThan(200_000)
  })

  test('AC-10 — filtrer ramène en tête, et la 1ʳᵉ ligne est la 1ʳᵉ zone FILTRÉE', async ({ page }) => {
    if (!await ouvrirListe(page)) return
    const sc = conteneurScroll(page)

    await sc.evaluate(el => { el.scrollTop = 86 * 1500 })
    await expect(page.locator('[data-testid="zone-row"]').first()).not.toContainText('Commune 0000')

    await page.getByPlaceholder('Nom de la commune').fill('Commune 020')

    await expect(page.locator('[data-testid="zone-row"]').first()).toContainText('Commune 0200')
    expect(await sc.evaluate(el => el.scrollTop)).toBe(0)
  })

  test('AC-A5 — le champ de recherche reste visible au fond de la liste (remplaçant de Ctrl+F)', async ({ page }) => {
    if (!await ouvrirListe(page)) return
    const champ = page.getByPlaceholder('Nom de la commune')
    await expect(champ).toBeVisible()

    await conteneurScroll(page).evaluate(el => { el.scrollTop = el.scrollHeight - el.clientHeight })

    // ⚠️ Sans `sticky`, il a défilé hors de vue — et comme la virtualisation a retiré de
    // la page le texte des ~2 433 lignes non montées, `Ctrl+F` ne le remplace plus.
    // Il n'existerait alors PLUS AUCUN chemin vers une commune non montée.
    await expect(champ).toBeInViewport()
  })

  test('AC-9 — un filtre sans résultat ne casse pas la liste, et on en revient', async ({ page }) => {
    if (!await ouvrirListe(page)) return
    const champ = page.getByPlaceholder('Nom de la commune')

    await champ.fill('zzzzz-aucune-chance')
    await expect(page.locator('[data-testid="zone-row"]')).toHaveCount(0)

    // Le hook doit avoir été appelé HORS de la garde `length > 0` : sinon React lève
    // « Rendered fewer hooks than expected » et la page est morte à partir d'ici.
    await champ.fill('')
    await expect(page.locator('[data-testid="zone-row"]').first()).toBeVisible()
  })

  test('AC-NEG-3 — aucun id de dégradé dupliqué, avant et après scroll', async ({ page }) => {
    if (!await ouvrirListe(page)) return
    // Deux `id` identiques dans un document SVG = rendu indéfini : l'icône devient
    // grise, sans qu'aucune erreur ne soit levée. Avant la virtualisation, ce document
    // en portait 2 457.
    const doublons = `
      (function () {
        var ids = Array.prototype.map.call(document.querySelectorAll('linearGradient'), function (g) { return g.id });
        return ids.length - new Set(ids).size;
      })()
    `
    expect(await page.evaluate(doublons)).toBe(0)
    await conteneurScroll(page).evaluate(el => { el.scrollTop = 86 * 900 })
    await page.waitForTimeout(300)
    expect(await page.evaluate(doublons)).toBe(0)
  })
})
