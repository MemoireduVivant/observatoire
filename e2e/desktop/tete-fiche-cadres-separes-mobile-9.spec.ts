// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Sur ordinateur, la tête de fiche retrouve ses cadres séparés — story
 * `backlog-mobile-9-tete-fiche-cadres-separes-ordinateur`.
 *
 * ── Ce qu'elle prouve ────────────────────────────────────────────────────────
 *   - AC2 : à 1024, 1280 et 1512, les segments de tête sont des boîtes PEINTES, sur une rangée
 *     (même haut, même hauteur à 1 px), dans l'ordre retour < titre < chiffres < actions, sans
 *     chevauchement ; l'enveloppe `[data-tete-fiche]` n'est pas peinte, et aucun cadre peint n'est
 *     dans un autre ;
 *   - AC3 : l'écart entre deux cadres voisins vaut 12 px à 1024, 16 px à partir de 1280 ;
 *   - AC4 : le retour d'avant (flèche au-dessus du libellé, centrés, ≥ 120 px de large, tout le
 *     cadre cliquable) ;
 *   - AC5 : `[data-tete-fiche]` garde une boîte à 390, 1023, 1024 et 1280, l'observateur la voit
 *     intersecter en haut de page et la perd après défilement ; à 1023 (gabarit moyen, où le
 *     Sommaire est monté par défaut) le déclencheur suit la tête ;
 *   - AC6 : à 1024, rien ne déborde, le `h1` n'est pas tronqué, aucun libellé d'action coupé ;
 *   - AC7 : un seul `h1`, une seule tête, un seul lien retour, une seule barre d'actions, et la
 *     modale Partager n'est pas rognée par le segment des actions.
 *
 * ── Tout est mesuré en STYLE CALCULÉ, jamais en nom de classe ───────────────
 * « Peint » veut dire : un fond (couleur non transparente ou image) ou un `backdrop-filter`
 * calculé non nul. C'est ce que l'œil voit, et c'est indépendant de la mécanique retenue
 * (`.modern-card`, règle dédiée, `display: contents`).
 *
 * ── Ce que cette spec ne prouve PAS ─────────────────────────────────────────
 *   - Le Sommaire : sans base, aucune section dans le layout, donc aucun Sommaire sur aucun
 *     gabarit (story `backlog-sommaire-11a`, AC3). L'observateur est donc éprouvé directement
 *     (AC5) ; le Sommaire qui suit la tête se prouve dans `e2e/preview/`, sur un layout à sections.
 *   - Le territoire à QUATRE cadres : sans base, les `features` par défaut ne rendent aucune
 *     action territoire. La rangée mesurée est retour | titre | chiffres ; la rangée complète est
 *     vérifiée au gate visuel (AC9), sur une base réelle.
 */
import { test, expect, type Page } from '@playwright/test'
import { ROUTES_VISITEUR, raisonDeSkip, type RouteVisiteur } from '../mobile/_fixtures/routes'
import { mockTerritoireAPIs, MOCK_ZONE_CODE } from '../helpers/mock-api'
import { memeChemin } from '../helpers/memeChemin'
import { skipIfAccessGateActive } from '../helpers/skip-helpers'

test.describe.configure({ timeout: 150_000 })
test.use({ viewport: { width: 1280, height: 900 } })

/** Les largeurs de l'ordinateur, et l'écart de la compaction 20-8 à chacune (D4). */
const LARGEURS = [
  { largeur: 1024, ecart: 12 },
  { largeur: 1280, ecart: 16 },
  { largeur: 1512, ecart: 16 },
] as const

/** Le type de la fiche territoire mockée de `ROUTES_VISITEUR`. */
const TYPE_TERRITOIRE = 'znieff'

const ORDRE_ATTENDU = ['retour', 'titre', 'chiffres', 'actions'] as const

const routeOu = (id: string): RouteVisiteur => {
  const r = ROUTES_VISITEUR.find((x) => x.id === id)
  if (!r) throw new Error(`[mobile-9] route introuvable dans ROUTES_VISITEUR : ${id}`)
  return r
}

interface Boite {
  x: number
  y: number
  w: number
  h: number
}

interface CadreMesure extends Boite {
  nom: string
  peint: boolean
  /** Un ancêtre peint entre le cadre et l'enveloppe (exclue), enveloppe comprise. */
  ancetrePeint: string | null
  scrollW: number
  clientW: number
}

interface MesureTete {
  nbTetes: number
  /** Un élément sans boîte (`display: contents`) dont un pseudo-élément est encore généré. */
  pseudosFantomes: string[]
  tete: (Boite & { peint: boolean; display: string }) | null
  cadres: CadreMesure[]
}

/** Fonction sérialisable : tout ce qu'elle lit vient du DOM. */
function mesurerTeteDansLaPage(): MesureTete {
  const peint = (el: Element): boolean => {
    const s = getComputedStyle(el)
    // Le style calculé d'un élément sans boîte garde son fond : il ne le peint pas pour autant.
    if (s.display === 'contents' || s.display === 'none') return false
    const fond = s.backgroundColor !== 'rgba(0, 0, 0, 0)' && s.backgroundColor !== 'transparent'
    const bf = (s as CSSStyleDeclaration & { webkitBackdropFilter?: string }).backdropFilter
    return fond || s.backgroundImage !== 'none' || (!!bf && bf !== 'none')
  }
  const boite = (el: Element): Boite => {
    const r = el.getBoundingClientRect()
    return { x: r.x, y: r.y, w: r.width, h: r.height }
  }
  const tetes = document.querySelectorAll('[data-tete-fiche]')
  const tete = tetes[0] as HTMLElement | undefined
  if (!tete) return { nbTetes: 0, pseudosFantomes: [], tete: null, cadres: [] }
  const pseudosFantomes = [tete, ...Array.from(tete.querySelectorAll('*'))]
    .filter((e) => getComputedStyle(e).display === 'contents')
    .flatMap((e) =>
      (['::before', '::after'] as const)
        .filter((p) => !['none', 'normal'].includes(getComputedStyle(e, p).content))
        .map((p) => `${e.tagName.toLowerCase()}.${(e.getAttribute('class') ?? '').split(/\s+/)[0]}${p}`),
    )
  const candidats = Array.from(
    tete.querySelectorAll('[data-cadre-tete], [data-testid="territoire-header-kpis"]'),
  ) as HTMLElement[]
  const cadres = candidats
    .filter((c) => getComputedStyle(c).display !== 'none' && c.getBoundingClientRect().width > 0)
    .map((c) => {
      let ancetrePeint: string | null = null
      for (let a = c.parentElement; a; a = a.parentElement) {
        if (peint(a)) {
          ancetrePeint = `${a.tagName.toLowerCase()}.${(a.getAttribute('class') ?? '').split(/\s+/).slice(0, 3).join('.')}`
          break
        }
        if (a === tete) break
      }
      return {
        nom: c.dataset.cadreTete ?? 'chiffres',
        peint: peint(c),
        ancetrePeint,
        scrollW: c.scrollWidth,
        clientW: c.clientWidth,
        ...boite(c),
      }
    })
  return {
    nbTetes: tetes.length,
    pseudosFantomes,
    tete: { ...boite(tete), peint: peint(tete), display: getComputedStyle(tete).display },
    cadres,
  }
}

async function attendreGeometrieStable(page: Page): Promise<void> {
  await page.waitForFunction(
    () =>
      document
        .getAnimations()
        .filter((a) => {
          const t = a.effect?.getComputedTiming()
          return t && Number.isFinite(t.endTime as number)
        })
        .every((a) => a.playState !== 'running'),
    undefined,
    { timeout: 15_000 },
  )
}

async function mesurer(page: Page): Promise<MesureTete> {
  await attendreGeometrieStable(page)
  return page.evaluate(mesurerTeteDansLaPage)
}

/** AC2 + AC3 à une largeur donnée. */
async function verifierRangee(page: Page, contexte: string, ecart: number): Promise<CadreMesure[]> {
  const { nbTetes, tete, cadres, pseudosFantomes } = await mesurer(page)
  expect(nbTetes, `${contexte} : un seul [data-tete-fiche]`).toBe(1)
  expect(
    pseudosFantomes,
    `${contexte} : un élément sans boîte garde des pseudo-éléments, qui se peignent ailleurs`,
  ).toEqual([])
  expect(tete!.peint, `${contexte} : l'enveloppe [data-tete-fiche] ne doit pas être peinte`).toBe(false)

  const noms = cadres.map((c) => c.nom)
  expect(noms, `${contexte} : retour et titre sont toujours là`).toEqual(expect.arrayContaining(['retour', 'titre']))
  expect(cadres.length, `${contexte} : au moins trois cadres`).toBeGreaterThanOrEqual(3)

  for (const c of cadres) {
    expect(c.peint, `${contexte} : le cadre « ${c.nom} » doit être peint`).toBe(true)
    expect(c.ancetrePeint, `${contexte} : le cadre « ${c.nom} » est dans un cadre peint (${c.ancetrePeint})`).toBeNull()
  }

  const parX = [...cadres].sort((a, b) => a.x - b.x)
  const attendu = ORDRE_ATTENDU.filter((n) => noms.includes(n))
  expect(parX.map((c) => c.nom), `${contexte} : ordre de gauche à droite`).toEqual(attendu)

  const ref = parX[0]
  for (const c of parX) {
    expect(Math.abs(c.y - ref.y), `${contexte} : « ${c.nom} » au même haut que « ${ref.nom} »`).toBeLessThanOrEqual(1)
    expect(Math.abs(c.h - ref.h), `${contexte} : « ${c.nom} » à la même hauteur que « ${ref.nom} »`).toBeLessThanOrEqual(1)
  }
  for (let i = 1; i < parX.length; i++) {
    const g = parX[i].x - (parX[i - 1].x + parX[i - 1].w)
    expect(g, `${contexte} : chevauchement entre « ${parX[i - 1].nom} » et « ${parX[i].nom} »`).toBeGreaterThan(0)
    expect(
      Math.abs(g - ecart),
      `${contexte} : écart « ${parX[i - 1].nom} » → « ${parX[i].nom} » = ${g} px, attendu ${ecart} (AC3)`,
    ).toBeLessThanOrEqual(0.5)
  }
  return cadres
}

/** AC4 : le retour d'avant, et tout le cadre cliquable. */
async function verifierRetour(page: Page, contexte: string): Promise<void> {
  const r = await page.evaluate(() => {
    const seg = document.querySelector('[data-tete-fiche] [data-cadre-tete="retour"]') as HTMLElement
    const controle = seg.querySelector('a, button') as HTMLElement
    const fleche = controle.querySelector('[aria-hidden="true"]') as HTMLElement
    const libelle = controle.querySelector('.nav-button-label') as HTMLElement
    const b = seg.getBoundingClientRect()
    const f = fleche.getBoundingClientRect()
    const l = libelle.getBoundingClientRect()
    const points: Array<[number, number]> = [
      [b.x + b.width / 2, b.y + b.height / 2],
      [b.x + b.width / 2, b.y + 3],
      [b.x + b.width / 2, b.bottom - 3],
      [b.x + 3, b.y + b.height / 2],
      [b.right - 3, b.y + b.height / 2],
    ]
    const horsCible = points.filter(([x, y]) => {
      const el = document.elementFromPoint(x, y)
      return !el || el.closest('a, button') !== controle
    })
    return {
      largeur: b.width,
      flecheBas: f.bottom,
      libelleHaut: l.top,
      cxFleche: f.x + f.width / 2,
      cxLibelle: l.x + l.width / 2,
      cxSegment: b.x + b.width / 2,
      tailleFleche: parseFloat(getComputedStyle(fleche).fontSize),
      horsCible: horsCible.map(([x, y]) => `(${Math.round(x)}, ${Math.round(y)})`),
    }
  })
  expect(r.largeur, `${contexte} : le cadre retour fait au moins 120 px`).toBeGreaterThanOrEqual(120)
  expect(r.flecheBas, `${contexte} : la flèche est au-dessus du libellé`).toBeLessThanOrEqual(r.libelleHaut + 1)
  expect(Math.abs(r.cxFleche - r.cxLibelle), `${contexte} : flèche et libellé centrés l'un sur l'autre`).toBeLessThanOrEqual(2)
  expect(Math.abs(r.cxFleche - r.cxSegment), `${contexte} : flèche centrée dans le cadre`).toBeLessThanOrEqual(2)
  expect(r.tailleFleche, `${contexte} : la grosse flèche d'avant (text-3xl)`).toBeGreaterThanOrEqual(28)
  expect(r.horsCible, `${contexte} : tout le cadre retour est cliquable`).toEqual([])
}

/** AC5 : l'enveloppe a une boîte ; l'observateur la voit, puis la perd après défilement. */
async function verifierObservateur(page: Page, contexte: string): Promise<void> {
  const etat = async (defiler: 'haut' | 'apres-tete') =>
    page.evaluate(
      (d) =>
        new Promise<{ hauteur: number; intersecte: boolean }>((resolve) => {
          const tete = document.querySelector('[data-tete-fiche]') as HTMLElement
          const y = d === 'haut' ? 0 : tete.getBoundingClientRect().bottom + window.scrollY + 40
          window.scrollTo({ top: y, behavior: 'instant' as ScrollBehavior })
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              const obs = new IntersectionObserver(
                (e) => {
                  obs.disconnect()
                  resolve({ hauteur: tete.getBoundingClientRect().height, intersecte: e[e.length - 1].isIntersecting })
                },
                { threshold: 0 },
              )
              obs.observe(tete)
            }),
          )
        }),
      defiler,
    )
  const haut = await etat('haut')
  expect(haut.hauteur, `${contexte} : [data-tete-fiche] a une hauteur non nulle`).toBeGreaterThan(0)
  expect(haut.intersecte, `${contexte} : en haut de page, l'observateur voit la tête`).toBe(true)
  const apres = await etat('apres-tete')
  expect(apres.intersecte, `${contexte} : tête sortie de l'écran, l'observateur ne la voit plus`).toBe(false)
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }))
}

/** AC7 : un seul de chaque. */
async function verifierUnicite(page: Page, contexte: string, estFiche: boolean): Promise<void> {
  await expect(page.getByRole('heading', { level: 1 }), `${contexte} : un seul h1`).toHaveCount(1)
  await expect(page.locator('[data-tete-fiche]'), `${contexte} : une seule tête`).toHaveCount(1)
  if (estFiche) {
    await expect(page.getByTestId('fiche-back-link'), `${contexte} : un seul lien retour`).toHaveCount(1)
    await expect(page.getByTestId('fiche-actions-bar'), `${contexte} : une seule barre d'actions`).toHaveCount(1)
  } else {
    await expect(
      page.locator('[data-tete-fiche]').getByRole('button', { name: /retour à l.accueil/i }),
      `${contexte} : un seul bouton retour`,
    ).toHaveCount(1)
  }
}

/** AC6 : à 1024, rien ne déborde ni de la page ni d'un cadre ; le h1 n'est pas tronqué. */
async function verifierDebordement(page: Page, contexte: string, cadres: CadreMesure[]): Promise<void> {
  const page_ = await page.evaluate(() => ({
    s: document.documentElement.scrollWidth,
    c: document.documentElement.clientWidth,
  }))
  expect(page_.s, `${contexte} : défilement horizontal de la page`).toBeLessThanOrEqual(page_.c)
  for (const c of cadres) {
    expect(c.scrollW, `${contexte} : le cadre « ${c.nom} » déborde (${c.scrollW} > ${c.clientW})`).toBeLessThanOrEqual(c.clientW + 1)
  }
  const h1 = await page.evaluate(() => {
    const h = document.querySelector('[data-tete-fiche] h1') as HTMLElement
    const lh = parseFloat(getComputedStyle(h).lineHeight)
    return { sh: h.scrollHeight, ch: h.clientHeight, sw: h.scrollWidth, cw: h.clientWidth, lignes: Math.round(h.clientHeight / lh) }
  })
  expect(h1.lignes, `${contexte} : le h1 tient en deux lignes au plus`).toBeLessThanOrEqual(2)
  expect(h1.sh, `${contexte} : le h1 est tronqué en hauteur`).toBeLessThanOrEqual(h1.ch + 1)
  expect(h1.sw, `${contexte} : le h1 est tronqué en largeur`).toBeLessThanOrEqual(h1.cw + 1)
  const coupes = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[data-tete-fiche] [data-cadre-tete="actions"] button'))
      .filter((b) => (b as HTMLElement).offsetParent !== null)
      .flatMap((b) => {
        const lib = b.lastElementChild as HTMLElement | null
        if (!lib) return []
        const bb = b.getBoundingClientRect()
        const lb = lib.getBoundingClientRect()
        return lb.left < bb.left - 0.5 || lb.right > bb.right + 0.5 ? [lib.textContent?.trim() ?? '?'] : []
      }),
  )
  expect(coupes, `${contexte} : libellés d'action coupés`).toEqual([])
}

const FICHES = [
  { id: 'fiche-espece', nom: 'fiche espèce', estFiche: true },
  { id: 'fiche-taxon', nom: 'fiche taxon supra', estFiche: true },
  { id: 'fiche-territoire', nom: 'fiche territoire', estFiche: false },
] as const

for (const fiche of FICHES) {
  test.describe(`mobile-9 · ${fiche.nom}`, () => {
    test('cadres séparés à 1024, 1280 et 1512 ; retour d’avant ; une seule tête (AC2 à AC5, AC7)', async ({ page }) => {
      const route = routeOu(fiche.id)
      const skip = raisonDeSkip(route)
      test.skip(skip !== null, skip ?? '')

      await route.preparer(page)
      if (await skipIfAccessGateActive(page)) return

      for (const { largeur, ecart } of LARGEURS) {
        await page.setViewportSize({ width: largeur, height: 900 })
        const contexte = `${fiche.nom} à ${largeur}`
        const cadres = await verifierRangee(page, contexte, ecart)
        await verifierRetour(page, contexte)
        await verifierUnicite(page, contexte, fiche.estFiche)
        if (largeur === 1024) await verifierDebordement(page, contexte, cadres)
        if (largeur !== 1512) await verifierObservateur(page, contexte)
      }

      // AC5 : l'enveloppe garde sa boîte sous 1024 aussi.
      for (const largeur of [390, 1023]) {
        await page.setViewportSize({ width: largeur, height: 900 })
        await verifierObservateur(page, `${fiche.nom} à ${largeur}`)
        await verifierUnicite(page, `${fiche.nom} à ${largeur}`, fiche.estFiche)
      }

      // Story `backlog-sommaire-11a` (AC3) : sans section dans le layout, aucun Sommaire, même au
      // gabarit moyen où l'ancien défaut `sections_config` le montait.
      await expect(page.getByTestId('section-toc-trigger'), `${fiche.nom} à 1023 : aucun Sommaire sans section`).toHaveCount(0)

      // AC7 : la modale Partager, à 1280, n'est pas rognée par le segment peint des actions.
      if (fiche.estFiche) {
        await page.setViewportSize({ width: 1280, height: 900 })
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }))
        await page.getByTestId('fiche-actions-bar').getByRole('button', { name: /partager/i }).first().click()
        const dialogue = page.getByRole('dialog').first()
        await expect(dialogue, `${fiche.nom} : la modale Partager s'ouvre`).toBeVisible()
        const r = await dialogue.evaluate((d) => {
          const seg = document.querySelector('[data-tete-fiche] [data-cadre-tete="actions"]')!.getBoundingClientRect()
          const b = d.getBoundingClientRect()
          return { dansTete: !!d.closest('[data-tete-fiche]'), largeur: b.width, largeurSegment: seg.width, haut: b.top, bas: b.bottom, vh: innerHeight }
        })
        expect(r.dansTete, `${fiche.nom} : la modale est rendue hors de la tête (portail)`).toBe(false)
        expect(r.largeur, `${fiche.nom} : la modale n'est pas rognée au segment des actions`).toBeGreaterThan(r.largeurSegment)
        expect(r.haut, `${fiche.nom} : la modale tient dans l'écran`).toBeGreaterThanOrEqual(0)
        expect(r.bas, `${fiche.nom} : la modale tient dans l'écran`).toBeLessThanOrEqual(r.vh + 1)
      }
    })
  })
}

test.describe('mobile-9 · fiche territoire au nom long', () => {
  test('à 1024, le pire nom disponible tient : rien ne déborde, le h1 en deux lignes (AC6)', async ({ page }) => {
    const NOM_LONG = 'Saint-Remy-en-Bouzemont-Saint-Genest-et-Isson'
    await page.setViewportSize({ width: 1024, height: 768 })
    await mockTerritoireAPIs(page, TYPE_TERRITOIRE, MOCK_ZONE_CODE)
    // Enregistrée APRÈS les mocks, donc consultée AVANT eux (Playwright essaie les routes de la
    // plus récente à la plus ancienne) : la même zone, au nom de commune le plus long de France.
    await page.route(
      (url) => memeChemin(new URL(url), '/api/territoires/stats'),
      (r) =>
        r.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([{ code: MOCK_ZONE_CODE, nom: NOM_LONG, nb_obs: 5_000, nb_esp: 420 }]),
        }),
    )
    await page.goto(`/territoire/${TYPE_TERRITOIRE}/${MOCK_ZONE_CODE}`)
    await page.waitForLoadState('domcontentloaded')
    if (await skipIfAccessGateActive(page)) return
    await expect(page.getByRole('heading', { level: 1 })).toContainText(NOM_LONG, { timeout: 25_000 })
    const cadres = await verifierRangee(page, 'territoire au nom long à 1024', 12)
    await verifierDebordement(page, 'territoire au nom long à 1024', cadres)
  })
})
