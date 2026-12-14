// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-2.2 (AC7, AC8, AC9) — le conteneur à défilement au site de rendu des fiches.
 *
 * ── Ce que cette spec prouve, et que rien d'autre ne peut prouver ────────────
 * La garde `mobileScrollContainerCablage.test.ts` (R1) est **textuelle** : elle se contourne
 * par une variable intermédiaire. Ici, la preuve est **comportementale**, et son témoin est
 * `phenologie` — dont le palier (450) ne vient QUE de `FICHE_MOBILE_MIN_WIDTH`, la table de
 * 28-2.1. Un développeur qui aurait recopié le geste territoire
 * (`STATS_REGISTRY.find(...)?.mobileMinWidth`, correct là-bas, faux ici) obtiendrait
 * `undefined` sur cette clé, aucun conteneur, et **c'est cette spec qui rougirait**.
 *
 * ── L'AC à 768 px : réputé irréalisable, et il ne l'est pas (F6) ─────────────
 * L'Epic 28 écrit **deux fois** que la preuve à 768 est impossible parce que « les 3 stats à
 * 700 sont toutes `defaultVisible: false` ». La prémisse porte sur le registre **TERRITOIRE** ;
 * la fiche ne le lit pas pour décider de sa visibilité — elle a `FICHE_DEFAULT_VISIBLE`, où
 * `calendarObs` (palier **700**, hérité du territoire) et `phenologie` (palier **450**, table
 * fiche) sont **tous deux visibles par défaut** sur la fiche espèce.
 *
 * ⇒ À 768 px, sur la page NUE, la preuve est à **double sens** : `calendarObs` défile,
 * `phenologie` ne défile pas. C'est le seul montage qui prouve que l'activation est bien par la
 * **MESURE** et non par un gabarit — un `sm:` ressuscité les ferait défiler **toutes les
 * deux**, un plancher ignoré **aucune des deux**. Les deux branches de la cascade de 28-2.1
 * (table fiche / héritage territoire) sont exercées par la même page.
 *
 * ⚠️ Largeur de zone MESURÉE à 768 px : **688 px** (l'Epic l'estimait à ≈ 672). Dans
 * l'encadrement `[450, 700[` : F7 tient, et l'AC est vert pour la bonne raison.
 *
 * ⛔ **Aucune URL forgée.** Le mécanisme `?stats=…` existe
 * (`e2e/fiches-especes/garde-url-stats-hors-contexte.spec.ts`), et il prouverait le
 * comportement d'une **URL de test**, pas celui de la page que reçoit un visiteur.
 *
 * ── Le volet TAXON à 768 : l'AC négatif de la story est FAUX, mesuré ─────────
 * ⛔ **La story prescrit ici « aucune carte visible par défaut ne défile », au motif (F6) que
 * le maximum des paliers visibles par défaut côté taxon serait 600. C'est FAUX, mesuré le
 * 2026-09-05** : la fiche taxon monte **15 cartes réellement visibles** (688 px de large,
 * hauteur non nulle), dont **trois à 700** — `calendarObs`, `bumpFamilles`, `areaBumpFamilles`
 * —, absentes de `FICHE_DEFAULT_VISIBLE.taxon` et pourtant bel et bien rendues. Elles
 * défilent, et elles ont RAISON de défiler : 688 < 700, c'est la règle R4 qui s'applique.
 *
 * ⇒ L'AC est reformulé **sans rien perdre de ce qu'il devait attraper**, et il y gagne : la
 * relation est vérifiée **carte par carte, dans les deux sens, purement par observation du
 * DOM**. Toute carte qui défile doit porter un `min-width` **strictement supérieur** à sa
 * boîte — un plancher appliqué trop tôt (600 dans une boîte de 688) rougirait ici, ce que
 * « rien ne défile » n'aurait attrapé que par accident. Et un témoin nommé (`phenologie`,
 * palier 450) prouve que le défilement n'est pas universel : un `sm:` ressuscité le ferait
 * défiler, la mesure ne le fait pas.
 *
 * ⛔ **La spec n'importe rien de `src/**`** (doctrine du détecteur, 28-0.2/D2) : elle mesure ce
 * que le NAVIGATEUR REND, jamais ce que le code prétend. C'est aussi ce qui la rend robuste à
 * la composition du harnais sans base, qui n'est pas celle d'une instance réelle.
 *
 * ── AC9 : le détecteur ne compte pas un coupable de plus ─────────────────────
 * Baseline relevée le 2026-09-05 sur `8d44759b` (HEAD avant la story, qui inclut le correctif
 * 28-1.3) : **0 coupable** sur les 4 combinaisons (`fiche-espece` / `fiche-taxon` × 390 / 768).
 * L'égalité est **STRICTE**. ⛔ Ne jamais l'assouplir en « au plus N » : cette story ne corrige
 * aucun débordement, elle promet de n'en créer aucun.
 *
 * ⚠️ **`collectOverflowers(page)` est appelé NU** — rideau R4 d'`overflowDetecteurCablage.test.ts` :
 * seul l'auto-test passe un second argument. ⛔ Ne pas ajouter ce fichier à `APPELANTS_AVEC_OPTIONS`.
 *
 * ⛔ Aucun titre de test d'ici ne correspond aux motifs `--grep-invert` de la CI
 * (`POST-INTERACTION`, `home (/)`, `territoire (/territoire/com`, `comparaison territoire …
 * barre de filtres`) : un titre malheureux disparaîtrait de la CI **sans un mot**.
 */
import { test, expect, type Page } from '@playwright/test'
import { collectOverflowers, formaterCoupables } from './_fixtures/overflow'
import { ROUTES_VISITEUR, raisonDeSkip } from './_fixtures/routes'
import { skipIfAccessGateActive } from '../helpers/skip-helpers'
import { memeChemin } from '../helpers/memeChemin'

/**
 * ⚠️ Plafond au niveau du FICHIER, calibré sur la somme des attentes (précédent
 * `routes-visiteur.spec.ts`) : le serveur E2E est un `npm run dev` et la fiche taxon paie
 * plus de 15 s de compilation webpack à sa première visite. Ne rend rien plus lent — il ne
 * s'applique qu'aux échecs.
 */
test.describe.configure({ timeout: 150_000 })

const FICHE_ESPECE = ROUTES_VISITEUR.find((r) => r.id === 'fiche-espece')!
const FICHE_TAXON = ROUTES_VISITEUR.find((r) => r.id === 'fiche-taxon')!

/** Baseline T0, mesurée AVANT la première ligne de code de la story (voir l'en-tête). */
const COUPABLES_BASELINE = 0

/**
 * Le calendrier de la fiche espèce lit `/api/especes/{cd}/journalier/`, un fetch paresseux que
 * le harnais (`mockEspeceClientAPIs`) ne sert pas.
 *
 * ⛔ **Sans ce mock, `calendarObs` ne peut PAS défiler en CI, et ce n'est pas un défaut du
 * produit.** Sans base, la route répond 500, la carte affiche « Aucune observation pour ce
 * filtre », et depuis 28-2.4 un graphique vide le SIGNALE à son conteneur, qui renonce à son
 * plancher (`EtatVideProvider`) : centrer un message sur 700 px dans une boîte de 310 était le
 * défaut que 28-2.4 corrige. Les trois assertions sur `calendarObs` étaient vertes le
 * 2026-09-06 sur un serveur AVEC base, et rouges depuis dans les conditions de la CI (mesuré le
 * 2026-10-05). Le mock vit ici et non dans `routes.ts`, dont l'en-tête interdit d'y écrire un
 * mock neuf (même choix que `cibles-tactiles-28-1-6.spec.ts` pour les photos).
 *
 * Un point par semaine sur quatre années pleines : la fenêtre du calendrier de fiche
 * (`FICHE_CALENDAR_WINDOW`) est de quatre ans, elle s'ouvre donc peuplée.
 */
const JOURNALIER = Array.from({ length: 4 * 52 }, (_, i) => {
  const jour = new Date(Date.UTC(2021, 0, 4 + 7 * i))
  return { date_iso: jour.toISOString().slice(0, 10), nb_obs: 1 + (i % 9) }
})

async function servirJournalierEspece(page: Page, cdRef: string): Promise<void> {
  await page.route(
    (url) => memeChemin(url, `/api/especes/${cdRef}/journalier`),
    (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ journalier: JOURNALIER }) }),
  )
}

/** Le `cd_ref` de la route fiche espèce, lu dans son URL : jamais recopié. */
const cdRefDe = (url: string) => {
  const cd = (url.match(/\/espece\/(\d+)/) ?? [])[1]
  // Sans cd_ref, le mock s'enregistrerait sur `/api/especes//journalier` et ne servirait rien, en silence.
  if (!cd) throw new Error(`cd_ref introuvable dans l'URL de la route fiche : ${url}`)
  return cd
}

/** La zone graphe d'une carte, par sa clé de stat. */
const zone = (page: Page, cle: string) => page.locator(`[data-testid="fiche-chart-${cle}"]`)

/**
 * L'état de défilement d'une carte, relevé dans la page.
 *
 * ⛔ Le sélecteur est `.overflow-x-auto`, jamais un `data-testid` : c'est la CLASSE que
 * `MobileScrollContainer` pose (et refuse de passer en style inline, sa docstring le dit), et
 * c'est le repère qu'utilise déjà `e2e/responsive-mobile.spec.ts` côté territoire. Le miroir
 * fiche est `[data-testid="fiche-chart-…"]`.
 */
async function etatDefilement(page: Page, cle: string) {
  return page.evaluate((c) => {
    const z = document.querySelector(`[data-testid="fiche-chart-${c}"]`)
    if (!z) return { presente: false } as const
    const scroller = z.querySelector('.overflow-x-auto') as HTMLElement | null
    const piste = z.querySelector('[style*="min-width"]') as HTMLElement | null
    return {
      presente: true,
      largeurZone: Math.round(z.getBoundingClientRect().width),
      defile: scroller !== null,
      minWidth: piste?.style.minWidth ?? null,
      debordeReellement: scroller ? scroller.scrollWidth > scroller.clientWidth : false,
    } as const
  }, cle)
}

/** Les clés dont la carte est montée sur la page, avec leur état de défilement. */
async function toutesLesCartes(page: Page) {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-testid^="fiche-chart-"]')).map((z) => ({
      cle: (z.getAttribute('data-testid') ?? '').replace(/^fiche-chart-/, ''),
      defile: z.querySelector('.overflow-x-auto') !== null,
      minWidth: (z.querySelector('[style*="min-width"]') as HTMLElement | null)?.style.minWidth ?? null,
      largeurZone: Math.round(z.getBoundingClientRect().width),
    })),
  )
}

test.describe('28-2.2 — largeur naturelle des graphiques de fiche sur telephone', () => {
  test('AC7 · a 390 px, une carte a palier defile et son voisin herite du territoire', async ({ page }) => {
    const skip = raisonDeSkip(FICHE_ESPECE)
    test.skip(skip !== null, skip ?? '')
    await servirJournalierEspece(page, cdRefDe(FICHE_ESPECE.url))
    await FICHE_ESPECE.preparer(page)
    if (await skipIfAccessGateActive(page)) return

    // ⚠️ TÉMOIN COMPORTEMENTAL DE D1 : le 450 de `phenologie` ne peut venir QUE de la table
    // fiche. Un call-site qui lirait `STATS_REGISTRY` rendrait `undefined` ici.
    await expect(zone(page, 'phenologie')).toBeAttached()
    const pheno = await etatDefilement(page, 'phenologie')
    expect(pheno.presente).toBe(true)
    expect(pheno.defile, 'la carte à palier 450 doit défiler dans une zone de ~310 px').toBe(true)
    expect(pheno.minWidth).toBe('450px')
    expect(pheno.debordeReellement, 'le contenu doit réellement être plus large que la boîte').toBe(true)

    // La seconde branche de la cascade : `calendarObs` hérite son 700 du territoire.
    const cal = await etatDefilement(page, 'calendarObs')
    expect(cal.presente).toBe(true)
    expect(cal.defile).toBe(true)
    expect(cal.minWidth).toBe('700px')
  })

  test('AC7 · a 390 px sur la fiche taxon, une cle fluide ne porte AUCUN scroller (temoin)', async ({ page }) => {
    const skip = raisonDeSkip(FICHE_TAXON)
    test.skip(skip !== null, skip ?? '')
    await FICHE_TAXON.preparer(page)
    if (await skipIfAccessGateActive(page)) return

    // ⚠️ ASSERTION-TÉMOIN (rétro Epic 25, B2). Sans elle, « le conteneur s'active » reste
    // compatible avec « il s'active partout, tout le temps », qui est le bug d'en face.
    // `radialBarPheno` est déclarée `'fluide'` : le conteneur sort avant tout rendu
    // (`if (!minWidth) return <>{children}</>`), donc AUCUN div, AUCUNE classe.
    // ⚠️ Le témoin était `waffleStatuts`, choisi le 2026-09-06 sur un serveur AVEC base. Dans
    // les conditions de la CI (sans base, cube statuts servi vide par `mockTaxonClientAPIs`),
    // la fiche ne compose pas cette carte : le test rougissait sur « introuvable » (mesuré le
    // 2026-10-05). `radialBarPheno` est l'autre clé `'fluide'` de la table fiche
    // (`FICHE_MOBILE_MIN_WIDTH`), alimentée par `stats.pheno`, que le harnais sert peuplé.
    // ⛔ Le témoin doit être RENDU AVEC SES DONNÉES : une carte à palier vidée renonce elle aussi
    // à son défilement (28-2.4), donc un témoin vide serait vert pour la mauvaise raison.
    await expect(zone(page, 'radialBarPheno')).toBeAttached()
    await expect(zone(page, 'radialBarPheno').locator('svg').first()).toBeAttached()
    await expect(zone(page, 'radialBarPheno')).not.toContainText('Aucune')
    const fluide = await etatDefilement(page, 'radialBarPheno')
    expect(fluide.presente).toBe(true)
    expect(fluide.defile, "une clé 'fluide' ne doit fabriquer aucun scroller").toBe(false)
    expect(fluide.minWidth, "une clé 'fluide' ne doit poser aucun `min-width` inline").toBeNull()

    // …et le témoin inverse sur la même page, sinon « rien ne défile » ne prouverait rien.
    const pheno = await etatDefilement(page, 'phenologie')
    expect(pheno.presente).toBe(true)
    expect(pheno.defile).toBe(true)
    expect(pheno.minWidth).toBe('450px')
  })

  test('AC8 · a 768 px sur la page nue, calendarObs defile et phenologie ne defile pas', async ({ page }) => {
    const skip = raisonDeSkip(FICHE_ESPECE)
    test.skip(skip !== null, skip ?? '')
    await page.setViewportSize({ width: 768, height: 844 })
    await servirJournalierEspece(page, cdRefDe(FICHE_ESPECE.url))
    await FICHE_ESPECE.preparer(page)
    if (await skipIfAccessGateActive(page)) return

    const cal = await etatDefilement(page, 'calendarObs')
    const pheno = await etatDefilement(page, 'phenologie')
    expect(cal.presente).toBe(true)
    expect(pheno.presente).toBe(true)

    // ⛔ **L'encadrement est MESURÉ, pas supposé.** L'Epic estime la zone à ≈ 672 px, le relevé
    // dit 688, et TOUT l'AC en dépend : si la zone dépassait 700, les deux cartes cesseraient
    // de défiler et l'AC serait vert **pour la mauvaise raison**. Si cette assertion rougit,
    // ⛔ ne PAS ajuster les bornes — c'est le fait F7 qui est démenti.
    console.log(`@@AC8@@ largeur zone calendarObs a 768 = ${cal.largeurZone} px`)
    expect(cal.largeurZone!, 'la zone doit être SOUS le palier 700').toBeLessThan(700)
    expect(cal.largeurZone!, 'la zone doit être AU-DESSUS du palier 450').toBeGreaterThanOrEqual(450)

    // Palier 700 > zone ⇒ défile.
    expect(cal.defile, 'palier 700 au-dessus de la zone ⇒ défilement').toBe(true)
    expect(cal.minWidth).toBe('700px')
    expect(cal.debordeReellement).toBe(true)

    // Palier 450 < zone ⇒ ne défile pas. Le conteneur EST rendu (le `minWidth` est défini),
    // mais sans la classe ni le `min-width` : c'est la MESURE qui décide.
    expect(pheno.defile, 'palier 450 sous la zone ⇒ aucun défilement').toBe(false)
    expect(pheno.minWidth).toBeNull()
    expect(pheno.largeurZone!, 'la boîte doit mesurer au moins son palier').toBeGreaterThanOrEqual(450)
  })

  test('AC8 · a 768 px sur la fiche taxon, le defilement suit la MESURE, carte par carte', async ({ page }) => {
    const skip = raisonDeSkip(FICHE_TAXON)
    test.skip(skip !== null, skip ?? '')
    await page.setViewportSize({ width: 768, height: 844 })
    await FICHE_TAXON.preparer(page)
    if (await skipIfAccessGateActive(page)) return

    const cartes = await toutesLesCartes(page)
    expect(cartes.length, 'la page doit monter des cartes, sinon l’AC est vide').toBeGreaterThan(3)
    console.log(
      `@@AC8-taxon@@ ${cartes.length} cartes ; defilantes : ` +
        JSON.stringify(cartes.filter((c) => c.defile).map((c) => `${c.cle}=${c.minWidth}`)),
    )

    // ⛔ **Sens 1 — aucun plancher appliqué TROP TÔT.** Toute carte qui défile doit porter un
    // `min-width` STRICTEMENT supérieur à sa boîte. Une carte à 600 qui défilerait dans 688 px
    // rougirait ici : c'est très exactement ce que l'AC existe pour attraper.
    const tropTot = cartes
      .filter((c) => c.defile)
      .filter((c) => !(parseInt(c.minWidth ?? '0', 10) > c.largeurZone))
      .map((c) => `${c.cle} : min-width ${c.minWidth} dans une boîte de ${c.largeurZone} px`)
    expect(
      tropTot,
      "ces cartes défilent alors que leur plancher TIENT dans leur boîte : l'activation ne " +
        'suit plus la mesure (plancher appliqué trop tôt, ou gabarit ressuscité).',
    ).toEqual([])

    // ⛔ **Sens 2 — le défilement n'est pas UNIVERSEL.** Sans ce témoin, « tout ce qui défile a
    // raison » resterait vrai d'une page où tout défile (rétro Epic 25, B2).
    const immobiles = cartes.filter((c) => !c.defile)
    expect(
      immobiles.length,
      'aucune carte ne reste immobile à 768 px : un `sm:` ressuscité ferait exactement cela.',
    ).toBeGreaterThan(0)
    expect(
      immobiles.map((c) => c.minWidth),
      'une carte immobile ne doit porter AUCUN `min-width` inline (le conteneur est rendu, ' +
        'mais la mesure a décidé de ne pas activer).',
    ).toEqual(immobiles.map(() => null))

    // Témoin NOMMÉ : `phenologie`, palier 450, dans une boîte de 688 ⇒ immobile.
    const pheno = cartes.find((c) => c.cle === 'phenologie')
    expect(pheno, '`phenologie` doit être montée sur la fiche taxon').toBeDefined()
    expect(pheno!.defile, 'palier 450 sous une boîte de ~688 px ⇒ aucun défilement').toBe(false)
  })

  // ⛔ **UN TEST PAR COMBINAISON, jamais une boucle sur la MÊME page.** Mesuré le 2026-09-05 :
  // rejouer `preparer()` sur une page déjà préparée ré-enregistre ses `page.route` et le second
  // `goto` n'atteint plus son repère — 25 s de timeout, sur un message (« waiting for
  // getByRole('main') ») qui accuse les mocks au lieu de la boucle.
  for (const route of [FICHE_ESPECE, FICHE_TAXON]) {
    for (const largeur of [390, 768]) {
      test(`AC9 · ${route.id} a ${largeur} px : le detecteur ne compte pas un coupable de plus`, async ({ page }) => {
        const skip = raisonDeSkip(route)
        test.skip(skip !== null, skip ?? '')
        await page.setViewportSize({ width: largeur, height: 844 })
        await route.preparer(page)
        if (await skipIfAccessGateActive(page)) return
        const coupables = await collectOverflowers(page)
        expect(
          coupables.length,
          formaterCoupables(coupables, `${route.libelle} @ ${largeur}px`) +
            `\n  ⚠️ Baseline T0 (2026-09-05, HEAD 8d44759b) : ${COUPABLES_BASELINE}. Égalité STRICTE.` +
            `\n  ⛔ Si la baseline n'est pas 0, cette story ne la corrige PAS (c'est 28-1.3) :` +
            ` elle la NOMME. Ne jamais assouplir en « au plus N ».`,
        ).toBe(COUPABLES_BASELINE)
      })
    }
  }
})
