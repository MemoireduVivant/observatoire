// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde G1 de la FICHE ESPÈCE (`/espece/[cd_ref]`) — story 28-1.3, plus l'AC2 de la fiche
 * taxon supra, qui monte la même carte.
 *
 * ── ⛔ CE QU'ELLE NE VOIT PAS EN CI, ET C'EST LE FAIT CENTRAL DE LA STORY ────
 * **Le nœud qui débordait n'existe pas dans le harnais SANS BASE.** Le défaut mesuré
 * (fait M15 : l'en-tête réclame 399,1 px pour 310 disponibles à 390, soit 9 px hors
 * viewport) vient d'un en-tête portant SES TROIS pastilles. Or, sur un serveur E2E sans
 * DB, deux des trois sont structurellement inatteignables :
 *
 *   1. **La pastille « année partielle »** — `getAdminConfig` tombe en `catch →
 *      DEFAULT_ADMIN_CONFIG` (`show_incomplete_year: false`) ⇒ `excludeIncompleteYear`
 *      vaut `true` ⇒ `showPartialYearPill` court-circuite. `e2e/fiches-especes/
 *      annee-partielle.spec.ts:4-15` le formule déjà : le cas COCHÉ exige un override
 *      admin SSR. **Coût : les 30 px de la pastille manquent.**
 *   2. **Le chevron « Options d'export »** — les globaux `chart_fullscreen` /
 *      `chart_table` / `chart_png_export` valent `false` par défaut et PRIMENT sur les
 *      défauts fiche ⇒ le menu n'expose qu'une option ⇒ `hasDropdownItems` est faux ⇒
 *      le chevron n'est pas rendu (`e2e/fiches-especes/chart-menu.spec.ts:19-23`). Or
 *      **le chevron EST le nœud coupable que le rapport de mesure nomme.**
 *
 * ⇒ **En CI, les assertions ci-dessous sont vertes AVANT comme APRÈS le correctif.** Les
 * lire comme la preuve du remède serait l'erreur exacte que cet en-tête existe pour
 * empêcher. La preuve du remède est la **mesure locale contre la base réelle** (AC3),
 * recopiée dans le journal de la story : `documentElement.scrollWidth` 399 → 390
 * et 0 coupable, sur `/espece/791564`. Cette spec est un **CLIQUET DE NON-RÉGRESSION**.
 *
 * ⛔ Ne PAS « réparer » en étendant le bypass fiche à la configuration admin : ce serait
 * ouvrir un canal de configuration en E2E dans une story d'écran. Angle mort consigné au
 * travail différé (item `28-1.3-B`) : il vaut pour TOUTE future garde d'en-tête de carte.
 *
 * ⚠️ **Nuance mesurée le 2026-09-05, et elle compte** : lancée EN LOCAL contre un serveur
 * `npm run dev` branché sur la base réelle, cette même spec **mord bel et bien** — le SSR
 * y lit la vraie `admin_config`, donc les deux pastilles manquantes reviennent (relevé
 * avant correctif : 4 coupables à 360, 1 à 390, 5 en-têtes hors cadre). « Vert avant comme
 * après » vaut donc pour la CI, jamais pour une passe locale : c'est ce qui rend cette
 * spec utile aujourd'hui plutôt que dans six mois.
 *
 * ── Le repère d'AC2 est le PARENT, jamais « la carte moins un padding » ──────
 * `p-4` est une valeur que le prochain refactor changera. Un AC gravé sur 16 px
 * deviendrait faux **sans rougir**. On compare donc le bord droit du `h3` et celui du
 * groupe de pastilles à celui de LEUR CONTENEUR D'EN-TÊTE (leur parent direct).
 *
 * ── `collectOverflowers(page)` est appelé NU ─────────────────────────────────
 * Rideau R4 d'`overflowDetecteurCablage.test.ts` : seul l'auto-test passe un second
 * argument. ⛔ Ne pas ajouter ce fichier à `APPELANTS_AVEC_OPTIONS`.
 *
 * ⛔ Aucun titre de test d'ici ne correspond aux motifs `--grep-invert` de la CI
 * (`POST-INTERACTION`, `home (/)`, `territoire (/territoire/com`, `comparaison territoire …
 * barre de filtres`) : un titre malheureux disparaîtrait de la CI **sans un mot**.
 */
import { test, expect, type Page } from '@playwright/test'
import { collectOverflowers, formaterCoupables } from './_fixtures/overflow'
import { ROUTES_VISITEUR, raisonDeSkip } from './_fixtures/routes'
import { skipIfAccessGateActive } from '../helpers/skip-helpers'

/**
 * ⚠️ Plafond calibré sur la SOMME des attentes, jamais sur la plus longue (précédent :
 * `routes-visiteur.spec.ts`). Le serveur E2E est un `npm run dev` et la fiche est la route
 * la plus chère du lot : sa première visite paie la compilation webpack de tout son arbre.
 * Ce plafond ne rend rien plus lent — il ne s'applique qu'aux échecs.
 */
test.describe.configure({ timeout: 150_000 })

const FICHE_ESPECE = ROUTES_VISITEUR.find(r => r.id === 'fiche-espece')!
const FICHE_TAXON = ROUTES_VISITEUR.find(r => r.id === 'fiche-taxon')!

/** Les trois largeurs du gabarit `petit`. 412 en fait partie : l'en-tête y débordait aussi. */
const LARGEURS_PETIT = [360, 390, 412] as const

/** Premier pixel du gabarit `moyen` — AC5, l'AC négatif de gabarit. */
const LARGEUR_MOYEN = 640

interface Boite {
  readonly right: number
  readonly top: number
  readonly bottom: number
}
interface Carte {
  readonly id: string | null
  readonly entete: Boite | null
  readonly h3: Boite | null
  readonly groupe: Boite | null
}

/**
 * Géométrie des en-têtes de carte, relevée sur **état STABLE**.
 *
 * ⛔ Trois relevés IDENTIQUES espacés de 100 ms, jamais un `waitForTimeout` calibré sur une
 * durée. Raison mesurée (item `28-1.1-D` du travail différé) : la suite ne pose pas le
 * mouvement réduit (`matchMedia(...).matches === false` dans les deux projets) et `.modern-card` porte `transition: all 0.4s`. Une géométrie lue juste après
 * un `setViewportSize` est lue **à mi-transition** — et le pire est qu'elle est alors fausse
 * ET stable d'un run à l'autre, c'est-à-dire gravable dans un AC sans que rien ne le dise.
 */
async function geometrieStable(page: Page): Promise<Carte[]> {
  const lire = () =>
    page.evaluate(() => {
      const boite = (e: Element | null | undefined) => {
        if (!e) return null
        const b = e.getBoundingClientRect()
        const arrondi = (n: number) => Math.round(n * 10) / 10
        return { right: arrondi(b.right), top: arrondi(b.top), bottom: arrondi(b.bottom) }
      }
      return Array.from(document.querySelectorAll('[data-testid^="fiche-card-"]')).map(carte => {
        const h3 = carte.querySelector('h3')
        // L'en-tête a deux enfants, la ligne de titre (le `h3` et le drill) et le groupe de
        // pastilles : ce qui rendait le débordement inévitable avant le correctif (aucun des
        // deux ne pouvait céder).
        // ⚠️ Mis à jour par backlog-smartphone-12 : le `h3` n'est plus enfant direct de
        // l'en-tête (repéré par `data-entete-stat`), et sous 640 px la ligne de titre et le
        // groupe passent en `display: contents` (boîte nulle) : le menu ⋯ tient la ligne du
        // titre, les pastilles passent dessous. Le groupe est donc mesuré par l'UNION de ses
        // enfants visibles : tous pour le bord droit (rien ne doit sortir, menu compris), les
        // pastilles seules pour le haut (c'est elles qui « s'empilent » ; le menu reste sur la
        // ligne du titre par construction). À 640 et plus, ce calcul rend la boîte du groupe.
        const entete = h3?.closest('[data-entete-stat]') ?? h3?.parentElement
        const groupeEl = entete?.querySelector('[data-groupe-stat]') ?? entete?.children[1]
        const enfants = Array.from(groupeEl?.children ?? []).filter(e => e.getBoundingClientRect().width > 0)
        const pastilles = enfants.filter(e => !e.hasAttribute('data-menu-stat'))
        const arrondi = (n: number) => Math.round(n * 10) / 10
        const groupe = enfants.length === 0 ? null : {
          right: arrondi(Math.max(...enfants.map(e => e.getBoundingClientRect().right))),
          top: arrondi(Math.min(...(pastilles.length ? pastilles : enfants).map(e => e.getBoundingClientRect().top))),
          bottom: arrondi(Math.max(...enfants.map(e => e.getBoundingClientRect().bottom))),
        }
        return {
          id: carte.getAttribute('data-testid'),
          entete: boite(entete),
          h3: boite(h3),
          groupe,
        }
      })
    })

  let precedent = JSON.stringify(await lire())
  let identiques = 1
  for (let i = 0; i < 30 && identiques < 3; i++) {
    await page.waitForTimeout(100)
    const courant = JSON.stringify(await lire())
    identiques = courant === precedent ? identiques + 1 : 1
    precedent = courant
  }

  // ⛔ La NON-CONVERGENCE est un ÉCHEC, jamais un repli silencieux. Relevé en revue adverse
  // le 2026-09-05 : sans cette assertion, la boucle rendait après 3 s le DERNIER relevé — donc
  // une géométrie prise à mi-transition —, et toutes les assertions en aval jugeaient ce
  // relevé sans qu'une ligne ne le dise. C'est TRÈS EXACTEMENT le mode d'échec que la
  // docstring ci-dessus dit exister pour empêcher, et il était muet. Le jumeau de la même
  // Epic ne le commet pas (`debordement-accueil-territoire-28-1-1.spec.ts` passe par
  // `page.waitForFunction(..., { timeout: 15_000 })`, qui ÉCHOUE sur non-convergence).
  expect(
    identiques,
    'la géométrie des en-têtes ne s’est pas stabilisée en 3 s (30 relevés à 100 ms). ⛔ Ne PAS ' +
      'desserrer ce seuil pour faire taire l’échec : une mesure prise à mi-transition est FAUSSE ' +
      'ET STABLE d’un run à l’autre, donc gravable dans un AC sans que rien ne le dise. Chercher ' +
      'plutôt ce qui bouge encore (`.modern-card` anime `all 0.4s` et la suite ne pose pas le ' +
      'mouvement réduit, item `28-1.1-D` ; un chart Nivo qui se re-dimensionne ; une ' +
      'image qui arrive).',
  ).toBeGreaterThanOrEqual(3)

  return JSON.parse(precedent) as Carte[]
}

/** Une carte dont l'en-tête a réellement été mesuré (les trois boîtes présentes). */
function mesurables(cartes: readonly Carte[]): Carte[] {
  return cartes.filter(c => c.entete !== null && c.h3 !== null && c.groupe !== null)
}

/**
 * Les en-têtes dont le groupe de pastilles est passé À LA LIGNE, c'est-à-dire rendu SOUS le
 * titre. ⛔ Le critère est `groupe.top >= h3.bottom`, jamais une différence de `top` : sur une
 * même ligne, `items-center` centre deux enfants de hauteurs différentes, donc leurs `top`
 * diffèrent sans qu'aucun retour à la ligne n'ait eu lieu.
 */
function empilees(cartes: readonly Carte[]): Carte[] {
  return cartes.filter(c => c.groupe!.top >= c.h3!.bottom - 1)
}

/**
 * AC2 · aucun en-tête ne sort de son conteneur, à 1 px près.
 *
 * ⛔ Le garde-fou `toBeGreaterThan(0)` n'est pas une formalité : sans lui, une fiche qui ne
 * rendrait AUCUNE carte (repère atteint trop tôt, mocks changés, registre modifié) rendrait
 * cet AC vert **en ne mesurant rien** — le mode d'échec exact que 28-1.2 a dû fermer sur sa
 * propre rangée.
 */
function verifierEntetesDansLeCadre(cartes: readonly Carte[], contexte: string) {
  const mesurees = mesurables(cartes)
  expect(
    mesurees.length,
    `${contexte} : aucune carte promue mesurable. Un AC vert sur zéro carte ne prouve RIEN — ` +
      "vérifier que le repère d'attente de `routes.ts` n'est pas satisfait avant le rendu des " +
      'cartes, et que `data-testid="fiche-card-…"` existe toujours.',
  ).toBeGreaterThan(0)

  const hors = mesurees
    .filter(c => c.h3!.right > c.entete!.right + 1 || c.groupe!.right > c.entete!.right + 1)
    .map(
      c =>
        `${c.id} → en-tête.right=${c.entete!.right} | h3.right=${c.h3!.right} | ` +
        `groupe.right=${c.groupe!.right}`,
    )

  expect(
    hors,
    `${contexte} : ${hors.length} en-tête(s) de carte sortent de leur conteneur.\n  ` +
      hors.join('\n  ') +
      "\n  ⚠️ Le remède est `flex-wrap` sur l'en-tête (`FichePromotedChartCard.tsx`). S'il a " +
      'disparu, les deux enfants redeviennent incompressibles : le groupe droit est `shrink-0` ' +
      "et le `h3` garde sa taille minimale automatique — plus rien ne peut céder.\n  " +
      '⛔ Ne PAS « réparer » en posant `min-w-0` sur le `h3` : `min-w-0` ANNULE `flex-wrap` ' +
      '(mesuré en 28-1.2/F3), et aucune ellipse n’est déclarée dans cet en-tête — le titre ' +
      'serait coupé net au lieu de passer à la ligne.',
  ).toEqual([])
}

/** AC1 · plus rien ne sort de l'écran, et le document ne s'élargit pas. */
async function verifierAucunDebordement(page: Page, largeur: number, libelle: string) {
  const coupables = await collectOverflowers(page)
  expect(coupables, formaterCoupables(coupables, `${libelle} à ${largeur} px`)).toEqual([])

  // ⚠️ Signal ADDITIONNEL, jamais le repère du détecteur (règle D6 / fait M4 : sur les deux
  // ACCUEILS, `documentElement.scrollWidth` a rendu 390 pendant qu'une card sortait de 22 px,
  // leur `<main>` clippant au lieu de défiler). Sur la FICHE il ne clippe pas, et il a rendu
  // 399 pour un viewport de 390 avant le correctif : ici, il dit la vérité — c'est le seul
  // chiffre qui exprime « la page entière a grandi », que le détecteur, qui travaille nœud
  // par nœud, n'exprime jamais.
  const elargissement = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(
    elargissement,
    `${libelle} : le DOCUMENT s'est élargi à ${elargissement} px pour un viewport de ` +
      `${largeur} px. Avant le correctif, la fiche espèce rendait 399 quelle que soit la ` +
      'largeur demandée : le visiteur défilait latéralement sur toute la page.',
  ).toBe(largeur)
}

test.describe('28-1.3 · les en-tetes de carte de la fiche espece restent dans leur cadre', () => {
  /**
   * ⚠️ **UN SEUL `goto`, puis `setViewportSize` pour les autres largeurs.** La fiche est la
   * route la plus chère du lot (`routes.ts` le documente : le serveur E2E est un `npm run dev`
   * et la fiche taxon supra y dépasse 15 s à froid), et le budget CI du projet `mobile` est
   * plafonné à 90 s (`MOBILE_BUDGET_SECONDS`). Quatre tests séparés, c'est quatre chargements.
   * `ROUTE.preparer` ne dépend d'aucune largeur, et le détecteur relit `page.viewportSize()`
   * à chaque appel : le partage est sûr.
   */
  test('aux trois largeurs du gabarit petit, puis a 640', async ({ page }) => {
    const raison = raisonDeSkip(FICHE_ESPECE)
    // ⚠️ Le skip se décide AVANT `preparer` : `withFicheBypass` JETTE quand le secret manque.
    test.skip(raison !== null, raison ?? '')

    await page.setViewportSize({ width: LARGEURS_PETIT[1], height: 844 })
    await FICHE_ESPECE.preparer(page)
    if (await skipIfAccessGateActive(page)) return

    /**
     * L'état le plus chargé ATTEIGNABLE : le chip « entonnoir » posé par l'axe année
     * (patron `e2e/fiches-especes/chip-entonnoir-carte.spec.ts:86-98`). ⚠️ Il pèse 38,7 px
     * là où l'état mesuré sur l'instance en pèse 168,2 : strictement moins chargé que le
     * défaut réel.
     *
     * ⛔ **ET IL N'EST PAS ATTEIGNABLE EN CI NON PLUS — c'est le troisième manque du
     * harnais, et il ne porte pas sur une pastille mais sur LE CADRE DE FILTRES ENTIER.**
     * Relevé en revue adverse le 2026-09-05, après que l'en-tête de ce fichier eut affirmé
     * le contraire : `routes.ts` monte la fiche avec `mockEspeceClientAPIs`, qui route
     * `/identite`, `/stats`, `/points`, `/mailles` et `/observations` — **jamais
     * `/territoires`**. Sans base, cette route rend 500, `loadEspeceTerritoires` résout
     * `{ rows: [] }`, `useFicheDerivedData` rend `hasTerritoires: false` et
     * `availableYears: []`, donc `filtresPresents` est faux (`FicheEspeceExplorable.tsx`)
     * et **aucun input n'est monté**. Les trois specs CI-vertes qui utilisent ce locator
     * (`chip-entonnoir-carte`, `carte-17-6-hint-absent`, `filtres-annee`) appellent toutes
     * `mockFicheTerritoires` en plus — ce que T3 interdit ici (`routes.ts` est la source
     * unique des mocks, D9 de 28-0.2). Les deux contraintes sont INCOMPATIBLES, et le geste
     * est donc rendu CONDITIONNEL plutôt que d'ouvrir `routes.ts` dans une story d'écran.
     *
     * ⛔ **Ce que ça coûtait, écrit parce que le symptôme ne nomme pas sa cause** :
     * `scrollIntoViewIfNeeded` n'exige que `attached`, donc il ATTEND ; aucun
     * `actionTimeout` n'est déclaré dans `playwright.config.ts`, donc l'attente est bornée
     * par le timeout de test (150 s) et `retries: 2` la triple ⇒ **~450 s pour ce seul
     * test**, sur un budget d'étape de 90 s. L'étape serait sortie rouge deux fois (échec
     * de test ET budget dépassé) sans qu'aucune des deux annotations ne nomme un mock
     * manquant.
     *
     * ⚠️ **Conséquence à ne pas maquiller : sans ce chip, le groupe droit est VIDE en CI**
     * (ni pastille, ni chip, ni chevron), donc les propriétés (b) et (c) de l'AC5 ci-dessous
     * sont trivialement vraies là-bas — un groupe de largeur nulle ne passe jamais à la
     * ligne. Elles ne mordent qu'en local contre la base. Angle mort consigné (`28-1.3-B`).
     */
    const jusque = page.getByLabel(/Jusque l'année/i)
    const filtreDisponible = (await jusque.count()) > 0
    if (filtreDisponible) {
      await jusque.scrollIntoViewIfNeeded()
      await jusque.fill('2015')
      // ⛔ `fill()` ne QUITTE pas le champ, et la borne année de la fiche est en COMMIT AU
      // BLUR (`YearRangeInputs.tsx` : `onChange` ne fait que bufferiser, seuls `onBlur` et
      // `Enter` appellent `commit`) — forme posée par le bug 18-62 pour empêcher le swap
      // DR9 mi-saisie. Sans ce `press`, la saisie reste dans l'état local du composant, le
      // store n'est jamais touché, aucun chip n'apparaît, et la spec mesure un en-tête NU
      // en croyant mesurer l'en-tête chargé. Échec entièrement muet.
      await jusque.press('Enter')
    }

    // Le compte d'en-têtes empilés à la plus PETITE largeur : il sert de repère de monotonie
    // à l'AC négatif de gabarit ci-dessous (c), qui n'a de sens que comparé à quelque chose.
    let empileesPetit = 0
    for (const largeur of LARGEURS_PETIT) {
      await page.setViewportSize({ width: largeur, height: 844 })
      const cartes = await geometrieStable(page)
      verifierEntetesDansLeCadre(cartes, `${FICHE_ESPECE.libelle} à ${largeur} px`)
      await verifierAucunDebordement(page, largeur, FICHE_ESPECE.libelle)
      if (largeur === LARGEURS_PETIT[0]) empileesPetit = empilees(mesurables(cartes)).length
    }

    /**
     * AC5 · **AC négatif de gabarit : le remède est FLUIDE, il n'introduit aucun seuil** (R1 ;
     * pendant statique : la garde G2 `gabaritsCablage.test.ts`).
     *
     * ⛔ **L'AC d'origine — « à 640, TOUS les en-têtes tiennent sur une ligne » — a été mesuré
     * FAUX le 2026-09-05, et sa cause est MÉCANIQUE, pas circonstancielle.** À 640 px, le
     * groupe droit ne rétrécit pas : il **GROSSIT**. `InfoPill` rend son libellé en
     * `hidden sm:inline` (`InfoPill.tsx:43`), donc au premier pixel du gabarit `moyen` la
     * pastille « année partielle » passe de **30 à 154,6 px** — mesuré sur
     * `fiche.accumulationObs` — et le groupe de **168,2 à 292,8 px**. L'en-tête réclame alors
     * **633,5 px pour 560 disponibles** : il empile ENCORE, au moment précis où l'AC
     * l'attendait sur une ligne. (Le premier point où il tient est au-delà : à 768 px,
     * 633,5 px pour 688 disponibles.)
     *
     * ⇒ Cet AC ne mesurait donc pas le CODE mais l'interaction entre deux seuils, et il aurait
     * été VERT EN CI — où la pastille n'existe simplement pas, faute de base (voir l'en-tête) —
     * tout en étant faux sur l'instance. C'est le mode d'échec que toute cette story existe
     * pour nommer, rencontré ici dans son propre AC. ⛔ Ne pas le « réparer » en déplaçant la
     * mesure à 768 : ce serait re-graver une largeur qui dépend, elle, de la longueur des
     * titres du tenant — donc rejouer la même faute un cran plus loin.
     *
     * Ce qui est mesuré à la place, et qui porte sur le code :
     *   (a) **aucun débordement à 640** — c'est le vrai cliquet anti-seuil : un remède gaté
     *       (`max-sm:flex-wrap`) rendrait l'en-tête de nouveau incompressible ici, et le
     *       débordement reviendrait à la première largeur non couverte ;
     *   (b) **au moins un en-tête tient sur une ligne** — un `flex-col` inconditionnel, ou un
     *       `flex-col sm:flex-row` mal gaté, empilerait TOUTES les cartes, y compris celles
     *       dont le titre est court ;
     *   (c) **jamais PLUS d'en-têtes empilés à 640 qu'à 360** — la monotonie qu'un vrai
     *       comportement fluide garantit, et qu'un seuil posé à l'envers casse aussitôt.
     *
     * ⛔ Le critère d'empilement est « le groupe est SOUS le titre » (`groupe.top >=
     * h3.bottom`), **jamais l'égalité des `top`** : l'en-tête est `items-center`, donc deux
     * enfants de hauteurs différentes sur la MÊME ligne ont des `top` qui diffèrent (1,5 px
     * mesurés sur `phenologie`, 15,5 px quand le titre passe lui-même à deux lignes). Une
     * assertion d'égalité aurait rougi sur le comportement NOMINAL, et le réflexe aurait été
     * de la desserrer jusqu'à ce qu'elle ne morde plus.
     */
    await page.setViewportSize({ width: LARGEUR_MOYEN, height: 844 })
    const large = mesurables(await geometrieStable(page))
    expect(large.length, 'aucune carte mesurable à 640 px').toBeGreaterThan(0)
    const empileesLarge = empilees(large)

    expect(
      large.length - empileesLarge.length,
      `À ${LARGEUR_MOYEN} px, les ${large.length} en-têtes mesurés s'empilent TOUS. Un ` +
        "empilement systématique n'est pas le remède retenu : `flex-wrap` ne coûte sa " +
        'deuxième ligne qu’aux cartes qui débordent réellement. Si tout empile ici, quelqu’un ' +
        "a remplacé le remède par l'empilement conditionnel du territoire (`flex-col " +
        '`sm:flex-row`, `ZoneDashboards.tsx:249`) — un choix légitime, mais qui coûte une ' +
        "hauteur d'en-tête à CHAQUE carte, et il doit alors être acté, pas subi.\n  " +
        empileesLarge.map(c => `${c.id} → h3.bottom=${c.h3!.bottom} | groupe.top=${c.groupe!.top}`).join('\n  '),
    ).toBeGreaterThan(0)

    expect(
      empileesLarge.length,
      `À ${LARGEUR_MOYEN} px il y a plus de place qu'à ${LARGEURS_PETIT[0]} px : le nombre ` +
        `d'en-têtes empilés ne peut pas AUGMENTER (${empileesLarge.length} à ` +
        `${LARGEUR_MOYEN} contre ${empileesPetit} à ${LARGEURS_PETIT[0]}). S'il augmente, le ` +
        "remède n'est plus fluide : un seuil a été introduit, et il est posé à l'envers.",
    ).toBeLessThanOrEqual(empileesPetit)

    await verifierAucunDebordement(page, LARGEUR_MOYEN, FICHE_ESPECE.libelle)
  })
})

test.describe('28-1.3 · la fiche taxon supra monte la meme carte, et en porte 19', () => {
  /**
   * ⚠️ **C'est la surface où le remède coûte le plus cher**, et c'est pour cela qu'elle est
   * mesurée : 19 cartes promues sur ~17 600 px de hauteur, contre 5 sur la fiche espèce.
   *
   * ⚠️ **Sans le chip de F6, et c'est mesuré, pas supposé** : sur la fiche taxon supra les
   * filtres sont derrière un opt-in (« Activer les filtres sur ce taxon ») ; tant qu'il n'est
   * pas cliqué, `getByLabel(/Jusque l'année/i)` n'existe pas (relevé le 2026-09-05 : 0 `input`
   * dans le document). L'activer déclencherait la re-dérivation serveur de 17-7 sur une route
   * déjà la plus lente du lot, pour charger un en-tête de 38,7 px — coût CI non justifié pour
   * un cliquet de non-régression. L'état mesuré ici est donc l'état par défaut.
   *
   * ⚠️ **Une seule largeur (390)**, pour la même raison de budget : c'est un second chargement
   * de fiche complet. Si le budget venait à être dépassé, réduire ICI plutôt que de sacrifier
   * la fiche espèce — et le consigner, ⛔ jamais relever `MOBILE_BUDGET_SECONDS`.
   */
  test('a 390 px, aucun en-tete de ses cartes ne sort du cadre', async ({ page }) => {
    const raison = raisonDeSkip(FICHE_TAXON)
    test.skip(raison !== null, raison ?? '')

    await page.setViewportSize({ width: 390, height: 844 })
    await FICHE_TAXON.preparer(page)
    if (await skipIfAccessGateActive(page)) return

    const cartes = await geometrieStable(page)
    verifierEntetesDansLeCadre(cartes, `${FICHE_TAXON.libelle} à 390 px`)
    await verifierAucunDebordement(page, 390, FICHE_TAXON.libelle)
  })
})
