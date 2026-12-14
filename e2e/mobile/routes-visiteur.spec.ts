// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Spec de FUMÉE des six surfaces visiteur (story 28-0.2, T4 / AC8).
 *
 * ── Ce qu'elle prouve, et rien de plus ───────────────────────────────────────
 * Que `_fixtures/routes.ts` est une source unique **qui charge vraiment** : pour chacune
 * des six entrées, les mocks suffisent, la page se rend, et son `<main>` porte du contenu.
 * C'est la seule preuve qui empêche une entrée de pourrir en silence — un mock déplacé, une
 * URL changée, une garde SSR ajoutée — pendant que les stories de Phase 1 croient mesurer
 * un débordement sur une page vide.
 *
 * ⛔ **AUCUNE assertion de débordement ici (D10).** La ligne G1 du document d'Epic dit deux
 * choses incompatibles : « écrite en Phase 0 en `test.fail()` avec le compte en dur », puis
 * « écrite par écran, à la fin de la correction de cet écran ». **La seconde gagne**, et
 * pour la raison qu'elle donne elle-même : « écrite globalement, elle démarre rouge, on
 * l'annote, et six mois plus tard elle est en `skip` ». Un `test.fail()` global à 4 coupables
 * en dur serait de surcroît **faux dès son écriture** — les comptes de M15 dépendent du
 * viewport (390 : 1 coupable sur l'accueil territoire, 412 : 0, 360 : 2), et le harnais rend
 * d'autres chiffres que l'instance (le mock affiche « 125 000 » là où la base rend un nombre
 * plus court, donc une rangée plus large, donc un dépassement différent).
 *
 * ⛔ Aucun titre de test d'ici ne correspond aux motifs `--grep-invert` de la CI
 * (`POST-INTERACTION`, `home (/)`, `territoire (/territoire/com`, `comparaison territoire …
 * barre de filtres`) : les titres citent l'`id` de la route, jamais son URL entre parenthèses.
 */
import { test, expect } from '@playwright/test'
import { ROUTES_VISITEUR, ROUTE_ENTREE, raisonDeSkip } from './_fixtures/routes'
import { skipIfAccessGateActive } from '../helpers/skip-helpers'

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })

/**
 * ⚠️ 90 s au lieu des 30 s de la config, et le plafond est posé au niveau du FICHIER, pas
 * d'un `describe`. Deux raisons, la seconde relevée en revue adverse :
 *
 * 1. Le serveur E2E est un `npm run dev`, et chacune de ces routes est visitée ICI pour la
 *    première fois — elle paie donc sa compilation webpack en entier (fiche taxon supra
 *    mesurée à plus de 15 s). Un plafond trop bas ne produit PAS un échec instructif : il
 *    produit un `Test timeout exceeded` générique là où le fichier promet « aucun <main>
 *    rendu » ou « le <main> est VIDE », et envoie chercher le défaut dans les mocks.
 * 2. ⛔ **L'arithmétique doit couvrir la SOMME des attentes, pas la plus longue.** Un
 *    `preparer` enchaîne `goto` puis DEUX `attendreRepere` à 25 s (`ATTENTE_CHARGEMENT_MS`,
 *    `routes.ts`) : le pire cas franchit les 60 s d'origine, et le message soigneusement
 *    rédigé de chaque attente était alors perdu au profit du timeout de test.
 *    Le second `describe` n'était de surcroît couvert par AUCUN plafond relevé, alors qu'il
 *    fait lui aussi un `goto` sur un accueil complet (la racine).
 *
 * ⚠️ Ce plafond ne rend rien plus lent : il ne s'applique qu'aux échecs. Le budget CI du
 * projet `mobile` (90 s, `.github/workflows/e2e.yml`) reste mesuré sur la passe VERTE.
 */
test.describe.configure({ timeout: 90_000 })

test.describe('28-0.2 · les six surfaces visiteur se chargent a 390 px', () => {
  for (const route of ROUTES_VISITEUR) {
    test(`surface ${route.id} : le main se rend et porte du contenu`, async ({ page }) => {
      const raison = raisonDeSkip(route)
      // ⚠️ Le skip est décidé AVANT `preparer` : `withFicheBypass` jette (fait F3).
      test.skip(raison !== null, raison ?? '')

      await route.preparer(page)
      if (await skipIfAccessGateActive(page)) return

      const main = page.getByRole('main')
      await expect(main.first(), `${route.libelle} : aucun <main> rendu`).toBeAttached()

      const texte = await main.first().textContent()
      expect(
        (texte ?? '').trim().length,
        `${route.libelle} (${route.url}) : le <main> est VIDE. La page s'est rendue, donc ` +
          'ce n’est pas un 404 : c’est un mock qui ne suffit plus, ou une garde SSR ajoutée. ' +
          'Réparer l’entrée dans `_fixtures/routes.ts`, jamais dans la story qui la consomme.',
      ).toBeGreaterThan(0)
    })
  }
})

test.describe('28-0.2 · la table des routes est bien la source unique', () => {
  test('six entrees, des identifiants et des URL distincts', async () => {
    expect(ROUTES_VISITEUR).toHaveLength(6)
    expect(new Set(ROUTES_VISITEUR.map(r => r.id)).size).toBe(6)
    expect(new Set(ROUTES_VISITEUR.map(r => r.url)).size).toBe(6)
    // Règle R7 de l'Epic : `/admin/*` est hors doctrine mobile, ni mesuré ni gardé.
    expect(ROUTES_VISITEUR.filter(r => r.url.startsWith('/admin'))).toEqual([])
    // Exactement deux surfaces passent par le bypass signé (les deux fiches).
    expect(ROUTES_VISITEUR.filter(r => r.requiertBypass).map(r => r.id)).toEqual([
      'fiche-espece',
      'fiche-taxon',
    ])
  })

  test('la racine est le 7e ecran du rituel, et elle redirige', async ({ page }) => {
    // ⚠️ La raison pour laquelle `/` n'est PAS une entrée de `ROUTES_VISITEUR` : c'est un
    // 307 dont la cible dépend du tenant. Ce test mesure la redirection ; il ne mesure pas
    // une septième page, parce qu'il n'y en a pas.
    expect(ROUTE_ENTREE).toBe('/')
    expect(ROUTES_VISITEUR.map(r => r.url)).not.toContain(ROUTE_ENTREE)

    await page.goto(ROUTE_ENTREE)
    await page.waitForLoadState('domcontentloaded')
    if (await skipIfAccessGateActive(page)) return
    // ⚠️ Le slash final compte : `trailingSlash` de Next fait atterrir sur `/especes/`.
    const chemin = new URL(page.url()).pathname.replace(/\/+$/, '') || '/'
    // ⚠️ Les DEUX cibles sont légitimes, et lesquelles dépend de la base : sur un poste dont
    // la base de dev pose `default_world = 'espece'`, la racine atterrit sur `/especes`. Ce
    // test mesure qu'elle REDIRIGE vers un accueil, jamais lequel — figer la cible ferait
    // rougir la suite au gré du réglage d'un tenant.
    expect(
      ['/territoires', '/especes'],
      `la racine a atterri sur ${chemin} : ni l’un ni l’autre des deux accueils. ` +
        'Relire `landingFor(mode, preferred)` — la préférence n’est honorée qu’en mode `dual`.',
    ).toContain(chemin)
  })
})
