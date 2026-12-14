// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * LE CHIPSET « Statistiques » GROUPÉ, sur téléphone (story 28-3.4 — AC6, AC10, AC11, AC15).
 *
 * ⚠️ **Ce que cette spec prouve, et qu'aucun test unitaire ne peut prouver.** En jsdom toutes
 * les boîtes sont nulles : le recouvrement de F9 (des cases qui passent PAR-DESSUS le mot
 * « Statistiques ») y est invisible, la hauteur du cadre n'existe pas, et le double montage de
 * la page de comparaison — dont une moitié est masquée par le seul CSS — n'a aucun sens sans
 * moteur de rendu.
 *
 * État de départ MESURÉ le 2026-09-07 (T0.1), cadre déplié :
 *   territoire  988 px de haut à 390 px, 27 cases actives sur 26 lignes ;
 *   taxon supra 964 px, 23 actives sur 20 lignes, et **1 recouvrement titre × case à 360 px**.
 * Pour un viewport de 844 px : le contrôle occupait plus d'un écran entier.
 *
 * ⛔ **`raisonDeSkip` est appelée AVANT `preparer`** : `withFicheBypass` **JETTE** quand
 * `OBS_E2E_BYPASS_SECRET` est absent, il ne skippe pas.
 *
 * ⛔ **Aucune attente au jugé.** Le saut part en `behavior: 'smooth'` (mesuré par 28-1.3 :
 * le mouvement réduit n'est pas posé dans ce projet), donc lire une position juste après
 * le clic mesurerait une position INTERMÉDIAIRE.
 */
import { test, expect, type Page } from '@playwright/test'
import { ROUTES_VISITEUR, raisonDeSkip, type RouteVisiteur } from './_fixtures/routes'

test.describe.configure({ timeout: 180_000 })

/** Les trois largeurs de téléphone du harnais (AC11). */
const LARGEURS_TELEPHONE = [360, 390, 412]

const routeOu = (id: string): RouteVisiteur => {
  const r = ROUTES_VISITEUR.find((x) => x.id === id)
  if (!r) throw new Error(`[28-3.4] route introuvable dans ROUTES_VISITEUR : ${id}`)
  return r
}

/** Patron `attendreFinDuDefilement` de 28-3.2 : `scrollend`, avec repli de quiescence. */
async function attendreFinDuDefilement(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let dernierMouvement = performance.now()
        let y = window.scrollY
        const surScroll = () => {
          dernierMouvement = performance.now()
          y = window.scrollY
        }
        window.addEventListener('scroll', surScroll, { passive: true })
        const fini = () => {
          window.removeEventListener('scroll', surScroll)
          window.removeEventListener('scrollend', fini)
          resolve()
        }
        window.addEventListener('scrollend', fini, { once: true })
        const debut = performance.now()
        const veiller = () => {
          if (window.scrollY !== y) surScroll()
          const immobile = performance.now() - dernierMouvement > 400
          if (immobile || performance.now() - debut > 8000) return fini()
          requestAnimationFrame(veiller)
        }
        requestAnimationFrame(veiller)
      }),
  )
}

/**
 * Le recouvrement de F9, mesuré comme un RECOUVREMENT et non comme un débordement.
 *
 * ⚠️ `collectOverflowers` (G1) ne peut pas le voir : les cases ne sortent pas du viewport, elles
 * se peignent PAR-DESSUS le titre. La mesure est une intersection de boîtes, plus un
 * `elementFromPoint` au centre du mot — deux angles, parce qu'un seul se trompe (une boîte peut
 * croiser sans rien peindre, et un point peut tomber dans un blanc).
 */
async function recouvrementsDuTitre(page: Page): Promise<{ titres: number; recouvrements: number }> {
  return page.evaluate(() => {
    const titres = Array.from(document.querySelectorAll('span')).filter(
      (s) => s.textContent?.trim() === 'Statistiques',
    )
    let total = 0
    let mesures = 0
    for (const titre of titres) {
      /**
       * ⛔ **Les candidats sont cherchés dans la PAGE, jamais sous un ancêtre du titre**
       * (revue adverse du 2026-09-12). Les deux périmètres essayés avant celui-ci étaient morts,
       * et le second l'était d'une façon plus coûteuse que le premier :
       *
       * 1. `titre.closest('.modern-card')` rendait `null` aux trois largeurs mesurées — sous
       *    `petit`/`moyen` le cadre a justement disparu — donc `0` **par absence de sujet** ;
       * 2. le repli `titre.parentElement` a remplacé ce vide par le `<button>` du déclencheur
       *    LUI-MÊME, qui ne contient ni bouton imbriqué ni `chipset-case` : `querySelectorAll`
       *    y rend l'ensemble VIDE, la boucle d'intersection ne s'exécute jamais, et le
       *    garde-fou `titres > 0` est satisfait par le repli (`parentElement` n'est jamais
       *    `null`). Une assertion vide était devenue une assertion **satisfaite par
       *    construction** — strictement plus difficile à repérer, puisqu'elle a l'air gardée.
       *
       * Un recouvrement se mesure entre DEUX BOÎTES PEINTES, et rien n'oblige le recouvreur à
       * être un descendant du titre : c'est même le contraire dans le défaut F9, où les cases
       * débordent PAR-DESSUS lui. Le périmètre est donc le document, et le seul filtre est
       * l'ascendance (un ancêtre du titre le « contient » sans le recouvrir).
       */
      const r = titre.getBoundingClientRect()
      if (r.width === 0) continue
      // ⚠️ Compté APRÈS la garde de largeur : un titre de boîte nulle n'est pas un sujet mesuré.
      mesures++
      const cases = Array.from(
        document.querySelectorAll<HTMLElement>(
          '[data-testid^="chipset-case"], [data-testid="chipset-saut"], [data-testid="filter-sheet-trigger-count"], [data-testid="stats-sheet-trigger-count"]',
        ),
      )
      for (const el of cases) {
        if (el.contains(titre) || titre.contains(el)) continue
        const b = el.getBoundingClientRect()
        if (b.width === 0 || b.height === 0) continue
        if (b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top) total++
      }
      const auCentre = document.elementFromPoint(
        Math.round(r.left + r.width / 2),
        Math.round(r.top + r.height / 2),
      )
      if (auCentre && auCentre !== titre && !titre.contains(auCentre) && !auCentre.contains(titre)) total++
    }
    return { titres: mesures, recouvrements: total }
  })
}

test.describe('28-3.4 · le chipset devient une feuille (AC6, AC11)', () => {
  for (const id of ['fiche-territoire', 'fiche-taxon']) {
    test(`${id} : le cadre est un déclencheur, et la feuille porte le contrat de modale`, async ({ page }) => {
      const route = routeOu(id)
      const skip = raisonDeSkip(route)
      test.skip(skip !== null, skip ?? '')
      await route.preparer(page)

      // ── Le cadre n'est plus une colonne de pastilles : c'est UN bouton ────────
      const declencheur = page.getByTestId('stats-sheet-trigger')
      await expect(declencheur).toBeVisible()
      const boite = await declencheur.boundingBox()
      expect(boite, 'le déclencheur doit avoir une boîte').not.toBeNull()
      expect(
        boite!.height,
        'cible tactile ≥ 44 px (R4 de l’Epic) — jamais un padding qui « fait à peu près ».',
      ).toBeGreaterThanOrEqual(44)
      expect(
        boite!.height,
        `état de départ mesuré le 2026-09-07 : le cadre déplié occupait 964 à 988 px de haut, ` +
          'soit plus d’un écran de 844 px, pour un seul contrôle.',
      ).toBeLessThan(120)

      // ── La feuille : plein écran, modale, et elle se ferme ────────────────────
      await declencheur.click()
      const feuille = page.getByTestId('stats-sheet')
      await expect(feuille).toBeVisible()
      await expect(feuille).toHaveAttribute('aria-modal', 'true')

      const viewport = page.viewportSize()!
      const bf = await feuille.boundingBox()
      expect(
        Math.round(bf!.width),
        '⚠️ 28-3.3 a mesuré une feuille RÉTRÉCIE à 342 px : `.modern-card` porte ' +
          '`backdrop-filter`, donc elle fait containing block des descendants `fixed`. Le ' +
          'portail vers `document.body` est ce qui l’en sort.',
      ).toBe(viewport.width)

      // Story `backlog-sommaire-11a` (AC3) : sans section dans le layout (ce serveur n'a pas de
      // base), l'encart est la rangée PLATE d'origine, sans groupe ni saut. Les groupes repliés
      // dans la feuille (AC8 de 28-3.4) se prouvent sur un layout à sections, dans `e2e/preview/`.
      await expect(feuille.getByTestId('chipset-sections')).toHaveAttribute('data-groupe', 'non')
      expect(await feuille.getByTestId('filter-group').count()).toBe(0)
      expect(await feuille.getByTestId('chipset-saut').count()).toBe(0)

      // Escape : l'une des trois sorties (la croix, Escape, le pied).
      await page.keyboard.press('Escape')
      await expect(feuille).toBeHidden()
    })
  }

  /**
   * ⚠️ **AC11 exige les TROIS surfaces, et la boucle n'en portait que deux** (revue adverse du
   * 2026-09-12). La fiche ESPÈCE est justement celle où D10 bascule le rendu **à plat** (7 cases
   * pour 4 groupes) : la seule dont la feuille ne contient aucun groupe n'était mesurée nulle
   * part. Elle ne peut PAS rejoindre la boucle ci-dessus, qui exige `entetes.count() > 1` — mais
   * le recouvrement du titre, lui, ne dépend d'aucun groupement.
   */
  for (const id of ['fiche-territoire', 'fiche-taxon', 'fiche-espece']) {
    test(`${id} : AC11 — plus aucun recouvrement du titre, aux trois largeurs`, async ({ page }) => {
      const route = routeOu(id)
      const skip = raisonDeSkip(route)
      test.skip(skip !== null, skip ?? '')
      await route.preparer(page)

      for (const w of LARGEURS_TELEPHONE) {
        await page.setViewportSize({ width: w, height: 844 })
        await page.waitForTimeout(300)
        const mesure = await recouvrementsDuTitre(page)
        // ⛔ D'ABORD prouver que la sonde a un SUJET : un `0` obtenu parce que le titre est
        // introuvable ne dit rien du recouvrement, et c'est exactement de cette façon que cette
        // assertion a cessé de pouvoir rougir.
        expect(
          mesure.titres,
          `à ${w} px : aucun titre « Statistiques » trouvé — la sonde ne mesure plus rien, ce ` +
            'qui n’est pas la même chose que « plus aucun recouvrement ».',
        ).toBeGreaterThan(0)
        expect(
          mesure.recouvrements,
          `à ${w} px : un chip qui se peint par-dessus le mot « Statistiques » (défaut F9, ` +
            'mesuré à 1 recouvrement sur la fiche taxon à 360 px avant cette story).',
        ).toBe(0)
      }
    })
  }
})

// Story `backlog-sommaire-11a` : « le saut depuis un groupe (AC10) » a déménagé dans
// `e2e/preview/sommaire-layout-sections-11a.spec.ts` : sans section dans le layout, il n'y a ni groupe
// ni saut, et ce serveur n'a pas de base.

test.describe('28-3.4 · la page de comparaison, où le chipset est monté DEUX FOIS (AC15)', () => {
  for (const largeur of [390, 1280]) {
    test(`à ${largeur} px : un seul dialogue au plus, des id distincts, et aucun saut`, async ({ page }) => {
      const route = routeOu('comparaison')
      const skip = raisonDeSkip(route)
      test.skip(skip !== null, skip ?? '')
      await page.setViewportSize({ width: largeur, height: 900 })
      await route.preparer(page)

      // ⚠️ Les DEUX instances sont dans le DOM (mesuré T0.3) : l'unicité n'est tenue que par le
      // CSS d'un `hidden lg:*` / `lg:hidden`. Un `createPortal` échappe à ce masquage — c'est le
      // seul endroit du dépôt où un panneau peut s'afficher pendant que son déclencheur est
      // invisible.
      // ⛔ **`data-controls`, PAS `aria-controls`** (revue adverse du 2026-09-07). Le second n'est
      // posé que lorsque le panneau est OUVERT, et les deux instances sont ici fermées : la
      // version d'origine lisait donc deux chaînes vides, les écartait par `.filter(Boolean)` et
      // finissait par comparer deux ensembles VIDES. L'assertion était vraie quoi qu'il arrive,
      // y compris avec un id écrit en dur des deux côtés — c'est-à-dire très exactement le
      // défaut qu'AC15 existe pour surveiller. Et les deux instances ne peuvent pas être
      // ouvertes en même temps : une seule est cliquable, l'autre est masquée par CSS.
      const ids = await page.evaluate(() =>
        Array.from(document.querySelectorAll('[data-testid="stats-sheet-trigger"]')).map(
          (b) => `${b.getAttribute('data-controls') ?? ''}|${(b as HTMLElement).offsetParent !== null}`,
        ),
      )

      const declencheursVisibles = page.getByTestId('stats-sheet-trigger').filter({ visible: true })
      const nbVisibles = await declencheursVisibles.count()
      expect(nbVisibles, 'au plus un déclencheur VISIBLE, quel que soit le gabarit').toBeLessThanOrEqual(1)

      if (nbVisibles === 1) {
        await declencheursVisibles.first().click()
        expect(
          await page.locator('[role="dialog"]:visible').count(),
          '⛔ deux dialogues visibles = deux `FocusLock` empilés, et une seule frappe Escape ' +
            'qui referme les deux.',
        ).toBe(1)

        // D7 — la comparaison n'émet AUCUNE ancre (`ComparisonStatsGrid` rend des paires, pas
        // des sections) : un en-tête qui proposerait d'y sauter serait inerte.
        expect(await page.locator('[data-section]').count()).toBe(0)
        expect(
          await page.getByTestId('chipset-saut').count(),
          'aucun saut ne doit être proposé sur une page sans ancre.',
        ).toBe(0)
        await page.keyboard.press('Escape')
      }

      // ⛔ **Sous `large`, il n'y a PAS de feuille, et le test devenait entièrement vide** (revue
      // adverse du 2026-09-07) : `enFeuille` est faux, donc aucun déclencheur n'existe,
      // `nbVisibles` vaut 0, tout le bloc ci-dessus est sauté et `ids` est vide. Les deux
      // clauses qu'AC15 exige à 1280 px n'étaient évaluées qu'à 390. Le groupement, lui, est
      // UNIVERSEL (D3) : c'est donc lui qu'il faut mesurer ici, sur les DEUX instances montées.
      if (largeur >= 1024) {
        expect(
          await page.getByTestId('stats-sheet-trigger').count(),
          'sous `large`, le chipset est rendu EN LIGNE : aucune feuille, donc aucun déclencheur.',
        ).toBe(0)
        expect(
          await page.locator('[role="dialog"]:visible').count(),
          'et donc aucun dialogue, a fortiori pas deux.',
        ).toBe(0)
        expect(
          await page.getByTestId('chipset-sections').count(),
          'les DEUX instances du chipset sont bien montées — l’unicité n’est tenue que par CSS.',
        ).toBe(2)
        expect(
          await page.getByTestId('chipset-saut').count(),
          'D7 — la comparaison n’émet aucune ancre : aucun saut, sur aucun des deux gabarits.',
        ).toBe(0)
      }

      // Les id des deux instances doivent DIFFÉRER (`useId`), sans quoi le déclencheur masqué
      // désignerait le panneau de l'autre. ⚠️ L'assertion ne vaut que si elle a des id à
      // comparer : sans ce garde-fou, elle redevient la tautologie qu'elle était.
      // ⛔ **L'unicité des id ne s'asserte QUE là où il existe des id** (revue adverse du
      // 2026-09-12) : sous `large` il n'y a aucun déclencheur, donc `cibles` est vide et
      // `new Set([]).size === 0 === [].length` est vrai quoi qu'il advienne — la tautologie que
      // le garde-fou juste au-dessus existe pour interdire, laissée hors de sa portée. Ce que
      // 1280 px doit prouver est déjà écrit dans le bloc `largeur >= 1024` ci-dessus.
      const cibles = ids.map((s) => s.split('|')[0]).filter(Boolean)
      if (largeur < 1024) {
        expect(
          cibles.length,
          '⛔ deux déclencheurs sont montés sur cette page (mesuré T0.3) : en lire moins de deux ' +
            'veut dire que la sonde ne mesure plus rien, pas que le défaut a disparu.',
        ).toBe(2)
        expect(new Set(cibles).size, `deux id identiques : ${cibles.join(' / ')}`).toBe(cibles.length)
      }
    })
  }
})
