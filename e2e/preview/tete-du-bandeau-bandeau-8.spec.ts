// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bandeau-8` : la tête du bandeau latéral compacte, par `?preview=` sans base (AC2,
 * AC3, AC5 à AC8, AC10, AC11, AC13, AC14).
 *
 * Ce que jsdom ne voit pas : la requête du conteneur nommé `bandeau` (le défileur du bandeau latéral,
 * à partir de 1024 px) qui choisit la grille compacte des chiffres clés et empile la diffusion, la
 * géométrie des cellules, la bulle au-dessus du cadre suivant, le rembourrage et la gouttière du
 * défileur. Le territoire est le seul hôte servi par le serveur d'aperçu : la preuve géométrique du
 * composant partagé (`ChiffresCompacts`) se fait ici, avec les chaînes les plus longues des trois
 * hôtes injectées dans les cellules.
 *
 * ⚠️ Chromium headless masque les barres de défilement : une largeur mesurée ici est celle de la
 * barre superposée. D'où la marge de 8 px d'AC3 (la barre classique de 15 px, partagée entre deux
 * colonnes) et la lecture de `scrollbar-gutter` par le style calculé.
 *
 * `BANDEAU_CAPTURES=<dossier>` : écrit les captures du gate (T11).
 */
import { test, expect, type Page } from '@playwright/test'
import { join } from 'node:path'
import { CLEAN_PREVIEW_PAYLOAD, MOCK_SYNTHESE, MOCK_ZONE_CODE, MOCK_ZONE_NOM, mockTerritoireAPIs } from '../helpers/mock-api'
import { LAYOUT_SECTIONS_E2E } from './_fixtures/layoutSections'

const TYPE = 'znieff'
const CHEMIN = `/territoire/${TYPE}/${MOCK_ZONE_CODE}`
const CAPTURES = process.env.BANDEAU_CAPTURES
const LARGEURS = [1024, 1280, 1440, 1512]

type Disposition = 'classique' | 'lateral'
type Placement = 'entete' | 'flux'

/** `?preview=` : la configuration propre des specs preview, la disposition et la place des chiffres clés. */
function apercu(disposition: Disposition, kpi: Placement, requete = ''): string {
  const t = LAYOUT_SECTIONS_E2E.mondes.territoire
  const charge = {
    ...CLEAN_PREVIEW_PAYLOAD,
    layout_config: { version: 1, mondes: { territoire: { blocs: t.blocs, presentation: { disposition, sections_ouvertes: 'visiteur', titres: 'page' } } } },
    kpi_placement: { territoire: kpi },
  }
  const preview = Buffer.from(encodeURIComponent(JSON.stringify(charge)), 'binary').toString('base64')
  return `${CHEMIN}?${requete ? `${requete}&` : ''}preview=${encodeURIComponent(preview)}`
}

/**
 * La synthèse de maquette, avec des observations diffusées plus large : l'encart « Diffusion des
 * observations » s'affiche (sa présence dépend de la zone, jamais des filtres), « Toutes » coché.
 */
const SYNTHESE_DIFFUSEE = MOCK_SYNTHESE.map((l, i) => (i === 0 ? { ...l, 'Nb Obs Diluees': 20, 'Nb Obs Signalees': 12 } : l))

async function ouvrirLaPage(
  page: Page,
  largeur: number,
  opts: { disposition?: Disposition; kpi?: Placement; requete?: string; hauteur?: number; diffusion?: boolean } = {},
) {
  await page.setViewportSize({ width: largeur, height: opts.hauteur ?? 900 })
  await mockTerritoireAPIs(page, TYPE, MOCK_ZONE_CODE)
  if (opts.diffusion) {
    // Enregistrée APRÈS `mockTerritoireAPIs` : Playwright essaie les routes de la dernière à la première.
    await page.route(
      // La requête porte une barre finale (`/synthese/`), comme le tolère `memeChemin` du mock.
      (url) => url.pathname.replace(/\/$/, '') === '/api/territoires/synthese' && url.searchParams.get('code') === MOCK_ZONE_CODE,
      (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SYNTHESE_DIFFUSEE) }),
    )
  }
  await page.goto(apercu(opts.disposition ?? 'lateral', opts.kpi ?? 'entete', opts.requete))
  await expect(page.getByText(MOCK_ZONE_NOM).first()).toBeVisible({ timeout: 45_000 })
  await expect(page.locator('[data-section-entete]').first()).toBeAttached({ timeout: 15_000 })
}

const bandeau = (page: Page) => page.locator('[data-bandeau-lateral]')
const defileur = (page: Page) => page.locator('[data-bandeau-lateral-defilement]')
const compacte = (page: Page) => bandeau(page).locator('[data-kpi-compact]')

/** Les quatre cellules : boîte, hauteur de ligne de la valeur, largeur naturelle du contenu. */
const mesurerCellules = (page: Page) =>
  compacte(page).evaluate((grille) =>
    [...grille.children].map((cellule) => {
      const bouton = cellule.querySelector('button') as HTMLElement
      const [valeur, libelle] = [...bouton.querySelectorAll<HTMLElement>('[aria-hidden="true"]')]
      const st = getComputedStyle(bouton)
      // Le libellé est SOUS la valeur (repli (2) de D8-5) : la largeur naturelle est la plus large des deux.
      const naturelle =
        Math.max(valeur.getBoundingClientRect().width, libelle.getBoundingClientRect().width) +
        parseFloat(st.paddingLeft) + parseFloat(st.paddingRight)
      const b = cellule.getBoundingClientRect()
      return {
        top: Math.round(b.top),
        left: Math.round(b.left),
        largeur: b.width,
        hauteur: b.height,
        // Hauteur attendue : une ligne de valeur, une ligne de libellé, le rembourrage du bouton.
        deuxLignes:
          parseFloat(getComputedStyle(valeur).lineHeight) + parseFloat(getComputedStyle(libelle).lineHeight) +
          parseFloat(st.paddingTop) + parseFloat(st.paddingBottom),
        naturelle,
        phrase: bouton.querySelector('.sr-only')?.textContent ?? '',
      }
    }),
  )

/**
 * AC3, sous le repli (2) de D8-5 : ni la valeur ni le libellé ne se coupent. Chacun tient sur sa
 * ligne (la cellule n'est pas plus haute que ses deux lignes), avec au moins 8 px de marge.
 */
async function attendreUneLigneParCellule(page: Page, contexte: string) {
  for (const c of await mesurerCellules(page)) {
    expect(c.hauteur, `${contexte} : ${c.phrase}`).toBeLessThanOrEqual(c.deuxLignes + 1)
    expect(c.largeur - c.naturelle, `${contexte} : ${c.phrase} (${c.naturelle.toFixed(1)} dans ${c.largeur.toFixed(1)})`).toBeGreaterThanOrEqual(8)
  }
}

const intersecte = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

test.describe('backlog-bandeau-8 : la tête du bandeau latéral compacte (aperçu lateral)', () => {
  test.setTimeout(90_000)
  test.describe.configure({ retries: process.env.SANS_REPRISE ? 0 : 2 })

  for (const largeur of LARGEURS) {
    test(`${largeur} px : chiffres en deux lignes, défileur conteneur nommé qui respire`, async ({ page }) => {
      await ouvrirLaPage(page, largeur)

      // AC2 : la grille compacte se voit, la forme d'aujourd'hui non.
      await expect(compacte(page)).toBeVisible()
      await expect(bandeau(page).locator('[data-kpi-valeur]:visible')).toHaveCount(0)

      // AC11 : le défileur est LE conteneur `bandeau`.
      const style = await defileur(page).evaluate((n) => {
        const s = getComputedStyle(n)
        return { nom: s.containerName, type: s.containerType, pr: s.paddingRight, gouttiere: s.scrollbarGutter }
      })
      expect(style).toEqual({ nom: 'bandeau', type: 'inline-size', pr: '12px', gouttiere: 'stable' })
      const cellules = await mesurerCellules(page)
      expect(cellules).toHaveLength(4)
      expect(new Set(cellules.map((c) => c.top)).size).toBe(2)
      expect(new Set(cellules.map((c) => c.left)).size).toBe(2)
      expect(cellules[0].top).toBe(cellules[1].top)
      expect(cellules[0].left).toBe(cellules[2].left)
      expect(cellules.map((c) => c.phrase.split(' : ')[0])).toEqual(['Espèces', 'Menacées', 'Observations', 'Dernière observation'])
      await expect(compacte(page).locator('svg')).toHaveCount(0)

      // AC3, valeurs servies.
      await attendreUneLigneParCellule(page, `${largeur} px, valeurs servies`)

      // AC10 : chaque cadre du bandeau latéral à 12 px au moins du bord droit du défileur.
      const ecarts = await defileur(page).evaluate((d) => {
        const droite = d.getBoundingClientRect().right
        return [...d.querySelectorAll<HTMLElement>('.modern-card')]
          .filter((c) => c.offsetParent !== null)
          .map((c) => droite - c.getBoundingClientRect().right)
      })
      expect(ecarts.length).toBeGreaterThan(0)
      for (const e of ecarts) expect(e).toBeGreaterThanOrEqual(12 - 0.5)
      expect(await bandeau(page).evaluate((n) => n.scrollWidth <= n.clientWidth + 1)).toBe(true)
      // Les actions de la tête passent en deux colonnes dans le bandeau (`FicheShell`, 2026-10-23) :
      // ni le défileur ni aucun libellé d'action ne déborde.
      expect(await defileur(page).evaluate((d) => d.scrollWidth <= d.clientWidth + 1)).toBe(true)
      const libellesQuiDebordent = await bandeau(page).evaluate((b) =>
        [...b.querySelectorAll<HTMLElement>('[data-rangee-actions] button')]
          .filter((bt) => bt.offsetParent !== null)
          .filter((bt) => {
            const l = bt.querySelector<HTMLElement>('.data-label-unified')
            if (!l) return false
            const rb = bt.getBoundingClientRect()
            const rl = l.getBoundingClientRect()
            return rl.left < rb.left - 0.5 || rl.right > rb.right + 0.5
          })
          .map((bt) => bt.textContent?.trim()),
      )
      expect(libellesQuiDebordent).toEqual([])
      expect(await compacte(page).evaluate((g) => g.scrollWidth <= g.clientWidth + 1)).toBe(true)
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)

      if (CAPTURES) await page.screenshot({ path: join(CAPTURES, `tete-du-bandeau-${largeur}.png`), fullPage: false })
    })
  }

  for (const largeur of [1024, 1512]) {
    test(`${largeur} px : critère négatif, aucune cellule ne passe à la ligne avec les chaînes les plus longues`, async ({ page }) => {
      await ouvrirLaPage(page, largeur)
      await expect(compacte(page)).toBeVisible()
      const PLUS_LONGUES: Array<[string, string]> = [
        ['1998–2025', 'Période'],
        ['99,9 k', 'Espèces'],
        ['08/26', 'Dernière obs.'],
        ['99,9 k', 'Obs.'],
      ]
      for (const [valeur, libelle] of PLUS_LONGUES) {
        await compacte(page).evaluate(
          (grille, [v, l]) => {
            for (const b of grille.querySelectorAll('button')) {
              const [nv, nl] = b.querySelectorAll<HTMLElement>('[aria-hidden="true"]')
              nv.textContent = v
              nl.textContent = l
            }
          },
          [valeur, libelle],
        )
        await attendreUneLigneParCellule(page, `${largeur} px, « ${valeur} » et « ${libelle} »`)
      }
    })
  }

  for (const [largeur, hauteur] of [[1024, 768], [1280, 800]]) {
    test(`${largeur} × ${hauteur} : les quatre chiffres sont au-dessus du pli à l'arrivée (AC7)`, async ({ page }) => {
      await ouvrirLaPage(page, largeur, { hauteur })
      await expect(compacte(page)).toBeVisible()
      const d = (await defileur(page).boundingBox())!
      const visible = { top: d.y, bas: Math.min(d.y + d.height, hauteur) }
      for (const c of await mesurerCellules(page)) {
        expect(c.top).toBeGreaterThanOrEqual(visible.top - 0.5)
        expect(c.top + c.hauteur, c.phrase).toBeLessThanOrEqual(visible.bas + 0.5)
      }
      // Deux rangées de texte : la carte compacte est plus basse que trois lignes de valeur.
      const carte = (await compacte(page).evaluate((g) => (g.closest('.modern-card') as HTMLElement).getBoundingClientRect().height))
      const cellules = await mesurerCellules(page)
      expect(carte).toBeLessThan(2 * cellules[0].hauteur + 24 + 4 + 2)
    })
  }

  test('1280 px : la bulle d’une cellule de droite, au survol puis au clavier, dans le défileur et au-dessus du cadre suivant (AC5)', async ({ page }) => {
    await ouvrirLaPage(page, 1280, { diffusion: true })
    await expect(bandeau(page).getByTestId('encart-diffusion')).toBeVisible()
    const cellule = compacte(page).locator(':scope > div').nth(1)
    const d = (await defileur(page).boundingBox())!

    const verifierBulle = async (geste: string) => {
      const bulle = page.getByRole('tooltip')
      await expect(bulle).toBeVisible()
      // La même phrase que le nom accessible de la cellule.
      await expect(bulle).toHaveText((await cellule.locator('.sr-only').textContent())!)
      // Une phrase d'une ligne finit pile au bord du cadre suivant (mesuré : 32 px de bulle, 12 px de
      // bas de carte et 24 px d'écart, moins l'amorce). Une phrase longue, celle d'un compteur
      // d'espèces qualifié par la provenance, le chevauche : on l'injecte pour que la preuve morde.
      await bulle.locator('[data-bulle-chiffre]').evaluate((n) => {
        n.textContent = 'Espèces présentes : 12 380 (espèces de la faune, de la flore et de la fonge, toutes sources confondues)'
      })
      const b = (await bulle.boundingBox())!
      expect(b.x, geste).toBeGreaterThanOrEqual(d.x - 0.5)
      expect(b.x + b.width, geste).toBeLessThanOrEqual(d.x + d.width + 0.5)
      // Le centre, et le bas de la bulle, qui déborde de la carte sur le cadre suivant (l'encart) :
      // chaque `.modern-card` est un contexte d'empilement, le suivant peindrait par-dessus.
      const points = [0.5, 0.75, 0.9].flatMap((fy) => [0.1, 0.5, 0.9].map((fx) => [b.x + b.width * fx, b.y + b.height * fy]))
      const recouverts = await page.evaluate(
        (pts) =>
          pts
            .filter(([x, y]) => !document.elementFromPoint(x, y)?.closest('[role="tooltip"]'))
            .map(([x, y]) => {
              const n = document.elementFromPoint(x, y)
              return `${Math.round(x)},${Math.round(y)} : ${n ? `${n.tagName}.${String(n.className).slice(0, 50)}` : 'rien'}`
            }),
        points,
      )
      const diag = await compacte(page).evaluate((g) => {
        const c = g.closest('.modern-card') as HTMLElement
        const st = getComputedStyle(c)
        return `z-index ${st.zIndex}, bulle ouverte ${c.matches(':has([data-bulle-chiffre])')}`
      })
      expect(recouverts, `${geste} : la bulle est recouverte (${diag})`).toEqual([])
      const encart = (await bandeau(page).getByTestId('encart-diffusion').boundingBox())!
      expect(b.y + b.height, `${geste} : la bulle doit chevaucher le cadre suivant pour que la preuve morde`).toBeGreaterThan(encart.y)
    }

    // Le clavier D'ABORD : `.modern-card` porte `transition: all 0.4s` et monte à `z-index: 5` au
    // survol ; après un survol, la carte redescend lentement et masquerait l'absence de la règle
    // qui la monte quand une bulle est ouverte (mutation vérifiée, journal de développement).
    await compacte(page).getByRole('button').first().focus()
    await page.keyboard.press('Tab')
    await expect(cellule.getByRole('button')).toBeFocused()
    await page.keyboard.press('Enter')
    await verifierBulle('clavier')
    if (CAPTURES) await page.screenshot({ path: join(CAPTURES, 'tete-du-bandeau-infobulle-1280.png'), fullPage: false })
    await page.keyboard.press('Escape')
    await expect(page.getByRole('tooltip')).toHaveCount(0)

    await cellule.hover()
    await verifierBulle('survol')
    await page.mouse.move(1270, 10)
    await expect(page.getByRole('tooltip')).toHaveCount(0)
  })

  test('1280 px : le badge de filtres ne recouvre aucune cellule ; sans filtre, aucune bande réservée (AC6)', async ({ page }) => {
    await ouvrirLaPage(page, 1280, { requete: 'selectedMois=5' })
    const badge = bandeau(page).getByTestId('kpi-filter-badge')
    await expect(badge).toBeVisible()
    const boiteBadge = (await badge.boundingBox())!
    for (const c of await compacte(page).locator(':scope > div').all()) {
      expect(intersecte(boiteBadge, (await c.boundingBox())!)).toBe(false)
    }
    if (CAPTURES) await page.screenshot({ path: join(CAPTURES, 'tete-du-bandeau-badge-1280.png'), fullPage: false })

    await ouvrirLaPage(page, 1280)
    await expect(bandeau(page).getByTestId('kpi-filter-badge')).toHaveCount(0)
    const { carte, grille } = await compacte(page).evaluate((g) => ({
      carte: (g.closest('.modern-card') as HTMLElement).getBoundingClientRect().height,
      grille: g.getBoundingClientRect().height,
    }))
    expect(Math.abs(carte - (grille + 24))).toBeLessThanOrEqual(1)
  })

  for (const largeur of LARGEURS) {
    test(`${largeur} px : la diffusion, un bouton par ligne, pleine largeur (AC8)`, async ({ page }) => {
      await ouvrirLaPage(page, largeur, { diffusion: true })
      const groupe = bandeau(page).getByRole('radiogroup', { name: 'Afficher' })
      await expect(groupe).toBeVisible()
      const mesurer = () =>
        groupe.evaluate((g) => {
          const st = getComputedStyle(g)
          const interieur = g.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight)
          return [...g.querySelectorAll<HTMLElement>('[role="radio"]')].map((b) => {
            const r = b.getBoundingClientRect()
            const sb = getComputedStyle(b)
            const ligne = parseFloat(sb.lineHeight)
            return {
              top: Math.round(r.top),
              left: Math.round(r.left),
              ecartLargeur: Math.abs(r.width - interieur),
              tronque: b.scrollWidth > b.clientWidth,
              lignes: (r.height - parseFloat(sb.paddingTop) - parseFloat(sb.paddingBottom)) / ligne,
            }
          })
        })
      const verifier = async (contexte: string) => {
        const boutons = await mesurer()
        expect(boutons).toHaveLength(2)
        expect(boutons[0].top, contexte).toBeLessThan(boutons[1].top)
        expect(boutons[0].left, contexte).toBe(boutons[1].left)
        for (const b of boutons) {
          expect(b.ecartLargeur, contexte).toBeLessThanOrEqual(1)
          expect(b.tronque, contexte).toBe(false)
          expect(b.lignes, contexte).toBeLessThanOrEqual(2.05)
        }
      }
      await verifier(`${largeur} px, libellés servis`)

      // Le choix marche toujours.
      const ici = groupe.getByRole('radio', { name: 'Observées ici seulement' })
      await ici.click()
      await expect(ici).toHaveAttribute('aria-checked', 'true')

      // La forme la plus longue du premier libellé.
      await groupe.evaluate((g) => {
        const b = g.querySelector('[role="radio"]') as HTMLElement
        b.lastChild!.textContent = 'Toutes (1 234 signalées plus large)'
      })
      await verifier(`${largeur} px, libellé le plus long`)
      if (CAPTURES && largeur === 1280) await page.screenshot({ path: join(CAPTURES, 'tete-du-bandeau-diffusion-1280.png'), fullPage: false })
    })
  }

  test('1280 px en classique : les deux boutons de la diffusion restent sur une rangée', async ({ page }) => {
    await ouvrirLaPage(page, 1280, { disposition: 'classique', diffusion: true })
    const radios = page.getByRole('radiogroup', { name: 'Afficher' }).getByRole('radio')
    await expect(radios).toHaveCount(2)
    const [a, b] = [(await radios.nth(0).boundingBox())!, (await radios.nth(1).boundingBox())!]
    expect(Math.round(a.y)).toBe(Math.round(b.y))
  })

  test('1280 px : rien ne bouge ailleurs, ni en classique, ni en lateral avec les chiffres dans le flux (AC13)', async ({ page }) => {
    await ouvrirLaPage(page, 1280, { disposition: 'classique' })
    await expect(page.getByTestId('territoire-kpi-bandeau')).toBeVisible()
    await expect(page.locator('[data-kpi-compact]')).toHaveCount(0)
    await expect(page.locator('[data-kpi-valeur]:visible')).toHaveCount(4)

    await ouvrirLaPage(page, 1280, { kpi: 'flux' })
    await expect(page.locator('[data-kpi-compact]')).toHaveCount(0)
    await expect(page.locator('[data-une-colonne] [data-kpi-valeur]:visible')).toHaveCount(4)
  })

  test('390 px en lateral : la page de classique, aucun conteneur, aucune cellule atteignable (AC11, AC14)', async ({ page }) => {
    await ouvrirLaPage(page, 390, { diffusion: true })
    expect(await defileur(page).evaluate((n) => [getComputedStyle(n).display, getComputedStyle(n).containerType])).toEqual(['contents', 'normal'])
    await expect(page.locator('[data-kpi-valeur]:visible')).toHaveCount(4)
    await expect(page.locator('[data-kpi-compact]')).toBeHidden()
    await expect(page.getByRole('button', { name: /^Espèces : / })).toHaveCount(0)
    // La diffusion empilée comme aujourd'hui (sous 1024 px, par média).
    const radios = page.getByTestId('encart-diffusion').first().getByRole('radio')
    await expect(radios).toHaveCount(2)
    expect((await radios.nth(0).boundingBox())!.y).toBeLessThan((await radios.nth(1).boundingBox())!.y)
    if (CAPTURES) await page.screenshot({ path: join(CAPTURES, 'tete-du-bandeau-390.png'), fullPage: false })
  })
})
