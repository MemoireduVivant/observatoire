// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-1.6 (V2) — **AC5, CLIQUET de non-régression des cibles tactiles corrigées.**
 *
 * ## ⛔ Ce que cette spec N'EST PAS : un détecteur
 *
 * L'Epic se contredisait — `[E2E]` en ligne de story, `[MANUEL]` au tableau des gardes. Le
 * tableau a raison sur le MÉCANISME, et la mesure le confirme : un balayage de tous les
 * éléments interactifs des six routes à 390 px, exécuté le 2026-09-05, remonte **44 contrôles
 * sous 44 px sur la fiche espèce et 74 sur la fiche taxon**, dont l'écrasante majorité sont des
 * faux positifs de cette règle — des liens en flux de texte (« Nature en ligne », 95 × 15), des
 * accordéons pleine largeur dont seule la hauteur est basse (« Couches », 318 × 28), et les
 * **deux exceptions gravées** de F13. Une garde bâtie là-dessus démarrerait rouge sur ~118
 * lignes, serait annotée, puis passerait en `skip`.
 *
 * ⇒ Cette spec vérifie une **liste NOMMÉE** — les contrôles que la story a corrigés — et prouve
 * qu'ils **ne redescendent pas**. C'est un cliquet, pas un détecteur.
 *
 * ## ⚠️ Ce que la mesure a corrigé dans l'hypothèse de l'AC
 *
 * AC5 supposait que la spec « n'ouvre que les routes déjà ouvertes » et que les cibles y
 * seraient mesurables. **Elles ne l'étaient pas** : sondé le 2026-09-05, AUCUN des contrôles
 * corrigés n'est atteignable au chargement des six routes avec les fixtures du harnais — les
 * carrousels de photos exigent `/media`, que `mockEspeceClientAPIs` ne route pas. Le manque
 * est donc comblé **ici**, dans la spec, jamais dans `routes.ts` (dont l'en-tête interdit
 * explicitement d'y écrire un mock neuf : c'est ce qui garde les six surfaces identiques d'une
 * story à l'autre).
 *
 * ## Le rideau qui empêche cette spec d'être verte et vide
 *
 * Une spec de cibles qui ne TROUVE rien passe. C'est le mode d'échec de tout test bâti sur
 * `for (const x of locator)` : zéro itération, zéro assertion, vert. Chaque cas exige donc un
 * **compte minimal** de cibles mesurées avant de mesurer quoi que ce soit.
 *
 * ⛔ Aucun titre d'ici ne correspond aux motifs `--grep-invert` de la CI (`POST-INTERACTION`,
 * `home (/)`, `territoire (/territoire/com`, `comparaison territoire … barre de filtres`) : un
 * titre malheureux disparaîtrait de la CI **sans un mot**. Les titres sont sans accents.
 */
import { test, expect, type Page } from '@playwright/test'
import { ROUTES_VISITEUR, raisonDeSkip, type RouteVisiteur } from './_fixtures/routes'
import { mockEnrichissementAPIs } from '../fiches-especes/enrichissementFixtures'

/**
 * Les deux cibles, en **pixels rendus**. ⛔ Recopiées ici et NON importées de
 * `src/lib/responsive/touchTargets.ts` : cette constante-là porte des CLASSES Tailwind
 * (`min-w-11`), pas des nombres. Le lien entre les deux — « `min-w-11` vaut bien 44 px » — est
 * prouvé côté unitaire ; ce fichier mesure ce que le navigateur a réellement peint, ce qui est
 * la seule chose qu'un test de classe ne peut pas dire.
 */
const CIBLE_ISOLEE_PX = 44
const CIBLE_GROUPEE_PX = 24

/**
 * ⚠️ **Les sélecteurs évitent tout caractère accentué, et ce n'est pas de la coquetterie.**
 * Une première version ciblait `[aria-label^="Espèce "]` : elle remontait **0** sur une page
 * qui rendait bel et bien dix puces — un `è` peut être précomposé (U+00E8) ou décomposé
 * (U+0065 U+0300), et les deux formes ne s'égalent pas dans un sélecteur CSS. L'échec est
 * silencieux et ressemble trait pour trait à « le contrôle a disparu ».
 *
 * On passe donc par le CONTENEUR : « Sélection de photo » et « Sélection d'espèce » partagent
 * le fragment `lection`, qui ne porte aucun accent.
 */
const PUCES = '[role="tablist"][aria-label*="lection"] [role="tab"]'
const CHEVRONS = 'button[aria-label="Photo suivante"], button[aria-label*="Photo pr"]'

/** Une photo suffit pour rendre le carrousel ; trois pour qu'il rende ses PUCES et ses chevrons. */
const PHOTOS = [1, 2, 3].map((i) => ({
  url: `https://exemple.invalid/photo-${i}.jpg`,
  license: 'cc-by',
  attribution: `© Auteur ${i}`,
  author: `Auteur ${i}`,
  source_url: `https://exemple.invalid/obs/${i}`,
}))

/**
 * Un PNG 1 × 1 transparent, servi en réponse aux URL de photo.
 *
 * ⛔ **Ne PAS `abort()` ces requêtes**, et c'est le piège qui a coûté deux itérations ici :
 * `PhotoCarousel` retire de sa liste `alive` toute photo dont l'image a échoué au chargement.
 * Un `abort()` vide donc le carrousel — il ne rend NI puces NI chevrons, et la spec conclut
 * « contrôle introuvable » sur un composant parfaitement sain. Le réseau reste coupé (rien ne
 * sort), mais la requête RÉUSSIT.
 */
const PNG_1x1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
)

/** Trois espèces filles illustrées : la fiche TAXON lit sa galerie sur `/enfants-media`. */
const ENFANTS = PHOTOS.map((photo, i) => ({
  cd_ref: 900_001 + i,
  nom: `Espece ${i + 1}`,
  nom_valide: `Genus species${i + 1}`,
  nb_obs: 10 - i,
  photo,
}))

/**
 * Comble le seul mock manquant du harnais, sans jamais laisser sortir une requête réelle.
 *
 * ⛔ **Par le helper PARTAGÉ `mockEnrichissementAPIs`, jamais par un motif local.** Ce fichier
 * portait `/\/media$/.test(url.pathname)` : depuis `trailingSlash: true`, le chemin est
 * `…/media/`, le motif n'interceptait plus rien, la requête partait vers une API sans base et
 * les deux cas rougissaient sur « aucune puce trouvée », loin de leur cause (mesuré le
 * 2026-10-05). Le même motif n'avait jamais servi la fiche TAXON, dont la galerie lit
 * `…/enfants-media/` (`useFicheImages`). Le helper tolère la barre finale et sert les deux.
 */
async function mockerPhotos(page: Page): Promise<void> {
  await mockEnrichissementAPIs(page, { media: PHOTOS, enfants: ENFANTS })
  await page.route('**/exemple.invalid/**', (r) =>
    r.fulfill({ status: 200, contentType: 'image/png', body: PNG_1x1 })
  )
}

interface Cible {
  readonly nom: string
  readonly selecteur: string
  readonly minPx: number
  /** Combien on exige d'en trouver. `0` = « si présente, elle doit tenir » (cible optionnelle). */
  readonly minTrouvees: number
}

/**
 * ⚠️ **Le sélecteur est le nom ACCESSIBLE, jamais une classe.** Une garde écrite sur
 * `.min-w-11` serait circulaire : elle vérifierait que la classe posée est la classe posée,
 * et resterait verte le jour où un parent `overflow-hidden` rogne la boîte à 12 px.
 */
const CIBLES_PAR_ROUTE: Record<string, readonly Cible[]> = {
  'fiche-espece': [
    // 8 × 8 avant la story. La PUCE VISUELLE reste à 8 px : c'est la zone tactile qui grandit.
    { nom: 'puce du carrousel de photos', selecteur: PUCES, minPx: CIBLE_GROUPEE_PX, minTrouvees: 3 },
    // 32 × 32 avant la story.
    { nom: 'chevron du carrousel de photos', selecteur: CHEVRONS, minPx: CIBLE_ISOLEE_PX, minTrouvees: 2 },
  ],
  'fiche-taxon': [
    // `EnfantsPhotoCarousel` : même correction, autre libellé — « Espèce N sur M ».
    { nom: 'puce du carrousel d’especes', selecteur: PUCES, minPx: CIBLE_GROUPEE_PX, minTrouvees: 3 },
    { nom: 'chevron du carrousel d’especes', selecteur: CHEVRONS, minPx: CIBLE_ISOLEE_PX, minTrouvees: 2 },
  ],
}

/**
 * ⚠️ **Ce que ce cliquet NE couvre PAS, mesuré plutôt que supposé.** Onze des quinze contrôles
 * corrigés ne sont rendus par AUCUNE des six routes du harnais : les six croix (`StatInfoBox`,
 * `ChartDataTable`, `TypeaheadShell`, `ChoroplethTaxoSearch`, les deux de la fiche territoire)
 * sont derrière une interaction ou un état conditionnel ; `ObsPointTooltip` demande un clic sur
 * un point de carte ; `BlocRepartitionLr` et le variant `row-action` de `FicheTaxonLink` ne
 * sont pas rendus par ces fixtures (vérifié : `a[data-variant="row-action"]` et
 * `button[aria-label*="portant un statut"]` remontent 0 sur les deux fiches) ; et le variant
 * `inline` de `FicheTaxonLink` n'a **aucun call-site** dans tout `src/**`.
 *
 * ⛔ Les inscrire ici avec un seuil de zéro trouvaille serait pire que de les omettre : la
 * ligne aurait l'air d'une couverture et n'en serait pas. Leur preuve est UNITAIRE (la garde
 * `ciblesTactiles.garde.test.ts` vérifie que chaque site consomme la constante) — ce qui prouve
 * la CLASSE POSÉE, jamais le PIXEL PEINT. Les quatre cibles ci-dessus sont les seules dont ce
 * fichier prouve la seconde moitié, et c'est pour cela qu'il existe.
 */

/**
 * ⚠️ **`.modern-card` porte `transition: all 0.4s`** et la suite ne pose pas le mouvement réduit
 * (item `28-1.1-D`) : une boîte lue trop tôt est lue mi-transition. On attend donc que la
 * géométrie des cibles se répète à l'identique, plutôt qu'un délai fixe qui serait à la fois
 * trop long en CI et trop court sur une machine chargée.
 */
async function attendreGeometrieStable(page: Page, selecteur: string): Promise<void> {
  await page.waitForFunction(
    (sel) => {
      const w = window as unknown as Record<string, unknown>
      const boites = Array.from(document.querySelectorAll(sel))
        .map((el) => {
          const r = el.getBoundingClientRect()
          return `${Math.round(r.width * 100)}x${Math.round(r.height * 100)}`
        })
        .join(',')
      const suite = [...((w.__geo2816 as string[] | undefined) ?? []), boites].slice(-3)
      w.__geo2816 = suite
      return suite.length === 3 && suite[0] === suite[1] && suite[1] === suite[2]
    },
    selecteur,
    { timeout: 15_000, polling: 120 }
  )
  await page.evaluate(() => {
    delete (window as unknown as Record<string, unknown>).__geo2816
  })
}

const ROUTES_MESUREES: readonly RouteVisiteur[] = ROUTES_VISITEUR.filter((r) => r.id in CIBLES_PAR_ROUTE)

test.describe('28-1.6 AC5 — cliquet des cibles tactiles corrigees, a 390 px', () => {
  /**
   * ⛔ Le garde-fou du garde-fou (releve en revue adverse). Le fichier consacre plusieurs
   * paragraphes au fait qu'« une spec de cibles qui ne TROUVE rien passe », et pose un
   * `minTrouvees` par cible pour s'en premunir — mais ce garde-fou vit A L'INTERIEUR des
   * tests. Si `ROUTES_VISITEUR` renomme un identifiant, ou si `CIBLES_PAR_ROUTE` diverge
   * d'une lettre, le filtre rend `[]`, la boucle n'enregistre AUCUN test, et Playwright
   * rapporte un fichier VERT. Le cliquet aurait disparu sans un mot : exactement le mode
   * d'echec que le reste du fichier travaille a fermer, par la seule porte qu'il laissait
   * ouverte. Ce test-ci existe donc HORS de la boucle.
   */
  test('la liste des routes mesurees n est pas vide (sinon ce fichier serait vert et inerte)', async () => {
    expect(
      ROUTES_MESUREES.length,
      `aucune route de CIBLES_PAR_ROUTE (${Object.keys(CIBLES_PAR_ROUTE).join(', ')}) ne correspond a un id de ROUTES_VISITEUR (${ROUTES_VISITEUR.map((r) => r.id).join(', ')})`,
    ).toBe(Object.keys(CIBLES_PAR_ROUTE).length)
  })

  for (const route of ROUTES_MESUREES) {
    test(`les cibles corrigees de ${route.id} tiennent leur plancher`, async ({ page }) => {
      // Un seul `goto` par route (budget CI de 90 s) : la route est ouverte UNE fois, puis
      // toutes ses cibles sont mesurées sur la même page.
      test.setTimeout(90_000)
      const skip = raisonDeSkip(route)
      test.skip(Boolean(skip), skip ?? '')

      await mockerPhotos(page)
      await route.preparer(page)
      test.skip(page.url().includes('/acces'), 'gate `site_access` actif : la page attendue n’est pas rendue')

      const cibles = CIBLES_PAR_ROUTE[route.id]
      let mesureesEnTout = 0

      for (const cible of cibles) {
        const loc = page.locator(cible.selecteur)
        // ⚠️ Compter tout de suite reviendrait à mesurer AVANT l'arrivée des photos : le
        // carrousel se monte au retour de `/media`, donc après le premier rendu de la page.
        // Un `count()` immédiat rend 0 et accuse le composant.
        if (cible.minTrouvees > 0) {
          await loc.first().waitFor({ state: 'attached', timeout: 20_000 }).catch(() => {})
        }
        const n = await loc.count()

        if (n === 0 && cible.minTrouvees === 0) continue
        expect(
          n,
          `${route.libelle} : aucune « ${cible.nom} » trouvée (${cible.selecteur}). ` +
            'Une spec de cibles qui ne trouve rien est VERTE et FAUSSE : si ce contrôle a été ' +
            'renommé ou retiré, mettre à jour la liste — ne pas baisser le seuil.'
        ).toBeGreaterThanOrEqual(cible.minTrouvees)

        await attendreGeometrieStable(page, cible.selecteur)

        for (let i = 0; i < n; i++) {
          const boite = await loc.nth(i).boundingBox()
          // `null` = non peinte (dans la moitié `hidden` d'un gabarit jumeau) : rien à mesurer.
          if (!boite) continue
          mesureesEnTout++
          const lu = `${Math.round(boite.width)} × ${Math.round(boite.height)}`
          expect(
            Math.min(boite.width, boite.height),
            `${route.libelle} : « ${cible.nom} » n°${i + 1} mesure ${lu}, sous le plancher de ${cible.minPx} px.`
          ).toBeGreaterThanOrEqual(cible.minPx)
        }
      }

      expect(
        mesureesEnTout,
        `${route.libelle} : aucune cible n’a pu être MESURÉE (toutes les boîtes sont nulles). ` +
          'Le cliquet ne prouverait rien.'
      ).toBeGreaterThan(0)
    })
  }
})
