// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde G1 de l'accueil ESPÈCES (`/especes`) — story 28-1.2.
 *
 * ── Ce qu'elle prouve ────────────────────────────────────────────────────────
 * Que plus rien ne sort de la largeur de l'écran sur le premier écran du monde Espèces,
 * aux trois largeurs du gabarit `petit` (360, 390, 412) — et que le remède employé pour
 * y arriver est bien celui qui a été décidé, pas son contraire silencieux.
 *
 * ⛔ **AC1 seul serait un piège.** La rangée « Observations · Espèces · menu » réclame
 * 415,98 px de contenu pour 328 disponibles à 360 : il existe DEUX façons de la faire
 * rentrer, et une seule est acceptable. Le remède retenu la fait tenir en lui rendant du
 * padding, et la laisse passer à la ligne quand ça ne suffit plus (les libellés restent
 * entiers) ; `min-w-0` la ferait tenir sur une ligne en écrasant les cards jusqu'à rendre
 * « O… » pour « Observations », et jusqu'à couper le NOMBRE à 412 — et le détecteur est
 * **vert dans les deux cas**. C'est pourquoi le nombre de lignes ET l'absence de troncature
 * (`scrollWidth <= clientWidth`) sont mesurés ensemble. Sans le second, un `min-w-0`
 * réintroduit demain « pour harmoniser » avec celui de la colonne desktop passerait sans un mot.
 *
 * ── Le nombre de lignes ATTENDU n'est pas le même aux trois largeurs ─────────
 * Remède **hybride** (D1, amendée le 2026-09-05, commune avec 28-1.1) : sous 640 la rangée
 * reprend 80 px de vide (`max-sm:` sur les gaps et les paddings) et retombe à **335,98 px**.
 * Elle tient donc sur **UNE** ligne à 390 (358 dispo) et à 412 (380), et il lui manque
 * **7,98 px** à 360 (328), où elle passe à **DEUX** lignes. ⛔ Ce n'est pas un échec : c'est
 * le **filet** (`flex-wrap`), et l'attendre à une ligne partout ferait rougir cette spec sur
 * son propre succès. ⚠️ `/especes` est plus serrée que `/territoires` de 19 px, parce que son
 * hamburger porte « Espèces » là où le territoire porte « Menu » : c'est la seule raison pour
 * laquelle le filet joue ici et pas là-bas.
 *
 * ⛔ **AC7 est l'AC négatif de gabarit** : à 640 px, plus aucun `max-sm:` ne s'applique, la
 * rangée retrouve ses paddings d'origine (24 px de card) et doit tenir sur UNE ligne.
 * ⚠️ **Le chiffre de 415,98 px ne vaut PAS à 640, et le confondre est facile** (relevé en revue
 * adverse le 2026-09-05) : il a été mesuré à 360, où `.modern-card` porte `padding: 1rem`. À 640
 * c'est `1.5rem` qui s'applique (`globals.css:653-657`), donc la rangée y réclame **~464 px**
 * (415,98 + 3 cards × 2 × 8), pour 608 disponibles. Le verdict ne change pas ; la marge, si. C'est
 * ce qui prouve qu'aucun quatrième gabarit clandestin n'a été introduit (règle R1) et que le
 * seuil employé est bien celui que `.modern-card` porte DÉJÀ (`globals.css:653-657`).
 *
 * ── `collectOverflowers(page)` est appelé NU, et ce n'est pas un détail ──────
 * `src/lib/__tests__/overflowDetecteurCablage.test.ts` (rideau R4) n'autorise qu'un seul
 * fichier du dépôt à lui passer un second argument : l'auto-test. ⛔ Ne pas ajouter ce
 * fichier à `APPELANTS_AVEC_OPTIONS` pour « pouvoir couper un filtre » : ce serait rouvrir
 * la faille que ce rideau ferme (fabriquer un faux positif, ou rétablir le repère mesuré
 * faux, tous deux en silence).
 *
 * ⛔ Aucun titre de test d'ici ne correspond aux motifs `--grep-invert` de la CI
 * (`POST-INTERACTION`, `home (/)`, `territoire (/territoire/com`, `comparaison territoire …
 * barre de filtres`) : un titre malheureux disparaîtrait de la CI **sans un mot**.
 *
 * ⚠️ Ce que cette spec ne mesure PAS, et qui est encore vrai : le label de frange de la
 * Couronne reste **tronqué au repos** à 360/390 (« Hyméno… »). C'est un défaut de
 * LISIBILITÉ, pas de mise en page — il est atteignable au doigt, aucun pixel n'est peint
 * hors du cadre, et le détecteur l'exempte structurellement (filtre E4). Routé vers
 * 28-4.3a (item `28-1.2-A` du travail différé), délibérément non corrigé ici.
 */
import { test, expect } from '@playwright/test'
import { collectOverflowers, formaterCoupables } from './_fixtures/overflow'
import { ROUTES_VISITEUR, raisonDeSkip } from './_fixtures/routes'
import { skipIfAccessGateActive } from '../helpers/skip-helpers'
import { geometrieLigne2 } from './_fixtures/enTeteEtroit'

/**
 * ⚠️ Plafond calibré sur la SOMME des attentes, jamais sur la plus longue (précédent :
 * `routes-visiteur.spec.ts`, 90 s pour la même raison). Le serveur E2E est un `npm run dev` :
 * la première visite de `/especes` paie la compilation webpack de tout son arbre, et
 * `preparer` enchaîne un `goto` puis DEUX attentes à 25 s (`ATTENTE_CHARGEMENT_MS`).
 * Ce plafond ne rend rien plus lent : il ne s'applique qu'aux échecs.
 */
test.describe.configure({ timeout: 120_000 })

const ROUTE = ROUTES_VISITEUR.find(r => r.id === 'accueil-espece')!

/**
 * ⛔ **Le repère de `preparer` ne suffit PAS à cette spec, et l'écart est muet.**
 * `ROUTES_VISITEUR.accueil-espece` attend `getByRole('tree')`, or `TaxoTreeTable` rend ce
 * backbone a11y **inconditionnellement, y compris quand `rows.length === 0`** — c'est même
 * ce que son commentaire revendique (« le repère le plus stable de cette page »). Il est donc
 * satisfait AVANT que `/api/especes/catalogue` n'ait répondu : à cet instant `kpiReady` vaut
 * `false`, les deux KPI rendent « — », et la Couronne n'est pas encore mise en page.
 * ⇒ `collectOverflowers` rendrait alors `[]` parce qu'il n'y a **rien sous le viewport**, et
 * non parce qu'E4 exempte quoi que ce soit : vert pour la raison exactement inverse de celle
 * que le message d'échec annonce. Idem pour le nombre de lignes, mesuré sur des cards vides.
 * ⚠️ On n'y remédie PAS dans `routes.ts` (source unique, D9 de 28-0.2, partagée par toutes les
 * gardes G1) : l'attente supplémentaire est LOCALE à la spec qui en a besoin.
 */
async function attendreKpiValorises(page: import('@playwright/test').Page) {
  await page.waitForFunction(
    () => {
      // Story backlog-bandeau-7 (D7-2) : l'ancre de visite, `aria-controls` n'étant posé que menu ouvert.
      const boutons = document.querySelectorAll('[data-tour="especes.tiroir"]')
      if (boutons.length !== 1) return false
      // ⚠️ Ré-ancré par backlog-mobile-1 : la `.modern-card` au-dessus du déclencheur est
      // désormais l'EN-TÊTE étroit entier, qui porte les valeurs sur sa ligne 2 (`sr-only` en
      // petit, D4 : présentes dans le DOM, donc attendues ici comme avant). Les valeurs sont
      // atteintes par l'attribut de contrat `data-kpi-valeur`, jamais par une classe de taille.
      const rangee = boutons[0].closest('.modern-card')
      if (!rangee) return false
      const valeurs = Array.from(rangee.querySelectorAll('[data-kpi-valeur]'))
      return valeurs.length === 2 && valeurs.every(v => (v.textContent ?? '').trim() !== '—')
    },
    undefined,
    { timeout: 25_000 },
  )
}

/**
 * ⚰️ Le champ `lignes` est mort avec sa cause (28-4.3a), et la rangée KPI de 28-4.3a l'est à son
 * tour (story backlog-mobile-1-accueils-deux-cadres) : ce qui était une card à deux cellules est
 * devenu la LIGNE 2 de l'en-tête étroit — bascule de monde, compteurs, déclencheur du tiroir —,
 * à hauteur fixe (`h-11`). Ce qui reste dû, et que cette spec mesure, est inchangé dans son
 * esprit : la ligne tient sur UNE ligne, rien n'y est rogné, le déclencheur reste au bord droit,
 * et rien ne sort de l'écran. Mesure partagée : `_fixtures/enTeteEtroit.ts`.
 * ⚠️ En PETIT, les compteurs sont retirés de l'écran (`sr-only`, exception D6-bis n°1) : les
 * libellés peints de la ligne sont alors les deux pastilles de la bascule et le libellé du
 * déclencheur. Au-dessus de 640, les compteurs reviennent et sont mesurés à leur tour.
 */
const LARGEURS_PETIT = [360, 390, 412] as const

/** Premier pixel du gabarit `moyen` — AC7. */
const LARGEUR_MOYEN = 640

test.describe('28-1.2 · l accueil du monde Especes ne deborde plus en gabarit petit', () => {
  for (const largeur of LARGEURS_PETIT) {
    /**
     * ⚠️ Un seul chargement par largeur (budget CI du projet `mobile`, 90 s), et la GÉOMÉTRIE
     * avant le détecteur : dans l'ordre inverse, un `min-w-0` réintroduit rendrait le détecteur
     * vert et la géométrie ne serait jamais atteinte.
     */
    test(`a ${largeur} px : la ligne 2 de l en-tete ne rogne ni ne deborde`, async ({ page }) => {
      const raison = raisonDeSkip(ROUTE)
      // ⚠️ Le skip se décide AVANT `preparer` : `withFicheBypass` JETTE quand le secret manque.
      test.skip(raison !== null, raison ?? '')

      await page.setViewportSize({ width: largeur, height: 844 })
      await ROUTE.preparer(page)
      if (await skipIfAccessGateActive(page)) return

      // ⛔ AVANT toute mesure : les KPI doivent porter leurs valeurs (voir `attendreKpiValorises`).
      await attendreKpiValorises(page)

      const geo = await geometrieLigne2(page, 'espece')
      expect(geo, 'la ligne 2 de l’en-tête étroit est introuvable depuis le déclencheur du tiroir').not.toBeNull()
      expect(
        geo!.nbReperes,
        'le repère `data-tour="especes.tiroir"` doit être UNIQUE dans le document. ' +
          "S'il y en a deux, la branche desktop l'a gagné : la mesure porterait sur un sous-arbre " +
          'masqué, dont tous les rects valent zéro — la spec serait verte en ne mesurant rien.',
      ).toBe(1)

      // (a) La ligne tient sur UNE ligne, à sa hauteur fixe.
      expect(geo!.hauteurLigne, `la ligne 2 doit mesurer 44 px (\`h-11\`) à ${largeur} px`).toBe(44)
      expect(
        geo!.horsLigne,
        `À ${largeur} px un élément de la ligne 2 en sort en hauteur : la bascule, les compteurs ` +
          'ou le déclencheur passent à la ligne. La hauteur de l’en-tête deviendrait celle de ' +
          'son contenu, et 4 px de chrome annulent un zoom ×8 (26-11sexies).',
      ).toBe(0)
      expect(
        geo!.kpiVisibles,
        `À ${largeur} px (petit) les compteurs sont retirés de l’ÉCRAN (\`sr-only\`, D4 de ` +
          'backlog-mobile-1, exception D6-bis n°1) : ils ne doivent occuper aucune place.',
      ).toBe(false)
      expect(geo!.nbVisibles, 'bascule de monde et slot du déclencheur, rien d’autre').toBe(2)

      // (b) …et rien n'a été rogné pour y arriver. Libellés peints : « Territoire », « Espèce »
      // (pastilles) et « Menu » (déclencheur, « Espèces » avant backlog-bandeau-7, D7-2). ⛔ Les
      // libellés de la bascule ne sont JAMAIS cédés pour tenir à 360 (raison d'être du segmented,
      // ADR-25-01).
      expect(geo!.libelles.map(l => l.texte)).toEqual(['Territoire', 'Espèce', 'Menu'])
      for (const l of geo!.libelles) {
        expect(
          l.scrollWidth,
          `« ${l.texte} » est TRONQUÉ à ${largeur} px (scrollWidth ${l.scrollWidth} > ` +
            `clientWidth ${l.clientWidth}).`,
        ).toBeLessThanOrEqual(l.clientWidth + 1)
        expect(
          l.largeurTexte,
          `« ${l.texte} » DÉBORDE de sa boîte à ${largeur} px sans être tronqué ` +
            `(texte ${l.largeurTexte} px pour une boîte de ${l.largeurBoite} px).`,
        ).toBeLessThanOrEqual(l.largeurBoite + 1)
      }

      // Le déclencheur reste au bord DROIT de la ligne — VALEUR ABSOLUE (revue adverse du
      // 2026-09-07) : un écart négatif est le bouton qui SORT de la ligne.
      expect(
        Math.abs(geo!.ecartMenuADroite),
        `À ${largeur} px le déclencheur du tiroir doit rester collé au bord DROIT de la ligne ` +
          `(écart mesuré : ${geo!.ecartMenuADroite} px sur ${geo!.largeurLigne} px).`,
      ).toBeLessThanOrEqual(1)

      // AC1 · …et plus RIEN ne sort de l'écran, sur toute la page.
      const coupables = await collectOverflowers(page)
      expect(
        coupables,
        formaterCoupables(coupables, `${ROUTE.libelle} à ${largeur} px`) +
          '\n  ⚠️ Un `text` sous un `[data-panzoom-viewport]` ne devrait PAS apparaître ici : ' +
          'le filtre E4 l’exempte structurellement. S’il remonte, c’est l’attribut de contrat ' +
          'qui a disparu de `PanZoomViewport`, pas la Couronne qui a changé de cadrage.',
      ).toEqual([])
    })
  }
})

test.describe('28-1.2 · AC negatif de gabarit : le remede est intrinseque', () => {
  test(`a ${LARGEUR_MOYEN} px la ligne 2 porte les compteurs, sur UNE seule ligne`, async ({ page }) => {
    const raison = raisonDeSkip(ROUTE)
    test.skip(raison !== null, raison ?? '')

    await page.setViewportSize({ width: LARGEUR_MOYEN, height: 844 })
    await ROUTE.preparer(page)
    if (await skipIfAccessGateActive(page)) return
    await attendreKpiValorises(page)

    const geo = await geometrieLigne2(page, 'espece')
    expect(geo).not.toBeNull()
    expect(geo!.nbReperes, 'repère `data-tour` non unique — voir le test des trois largeurs').toBe(1)
    // Témoin de l'exception D6-bis n°1 dans l'autre sens : au-dessus de 640, les compteurs
    // REVIENNENT à l'écran. Sans ce témoin, un `sr-only` posé sans variante passerait inaperçu.
    expect(geo!.kpiVisibles, `à ${LARGEUR_MOYEN} px les compteurs sont visibles dans l’en-tête`).toBe(true)
    expect(geo!.valeurs.length).toBe(2)
    expect(geo!.hauteurLigne).toBe(44)
    expect(geo!.horsLigne, 'la ligne 2 doit tenir sur une seule ligne en moyen aussi').toBe(0)
    for (const l of [...geo!.libelles, ...geo!.valeurs]) {
      expect(l.scrollWidth, `« ${l.texte} » est tronqué à ${LARGEUR_MOYEN} px`).toBeLessThanOrEqual(
        l.clientWidth + 1,
      )
    }
    expect(geo!.minW0Kpi, 'aucun `min-w-0` dans le bloc des compteurs (28-1.1, D4)').toBe(0)

    const coupables = await collectOverflowers(page)
    expect(coupables, formaterCoupables(coupables, `${ROUTE.libelle} à ${LARGEUR_MOYEN} px`)).toEqual([])
  })
})
