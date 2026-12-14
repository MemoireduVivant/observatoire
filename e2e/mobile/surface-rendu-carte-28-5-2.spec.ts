// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * MONTAGE PARESSEUX DE LA CARTE — fiche espèce sur téléphone (story `28-5.2`, AC9).
 *
 * Il répond à UNE question : **la carte d'occurrence est-elle encore absente à l'arrivée, et
 * arrive-t-elle quand le lecteur l'approche ?**
 *
 * ⛔ **Ce n'est PAS un seuil de durée, et il ne doit jamais le devenir.** L'Epic 28 les refuse
 * nommément : *un seuil de perf sur un runner partagé produit un test instable, donc désactivé,
 * donc un mensonge*. Ce qu'on vérifie ici est **structurel** — des nœuds, sur une page à
 * fixtures figées — pas une milliseconde.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────
 * ⛔ **POURQUOI LE COMPTE DE `<svg>` N'EST PLUS UNE ASSERTION** (revue adverse du 2026-09-07,
 * trois couches convergentes, deux mesures). La première rédaction figeait
 * `SVG_AU_CHARGEMENT = 55` en **égalité stricte**. Ce cliquet était faux-rouge par
 * construction, pour **deux causes indépendantes qui se cumulent** :
 *
 * 1. **L'INSTANT n'est pas contraint.** `route.preparer` n'attend que `main` et `h1` en
 *    `attached` (`_fixtures/routes.ts:179-187`) ; la page continue de se peupler pendant qu'on
 *    compte. Mesuré : `t0 = 55`, puis `57`, puis **60** stabilisé ; en `--repeat-each=6`, six
 *    échecs sur six. Le nombre ne mesurait pas la surface, il mesurait **la vitesse du
 *    runner** — c'est-à-dire un seuil de durée, exactement ce que l'en-tête interdit.
 *
 * 2. **LE TERRAIN n'est pas le même en CI et en local, et l'écart est STRUCTUREL.**
 *    `mockEspeceClientAPIs` mocke `/identite`, `/stats`, `/points`, `/mailles` et
 *    `/observations` — **jamais `/territoires`**. Sans base, cette route rend 500,
 *    `filtresPresents` est faux et **aucun input de filtre n'est monté** ; avec la base de dev,
 *    ils le sont. Ce constat n'est pas neuf : il est déjà écrit, en toutes lettres, dans
 *    `debordement-fiche-espece-28-1-3.spec.ts:253-275`. Une valeur mesurée en local ne peut
 *    donc pas valoir en CI, et réciproquement — et le message d'échec de la première rédaction
 *    ordonnait d'*abaisser la constante*, c'est-à-dire de graver le chiffre du terrain le plus
 *    lent en accusant la surface.
 *
 * ⚠️ Le harnais le disait déjà, et il faut le lire comme une décision, pas comme une glose :
 * `_fixtures/routes.ts:31-33` — *« le nombre de nœuds d'une fiche varie d'un poste à l'autre.
 * Aucun compte de coupables n'est reproductible : c'est une raison de plus pour que G1 ne fige
 * aucun chiffre (D10 de 28-0.2). »* Le cliquet d'AC9 figeait précisément ce chiffre-là.
 *
 * ⇒ **Le compte est CONSERVÉ, mais en ANNOTATION** : il reste lisible dans le rapport HTML et
 * dans les logs CI (donc une dérive se voit), et il n'ordonne plus rien à personne. Ce que la
 * spec ASSERTE est ce qui est déterministe **et** ce que la story contrôle réellement : la
 * carte n'est pas montée à l'arrivée, et elle l'est après approche.
 *
 * ⚠️ **Ce n'est pas un renoncement à AC9, c'est le report de sa moitié non mesurable.** La
 * condition de rétablissement est écrite et chiffrable : mocker les quatre routes que
 * `mockEspeceClientAPIs` laisse passer (`/territoires`, `/media`, `/repartition`,
 * `/description`) dans `_fixtures/routes.ts` — la source unique des mocks (D9 de 28-0.2) —
 * puis mesurer la valeur **dans le harnais CI**, après stabilisation. Item `28-5.2-G`.
 * ⛔ Ne pas rétablir un chiffre mesuré sur un poste de développement : ce serait rejouer,
 * à l'identique, la faute que ce paragraphe documente.
 * ─────────────────────────────────────────────────────────────────────────────────────────
 *
 * ⛔ **Les nombres 294 et 68 de 28-5.1 n'ont RIEN à faire ici** (F6 de la story) : autre
 * instrument (`scripts/spike_perf_fiche_mobile_28_5_1.ts`), autre terrain (`next start` contre
 * la base RÉELLE, `deviceScaleFactor: 3`, UA iPhone), autre cible (`/espece/791564`,
 * inatteignable sans base).
 *
 * ⛔ **`raisonDeSkip` est appelée AVANT `preparer`** : `withFicheBypass` **JETTE** quand
 * `OBS_E2E_BYPASS_SECRET` est absent, il ne skippe pas.
 */
import { test, expect } from '@playwright/test'
import { ROUTES_VISITEUR, raisonDeSkip, type RouteVisiteur } from './_fixtures/routes'

/**
 * ⚠️ **150 s, alignés sur les treize autres specs du projet `mobile`** (ajouté en revue adverse
 * le 2026-09-07). Cette spec était la SEULE à n'en déclarer aucun, donc à hériter des **30 s**
 * de `playwright.config.ts:40` — alors que `route.preparer` s'autorise à lui seul 2 × 25 s, et
 * que `_fixtures/routes.ts:67-75` documente qu'une PREMIÈRE visite de fiche sur le serveur
 * `npm run dev` dépasse 15 s (compilation webpack de l'arbre). Première dans l'ordre du projet,
 * elle expirait **pendant `preparer`**, avant d'avoir rien vérifié ; `retries: 2` triplait
 * l'attente et emportait au passage le budget d'étape de 90 s. Deux rouges, dont aucun ne
 * nommait la cause.
 */
test.describe.configure({ timeout: 150_000 })

const routeOu = (id: string): RouteVisiteur => {
  const r = ROUTES_VISITEUR.find((x) => x.id === id)
  if (!r) throw new Error(`[28-5.2] route introuvable dans ROUTES_VISITEUR : ${id}`)
  return r
}

test.describe('28-5.2 — la carte d’occurrence n’est montée que lorsqu’on l’approche', () => {
  /**
   * ⚠️ **UN SEUL `goto`, et ce n'est pas de l'élégance.** Le budget CI de 90 s vaut pour TOUT
   * le projet `mobile`, et la première visite d'une route y paie la compilation webpack de son
   * arbre (le serveur est lancé par `npm run dev`, jamais par un build). Deux tests qui
   * chargeraient la même fiche paieraient deux fois — pour deux moitiés de la même question.
   *
   * ⚠️ **L'ordre des trois moments est PORTANT** : on constate AVANT de défiler, sinon la
   * mesure inclut la carte et la garde devient aveugle à ce qu'elle existe pour protéger
   * (leçon de l'item `28-3.6-G` : une garde qui défile d'abord mesure une page entière, pas un
   * montage).
   */
  test('à l’arrivée : la section sans sa carte ; après défilement : la carte', async ({ page }, testInfo) => {
    const route = routeOu('fiche-espece')
    const raison = raisonDeSkip(route)
    test.skip(Boolean(raison), raison ?? '')

    await route.preparer(page)
    test.skip(page.url().includes('/acces'), 'Gate site_access actif — désactiver avant la passe E2E')

    // TÉMOIN — la page est bien celle qu'on croit. Sans lui, une garde serait verte sur une
    // redirection, une 404 ou une coquille vide, c'est-à-dire sur la panne la plus grave.
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()

    const section = page.locator('[data-section-key="carte"]')
    await expect(section).toBeAttached()

    // ── 1. LA CARTE N’EST PAS LÀ, ET C’EST LA SENTINELLE QUI LA RETIENT ─────────
    //
    // ⛔ **`data-montage="differe"` est le DISCRIMINANT, et sans lui cette moitié ne mordait
    // pas** (revue adverse du 2026-09-07). Le placeholder de la sentinelle est, par
    // construction, le MÊME markup que le `loading:` de `EspeceMapClientLoader` (même hauteur,
    // même `role="status"`, même `aria-busy`) : « placeholder présent + carte absente » est
    // donc tout aussi vrai d'un montage IMMÉDIAT dont le chunk n'a pas fini de charger.
    // Quelqu'un qui retirerait `MontageAuDefilement` de la section laissait la spec **verte**.
    await expect(
      section.locator('[data-montage="differe"]'),
      'la sentinelle ne retient plus la carte : montage paresseux retiré, ou remonté hors de la section',
    ).toBeAttached()
    // Le placeholder tient la place, et il l'annonce aux technologies d'assistance.
    await expect(section.locator('[role="status"][aria-busy="true"]')).toBeAttached()
    await expect(page.getByTestId('espece-map')).toHaveCount(0)
    // TÉMOIN — la section EXISTE quand même (titre, landmark, ancre de sommaire) : c'est la
    // moitié silencieuse de l'AC. Une cellule vide serait écartée du compte du sommaire.
    await expect(section.getByRole('heading')).toBeAttached()

    // ── 2. LA SURFACE DE RENDU, EN ANNOTATION — jamais en assertion (voir l’en-tête) ──
    //
    // Stabilisé avant lecture : un compte pris « en plein vol » mesure la vitesse du runner.
    // Il reste informatif (rapport HTML, log CI) et n'ordonne rien : une dérive se lit, elle
    // ne rougit pas sur un chiffre que ce harnais ne peut pas rendre reproductible.
    const compterSvg = () => page.evaluate(() => document.querySelectorAll('svg').length)
    let compte = await compterSvg()
    for (let i = 0; i < 8; i++) {
      await page.waitForTimeout(250)
      const suivant = await compterSvg()
      if (suivant === compte) break
      compte = suivant
    }
    testInfo.annotations.push({
      type: 'surface-rendu',
      description: `${compte} <svg> montés à l'arrivée (informatif — non reproductible d'un terrain à l'autre, cf. en-tête et item 28-5.2-G)`,
    })

    // ── 3. ON L’APPROCHE, ELLE ARRIVE ───────────────────────────────────────────
    await section.scrollIntoViewIfNeeded()
    await expect(page.getByTestId('espece-map')).toBeVisible({ timeout: 20_000 })
    await expect(section.locator('[data-montage="fait"]')).toBeAttached()
  })
})
