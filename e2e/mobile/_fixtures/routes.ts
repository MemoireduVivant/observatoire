// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les surfaces VISITEUR de l'Epic 28, en **source unique** (story 28-0.2, D9).
 *
 * ⛔ **Ce n'est pas un tableau d'URL, et ne doit jamais le devenir.** Chaque entrée porte
 * sa propre `preparer(page)` — mocks, chargement, attente d'un repère stable. Sans elle,
 * chaque story de Phase 1 re-dérive ses mocks et les six surfaces divergent en silence :
 * c'est exactement ce que « source unique » veut dire ici.
 *
 * ⛔ **Aucun mock neuf n'est écrit dans ce fichier** : les six surfaces sont déjà couvertes
 * par le harnais existant (fait F10). On appelle, on ne réécrit pas.
 *
 * ── SIX surfaces, plus la racine : l'écart avec les « 7 routes » de l'Epic ───
 * Le document d'Epic parle de 7 routes visiteur en quatre endroits et ne les énumère nulle
 * part ; les surfaces mesurées sont **six**. La septième est la **racine** `/`, premier écran
 * du rituel sur téléphone (on tape le domaine). Elle n'entre PAS dans `ROUTES_VISITEUR`, et
 * la raison est mesurable : c'est un **307** dont la cible dépend du tenant (`default_world`).
 * En E2E, sans base, `getDefaultWorld()` replie sur `'territoire'` ⇒ la racine y rend le DOM
 * de `/territoires`, déjà couvert. L'y ajouter mesurerait deux fois la même page et
 * consommerait le budget CI de 28-0.1 pour rien.
 *
 * ── `withCleanPreview` n'est PAS utilisé, et c'est délibéré (fait F4) ────────
 * `porterPreview` (`src/proxy.ts`) ne recopie `?preview=` dans le header que si
 * `SANDBOX_ADMIN_ENABLED` est posé — ce que `playwright.config.ts` ne fait nulle part.
 * Le paramètre est donc **inerte** sur toute la suite depuis BAS-1. L'employer ici
 * promettrait une stabilisation de l'`admin_config` qui n'a plus lieu.
 * ⚠️ Conséquence à porter, valable pour toute la Phase 1 : la composition des stats servie
 * en local dépend de la base de dev, donc **le nombre de nœuds d'une fiche territoire varie
 * d'un poste à l'autre**. Aucun compte de coupables n'est reproductible : c'est une raison
 * de plus pour que G1 ne fige aucun chiffre (D10).
 */
import type { Locator, Page } from '@playwright/test'
import { mockHomeAPIs, mockTerritoireAPIs, MOCK_ZONE_CODE, MOCK_ZONE_NOM } from '../../helpers/mock-api'
import { mockCatalogueEspeces, CATALOGUE_FIXTURE } from '../../fiches-especes/catalogueFixtures'
import {
  withFicheBypass,
  mockEspeceClientAPIs,
  mockTaxonClientAPIs,
  FIXTURES_ESPECES,
  FIXTURES_TAXONS_SUPRA,
} from '../../fiches-especes/fixtures'

export interface RouteVisiteur {
  readonly id: string
  readonly url: string
  /** Pour les messages d'échec, en français : un id nu ne dit rien à qui lit un rapport. */
  readonly libelle: string
  /** Fiche espèce / taxon : la garde SSR exige le cookie signé (fait F3). */
  readonly requiertBypass: boolean
  /** Mocks + `goto` + attente d'un repère stable. Bail-out silencieux si le gate redirige. */
  preparer(page: Page): Promise<void>
}

/**
 * Après un `goto`, le gate `site_access` peut avoir redirigé vers `/acces`. Dans ce cas on
 * n'attend AUCUN repère : la page attendue n'est pas là, et l'attente finirait en
 * timeout au lieu du skip explicite que le caller sait poser.
 */
function gateActif(page: Page): boolean {
  return page.url().includes('/acces')
}

/**
 * ⚠️ **25 s, et ce n'est pas de la générosité** : `playwright.config.ts` lance le serveur par
 * `npm run dev`, jamais un build de production. La PREMIÈRE visite d'une route y paie la
 * compilation webpack de tout son arbre de composants. Mesuré le 2026-09-04 à 390 px : la
 * fiche taxon supra dépasse **15 s** sur son premier chargement, et rend son `<main>` peuplé
 * juste après — la même route, une fois compilée, répond en ~2 s (la spec taxon existante,
 * qui la visite en quatrième position, met 5 s).
 *
 * ⛔ Un timeout trop court ne produit PAS un échec instructif : il produit « aucun <main>
 * rendu » sur une page qui se rend parfaitement, et envoie chercher le défaut dans les mocks.
 * C'est le pire message d'échec possible pour un harnais que six stories vont consommer.
 */
const ATTENTE_CHARGEMENT_MS = 25_000

/**
 * Attend un repère de chargement.
 *
 * ⚠️ **`attached`, JAMAIS `visible`, et ce n'est pas un assouplissement.** Mesuré le
 * 2026-09-04 à 390 px : le libellé « Observations » de l'accueil territoire et le
 * « ZNIEFF Type I » de la comparaison sont bien RENDUS, et `hidden` — ils vivent dans la
 * branche DESKTOP d'un layout à deux gabarits, dont l'autre moitié porte le même contenu
 * autrement. Un repère attendu en `visible` échoue donc sur une page parfaitement chargée,
 * après un timeout entier, en accusant les mocks.
 *
 * C'est le faux négatif que la Phase 1 ne doit pas rencontrer. Chaque repère passé ici est
 * une preuve que **les DONNÉES sont arrivées** (une valeur du mock, pas un libellé de
 * coquille) ; la question « est-ce visible à ce gabarit ? » appartient aux stories qui
 * corrigent les écrans, pas à un harnais de chargement.
 */
function attendreRepere(cible: Locator): Promise<void> {
  return cible.waitFor({ state: 'attached', timeout: ATTENTE_CHARGEMENT_MS })
}

const ESPECE = FIXTURES_ESPECES.vulpesVulpes
const TAXON = FIXTURES_TAXONS_SUPRA.mammalia
const TYPE_TERRITOIRE = 'znieff'

export const ROUTES_VISITEUR: readonly RouteVisiteur[] = [
  {
    id: 'accueil-territoire',
    url: '/territoires',
    libelle: 'accueil du monde Territoires',
    requiertBypass: false,
    async preparer(page) {
      await mockHomeAPIs(page)
      await page.goto(this.url)
      await page.waitForLoadState('domcontentloaded')
      if (gateActif(page)) return
      await attendreRepere(page.getByRole('main').first())
      // La valeur du mock (`MOCK_GLOBAL_STATS.totalObs = 125 000`), pas un libellé de
      // coquille : elle prouve que `/api/data/global-stats` a répondu. Le séparateur fr-FR
      // est une espace fine insécable (U+202F), d'où le `.{0,3}`.
      await attendreRepere(page.getByText(/125.{0,3}000/).first())
    },
  },
  {
    id: 'accueil-espece',
    url: '/especes',
    libelle: 'accueil du monde Espèces (arbre du vivant)',
    requiertBypass: false,
    async preparer(page) {
      await mockCatalogueEspeces(page, CATALOGUE_FIXTURE)
      await page.goto(this.url)
      await page.waitForLoadState('domcontentloaded')
      if (gateActif(page)) return
      await attendreRepere(page.getByRole('main').first())
      // Le backbone a11y de l'arbre est monté inconditionnellement, aux deux gabarits
      // (`role="tree"` en `.sr-only`) : c'est le repère le plus stable de cette page,
      // là où les nœuds Nivo dépendent du viewport et du pan/zoom.
      await attendreRepere(page.getByRole('tree').first())
    },
  },
  {
    id: 'fiche-territoire',
    url: `/territoire/${TYPE_TERRITOIRE}/${MOCK_ZONE_CODE}`,
    libelle: 'fiche territoire (ZNIEFF mockée)',
    requiertBypass: false,
    async preparer(page) {
      await mockTerritoireAPIs(page, TYPE_TERRITOIRE, MOCK_ZONE_CODE)
      await page.goto(this.url)
      await page.waitForLoadState('domcontentloaded')
      if (gateActif(page)) return
      await attendreRepere(page.getByRole('main').first())
      // Le nom de la zone MOCKÉE : il ne peut venir que de `/api/territoires/stats`.
      await attendreRepere(page.getByText(MOCK_ZONE_NOM).first())
    },
  },
  {
    id: 'comparaison',
    url: `/territoire/${TYPE_TERRITOIRE}/${MOCK_ZONE_CODE}/comparaison`,
    libelle: 'comparaison de territoires, état SANS sélection',
    requiertBypass: false,
    /**
     * ⚠️ **Cette entrée charge l'état SANS sélection de territoire**, celui où la page rend
     * son `ZoneSelector` et ses ~3 786 boutons. L'état « intéressant » (46 graphiques,
     * 49 824 px de haut) demande une sélection, et n'est PAS ce qui est mesuré ici.
     * Confondre les deux est très exactement l'erreur que l'errata 28-0.3 (b) a dû corriger :
     * l'écart est écrit ici plutôt que tu.
     */
    async preparer(page) {
      await mockTerritoireAPIs(page, TYPE_TERRITOIRE, MOCK_ZONE_CODE)
      await page.goto(this.url)
      await page.waitForLoadState('domcontentloaded')
      if (gateActif(page)) return
      await attendreRepere(page.getByRole('main').first())
      // Le nom de la zone MOCKÉE : il ne peut venir que de `/api/territoires/stats`.
      await attendreRepere(page.getByText(MOCK_ZONE_NOM).first())
    },
  },
  {
    id: 'fiche-espece',
    url: `/espece/${ESPECE.cdRef}`,
    libelle: `fiche espèce (${ESPECE.nomVern})`,
    requiertBypass: true,
    async preparer(page) {
      await withFicheBypass(page)
      await mockEspeceClientAPIs(page, ESPECE.cdRef, { espece: ESPECE })
      await page.goto(this.url)
      await page.waitForLoadState('domcontentloaded')
      if (gateActif(page)) return
      await attendreRepere(page.getByRole('main').first())
      await attendreRepere(page.getByRole('heading', { level: 1 }).first())
    },
  },
  {
    id: 'fiche-taxon',
    url: `/taxon/${TAXON.rang}/${TAXON.cdRef}`,
    libelle: `fiche taxon supra (${TAXON.nomFr}, rang ${TAXON.rang})`,
    requiertBypass: true,
    async preparer(page) {
      await withFicheBypass(page)
      await mockTaxonClientAPIs(page, TAXON.rang, TAXON.cdRef, {
        stats: { nbObs: 4200, nbEspeces: 2 },
        especes: [
          { cdRef: 60585, nomVern: 'Renard roux', nomValide: 'Vulpes vulpes', group2: 'Mammifères', nbObs: 1200 },
          { cdRef: 60630, nomVern: "Loutre d'Europe", nomValide: 'Lutra lutra', group2: 'Mammifères', nbObs: 90, lrCode: 'VU', protege: true },
        ],
      })
      await page.goto(this.url)
      await page.waitForLoadState('domcontentloaded')
      if (gateActif(page)) return
      await attendreRepere(page.getByRole('main').first())
      await attendreRepere(page.getByRole('heading', { level: 1 }).first())
    },
  },
]

/**
 * 7ᵉ écran du **RITUEL** sur téléphone (on tape le domaine), pas une 7ᵉ route E2E.
 * Voir l'en-tête : c'est un 307 dont la cible dépend du tenant, et qui rend en E2E le DOM
 * d'une page déjà couverte.
 */
export const ROUTE_ENTREE = '/'

/**
 * La raison, en français, pour laquelle cette route n'est pas mesurable ici, ou `null`.
 *
 * ⚠️ **À appeler AVANT `preparer`, jamais après** : `withFicheBypass` **JETTE** quand
 * `OBS_E2E_BYPASS_SECRET` est absent, il ne skippe pas (fait F3). Le secret est CI-only
 * (secrets GitHub Actions, plus un `.env.local` optionnel en dev), et **jamais en prod**.
 * Sans cette porte, une passe locale sans secret ne rend pas un skip lisible mais deux
 * échecs qui accusent le détecteur.
 */
export function raisonDeSkip(route: RouteVisiteur): string | null {
  if (route.requiertBypass && !process.env.OBS_E2E_BYPASS_SECRET) {
    return (
      `${route.libelle} : la garde SSR exige le cookie signé, et OBS_E2E_BYPASS_SECRET ` +
      "est absent de l'environnement. Le poser dans `.env.local` (dev) — il est fourni " +
      'par les secrets GitHub Actions en CI, et ne doit JAMAIS être posé en production.'
    )
  }
  return null
}
