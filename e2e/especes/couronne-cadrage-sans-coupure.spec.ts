// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-couronne-labels-4` (AC6) : **à la position de base, aucun nom de la Couronne n'est
 * coupé par le cadre, mesuré sur de vraies glyphes.**
 *
 * La borne du rayon (`cadrageCouronne.ts`) estime la largeur d'un nom par `CHAR_RATIO` ; les tests
 * vitest la vérifient avec la même estimation. Cette spec est le juge : sur la vraie page `/especes`
 * (catalogue mocké, sans base), elle lit chaque `<text>` de libellé par `getBBox()` (les glyphes de
 * la police réellement chargée), le porte à l'écran par `getScreenCTM()`, l'élargit du halo, et
 * exige qu'il soit inclus dans le rectangle du viewport de pan/zoom. Si elle échoue sur une police
 * réelle, la borne prend une marge mesurée (constante documentée), jamais un réglage.
 *
 * @story backlog-couronne-labels-4
 * @depends-on src/lib/especes/cadrageCouronne.ts
 * @depends-on src/components/dashboards/representations/RadialTreeRepresentation.tsx
 */
import { test, expect, type Page } from '@playwright/test'
import type { EspeceCatalogue } from '../../src/types/espece-catalogue'
import { mockCatalogueEspeces } from '../fiches-especes/catalogueFixtures'

/** Demi-halo d'un nom de frange (police 11 px : halo de 2,2 px) et tolérance d'anticrénelage. */
const DEMI_HALO = 1.1
const TOLERANCE = 0.5

/**
 * Catalogue herpéto de forme réelle (miroir de la fixture vitest `couronneHerpeto.ts`) : amphibiens
 * sous leur classe, squamates et tortues SANS classe (trou de TaxRef), noms longs
 * (`Eleutherodactylidae`, `Sphaerodactylidae`) voisins de noms courts.
 */
const FAMILLES: ReadonlyArray<{ classe: string | null; ordre: string; familles: ReadonlyArray<[string, number]> }> = [
  {
    classe: 'Amphibia',
    ordre: 'Anura',
    familles: [
      ['Ranidae', 8], ['Bufonidae', 3], ['Hylidae', 3], ['Alytidae', 3], ['Pelobatidae', 2],
      ['Bombinatoridae', 2], ['Pelodytidae', 1], ['Eleutherodactylidae', 3], ['Leptodactylidae', 2],
    ],
  },
  { classe: 'Amphibia', ordre: 'Urodela', familles: [['Salamandridae', 10], ['Plethodontidae', 2]] },
  {
    classe: null,
    ordre: 'Squamata',
    familles: [
      ['Lacertidae', 12], ['Colubridae', 8], ['Natricidae', 3], ['Viperidae', 4], ['Anguidae', 2],
      ['Scincidae', 3], ['Gekkonidae', 4], ['Phyllodactylidae', 2], ['Sphaerodactylidae', 3],
      ['Dactyloidae', 5], ['Iguanidae', 2], ['Typhlopidae', 1], ['Boidae', 2],
    ],
  },
  {
    classe: null,
    ordre: 'Testudines',
    familles: [['Emydidae', 2], ['Testudinidae', 3], ['Cheloniidae', 4], ['Geoemydidae', 1], ['Dermochelyidae', 1]],
  },
]

function catalogueHerpeto(): EspeceCatalogue[] {
  const out: EspeceCatalogue[] = []
  let cd = 950_000
  for (const { classe, ordre, familles } of FAMILLES) {
    for (const [famille, n] of familles) {
      for (let s = 0; s < n; s++) {
        out.push({
          cd_ref: cd,
          nom_valide: `${famille} sp. ${s}`,
          nom_vern: null,
          group1_inpn: null,
          group2_inpn: null,
          regne: 'Animalia',
          phylum: 'Chordata',
          classe,
          ordre,
          famille,
          cd_ref_regne: null,
          cd_ref_phylum: null,
          cd_ref_classe: null,
          cd_ref_ordre: null,
          cd_ref_famille: null,
          nb_obs: 1000 - (cd % 1000),
          nb_communes: 1,
        } as EspeceCatalogue)
        cd += 1
      }
    }
  }
  return out
}

const viewport = (page: Page) => page.locator('[data-panzoom-viewport]:visible').first()

/** Scale absolu du contenu (la position de base vaut 1, D4-3). */
async function lireScale(page: Page): Promise<number> {
  return viewport(page).evaluate((el) => {
    const m = /scale\(([-\d.e]+)\)/.exec((el.firstElementChild as HTMLElement | null)?.style.transform ?? '')
    return m ? Number(m[1]) : NaN
  })
}

interface Debord {
  texte: string
  depasse: number
}

/** Les libellés dont la boîte réelle (glyphes, halo compris) déborde du viewport, et de combien. */
async function debords(page: Page): Promise<{ total: number; dehors: Debord[] }> {
  return viewport(page).evaluate(
    (el, { demiHalo }) => {
      const cadre = el.getBoundingClientRect()
      const textes = Array.from(el.querySelectorAll('svg [data-passe="texte"] text')) as SVGTextElement[]
      const dehors: Array<{ texte: string; depasse: number }> = []
      for (const t of textes) {
        const b = t.getBBox()
        const m = t.getScreenCTM()
        if (!m) continue
        const coins = [
          [b.x, b.y],
          [b.x + b.width, b.y],
          [b.x + b.width, b.y + b.height],
          [b.x, b.y + b.height],
        ].map(([x, y]) => new DOMPoint(x, y).matrixTransform(m))
        const depasse = Math.max(
          ...coins.flatMap((p) => [
            cadre.left - (p.x - demiHalo),
            p.x + demiHalo - cadre.right,
            cadre.top - (p.y - demiHalo),
            p.y + demiHalo - cadre.bottom,
          ])
        )
        if (depasse > 0) dehors.push({ texte: t.textContent ?? '', depasse: Math.round(depasse * 10) / 10 })
      }
      return { total: textes.length, dehors }
    },
    { demiHalo: DEMI_HALO }
  )
}

async function ouvrirCouronne(page: Page) {
  await mockCatalogueEspeces(page, catalogueHerpeto())
  await page.goto('/especes?repr=radial')
  await expect(viewport(page)).toBeVisible()
  await expect(viewport(page).locator('svg [data-passe="texte"] text').first()).toBeAttached()
  // Position de base : le cadrage est posé, et le viewport ne bouge plus.
  await expect.poll(() => lireScale(page)).toBe(1)
  await page.waitForTimeout(500)
  await page.mouse.move(1, 1)
}

for (const [nom, taille] of [
  ['bureau 1280 × 800', { width: 1280, height: 800 }],
  ['téléphone 390 × 844', { width: 390, height: 844 }],
] as const) {
  test.describe(`Couronne, ${nom} : aucun nom coupé à la position de base`, () => {
    test.use({ viewport: taille })

    test('chaque libellé, glyphes réelles et halo compris, est inclus dans le viewport', async ({ page }) => {
      await ouvrirCouronne(page)
      const { total, dehors } = await debords(page)
      // Non-vacuité : des noms sont écrits.
      expect(total).toBeGreaterThan(0)
      expect(dehors.filter((d) => d.depasse > TOLERANCE)).toEqual([])
    })
  })
}
