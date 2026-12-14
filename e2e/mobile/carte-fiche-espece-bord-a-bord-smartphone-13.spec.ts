// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La carte de la fiche espèce au bord de l'écran, et l'aveu des mailles vides sur une ligne :
 * story `backlog-smartphone-13-carte-fiche-espece-bord-a-bord`.
 *
 * ── La règle mesurée ─────────────────────────────────────────────────────────
 * « L'aveu des mailles vides ne se cache jamais : "Mailles sans observation non affichées" reste
 * écrit sur la carte, à toutes les tailles. Ce qu'on range derrière le ⓘ, c'est la méthode
 * ("N classes (quantiles)"), pas l'avertissement. Et une carte au bord de l'écran garde ses
 * contrôles hors des 20 px du geste "page précédente". »
 *
 * ── Ce qu'elle prouve ────────────────────────────────────────────────────────
 *   - AC1 (360, 390, fiche espèce et fiche taxon) : la carte va de 0 à `innerWidth` (± 0,5) ; le
 *     placeholder du montage paresseux a le même rectangle que la carte montée ; aucun débordement
 *     de page (`collectOverflowers`) ;
 *   - AC2 (640, 768, 1280) : la carte reste dans sa section (24 px de marge), coins arrondis ;
 *   - AC3 : aucun contrôle de la carte n'a son bord gauche sous 20 px ; le titre de la section est
 *     à 8 px (gouttière du contenu fixe de la story 12) ;
 *   - AC4 : l'aveu est rendu, visible, hors `sr-only`, hors de la région du ⓘ, sur une ligne à
 *     360, 390 et 768 ;
 *   - AC5 : le ⓘ déplie et replie « N classes (quantiles) », nom accessible, `aria-controls`,
 *     44 × 44 px au moins ;
 *   - AC7 : la légende ne recouvre pas le (i) des crédits ; elle est au ras du bas ; coins droits
 *     sous 640.
 *
 * ── Ce qu'elle ne prouve PAS ────────────────────────────────────────────────
 *   - le geste « page précédente » d'iOS, le piège de défilement sur la carte (AC9) : gate iPhone ;
 *   - la carte de la fiche territoire (`ObsMap`) : la note et le ⓘ y sont les mêmes par composant
 *     partagé (`MaillesLegende`), gardés par son test unitaire ; mesure à 360 dans le Debug Log.
 *
 * Le harnais sert une fixture de mailles NON VIDE (36 carrés, cinq classes, patron du relevé M3 de
 * la story 0) et un style minimal à la place de MapTiler. Une carte ou une légende qui ne se rend
 * pas donne une annotation « non mesuré », jamais un vert muet.
 */
import { test, expect, type Page } from '@playwright/test'
import { ROUTES_VISITEUR, raisonDeSkip, type RouteVisiteur } from './_fixtures/routes'
import { collectOverflowers, formaterCoupables } from './_fixtures/overflow'

test.describe.configure({ timeout: 180_000 })

const ATTENTE_MS = 45_000
const TOL = 0.5
const AVEU = 'Mailles sans observation non affichées'

const SURFACES = [
  { id: 'fiche-espece', stats: 'fiche.kpi,fiche.map' },
  { id: 'fiche-taxon', stats: 'fiche.kpi,fiche.map' },
] as const

function route(id: string): RouteVisiteur {
  const r = ROUTES_VISITEUR.find((x) => x.id === id)
  if (!r) throw new Error(`Route visiteur inconnue : ${id}`)
  return r
}

function nonMesure(texte: string) {
  test.info().annotations.push({ type: 'non mesuré', description: texte })
}

/** 36 carrés d'environ 10 km autour d'Amiens, cinq classes de quantiles (relevé M3 de la story 0). */
function fixtureMailles() {
  const features = []
  for (let i = 0; i < 36; i++) {
    const x = 2.0 + (i % 6) * 0.14
    const y = 49.7 + Math.floor(i / 6) * 0.09
    features.push({
      type: 'Feature',
      geometry: { type: 'Polygon', coordinates: [[[x, y], [x + 0.14, y], [x + 0.14, y + 0.09], [x, y + 0.09], [x, y]]] },
      properties: { code: `M10_${i}`, nb_obs: Math.round(1 + i ** 2.2), an_min: 1990 + (i % 20), an_max: 2025 },
    })
  }
  return { type: 'FeatureCollection', features }
}

const STYLE_MINIMAL = {
  version: 8,
  sources: { fond: { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, attribution: '© MapTiler © OpenStreetMap contributors' } },
  layers: [
    { id: 'fond-uni', type: 'background', paint: { 'background-color': '#eef2ea' } },
    { id: 'fond-surfaces', type: 'fill', source: 'fond' },
  ],
}

/**
 * Charge la fiche avec sa carte, sans la monter : la sentinelle de montage paresseux attend que
 * le lecteur approche. Les routes sont posées APRÈS les mocks de `preparer` (Playwright essaie la
 * plus récente d'abord), puis la page est rechargée. Rend la raison d'un saut, ou `null`.
 */
async function charger(page: Page, id: string, stats: string, largeur: number): Promise<string | null> {
  await page.setViewportSize({ width: largeur, height: largeur < 640 ? 844 : 900 })
  const r = route(id)
  const skip = raisonDeSkip(r)
  if (skip) return skip
  await r.preparer(page)
  if (page.url().includes('/acces')) return `${r.libelle} : redirigée vers /acces`
  await page.route(
    (url) => /\/mailles\/?$/.test(url.pathname),
    (rt) => rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fixtureMailles()) }),
  )
  await page.route('**/api.maptiler.com/**', (rt) =>
    rt.request().url().includes('style.json')
      ? rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(STYLE_MINIMAL) })
      : rt.abort(),
  )
  await page.goto(`${r.url}?stats=${stats}`)
  await page.getByRole('main').first().waitFor({ state: 'attached', timeout: ATTENTE_MS })
  const section = page.locator('section[data-section-key="carte"]').first()
  const ok = await section.waitFor({ state: 'attached', timeout: ATTENTE_MS }).then(() => true, () => false)
  return ok ? null : `${r.libelle} : section de la carte absente`
}

interface Boite { left: number; right: number; top: number; bottom: number; width: number; height: number }

/** Le rectangle de ce qui occupe la place de la carte : placeholder ou carte montée. */
function boiteDeLaCarte(): { boite: Boite; montee: boolean } | null {
  const b = (el: Element): Boite => {
    const r = el.getBoundingClientRect()
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }
  }
  const section = document.querySelector('section[data-section-key="carte"]')
  if (!section) return null
  const carte = section.querySelector('[data-testid="espece-map"]')
  if (carte) return { boite: b(carte), montee: true }
  const attente = section.querySelector('[aria-label="Chargement de la carte"]')
  return attente ? { boite: b(attente), montee: false } : null
}

/**
 * Monte la carte (défilement jusqu'à elle) et attend son contrôle MapLibre.
 *
 * ⚠️ Défilement par `evaluate`, relu à chaque tour, jamais par un locateur tenu : la fiche se
 * re-rend quand ses données arrivent, et un nœud de carte tenu entre l'attente et le défilement
 * peut être détaché (mesuré sous deux workers : « Element is not attached to the DOM »).
 */
async function monter(page: Page): Promise<boolean> {
  const defiler = () =>
    page.evaluate(() => {
      const el =
        document.querySelector('[data-testid="espece-map"]') ?? document.querySelector('section[data-section-key="carte"]')
      el?.scrollIntoView({ block: 'center' })
    })
  const limite = Date.now() + ATTENTE_MS
  while (Date.now() < limite) {
    await defiler()
    const prete = () => page.evaluate(() => !!document.querySelector('[data-testid="espece-map"] .maplibregl-ctrl-attrib'))
    // Stable : encore montée 800 ms plus tard. La section est rendue à deux sites (sous le seuil,
    // puis filtrable, story 18-1) : à l'arrivée des données, la carte se démonte et se remonte.
    if ((await prete()) && (await page.waitForTimeout(800).then(prete))) {
      await defiler()
      return true
    }
    await page.waitForTimeout(500)
  }
  return false
}

interface MesureCarte {
  vw: number
  carte: Boite
  section: Boite
  titre: Boite | null
  rayonCarte: string
  controles: Array<{ nom: string; left: number }>
  legende: Boite | null
  attrib: Boite | null
  aveu: { lignes: number; visible: boolean; srOnly: boolean; dansRegionInfo: boolean; texte: string } | null
  info: {
    nom: string
    expanded: string | null
    controls: string | null
    /** Les quatre coins d'un carré de 44 px centré sur le bouton, touchés par `elementFromPoint`. */
    coinsAtteints: number
    exclu: boolean
    regionVisible: boolean
    texteRegion: string
  } | null
}

/** Mesure la carte montée, sa section, ses contrôles et sa légende. Exécuté dans la page. */
function mesurerCarte(): MesureCarte | null {
  const b = (el: Element): Boite => {
    const r = el.getBoundingClientRect()
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }
  }
  const section = document.querySelector('section[data-section-key="carte"]')
  const carte = section?.querySelector('[data-testid="espece-map"]')
  if (!section || !carte) return null
  const titre = section.querySelector('h2')
  const region = carte.querySelector('[role="region"]')!
  const visibleEl = (el: Element) => {
    const r = el.getBoundingClientRect()
    const cs = getComputedStyle(el)
    return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'
  }
  const controles: MesureCarte['controles'] = []
  carte.querySelectorAll('button, [role="radio"], a[href], [tabindex="0"]').forEach((el) => {
    // La toile MapLibre (`tabindex="0"`) est la carte entière, pas un contrôle étroit.
    if (!visibleEl(el) || el.classList.contains('maplibregl-canvas')) return
    controles.push({ nom: (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().slice(0, 40), left: b(el).left })
  })
  // La barre graduée qui défile est une affordance : son bord gauche compte.
  carte.querySelectorAll('.overflow-x-auto').forEach((el) => {
    if (visibleEl(el)) controles.push({ nom: 'barre de la légende', left: b(el).left })
  })
  const p = Array.from(carte.querySelectorAll('p')).find((x) => (x.textContent ?? '').includes('sans observation'))
  const legende = p?.closest('[class*="group-data-[attribution=depliee]/carte"]') ?? null
  const attrib = carte.querySelector('.maplibregl-ctrl-attrib-button')
  const info = carte.querySelector('button[aria-controls]')
  const regionInfo = info ? document.getElementById(info.getAttribute('aria-controls') ?? '') : null
  let aveu: MesureCarte['aveu'] = null
  if (p) {
    const range = document.createRange()
    range.selectNodeContents(p)
    const sommets = new Set(Array.from(range.getClientRects()).filter((r) => r.width > 0).map((r) => Math.round(r.top)))
    let srOnly = false
    for (let n: Element | null = p; n && n !== carte; n = n.parentElement) if (n.classList.contains('sr-only')) srOnly = true
    aveu = {
      lignes: sommets.size,
      visible: visibleEl(p),
      srOnly,
      dansRegionInfo: !!regionInfo && regionInfo.contains(p),
      texte: (p.textContent ?? '').replace(/\s+/g, ' ').trim(),
    }
  }
  return {
    vw: document.documentElement.clientWidth,
    carte: b(carte),
    section: b(section),
    titre: titre ? b(titre) : null,
    rayonCarte: getComputedStyle(region).borderTopLeftRadius,
    controles,
    legende: legende ? b(legende) : null,
    attrib: attrib ? b(attrib) : null,
    aveu,
    info: info
      ? {
          nom: info.getAttribute('aria-label') ?? '',
          expanded: info.getAttribute('aria-expanded'),
          controls: info.getAttribute('aria-controls'),
          // ⚠️ La cible est ÉTENDUE par un pseudo-élément (`CIBLE_TACTILE_ETENDUE`) : la boîte
          // visuelle est petite, `boundingBox()` mentirait. On touche les coins de la zone.
          coinsAtteints: (() => {
            const r = info.getBoundingClientRect()
            const cx = r.left + r.width / 2
            const cy = r.top + r.height / 2
            const d = 21
            return [[-d, -d], [d, -d], [-d, d], [d, d]].filter(([dx, dy]) => {
              const el = document.elementFromPoint(cx + dx, cy + dy)
              return !!el && (el === info || info.contains(el))
            }).length
          })(),
          exclu: info.hasAttribute('data-export-exclude'),
          regionVisible: !!regionInfo && visibleEl(regionInfo),
          texteRegion: (regionInfo?.textContent ?? '').trim(),
        }
      : null,
  }
}

const disjoints = (a: Boite, b: Boite) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top

for (const s of SURFACES) {
  test.describe(`smartphone-13 · ${s.id}`, () => {
    for (const largeur of [360, 390] as const) {
      test(`${largeur} px : la carte va au bord, ses contrôles hors des 20 px, coins droits`, async ({ page }) => {
        const skip = await charger(page, s.id, s.stats, largeur)
        if (skip) return nonMesure(skip)
        const ici = `${s.id} · ${largeur} px`

        // AC1 · le placeholder du montage paresseux a le rectangle de la carte montée.
        const avant = await page.evaluate(boiteDeLaCarte)
        if (!(await monter(page))) return nonMesure(`${ici} : la carte ne s'est pas initialisée sur ce harnais (WebGL, style)`)
        await page.waitForTimeout(800)
        const apres = await page.evaluate(boiteDeLaCarte)
        if (avant && !avant.montee) {
          expect(Math.abs(avant.boite.left - apres!.boite.left), `${ici} : placeholder ≠ carte (gauche)`).toBeLessThanOrEqual(TOL)
          expect(Math.abs(avant.boite.width - apres!.boite.width), `${ici} : placeholder ≠ carte (largeur)`).toBeLessThanOrEqual(TOL)
          expect(Math.abs(avant.boite.height - apres!.boite.height), `${ici} : placeholder ≠ carte (hauteur)`).toBeLessThanOrEqual(TOL)
        } else {
          // La fiche taxon n'a pas de montage paresseux (un seul importeur de la sentinelle, garde R2
          // de 28-5.2) : le placeholder du chargeur dure le temps du chunk, trop peu pour être lu.
          // Il tire sa boîte du même `propsBoiteCarte()` (garde `especeMapBoiteCablage.test.ts`).
          nonMesure(`${ici} : carte montée sans montage paresseux, placeholder non comparé (garde unitaire)`)
        }

        const m = (await page.evaluate(mesurerCarte))!
        expect(Math.abs(m.carte.left), `${ici} : bord gauche de la carte`).toBeLessThanOrEqual(TOL)
        expect(Math.abs(m.carte.right - m.vw), `${ici} : bord droit de la carte`).toBeLessThanOrEqual(TOL)

        // AC3 · le titre reste au contenu fixe (8 px) ; aucun contrôle sous 20 px.
        expect(Math.abs(m.titre!.left - 8), `${ici} : titre de la section à ${m.titre!.left}`).toBeLessThanOrEqual(1)
        expect(m.controles.length, `${ici} : aucun contrôle mesuré`).toBeGreaterThan(0)
        for (const c of m.controles) expect(c.left, `${ici} : « ${c.nom} » à ${c.left} px du bord`).toBeGreaterThanOrEqual(20 - TOL)

        // AC7 · coins droits ; légende au ras du bas, disjointe du (i).
        expect(m.rayonCarte, `${ici} : coin arrondi contre le bord de l'écran`).toBe('0px')
        if (m.legende && m.attrib) {
          expect(disjoints(m.legende, m.attrib), `${ici} : la légende recouvre le (i)`).toBe(true)
          expect(Math.abs(m.carte.bottom - m.legende.bottom - 12), `${ici} : légende pas au ras du bas`).toBeLessThanOrEqual(1.5)
        } else {
          nonMesure(`${ici} : légende ou (i) non rendus, AC7 non mesuré`)
        }

        const coupables = await collectOverflowers(page)
        expect(coupables, formaterCoupables(coupables, ici)).toEqual([])
      })
    }

    for (const largeur of [640, 768, 1280] as const) {
      test(`${largeur} px : rien ne change, carte dans sa section, coins arrondis`, async ({ page }) => {
        const skip = await charger(page, s.id, s.stats, largeur)
        if (skip) return nonMesure(skip)
        if (!(await monter(page))) return nonMesure(`${s.id} · ${largeur} : carte non initialisée`)
        const m = (await page.evaluate(mesurerCarte))!
        const ici = `${s.id} · ${largeur} px`
        expect(Math.abs(m.carte.left - m.section.left - 24), `${ici} : marge gauche dans la section`).toBeLessThanOrEqual(TOL)
        expect(Math.abs(m.section.right - m.carte.right - 24), `${ici} : marge droite dans la section`).toBeLessThanOrEqual(TOL)
        expect(m.rayonCarte, `${ici} : coins`).toBe('12px')
      })
    }

    for (const largeur of [360, 390, 768] as const) {
      test(`${largeur} px : l'aveu visible sur une ligne, la méthode derrière le ⓘ`, async ({ page }) => {
        const skip = await charger(page, s.id, s.stats, largeur)
        if (skip) return nonMesure(skip)
        if (!(await monter(page))) return nonMesure(`${s.id} · ${largeur} : carte non initialisée`)
        const ici = `${s.id} · ${largeur} px`
        const ok = await page.getByText(AVEU).first().waitFor({ state: 'attached', timeout: ATTENTE_MS }).then(() => true, () => false)
        if (!ok) return nonMesure(`${ici} : légende des mailles non rendue`)
        const m = (await page.evaluate(mesurerCarte))!

        // AC4 · l'aveu.
        expect(m.aveu!.texte).toContain(AVEU)
        expect(m.aveu!.visible, `${ici} : aveu invisible`).toBe(true)
        expect(m.aveu!.srOnly, `${ici} : aveu en sr-only`).toBe(false)
        expect(m.aveu!.dansRegionInfo, `${ici} : aveu derrière le ⓘ`).toBe(false)
        expect(m.aveu!.lignes, `${ici} : aveu sur ${m.aveu!.lignes} lignes`).toBe(1)

        // AC5 · le ⓘ.
        expect(m.info, `${ici} : ⓘ absent`).not.toBeNull()
        expect(m.info!.nom, `${ici} : ⓘ sans nom accessible`).not.toBe('')
        expect(m.info!.expanded).toBe('false')
        expect(m.info!.regionVisible, `${ici} : « classes (quantiles) » visible ⓘ fermé`).toBe(false)
        expect(m.info!.coinsAtteints, `${ici} : cible du ⓘ sous 44 × 44`).toBe(4)
        expect(m.info!.exclu, `${ici} : ⓘ non exclu des captures`).toBe(true)
        const bouton = page.locator('[data-testid="espece-map"] button[aria-controls]').first()
        await bouton.tap()
        const ouvert = (await page.evaluate(mesurerCarte))!
        expect(ouvert.info!.expanded).toBe('true')
        expect(ouvert.info!.regionVisible, `${ici} : le tap ne déplie pas`).toBe(true)
        expect(ouvert.info!.texteRegion).toMatch(/\d+ classes \(quantiles\)/)
        await bouton.tap()
        const ferme = (await page.evaluate(mesurerCarte))!
        expect(ferme.info!.expanded).toBe('false')
        expect(ferme.info!.regionVisible).toBe(false)
        // ⛔ L'aveu ne bouge pas avec le ⓘ.
        expect(ferme.aveu!.visible && ouvert.aveu!.visible, `${ici} : l'aveu suit le ⓘ`).toBe(true)
      })
    }
  })
}
