// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-4.5 (AC5) — **les culs-de-sac ont un chemin de retour au pouce, a 390 px.**
 *
 * ## Ce que cette spec mesure, et pourquoi elle existe a cote des tests unitaires
 *
 * jsdom n'applique AUCUN CSS : les tests unitaires de ces quatre pages prouvent que la
 * CLASSE est posee, jamais qu'un pixel est peint. Un parent `overflow-hidden`, une regle
 * surchargeante de `globals.css`, un `max-width` oublie suffisent a rendre la classe
 * inoperante sans qu'aucun test unitaire ne rougisse. C'est cette seconde moitie que la
 * spec apporte : `boundingBox()` sur la page reelle, dans un navigateur, a 390 px.
 *
 * ## Les trois 404 sont atteignables SANS BASE et SANS BYPASS
 *
 * C'est ce qui rend cette spec possible la ou `/acces` et `error.tsx` restent hors portee :
 *   - `/une-adresse-qui-nexiste-pas/` : route non appariee, App Router, `app/not-found.tsx` ;
 *   - `/espece/abc/` : `parseCdRef` rejette, `notFound()` (precedent : `e2e/a11y/axe-pages.spec.ts`) ;
 *   - `/taxon/genre/1/` : rang hors whitelist, 404 brandee sans DB (meme precedent).
 *
 * ⚠️ Le slash final est OBLIGATOIRE : `next.config.js` porte `trailingSlash: true`, et sans
 * lui chaque `goto` traverse un 308. Ce n'est pas cosmetique — mesure le 2026-09-06.
 *
 * ⛔ **`error.tsx` n'a PAS d'E2E, et ce n'est pas un oubli** : le declencher demanderait de
 * faire jeter un Client Component en cours de rendu depuis la suite, c'est-a-dire de cabler
 * une panne pour la mesurer. Sa preuve est unitaire seule, comme `/acces` et `global-error`.
 * Écrit ici pour qu'un futur lecteur ne lise pas le trou comme une dette.
 *
 * ⛔ Aucun titre d'ici ne correspond aux motifs `--grep-invert` de la CI (`POST-INTERACTION`,
 * `home (/)`, `territoire (/territoire/com`, `comparaison ... barre de filtres`) : un titre
 * malheureux disparaitrait de la CI SANS UN MOT. Les titres sont sans accents.
 */
import { test, expect, type Page } from '@playwright/test'

/**
 * Les deux seuils, DERIVES de la mesure T0 du 2026-09-06 (AC1) et non poses a vue —
 * doctrine 28-4.3b/F2, ou un seuil estime s'est revele insatisfaisable de 40 px sur
 * l'element que son libelle designait.
 *
 * | Mesure a 390 px      | avant la story | apres |
 * |----------------------|----------------|-------|
 * | hauteur du lien      | 36,0 px        | >= 44 |
 * | largeur du lien      | 153,3 px       | 278,0 |
 * | largeur DISPONIBLE   | 278,0 px       | 278,0 |
 *
 * `HAUTEUR_MIN` est la cible WCAG 2.5.5 elle-meme (la valeur exacte de `min-h-11`).
 * `LARGEUR_MIN` est place entre les deux etats : 240 rougit sur un revert (153 px) et ne
 * rougit pas sur un arrondi de rendu (38 px de marge sous les 278 px livres).
 */
const HAUTEUR_MIN = 44
const LARGEUR_MIN = 240

interface Cas {
  readonly url: string
  readonly quoi: string
}

const CAS: readonly Cas[] = [
  { url: '/une-adresse-qui-nexiste-pas/', quoi: 'la 404 generique' },
  { url: '/espece/abc/', quoi: 'la 404 de fiche espece' },
  { url: '/taxon/genre/1/', quoi: 'la 404 de fiche taxon' },
]

/**
 * ⚠️ Le selecteur est le NOM ACCESSIBLE, jamais une classe. Une garde ecrite sur `.min-h-11`
 * serait circulaire : elle verifierait que la classe posee est la classe posee, et resterait
 * verte le jour ou un parent `overflow-hidden` rogne la boite a 12 px.
 *
 * ⚠️ Le motif evite l'accent de « accueil » ? Non : il n'y en a pas. Mais `à` en porte un, et
 * un caractere accentue peut etre precomposé (U+00E0) ou decompose (U+0061 U+0300) — les deux
 * formes ne s'egalent pas. On cible donc le fragment SANS accent, « Retour », ancre au debut.
 */
const LIEN_RETOUR = /^Retour/

async function ouvrir(page: Page, url: string): Promise<void> {
  await page.goto(url, { waitUntil: 'domcontentloaded' })
}

test.describe('28-4.5 AC5 — chemin de retour des pages de service, a 390 px', () => {
  /**
   * ⛔ Le garde-fou du garde-fou. `CAS` est la seule source des tests ci-dessous : si elle se
   * vidait (refactor, filtre malencontreux), la boucle n'enregistrerait AUCUN test et
   * Playwright rapporterait un fichier VERT. Ce test-ci vit donc HORS de la boucle.
   */
  test('la liste des cas mesures n est pas vide (sinon ce fichier serait vert et inerte)', async () => {
    expect(CAS.length, 'aucun cas a mesurer').toBe(3)
  })

  for (const cas of CAS) {
    test(`${cas.quoi} rend un lien de retour atteignable au doigt`, async ({ page }) => {
      await ouvrir(page, cas.url)

      // Motif existant du depot : le gate `site_access` peut avoir redirige, auquel cas la
      // page attendue n'est pas rendue et toute mesure porterait sur autre chose.
      test.skip(page.url().includes('/acces'), 'gate `site_access` actif : page attendue non rendue')

      const lien = page.getByRole('link', { name: LIEN_RETOUR })

      // ⛔ RIDEAU ANTI-VIDE, avant toute mesure. Une spec qui ne trouve rien PASSE : c'est le
      // mode d'echec de tout test bati sur une boucle de locators (zero iteration, zero
      // assertion, vert), et il a deja morde sur ce depot.
      //
      // ⛔ La redaction d'origine posait `waitFor()` AVANT `count()`, ce qui rendait le rideau
      // MORT : le `waitFor` jetait le premier, et le message soigne (« aucun lien de retour
      // sur … ») n'avait aucun chemin d'execution. La lettre de l'AC etait respectee, son
      // intention — le message qui NOMME la panne — ne l'etait pas.
      //
      // ⛔ Et `toHaveCount(1)`, jamais `toBeGreaterThan(0)` : le motif `/^Retour/` n'est pas
      // ancre a un noeud unique. Qu'une seconde ancre commencant par « Retour » apparaisse
      // dans la coquille (en-tete, bandeau) et `first()` mesurerait SILENCIEUSEMENT un autre
      // noeud, avec le meme vert. Les deux corriges en revue adverse le 2026-09-06.
      await expect(
        lien,
        `${cas.quoi} : attendu EXACTEMENT un lien de retour sur ${cas.url}`,
      ).toHaveCount(1, { timeout: 20_000 })
      await lien.waitFor({ state: 'visible', timeout: 20_000 })

      const boite = await lien.boundingBox()
      expect(boite, `boite introuvable sur ${cas.url}`).not.toBeNull()

      expect(
        boite!.height,
        `${cas.quoi} : hauteur ${boite!.height.toFixed(1)} px, sous la cible WCAG 2.5.5`,
      ).toBeGreaterThanOrEqual(HAUTEUR_MIN)

      expect(
        boite!.width,
        `${cas.quoi} : largeur ${boite!.width.toFixed(1)} px — le lien n est pas pleine largeur (mesure avant la story : 153,3 px)`,
      ).toBeGreaterThanOrEqual(LARGEUR_MIN)
    })
  }
})
