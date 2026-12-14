// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde G1 de l'accueil TERRITOIRES (`/territoires`) — story 28-1.1.
 *
 * ── Ce qu'elle prouve ────────────────────────────────────────────────────────
 * Que la rangée « Observations · Espèces · Menu » du shell étroit ne sort plus de l'écran
 * aux trois largeurs du gabarit `petit` (360, 390, 412) — et que le remède employé pour y
 * arriver est bien celui qui a été décidé, pas son contraire silencieux.
 *
 * ⛔ **AC1 seul serait un piège, et il l'est ici deux fois.** La rangée réclamait 396,79 px
 * de contenu pour 328 disponibles à 360, dont **200 px de padding et de gouttières** (50,4 %).
 * Il existe TROIS façons de la faire rentrer et une seule est acceptable :
 *   1. lui rendre du padding sous 640 (`max-sm:`) et laisser `flex-wrap` en filet — le remède ;
 *   2. `min-w-0` + troncature — mesuré, il coupe les libellés (« Obse… ») **et le NOMBRE à
 *      412 px**, c'est-à-dire sur le plus large des trois viewports visés ;
 *   3. `flex-wrap` SEUL — il marche, et coûte **112,8 px de hauteur au héros** (la carte).
 * Le détecteur est **vert sur les trois**. C'est pourquoi le nombre de lignes (AC3),
 * l'absence de troncature (AC2) et le plancher de héros (AC4) sont mesurés avec lui.
 *
 * ── AC2 porte DEUX mesures, et aucune ne couvre l'autre ──────────────────────
 * `scrollWidth <= clientWidth` attrape la troncature **déclarée** (`truncate`, donc
 * `overflow: hidden` + ellipse). Un `min-w-0` posé SANS ellipse laisse `overflow: visible` :
 * le texte sort de sa card, et ce premier critère reste vert. D'où la seconde mesure, par
 * `Range` : la largeur du texte réellement peint, comparée à la boîte qui le porte.
 *
 * ── AC5 est l'AC négatif de gabarit, et son chiffre a été RE-MESURÉ ──────────
 * À 640 px (premier pixel du gabarit `moyen`) plus aucun `max-sm:` ne s'applique : la rangée
 * retrouve ses paddings d'origine (24 px de card, `globals.css:653-657`) et doit être
 * **identique à ce qu'elle était avant la story**. ⚠️ La story annonçait 104,8 px de hauteur
 * à 640 : c'est **faux**, c'est la valeur à 390. Mesuré avant correctif le 2026-09-05 :
 * **120,8 px** à 640 (la card y porte `padding: 1.5rem` et non `1rem`). Le principe ne bouge
 * pas, le chiffre si — et c'est lui que cette spec grave.
 *
 * ⚠️ **La transition de `.modern-card` est RÉELLE dans ce projet, et elle fausse toute mesure
 * prise juste après un `setViewportSize`** (mesuré le 2026-09-05). La classe porte
 * `transition: all 0.4s` (`globals.css:265`), et la suite ne pose pas le mouvement réduit
 * (`playwright.config.ts` ne porte pas la clé `reducedMotion`, item `E2E-REDUCED-MOTION-INERTE`) :
 * `matchMedia('(prefers-reduced-motion: reduce)')` rend `false` dans les projets `chromium` ET
 * `mobile` (un `page.emulateMedia()` explicite, lui, le pose). Conséquence directe : 200 ms après le passage à 640 px, le
 * padding lu vaut **22,16 px** et la rangée **117,08 px** — deux valeurs INTERMÉDIAIRES, à
 * mi-transition. Un AC gravé dessus serait faux et instable. D'où `attendreGeometrieStable`
 * ci-dessous, appelée après CHAQUE changement de largeur. ⛔ Ne pas remplacer par un
 * `waitForTimeout` : la durée serait un pari, l'attente d'un état est une preuve.
 * (Le réglage inerte de la config est hors périmètre de cette story — item `28-1.1-D` du
 * travail différé.)
 *
 * ── Un seul `goto`, quatre largeurs ─────────────────────────────────────────
 * Le budget CI du projet `mobile` est plafonné à 90 s (`MOBILE_BUDGET_SECONDS`,
 * `.github/workflows/e2e.yml:127`) sur un serveur `npm run dev` qui compile à froid.
 * `preparer` ne dépend d'aucune largeur et le détecteur relit `page.viewportSize()` à chaque
 * appel : un chargement suffit pour les quatre. C'est aussi pourquoi tout tient dans UN test
 * — chaque `test()` Playwright ouvre sa propre page, donc son propre chargement.
 *
 * ── `collectOverflowers(page)` est appelé NU, et ce n'est pas un détail ──────
 * `src/lib/__tests__/overflowDetecteurCablage.test.ts` (rideau R4) n'autorise qu'un seul
 * fichier du dépôt à lui passer un second argument : l'auto-test. ⛔ Ne pas ajouter ce
 * fichier à `APPELANTS_AVEC_OPTIONS` pour « pouvoir couper un filtre » — la garde qualifie
 * cet ajout de DÉCISION, et cette story n'a aucune raison de la prendre.
 *
 * ── Le `--grep-invert` de la CI ne porte PAS sur ce projet ──────────────────
 * ⚠️ **Rectifié en revue adverse le 2026-09-05 : la story affirmait l'inverse.** Le seul
 * `--grep-invert` du dépôt (`.github/workflows/e2e.yml:213`, motifs `POST-INTERACTION`,
 * `home (/)`, `territoire (/territoire/com`, `comparaison territoire … barre de filtres`)
 * s'applique à `--project=chromium`, dont le `testIgnore` exclut déjà tout ce qui vit sous
 * `e2e/mobile/` ; l'étape mobile lance `npx playwright test --project=mobile` **nu**. Un
 * titre malheureux ne pouvait donc pas escamoter cette spec, contrairement à ce que T2
 * annonçait.
 * ⛔ Ne PAS réécrire la ligne ci-dessus avec le glob littéral du `testIgnore` : ses deux
 * étoiles suivies d'une barre oblique contiennent la séquence de FERMETURE d'un bloc de
 * commentaire, qui coupe ce docstring en plein milieu et fait interpréter la suite comme du
 * code (`ReferenceError: mobile is not defined`, rencontré en écrivant ce paragraphe le
 * 2026-09-05). Même famille que le bloc fantôme d'INV-003.
 * ⚠️ La convention de nommage est conservée quand même — citer l'`id` de la route, jamais
 * son URL entre parenthèses — parce qu'elle reste juste pour toute spec qui migrerait vers
 * le projet `chromium`. Mais ce n'est plus une protection : c'est une habitude, et il faut
 * que le prochain lecteur sache lequel des deux il lit.
 *
 * ⚠️ Ce que cette spec ne prouve PAS : rien à 320 px (deux lignes, zéro coupable — mesuré,
 * mais hors périmètre de l'Epic) ; rien sur iOS Safari (rituel `[MANUEL]` d'AC8) ; et pas
 * que la rangée soit DÉFINITIVEMENT sûre — il reste **11,21 px** de marge à 360, et le
 * remède structurel est 28-4.3a (item `28-1.1-C`).
 */
import { test, expect, type Page } from '@playwright/test'
import { collectOverflowers, formaterCoupables } from './_fixtures/overflow'
import { ROUTES_VISITEUR, raisonDeSkip } from './_fixtures/routes'
import { skipIfAccessGateActive } from '../helpers/skip-helpers'
import { geometrieLigne2 } from './_fixtures/enTeteEtroit'

/**
 * ⚠️ Plafond calibré sur la SOMME des attentes, jamais sur la plus longue (précédent :
 * `routes-visiteur.spec.ts`, 90 s pour la même raison). Le serveur E2E est un `npm run dev` :
 * la première visite de `/territoires` paie la compilation webpack de tout son arbre, puis
 * `preparer` enchaîne un `goto` et DEUX attentes à 25 s (`ATTENTE_CHARGEMENT_MS`), et les
 * quatre largeurs ajoutent chacune une attente de stabilisation. Ce plafond ne rend rien plus
 * lent : il ne s'applique qu'aux échecs.
 */
test.describe.configure({ timeout: 120_000 })

/**
 * Redondant avec le projet `mobile` (qui pose déjà 390 × 844, le doigt et le facteur d'échelle),
 * jamais faux : la spec dit ce qu'elle exige, sans dépendre d'une lecture de la config.
 * Patron : `routes-visiteur.spec.ts:33`.
 */
test.use({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2,
})

const ROUTE = ROUTES_VISITEUR.find(r => r.id === 'accueil-territoire')!

/**
 * Les trois largeurs du gabarit `petit`, avec le nombre de lignes ATTENDU de la rangée.
 *
 * ⚠️ **Les trois valent 1, et c'est le cœur de la preuve** — pas un détail de fixture.
 * Elles distinguent « le padding a rendu la place » (1 ligne) de « le filet a joué »
 * (2 lignes). Une spec qui accepterait « au moins une ligne » serait verte sur les DEUX
 * remèdes, donc verte le jour où quelqu'un retire les `max-sm:` en gardant le `flex-wrap` :
 * la carte perdrait 112,8 px de hauteur sans que rien ne le dise.
 *
 * ⚠️ **Divergence assumée avec la spec jumelle de 28-1.2**, qui attend DEUX lignes à 360 :
 * son hamburger porte « Espèces » là où celui-ci porte « Menu » (19 px de plus), et il lui
 * manque alors 7,98 px. Ici il reste **11,21 px** de marge : la rangée tient aux trois
 * largeurs, et le filet ne joue à aucune. Ce n'est pas une incohérence entre les deux specs,
 * c'est la même règle appliquée à deux contenus.
 *
 * ⚠️ **412 fait partie du lot bien qu'il fût déjà vert** : la card y finissait à 412,8 px pour
 * une limite de 396 — sous la tolérance de 1 px du détecteur, mais au-delà de la gouttière du
 * `p-4` de la page. L'AC y est un cliquet de non-régression, pas une correction.
 */
const LARGEURS_PETIT = [360, 390, 412] as const

/** Premier pixel du gabarit `moyen` — AC5. */
const LARGEUR_MOYEN = 640

/**
 * Repères mesurés AVANT le correctif (2026-09-05, `688fcd9a`), qui sont ce que les AC gravent.
 *
 * ⛔ **D9 porte sur le gabarit PETIT, et seulement sur lui** : là, on mesure un PLANCHER de
 * héros, jamais la hauteur exacte de la rangée — un AC gravé sur `80,8 px` rougirait au
 * premier changement de police sans qu'aucun visiteur ne soit lésé.
 *
 * ⚠️ **À 640 px la règle s'inverse, et c'est voulu** : AC5 est un AC de NON-EFFET, dont la
 * seule formulation possible est une égalité — « la rangée mesure ce qu'elle mesurait avant
 * la story ». Un plancher n'y prouverait rien, puisque ce qu'on veut exclure est justement
 * qu'elle ait BOUGÉ, dans un sens comme dans l'autre. La tolérance est celle qu'AC5 écrit :
 * **1 px**. ⛔ Ne pas la resserrer à 0,5 px par un `toBeCloseTo(…, 0)`, ce que faisait la
 * première rédaction : elle divergeait de l'AC sans le dire, et un demi-pixel de sous-pixel
 * la rendait rouge sur un rendu conforme (relevé en revue adverse le 2026-09-05).
 */
/**
 * ⚠️ **Les trois constantes ont été RE-MESURÉES par 28-4.3a, et deux ont changé de NATURE.**
 *
 *  - `HEROS_MIN_A_390` : 480 → 640. La story 28-4.3a a rendu au héros le padding de sa carte
 *    (`p-0`), le sous-titre, une ligne de titre, 36,8 px de rangée et 16 px de bloc d'en-tête.
 *    Mesuré le 2026-09-06 : **687,2 px** (contre 485,61). Le plancher reste un PLANCHER (D9) —
 *    un AC gravé sur la valeur exacte rougirait au premier changement de police.
 *  - `PADDING_CARD_SOUS_SEUIL` et `PADDING_CARD_A_640` : **fusionnés en `PADDING_CARD_RANGEE`,
 *    et leur sens s'est INVERSÉ.** Ils prouvaient que le remède de 28-1.1 (`max-sm:p-2`)
 *    s'appliquait sous 640 et **cessait** de s'appliquer au-dessus — c'est-à-dire que la
 *    rangée était volontairement DIFFÉRENTE de part et d'autre du seuil. 28-4.3a a supprimé
 *    cette différence : la branche `lg:hidden` couvre PETIT **ET** MOYEN et son AC de ratio
 *    est exigé à 768 px, donc le chrome étroit n'a plus AUCUN palier à 640 — la card annule
 *    le padding de `.modern-card` par un `p-0` qui vaut aux deux gabarits.
 *  - `RANGEE_A_640` : la rangée ne doit plus valoir 120,8 px à 640 mais **exactement ce
 *    qu'elle vaut à 390**. L'égalité est conservée ; c'est sa CIBLE qui change.
 */
// ⚠️ backlog-mobile-1 : 640 → 700. L'en-tête étroit mesure désormais 136 px FIXES (deux lignes
// de 44 px, sans dépendance au logo, plafonné à 44 px au rendu) : le slot du héros vaut
// 844 − 136 = 708 px à 390 × 844, en local comme en CI. Le plancher reste un PLANCHER (D9).
const HEROS_MIN_A_390 = 700 // mesuré : 485,61 avant 28-4.3a, 687,2 après, 708 après backlog-mobile-1
const PADDING_CARD_RANGEE = 0 // `p-0` explicite, aux DEUX gabarits étroits (28-4.3a)

/**
 * Le padding attendu SOUS le seuil, c'est-à-dire l'effet direct de `max-sm:p-2`.
 *
 * ⚠️ **Ajouté en revue adverse le 2026-09-05, et l'oubli était instructif.** La première
 * version de cette spec COLLECTAIT `paddingCards` aux trois petites largeurs puis le jetait :
 * il n'était asserté qu'à 640, où l'on vérifie l'inverse (24 px, que `max-sm:` n'a pas fui).
 * Le remède n'était donc prouvé qu'INDIRECTEMENT, par le nombre de lignes — alors que le
 * message d'échec d'AC3 annonce au lecteur « padding calculé attendu : 8 px sous 640 » comme
 * un fait que la spec vérifierait. Elle ne le vérifiait pas. C'est la mesure la plus directe
 * du remède : si `max-sm:p-2` cessait d'être généré (changement de version Tailwind, seuil
 * redéfini dans un `@theme`), elle est la seule à le dire par son nom.
 */
const PADDING_CARD_SOUS_SEUIL = PADDING_CARD_RANGEE

/**
 * Attend que la géométrie de la rangée soit STABLE, c'est-à-dire que la transition de
 * `.modern-card` (0,4 s, réellement jouée ici — voir l'en-tête) soit terminée.
 *
 * Trois relevés identiques espacés de 100 ms : 200 ms de stabilité observée, sur une
 * transition de 400 ms. ⚠️ Le chiffre annoncé était 300 ms — trois relevés à 100 ms
 * d'intervalle en couvrent 200, pas 300 (corrigé en revue adverse le 2026-09-05). La
 * méthode reste saine : pendant la transition les valeurs changent en continu, donc trois
 * relevés consécutifs identiques ne peuvent survenir qu'APRÈS sa fin. ⛔ Pas un `waitForTimeout` : on attend un ÉTAT, pas une durée.
 */
async function attendreGeometrieStable(page: Page): Promise<void> {
  await page.evaluate(() => {
    delete (window as unknown as Record<string, unknown>).__geo28_1_1
  })
  await page.waitForFunction(
    () => {
      const boutons = document.querySelectorAll('[data-tour="accueil.tiroir"]')
      if (boutons.length !== 1) return false
      const card = boutons[0].closest('.modern-card') as HTMLElement | null
      const rangee = card?.parentElement as HTMLElement | null
      if (!card || !rangee) return false
      const echantillon =
        getComputedStyle(card).paddingLeft +
        '|' +
        Math.round(rangee.getBoundingClientRect().height * 100) +
        '|' +
        Math.round(rangee.getBoundingClientRect().width * 100)
      const w = window as unknown as Record<string, unknown>
      const precedents = (w.__geo28_1_1 as string[] | undefined) ?? []
      const suite = [...precedents, echantillon].slice(-3)
      w.__geo28_1_1 = suite
      return suite.length === 3 && suite[0] === suite[1] && suite[1] === suite[2]
    },
    undefined,
    { timeout: 15_000, polling: 100 },
  )
}

/**
 * ⚰️ `geometrieRangee` est morte avec la rangée KPI de 28-4.3a (story
 * backlog-mobile-1-accueils-deux-cadres) : la rangée est devenue la LIGNE 2 de l'en-tête étroit
 * (bascule de monde, compteurs, déclencheur du tiroir), mesurée par la fixture partagée
 * `_fixtures/enTeteEtroit.ts`. Ancrage : le déclencheur, par son ancre de visite (`data-tour`,
 * depuis backlog-bandeau-7 : `aria-controls` n'est plus posé menu fermé).
 * ⚠️ En PETIT, les compteurs sont `sr-only` (exception D6-bis n°1) : les libellés peints sont
 * les deux pastilles et « Menu » ; au-dessus de 640, les compteurs reviennent et sont mesurés.
 */
test.describe('28-1.1 · l accueil du monde Territoires ne deborde plus en gabarit petit', () => {
  test('aux quatre largeurs : rangee entiere sur une ligne, rien de tronque, heros preserve', async ({
    page,
  }) => {
    const raison = raisonDeSkip(ROUTE)
    // ⚠️ Le skip se décide AVANT `preparer` : `withFicheBypass` JETTE quand le secret manque.
    test.skip(raison !== null, raison ?? '')

    // Un seul chargement pour les quatre largeurs (voir l'en-tête, §budget CI).
    // ⚠️ Aucune attente de valorisation des KPI n'est nécessaire ici, contrairement à la spec
    // jumelle de `/especes` : le repère de `preparer` EST la valeur servie par le mock
    // (`/125.{0,3}000/`), donc `/api/data/global-stats` a forcément répondu quand on mesure.
    await ROUTE.preparer(page)
    if (await skipIfAccessGateActive(page)) return

    // Référence de l'AC négatif de gabarit : ce que la ligne mesure à 390 px. Voir plus bas.
    let hauteurLigneA390 = Number.NaN

    for (const largeur of LARGEURS_PETIT) {
      await page.setViewportSize({ width: largeur, height: 844 })
      await attendreGeometrieStable(page)

      const geo = await geometrieLigne2(page, 'territoire')
      expect(
        geo,
        'la ligne 2 de l’en-tête étroit est introuvable depuis le bouton du tiroir ' +
          '(`data-tour="accueil.tiroir"`) : l’en-tête a changé de forme.',
      ).not.toBeNull()
      expect(
        geo!.nbReperes,
        'le repère `data-tour="accueil.tiroir"` doit être présent EXACTEMENT une fois ' +
          `dans le document (lu : ${geo!.nbReperes}).\n` +
          '  • ZÉRO : le bouton du hamburger a perdu son contrat a11y — la spec ne mesure alors ' +
          'plus rien, et c’est le pire des deux cas parce qu’il ressemble à un succès.\n' +
          '  • DEUX ou plus : la branche desktop l’a gagné ; la mesure porterait sur le ' +
          'sous-arbre MASQUÉ, dont tous les rects valent zéro.',
      ).toBe(1)

      // AC3 · Une seule ligne, à hauteur fixe.
      expect(geo!.hauteurLigne, `la ligne 2 doit mesurer 44 px (\`h-11\`) à ${largeur} px`).toBe(44)
      expect(
        geo!.horsLigne,
        `À ${largeur} px un élément de la ligne 2 en sort en hauteur (bascule, compteurs ou ` +
          'déclencheur passés à la ligne).',
      ).toBe(0)
      expect(geo!.kpiVisibles, `à ${largeur} px (petit) les compteurs sont \`sr-only\` (D4)`).toBe(false)
      expect(geo!.nbVisibles, 'bascule de monde et slot du déclencheur, rien d’autre').toBe(2)

      // Le padding de la card de l'en-tête : `p-0` aux deux gabarits étroits (28-4.3a).
      expect(
        Math.round(parseFloat(geo!.paddingCard)),
        `À ${largeur} px la card de l’en-tête doit porter ${PADDING_CARD_RANGEE} px de padding ` +
          `(lu : ${geo!.paddingCard}). S’il vaut 16 ou 24 px, elle a repris le padding à deux ` +
          'paliers de `.modern-card`, donc un palier à 640.',
      ).toBe(PADDING_CARD_SOUS_SEUIL)

      // AC2 · …et rien n'a été rogné pour y arriver — DEUX mesures, voir l'en-tête.
      expect(geo!.libelles.map(l => l.texte)).toEqual(['Territoire', 'Espèce', 'Menu'])
      for (const b of geo!.libelles) {
        expect(
          b.scrollWidth,
          `« ${b.texte} » est TRONQUÉ à ${largeur} px (scrollWidth ${b.scrollWidth} > ` +
            `clientWidth ${b.clientWidth}).`,
        ).toBeLessThanOrEqual(b.clientWidth + 1)
        expect(
          b.largeurTexte,
          `« ${b.texte} » DÉBORDE de sa boîte à ${largeur} px sans être tronqué ` +
            `(texte ${b.largeurTexte} px pour une boîte de ${b.largeurBoite} px).`,
        ).toBeLessThanOrEqual(b.largeurBoite + 1)
      }
      expect(
        Math.abs(geo!.ecartMenuADroite),
        `À ${largeur} px le déclencheur doit rester au bord DROIT de la ligne ` +
          `(écart : ${geo!.ecartMenuADroite} px sur ${geo!.largeurLigne}).`,
      ).toBeLessThanOrEqual(1)

      // AC4 · Le héros GAGNE de la place, il n'en perd pas. Plancher, jamais égalité (D9).
      if (largeur === 390) {
        hauteurLigneA390 = geo!.hauteurLigne
        expect(
          geo!.hauteurHeros,
          'la zone carte est introuvable : elle doit être le frère suivant du bloc d’en-tête.',
        ).not.toBeNull()
        expect(
          geo!.hauteurHeros!,
          `À 390 × 844 la zone carte doit mesurer au moins ${HEROS_MIN_A_390} px ` +
            `(mesuré : ${geo!.hauteurHeros} px). 461,6 px avant 28-1.1, 485,6 après, 687,2 ` +
            'après 28-4.3a, **708 après backlog-mobile-1** : le budget de hauteur se prend sur ' +
            'le chrome, jamais sur la figure (D5). ⚠️ Ce plancher mesure le SLOT ; le ratio de ' +
            'la FIGURE est mesuré par `budget-hauteur-accueils-28-4-3a.spec.ts`.',
        ).toBeGreaterThanOrEqual(HEROS_MIN_A_390)
      }

      // AC1 · …et plus RIEN ne sort de l'écran, sur toute la page.
      const coupables = await collectOverflowers(page)
      expect(
        coupables,
        formaterCoupables(coupables, `${ROUTE.libelle} à ${largeur} px`),
      ).toEqual([])
    }

    // ── AC5 · L'AC négatif de gabarit : au-dessus du seuil, la HAUTEUR n'a pas bougé ──────
    await page.setViewportSize({ width: LARGEUR_MOYEN, height: 844 })
    await attendreGeometrieStable(page)
    const geoMoyen = await geometrieLigne2(page, 'territoire')
    expect(geoMoyen).not.toBeNull()
    expect(
      geoMoyen!.nbReperes,
      'repère `data-tour` absent ou non unique à 640 px — voir le message des trois largeurs.',
    ).toBe(1)
    // Témoin de l'exception D6-bis n°1 dans l'autre sens : les compteurs REVIENNENT en moyen.
    expect(geoMoyen!.kpiVisibles, `à ${LARGEUR_MOYEN} px les compteurs sont visibles dans l’en-tête`).toBe(true)
    expect(geoMoyen!.valeurs.length).toBe(2)
    expect(geoMoyen!.horsLigne, 'la ligne 2 doit tenir sur une seule ligne en moyen').toBe(0)
    for (const b of [...geoMoyen!.libelles, ...geoMoyen!.valeurs]) {
      expect(b.scrollWidth, `« ${b.texte} » est tronqué à ${LARGEUR_MOYEN} px`).toBeLessThanOrEqual(
        b.clientWidth + 1,
      )
    }
    expect(geoMoyen!.minW0Kpi, 'aucun `min-w-0` dans le bloc des compteurs (28-1.1, D4)').toBe(0)
    expect(
      Math.round(parseFloat(geoMoyen!.paddingCard)),
      `À ${LARGEUR_MOYEN} px la card de l’en-tête doit porter ${PADDING_CARD_RANGEE} px de ` +
        `padding (lu : ${geoMoyen!.paddingCard}), EXACTEMENT comme à 390 : aucun palier à 640.`,
    ).toBe(PADDING_CARD_RANGEE)

    // Tolérance de 1 px, celle qu'AC5 écrit. La ligne doit valoir ce qu'elle vaut à 390.
    expect(
      Math.abs(geoMoyen!.hauteurLigne - hauteurLigneA390),
      `À ${LARGEUR_MOYEN} px la ligne 2 doit mesurer ce qu’elle mesure à 390 px ` +
        `(${hauteurLigneA390} px à 1 px près ; lu : ${geoMoyen!.hauteurLigne} px) : les compteurs ` +
        'qui reviennent en moyen ne doivent pas changer sa hauteur.',
    ).toBeLessThanOrEqual(1)

    const coupablesMoyen = await collectOverflowers(page)
    expect(
      coupablesMoyen,
      formaterCoupables(coupablesMoyen, `${ROUTE.libelle} à ${LARGEUR_MOYEN} px`),
    ).toEqual([])
  })
})
