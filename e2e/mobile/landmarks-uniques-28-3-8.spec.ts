// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-3.8 — **garde G9 : un seul repere de navigation VISIBLE par nom.**
 *
 * ## Ce que cette spec prouve, et ce qu'elle ne corrige pas
 *
 * L'unicite des landmarks `navigation` est aujourd'hui **vraie et non prouvee** : elle ne
 * tient qu'a un detail d'implementation, le fait que le gabarit non retenu des deux accueils
 * soit masque par `display:none` (`hidden lg:flex` / `flex lg:hidden`), donc **hors de l'arbre
 * d'accessibilite**. Les deux accueils montent leurs DEUX gabarits en permanence : le doublon
 * existe en DOM, et seul le mode de masquage l'empeche d'exister pour un lecteur d'ecran.
 *
 * ⛔ Cette spec ne supprime pas le double montage — dette acceptee et documentee
 * (`deferred-work.md`, item « Deux landmarks `<nav aria-label="Changer de monde">` dans le
 * DOM » ; `docs/accessibility.md` §5.6). Elle rend son effondrement **detectable** : le jour ou
 * quelqu'un remplace `hidden` par `opacity-0`, `h-0 overflow-hidden` ou un `position:absolute`
 * hors ecran, `landmark-unique` casse et le mode strict de Playwright avec, silencieusement
 * pour le premier. Ce fichier est le bruit qui manquait.
 *
 * ⛔ **`visibility:hidden` a ete RETIRE de cette liste le 2026-09-06, apres mesure.** La
 * redaction d'origine le citait comme quatrieme mutation dangereuse ; il ne l'est pas. Mesure
 * en revue adverse (Chromium du depot, cinq `<nav aria-label>` masques de cinq facons) :
 * `getByRole('navigation', { name })` rend **0** sous `visibility:hidden` comme sous
 * `display:none`, et **1** sous `opacity:0` et sous `height:0; overflow:hidden`. Un masquage en
 * `visibility` retire donc de l'arbre d'accessibilite exactement comme celui d'aujourd'hui :
 * ce n'est pas une regression, et une garde qui rougirait dessus crierait au loup. ⚠️ Le
 * releve maison a ete aligne sur ce fait (voir `releverReperes`) — avant ce correctif il
 * comptait un `visibility:hidden` comme VISIBLE, donc la moitie 2 rougissait avec le message
 * « un ecran a perdu son repere de saut », diagnostic exactement inverse du fait.
 *
 * Mesure du 2026-09-05 (HEAD `92b5122e`), completee le 2026-09-06 : **zero doublon visible**
 * sur les **six** routes — les deux fiches ont ete mesurees avec `OBS_E2E_BYPASS_SECRET` pose
 * en local, puis confirmees en CI. La garde demarre donc a zero, comme l'exige la doctrine de
 * garde de l'Epic 28 — une garde qui demarre rouge est annotee, puis passee en `skip`.
 * ⚠️ **Sans le secret, les deux routes de fiche sont SKIPPEES** (`raisonDeSkip`) : le fichier
 * passe alors vert a 6 cas sur 8, et ne couvre que quatre surfaces. Ne pas lire un vert local
 * comme une couverture des six.
 *
 * ## Pourquoi DEUX moities, et pourquoi aucune des deux ne suffit
 *
 * 1. **Decouverte** (`nav, [role="navigation"]`) : elle collecte les reperes CANDIDATS,
 *    masques compris ET anonymes compris, et exige « au plus un visible » pour chacun. C'est
 *    ce qui fait de cette garde autre chose qu'un inventaire fige : un `<nav aria-label>` neuf
 *    et duplique, dans un composant que personne n'a pense a lister, la fait rougir.
 *    ⛔ Elle ne suffit pas : sur `fiche-territoire` et `comparaison` elle ne trouve **rien**
 *    (zero `<nav>`, zero `[role="navigation"]`, aux deux largeurs — c'est l'etat du produit,
 *    pas une anomalie de mesure). La boucle ne s'execute pas, le test est **vert et vide**.
 *    C'est le mode d'echec nomme mot pour mot par `cibles-tactiles-28-1-6.spec.ts`.
 * 2. **Attendu nomme** (`ATTENDU_VISIBLE`) : l'ensemble des libelles VISIBLES est compare en
 *    **egalite stricte** a une table mesuree. Deux routes y valent `[]`, ecrit noir sur blanc :
 *    c'est ce qui donne du sens au vert de ces deux routes.
 *    ⛔ Il ne suffit pas non plus : un inventaire fige est structurellement aveugle au
 *    composant de demain (lecon des rideaux R4/R5 de `previewLiensCablage`).
 *
 * ⚠️ **Egalite stricte, jamais « au moins ».** Consequence assumee : **ajouter un repere de
 * navigation rend cette spec rouge**, et la reparation est d'ajouter sa ligne a la table, dans
 * le meme commit. C'est l'effet recherche, pas un faux positif.
 *
 * ⛔ **Angle mort NOMME** : un repere nomme par `aria-labelledby` au lieu d'`aria-label` est
 * bien COLLECTE par le selecteur depuis le correctif du 2026-09-06, mais son libelle est lu
 * par `getAttribute('aria-label')` — donc vide : il tombera sur l'assertion « `aria-label`
 * VIDE » avec un message qui ne nomme pas la bonne cause. Le depot n'en porte **aucun**
 * aujourd'hui (balayage de `src/**` sur `<nav` et `role="navigation"`, attributs multi-lignes
 * compris, refait le 2026-09-06). Ne pas resoudre `aria-labelledby` a la main « au cas ou » :
 * la garde deviendrait dependante d'un calcul de nom accessible fait maison, alors que
 * `getByRole` en fait deja un correct. L'ecrire ici est ce qui empeche que l'absence de
 * morsure passe pour une preuve.
 *
 * ⛔ **Angle mort NOMME (2) : seul le role `navigation` est couvert.** `landmark-unique`
 * (axe-core) vaut pour TOUS les reperes — `region`, `main`, `banner`, `contentinfo`,
 * `complementary`. Le double montage des deux accueils duplique aussi, par le meme mecanisme
 * et au repos, la `<section aria-label="À propos du taxon">` de `PanneauDescription` sur
 * `/especes` (role implicite `region`). Cette garde ne la voit pas. Report consigne dans
 * `deferred-work.md` (item `28-3.8-A`) — le nom du fichier dit « landmarks », son contrat dit
 * `navigation` : c'est le contrat qui fait foi.
 *
 * ## Le piege d'encodage des libelles
 *
 * ⛔ Les libelles sont **RECOPIES depuis le source, jamais importes**. Les importer de `src/**`
 * rendrait la garde tautologique : un renommage silencieux la garderait verte. Mais les
 * **retaper** est le piege deja mesure en 28-1.6 — l'apostrophe de `Fil d'Ariane taxonomique`
 * est l'apostrophe **ASCII `U+0027`** du fichier source (verifie a l'octet), et le tiret de
 * `Fil d'Ariane — niveau explore` est un **cadratin `U+2014`**. Un caractere typographique
 * substitue donne un compte de **0** sur une page qui rend le repere, et l'echec ressemble
 * trait pour trait a « le repere a disparu ». D'ou `exact: true`, et le copier-coller.
 *
 * ## Les deux largeurs, en UN seul chargement
 *
 * Un `test()` par route : `preparer(page)` une fois, assertions a 390, puis
 * `setViewportSize(1280)` et assertions a nouveau. **Sept chargements au lieu de quatorze**
 * (six routes, plus celui du cas d'interaction), dans une etape CI **tres largement** hors
 * budget : **484 s pour un plafond de 90 s** au 2026-09-06 (run `34030137953`), et deux tests
 * rouges anterieurs a ce travail. Le poste de cout est le `goto`, pas l'assertion : un
 * redimensionnement ne recharge rien.
 * ⚠️ Le chiffre « 185 s, tests verts » qui figurait ici datait du 2026-09-05 et etait deja
 * perime a l'ecriture — la story le declare elle-meme perime dans son AC6.
 *
 * ⚠️ Le passage a 1280 **conserve `isMobile` et `hasTouch`**, qui sont des options de CONTEXTE
 * et non de viewport. C'est acceptable : la question posee ici est **quel gabarit CSS est
 * peint**, pas quel appareil visite. Ne pas « reparer » en ouvrant un troisieme projet
 * Playwright — 28-0.1 refuse nommement ce geste, toute largeur autre que 390 est un parametre
 * de test.
 *
 * ⚠️ **L'etape CI `mobile` n'applique AUCUN `--grep-invert`, et la redaction d'origine de ce
 * paragraphe affirmait l'inverse.** Le seul `--grep-invert` du depot (`POST-INTERACTION`,
 * `home (/)`, `territoire (/territoire/com`, `comparaison territoire … barre de filtres`) vit
 * sur l'etape `--project=chromium` (`.github/workflows/e2e.yml`), dont le `testIgnore` exclut
 * deja tout ce qui vit sous `e2e/mobile/`. Un titre malheureux ne peut donc PAS escamoter ce
 * fichier aujourd'hui.
 * ⛔ Le fait etait deja ecrit au commit de reference de cette story (`e2e/README.md`, et
 * l'en-tete de `debordement-accueil-territoire-28-1-1.spec.ts`, ou il porte la mention
 * « rectifie en revue adverse ») : la story a cite comme precedent le seul fichier du
 * repertoire qui portait encore la version NON corrigee. Les titres restent sans accents et
 * hors de ces motifs — contrainte sans cout, conservee au cas ou l'etape mobile en heriterait
 * un jour ; ce n'est pas une garde, et rien ne la verifie.
 */
import { test, expect, type Page } from '@playwright/test'
import { ROUTES_VISITEUR, raisonDeSkip, type RouteVisiteur } from './_fixtures/routes'
import { skipIfAccessGateActive } from '../helpers/skip-helpers'

/**
 * ⚠️ 150 s au lieu des 30 s de la config, plafond pose au niveau du FICHIER (patron de
 * `routes-visiteur.spec.ts`). L'arithmetique doit couvrir la SOMME des attentes, pas la plus
 * longue : un `preparer` enchaine `goto` (30 s par defaut) puis DEUX attentes a 25 s
 * (`ATTENTE_CHARGEMENT_MS`, `routes.ts`), sur un serveur `npm run dev` ou chaque route paie sa
 * compilation webpack — soit **80 s** avant la premiere assertion. Sans ce plafond, l'echec est
 * un `Test timeout exceeded` generique au lieu du message redige de l'attente — et le defaut
 * est cherche dans les mocks.
 *
 * ⛔ **Le plafond etait de 90 s jusqu'au 2026-09-06, et il etait sous-dimensionne** : ce
 * fichier ajoute DEUX `attendreRelevesStable` a 15 s par route (une par largeur), ce qui porte
 * le pire cas a **110 s** — au-dessus du plafond, donc precisement au `Test timeout exceeded`
 * generique que le plafond existe pour eviter, et sur les deux routes de fiche (les plus
 * lentes, et les seules dont la CI porte deja des rouges). Les trois specs sœurs qui visitent
 * ces memes routes posent toutes **150 s** (`fiche-defilement-2-2`, `debordement-fiche-espece-28-1-3`,
 * `table-especes-28-3-6`) : c'est cette valeur qui est reprise, pas un chiffre neuf.
 *
 * ⚠️ Ce plafond ne rend rien plus lent : il ne s'applique qu'aux echecs.
 */
test.describe.configure({ timeout: 150_000 })

/** Les deux largeurs mesurees. 390 est celle du projet `mobile` ; 1280 est le gabarit large. */
const LARGEURS = [390, 1280] as const
type Largeur = (typeof LARGEURS)[number]

/**
 * L'ensemble des libelles de navigation **visibles**, par route et par largeur.
 *
 * ⛔ **Mesure, jamais devine.** Chaque ligne porte sa date de releve. La comparaison est une
 * EGALITE d'ensembles tries : ajouter un repere fait rougir la ligne concernee, et la
 * reparation est d'ajouter le libelle ici, dans le meme commit que le composant.
 *
 * ⚠️ Les deux `[]` ne sont pas des trous : `fiche-territoire` et `comparaison` ne rendent
 * AUCUN repere de navigation (ni `AxeBanner`, ni la sidebar d'accueil, ni un fil d'Ariane
 * taxonomique), aux deux largeurs. C'est l'etat du produit, et c'est la seule chose qui rende
 * leur vert honnete.
 */
const ATTENDU_VISIBLE: Record<string, Record<Largeur, readonly string[]>> = {
  // Releve 2026-09-05, confirme 2026-09-06. A 390 le gabarit large est `display:none` : son
  // jumeau `Changer de monde` et sa `Sélection du territoire` sortent de l'arbre a11y.
  'accueil-territoire': {
    390: ['Changer de monde'],
    1280: ['Changer de monde', 'Sélection du territoire'],
  },
  // Releve 2026-09-05, confirme 2026-09-06. Les DEUX gabarits rendent `AxeSwitch` et
  // `BreadcrumbTaxonomique` ; a chaque largeur, un seul des deux est peint.
  'accueil-espece': {
    390: ['Changer de monde', "Fil d'Ariane taxonomique"],
    1280: ['Changer de monde', "Fil d'Ariane taxonomique"],
  },
  // Releve 2026-09-05, confirme 2026-09-06 : 0 noeud en DOM, aux deux largeurs.
  'fiche-territoire': { 390: [], 1280: [] },
  'comparaison': { 390: [], 1280: [] },
  // Releve 2026-09-06 avec `OBS_E2E_BYPASS_SECRET` pose (T3). Un seul `FilArianeTaxonomique`
  // par fiche, et aucun double gabarit dans `src/components/fiche-taxon/**` (zero occurrence
  // de `lg:hidden` / `hidden lg:` dans ce repertoire) : les deux largeurs sont identiques.
  'fiche-espece': {
    390: ["Fil d'Ariane taxonomique"],
    1280: ["Fil d'Ariane taxonomique"],
  },
  'fiche-taxon': {
    390: ["Fil d'Ariane taxonomique"],
    1280: ["Fil d'Ariane taxonomique"],
  },
}

/**
 * ⛔ **Le selecteur ne porte PAS `[aria-label]`, et c'est un correctif de revue adverse
 * (2026-09-06).** Il l'a porte jusque-la, ce qui rendait la premiere assertion de la moitie 1
 * — « un landmark de navigation porte un `aria-label` VIDE » — **structurellement inatteignable** :
 * un `<nav>` SANS l'attribut ne pouvait pas etre collecte, donc jamais denonce. Or deux reperes
 * de navigation anonymes violent `landmark-unique` (axe-core) exactement comme deux reperes
 * homonymes, et le depot ecrit deja des `<nav>` sans libelle (`AdminSidebar`, `AdminMondeTabs`).
 * ⚠️ Le perimetre VISITEUR en est indemne au 2026-09-06 (balayage de `src/**` sur `<nav` et
 * `role="navigation"`, attributs multi-lignes compris) et `/admin/**` ne peut pas entrer dans le
 * projet `mobile` (`testMatch`) : le patch n'ajoute donc aucun rouge aujourd'hui, il rend
 * atteignable une assertion qui ne l'etait pas.
 */
const SELECTEUR_REPERES = 'nav, [role="navigation"]'

/**
 * ⛔ **Les options sont OBLIGATOIRES, et leur absence etait un defaut mesure (revue adverse
 * du 2026-09-06).** `checkVisibility()` **sans argument** ne teste ni `visibility`, ni
 * `content-visibility`, ni `opacity` : les membres `visibilityProperty`,
 * `contentVisibilityAuto` et `opacityProperty` valent `false` par defaut. Le commentaire
 * d'origine affirmait le contraire, et la consequence n'etait pas documentaire : un gabarit
 * jumeau masque en `visibility:hidden` etait compte VISIBLE par le releve alors que
 * `getByRole` l'exclut (mesure : 0), donc la moitie 2 rougissait en accusant la DISPARITION
 * d'un repere sur un ecran qui n'en avait perdu aucun.
 *
 * ⛔ **`opacityProperty` reste a `false`, deliberement.** `opacity:0` ne retire PAS de l'arbre
 * d'accessibilite (mesure : `getByRole` rend **1**) : c'est une des trois mutations que cette
 * garde doit attraper. L'activer la rendrait aveugle a son propre objet.
 */
const OPTIONS_VISIBILITE: CheckVisibilityOptions = {
  visibilityProperty: true,
  contentVisibilityAuto: true,
}

/**
 * L'attendu du cas d'interaction (menu mobile ouvert), a cote de `ATTENDU_VISIBLE` et pour la
 * meme raison : un libelle renomme dans `Sidebar.tsx` ou `AxeSwitch.tsx` doit se reparer a UN
 * seul endroit, sous les memes yeux.
 *
 * ⛔ **Il ne peut pas entrer dans `ATTENDU_VISIBLE`** : cette table est indexee par `route.id`
 * et son garde-fou meta exige une ligne par route ET une seule. Cet etat-ci n'est pas une
 * route, c'est un ETAT de la route `accueil-territoire` — l'y glisser casserait la symetrie
 * `Object.keys(ATTENDU_VISIBLE) === ROUTES_VISITEUR.map(id)` qui detecte les lignes orphelines.
 */
const ATTENDU_MENU_OUVERT = ['Changer de monde', 'Sélection du territoire'] as const

interface Repere {
  readonly libelle: string
  readonly visible: boolean
}

/**
 * Releve brut des reperes de navigation NOMMES presents dans le DOM.
 *
 * ⚠️ Le selecteur voit **aussi les masques**, et c'est voulu : ils sont la liste des candidats,
 * dont le jumeau cache fait partie par construction. C'est l'ecart entre `candidats` et
 * `visibles` qui prouve que le masquage fait son travail.
 *
 * ⚠️ Le filtre de visibilite est `checkVisibility(OPTIONS_VISIBILITE)` **et** l'absence
 * d'ancetre `aria-hidden="true"` : le premier voit `display:none`, `visibility:hidden` et
 * `content-visibility` (les deux derniers UNIQUEMENT parce que les options sont passees, voir
 * `OPTIONS_VISIBILITE`) ; le second couvre le retrait de l'arbre a11y sans retrait visuel. Les
 * deux ensemble approchent ce que `getByRole` retiendra — l'oracle final reste `getByRole`, ce
 * releve n'est que le decouvreur.
 *
 * ⛔ **Selecteur et options sont passes en ARGUMENT, jamais refermes par la portee lexicale** :
 * le corps de `page.evaluate` s'execute dans le NAVIGATEUR, ou aucune constante de ce module
 * n'existe. Une fermeture y donne un `ReferenceError` a l'execution, que TypeScript ne voit pas.
 */
async function releverReperes(page: Page): Promise<Repere[]> {
  return page.evaluate(
    ({ selecteur, options }) =>
      Array.from(document.querySelectorAll(selecteur)).map((el) => ({
        libelle: el.getAttribute('aria-label') ?? '',
        visible:
          (el as HTMLElement).checkVisibility(options) &&
          el.closest('[aria-hidden="true"]') === null,
      })),
    { selecteur: SELECTEUR_REPERES, options: OPTIONS_VISIBILITE }
  )
}

/**
 * ⚠️ **Le basculement de gabarit est du CSS, mais l'arbre React re-rend.** Plusieurs shells
 * lisent la largeur par `useIsMobile` / `isWide` et montent ou demontent des sous-arbres
 * entiers apres le redimensionnement (`HomePageClient` monte la carte a `isWide === false`).
 * Un releve pris immediatement apres `setViewportSize` lit donc un DOM en cours de bascule.
 *
 * ⛔ Un `waitForTimeout` nu serait a la fois trop long en CI et trop court sur une machine
 * chargee. On attend que le releve se **repete a l'identique trois fois de suite** : la
 * condition est celle qu'on mesure, pas un delai devine.
 */
async function attendreRelevesStable(page: Page): Promise<void> {
  try {
    await page.waitForFunction(
      ({ selecteur, options }) => {
        const w = window as unknown as Record<string, unknown>
        const cle = Array.from(document.querySelectorAll(selecteur))
          .map(
            (el) =>
              `${el.getAttribute('aria-label')}:${
                (el as HTMLElement).checkVisibility(options) &&
                el.closest('[aria-hidden="true"]') === null
              }`
          )
          .sort()
          .join('|')
        const suite = [...((w.__lm2838 as string[] | undefined) ?? []), cle].slice(-3)
        w.__lm2838 = suite
        return suite.length === 3 && suite[0] === suite[1] && suite[1] === suite[2]
      },
      { selecteur: SELECTEUR_REPERES, options: OPTIONS_VISIBILITE },
      { timeout: 15_000, polling: 120 }
    )
  } finally {
    // ⛔ `finally`, jamais apres l'`await` : sur timeout, l'accumulateur restait pose sur le
    // `window` de la page. Sans consequence sur le verdict d'aujourd'hui (la page est jetee
    // avec le test), mais un second appel sur la meme page repartirait d'une fenetre de
    // stabilite deja pleine et retournerait `true` immediatement — un faux vert, pris sur
    // l'etat d'AVANT le redimensionnement.
    await page
      .evaluate(() => {
        delete (window as unknown as Record<string, unknown>).__lm2838
      })
      .catch(() => {
        /* page fermee ou navigation en vol : rien a nettoyer. */
      })
  }
}

/** Ensemble trie et dedoublonne, la forme comparable des deux cotes de l'egalite. */
function ensemble(libelles: readonly string[]): string[] {
  return Array.from(new Set(libelles)).sort()
}

/**
 * Les deux moities de la garde, appliquees a la largeur courante.
 *
 * ⚠️ L'oracle d'unicite est `getByRole('navigation', { name, exact: true })`, jamais le releve
 * maison : Playwright exclut de `getByRole` tout ce qui est hors de l'arbre d'accessibilite
 * (`display:none`, `visibility:hidden`, `aria-hidden`). C'est ce qui rend l'assertion « au plus
 * un visible » correcte **sans** ecrire de test de visibilite a la main.
 */
async function verifier(page: Page, route: RouteVisiteur, largeur: Largeur): Promise<void> {
  await attendreRelevesStable(page)
  const reperes = await releverReperes(page)
  // ⚠️ Un parametre `contexte` optionnel a vecu ici, passe par AUCUN appelant : le cas
  // d'interaction ne reutilise pas `verifier` (son attendu n'est pas dans `ATTENDU_VISIBLE`).
  // Retire en revue adverse — un point d'extension que personne n'utilise se lit comme une
  // reutilisation qui n'a pas lieu.
  const ou = `${route.libelle} a ${largeur} px`

  // ── Moitie 1 : decouverte. Chaque libelle candidat, au plus un VISIBLE. ────────────
  for (const libelle of ensemble(reperes.map((r) => r.libelle))) {
    expect(
      libelle,
      `${ou} : un landmark de navigation porte un \`aria-label\` VIDE. Un repere sans nom ` +
        'ne peut pas etre unique par nom, et il est invisible au saut de repere.'
    ).not.toBe('')

    const n = await page.getByRole('navigation', { name: libelle, exact: true }).count()
    expect(
      n,
      `${ou} : le repere de navigation « ${libelle} » est visible ${n} fois. ` +
        'Deux landmarks de meme nom cassent `landmark-unique` (axe-core) et le mode strict de ' +
        'Playwright. Cause la plus probable : le gabarit jumeau des deux accueils n’est plus ' +
        'masque par `display:none` (`hidden lg:flex` / `flex lg:hidden`) — voir ' +
        '`docs/accessibility.md` §5.6. Ne PAS reparer en renommant un des deux libelles.'
    ).toBeLessThanOrEqual(1)
  }

  // ── Moitie 2 : attendu nomme, en egalite stricte. Le rideau anti-vert-vide. ────────
  const attendu = ATTENDU_VISIBLE[route.id]?.[largeur]
  expect(
    attendu,
    `${ou} : aucune ligne dans ATTENDU_VISIBLE pour cette route. Toute route de ` +
      'ROUTES_VISITEUR doit y figurer, y compris avec une liste vide.'
  ).toBeDefined()

  const visibles = ensemble(reperes.filter((r) => r.visible).map((r) => r.libelle))
  expect(
    visibles,
    `${ou} : les reperes de navigation visibles ne sont plus ceux mesures. ` +
      `Attendu ${JSON.stringify(attendu)}, trouve ${JSON.stringify(visibles)}. ` +
      'Si un repere a ete AJOUTE, inscrire son libelle dans ATTENDU_VISIBLE (copier-coller ' +
      'depuis le source : apostrophe ASCII, tiret cadratin) dans le meme commit. S’il a ' +
      'DISPARU, c’est une regression d’accessibilite : un ecran a perdu son repere de saut.'
  ).toEqual(ensemble(attendu ?? []))
}

test.describe('28-3.8 G9 — un seul repere de navigation visible par nom', () => {
  /**
   * ⛔ Le garde-fou du garde-fou. Toute la moitie 2 repose sur le fait que chaque `route.id`
   * a une ligne dans `ATTENDU_VISIBLE`. Si `ROUTES_VISITEUR` gagne une entree, ou renomme un
   * identifiant, la ligne manquante ne serait vue qu'A L'INTERIEUR d'un test — donc jamais
   * pour une route entierement skippee (les deux fiches, sans le secret CI). Ce test-ci vit
   * HORS de la boucle et ne depend d'aucun chargement.
   */
  test('chaque route visiteur a sa ligne declaree, a chaque largeur mesuree', async () => {
    for (const route of ROUTES_VISITEUR) {
      const ligne = ATTENDU_VISIBLE[route.id]
      expect(ligne, `aucune ligne ATTENDU_VISIBLE pour la route « ${route.id} »`).toBeDefined()
      for (const largeur of LARGEURS) {
        expect(
          Array.isArray(ligne?.[largeur]),
          `ATTENDU_VISIBLE['${route.id}'] n’a pas de valeur pour ${largeur} px`
        ).toBe(true)
      }
    }
    // Symetrique : aucune ligne orpheline (un `id` renomme laisserait une ligne morte, et la
    // route reelle passerait par la branche « toBeDefined » a l'interieur du test — plus tard,
    // et seulement si elle n'est pas skippee).
    expect(
      Object.keys(ATTENDU_VISIBLE).sort(),
      'ATTENDU_VISIBLE porte une route inconnue de ROUTES_VISITEUR (identifiant renomme ?)'
    ).toEqual(ROUTES_VISITEUR.map((r) => r.id).sort())
  })

  for (const route of ROUTES_VISITEUR) {
    test(`les reperes de ${route.id} sont uniques a ${LARGEURS.join(' puis a ')}`, async ({
      page,
    }) => {
      // ⚠️ Le skip est decide AVANT `preparer` : `withFicheBypass` JETTE quand
      // `OBS_E2E_BYPASS_SECRET` est absent, il ne skippe pas (fait F3 de 28-0.2).
      const raison = raisonDeSkip(route)
      test.skip(raison !== null, raison ?? '')

      await route.preparer(page)
      if (await skipIfAccessGateActive(page)) return

      // ⛔ **La largeur d'entree est ASSERTEE, jamais supposee** (correctif de revue adverse,
      // 2026-09-06). `LARGEURS[0]` n'etait auparavant qu'une ETIQUETTE : elle indexait
      // `ATTENDU_VISIBLE` et composait le message d'echec, sans qu'aucune ligne ne verifie
      // que le viewport valait bien cela. La valeur vient du projet Playwright `mobile`
      // (390 x 844, `playwright.config.ts`), donc d'un fichier que ce test ne controle pas :
      // le jour ou ce fichier serait execute par un second projet, la table et tous les
      // messages deviendraient faux EN SILENCE.
      expect(
        page.viewportSize()?.width,
        `ce fichier suppose une largeur d'entree de ${LARGEURS[0]} px (projet Playwright ` +
          '`mobile`). Le viewport courant ne la porte pas : `ATTENDU_VISIBLE` et tous les ' +
          'messages d’echec de ce fichier designeraient une largeur qui n’est pas celle mesuree.'
      ).toBe(LARGEURS[0])

      await verifier(page, route, LARGEURS[0])

      // ⛔ Les largeurs suivantes DERIVENT de `LARGEURS`, jamais d'un litteral : le meta-test
      // ci-dessus exige une colonne par entree de `LARGEURS`, donc un ajout ecrit en dur dans
      // la table produirait une ligne qui a l'air relevee et que rien ne mesure — le « vert et
      // vide » que la moitie 2 existe pour tuer, deplace d'un cran.
      // Un seul chargement pour toutes les largeurs : le poste de cout est le `goto`, et un
      // redimensionnement ne recharge rien.
      for (const largeur of LARGEURS.slice(1)) {
        await page.setViewportSize({ width: largeur, height: 844 })
        await verifier(page, route, largeur)
      }
    })
  }
})

test.describe('28-3.8 G9 — le cas ou le doublon est le plus proche', () => {
  /**
   * ⚠️ C'est **la** figure que la garde existe pour surveiller : le menu mobile monte un
   * SECOND `<Sidebar>` — donc un second `<nav aria-label="Sélection du territoire">` — pendant
   * que son jumeau du gabarit large est encore dans le DOM. Rien ne les separe que le
   * `display:none` du shell large. Au repos, ce cas n'est pas atteignable : le menu est ferme.
   *
   * ⛔ Ce cas ne doit pas pouvoir devenir un no-op silencieux : si le bouton est introuvable,
   * le test ECHOUE, il ne passe pas.
   */
  test('accueil territoire, menu mobile ouvert : la sidebar reste unique', async ({ page }) => {
    const route = ROUTES_VISITEUR.find((r) => r.id === 'accueil-territoire')
    expect(route, 'la route `accueil-territoire` a disparu de ROUTES_VISITEUR').toBeDefined()
    if (!route) return

    // ⚠️ **AC5 s'applique a CE test aussi** (omission relevee en revue adverse, 2026-09-06).
    // Sans effet aujourd'hui — `accueil-territoire` porte `requiertBypass: false`, donc
    // `raisonDeSkip` rend `null` —, mais la discipline existe parce que `withFicheBypass`
    // JETTE au lieu de skipper (F3 de 28-0.2) : un futur cas d'interaction pose sur une fiche
    // et copie sur celui-ci echouerait en accusant le detecteur.
    const raison = raisonDeSkip(route)
    test.skip(raison !== null, raison ?? '')

    await route.preparer(page)
    if (await skipIfAccessGateActive(page)) return

    const hamburger = page.getByRole('button', { name: 'Menu de la page' })
    await expect(
      hamburger,
      `bouton « Menu de la page » introuvable sur l’accueil territoire a ${LARGEURS[0]} px. ` +
        'Sans lui ce cas serait vert et n’aurait rien mesure : ne pas le rendre optionnel, ' +
        'mettre a jour le selecteur (`BoutonMenu` de `MenuPage.tsx`, nom du hamburger).'
    ).toHaveCount(1)

    await hamburger.click()
    await expect(
      page.locator('#mobile-menu-panel'),
      'le panneau `#mobile-menu-panel` ne s’est pas monte apres le clic'
    ).toBeVisible()

    // Le releve complet s'applique tel quel : c'est le meme contrat, dans un autre etat.
    // ⚠️ L'attendu differe de l'etat au repos — c'est tout l'interet du cas : a 390, menu
    // ouvert, la sidebar mobile devient VISIBLE alors que sa jumelle large reste masquee.
    await attendreRelevesStable(page)
    const reperes = await releverReperes(page)
    // ⚠️ `ensemble()`, jamais un tri recopie : les deux cotes de l'egalite doivent passer par
    // la MEME normalisation, sans quoi elles divergent au premier changement de l'une.
    const visibles = ensemble(reperes.filter((r) => r.visible).map((r) => r.libelle))

    expect(
      visibles,
      `accueil territoire a ${LARGEURS[0]} px, menu ouvert : reperes visibles inattendus. ` +
        `Attendu ${JSON.stringify(ensemble(ATTENDU_MENU_OUVERT))}, trouve ` +
        `${JSON.stringify(visibles)}. Si un repere a ete AJOUTE ou RENOMME, corriger ` +
        '`ATTENDU_MENU_OUVERT` (et sa jumelle `ATTENDU_VISIBLE`) dans le meme commit.'
    ).toEqual(ensemble(ATTENDU_MENU_OUVERT))

    for (const libelle of ATTENDU_MENU_OUVERT) {
      const n = await page.getByRole('navigation', { name: libelle, exact: true }).count()
      expect(
        n,
        `accueil territoire a ${LARGEURS[0]} px, menu ouvert : « ${libelle} » est visible ${n} fois. ` +
          'Le menu mobile monte un second `<Sidebar>` : si le gabarit large cesse d’etre ' +
          'masque par `display:none`, les deux coexistent dans l’arbre a11y.'
      ).toBe(1)
    }
  })
})
