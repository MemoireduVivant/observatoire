// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Relevés à 390 et 768 px qui chiffrent les stories 12, 13 et 5 de la série smartphone.
 * Story backlog-smartphone-0.
 *
 * ── Ce que cette spec est, et ce qu'elle n'est pas ──────────────────────────────────────
 * Un INSTRUMENT, pas un garde-fou : elle n'asserte aucun seuil (les seuils appartiennent à 12, 13
 * et 5) et écrit ses relevés dans `releves-390.json` et `releves-768.json`. Les stories 12 et 13
 * la rejouent avant et après leur changement, et leur AC de gain cite les deux sorties (D6).
 *
 * ── Hors CI, par une porte lisible ────────────────────────────────────────────────────
 * Sautée sauf si `RELEVES_SMARTPHONE=1` est posé, par un `test.skip(condition, raison)`
 * conditionnel : jamais un skip déclaratif (garde Q2 de `quarantaine.guard.test.ts`).
 *
 * ── Rejouer ───────────────────────────────────────────────────────────────────────────
 *   RELEVES_SMARTPHONE=1 OBS_E2E_BYPASS_SECRET=<secret du serveur> E2E_ACCESS_TOKEN=<cookie obs_access> \
 *   RELEVES_BASE="<base servie au serveur>" [RELEVES_AVEC_BASE=1] \
 *   npx playwright test --project=mobile e2e/mobile/releves-smartphone-0.spec.ts
 * `RELEVES_SORTIE` change le dossier de sortie (défaut : `sorties/releves-smartphone/`).
 * Le README du dossier de mesures donne la recette complète (serveur, cookie, secret).
 *
 * ── Variables ─────────────────────────────────────────────────────────────────────────
 * - `E2E_ACCESS_TOKEN` : cookie `obs_access` d'un serveur dont `site_access` est actif (même
 *   patron que `credits-replies-legende-au-ras-smartphone-1.spec.ts`). Sans lui, une page fermée
 *   rend une ligne « non mesuré », jamais un zéro.
 * - `RELEVES_AVEC_BASE=1` : M4 compte aussi les listes alimentées par les DONNÉES, sur les pages
 *   réelles, sans mock. Lecture seule : aucune page visitée n'écrit.
 * - `RELEVES_BASE` : la base que sert le serveur, recopiée telle quelle dans le contexte
 *   d'exécution (la spec ne peut pas la deviner).
 */
import { test, type Locator, type Page, type TestInfo } from '@playwright/test'
import { execSync } from 'node:child_process'
import { E2E_BASE_URL } from '../../playwright.config'
import { STATS_REGISTRY } from '../../src/lib/statsRegistry'
import { FICHE_VISU_REGISTRY, ficheStatMobileMinWidth } from '../../src/lib/fiches/registry'
import { availableContextsForKey } from '../../src/lib/visu/toggleableVisu'
import { ROUTES_VISITEUR, raisonDeSkip, type RouteVisiteur } from './_fixtures/routes'
import { memeChemin } from '../helpers/memeChemin'
import {
  attendrePolices,
  CARTES_DE_STAT,
  CSS_SANS_CADRE,
  cssTitre,
  deuxImages,
  ecrireReleve,
  FEUILLE_SANS_CADRE,
  FEUILLE_TITRE,
  defilerJusqua,
  installerOutils,
  parcourirLaPage,
  simuler,
  annulerSimulation,
} from './_fixtures/releves'

const ACTIF = process.env.RELEVES_SMARTPHONE === '1'
const AVEC_BASE = process.env.RELEVES_AVEC_BASE === '1'

test.describe.configure({ timeout: 600_000 })

test.skip(
  !ACTIF,
  'Instrument de mesure de la série smartphone, hors CI : poser RELEVES_SMARTPHONE=1 pour le jouer.',
)

/** Sous cette largeur, P4-1 et P4-2 s'appliquent (téléphone). Au-delà, l'état projeté est l'actuel. */
const GABARIT_TELEPHONE = 640
const TAILLES_TITRE = [20, 18, 16] as const

// ─── Contexte d'exécution (AC1) ─────────────────────────────────────────────────────────

/** Un identifiant par exécution : les tests d'une même passe fusionnent leurs clés, jamais deux passes. */
const EXECUTION_ID = new Date().toISOString()

function commitCourant(): string {
  try {
    const sha = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim()
    const sale = execSync('git status --porcelain -- src', { encoding: 'utf8' }).trim().length > 0
    return sale ? `${sha} (src/ modifié localement)` : sha
  } catch {
    return 'inconnu'
  }
}

async function contexteExecution(page: Page, testInfo: TestInfo) {
  const polices = await page.evaluate(() => {
    const chargees = new Set<string>()
    document.fonts.forEach((f) => {
      if (f.status === 'loaded') chargees.add(f.family.replace(/["']/g, ''))
    })
    return [...chargees]
  })
  return {
    id: EXECUTION_ID,
    commit: commitCourant(),
    date: EXECUTION_ID,
    serveur: `${E2E_BASE_URL} (${process.env.RELEVES_SERVEUR ?? 'npm run dev, servi par playwright.config.ts ou déjà lancé'})`,
    base: process.env.RELEVES_BASE ?? 'non déclarée (RELEVES_BASE absent)',
    passeAvecBase: AVEC_BASE,
    navigateur: `chromium ${page.context().browser()?.version() ?? 'inconnu'}`,
    deviceScaleFactor: testInfo.project.use.deviceScaleFactor ?? null,
    isMobile: testInfo.project.use.isMobile ?? null,
    hasTouch: testInfo.project.use.hasTouch ?? null,
    // Mesuré dans la page, pas supposé : la clé `use.reducedMotion` a été inerte jusqu'à Playwright
    // 1.62, effective ensuite, puis retirée de `playwright.config.ts` (story
    // backlog-publication-3b-playwright-e2e, D3). La valeur réelle est donc relevée ; elle sert de
    // sonde : `false` attendu tant que la suite principale ne pose pas le mouvement réduit.
    mouvementReduit: await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches),
    policesChargees: polices,
    documentFontsReadyAttendu: true,
    cookieAcces: process.env.E2E_ACCESS_TOKEN ? 'posé (E2E_ACCESS_TOKEN)' : 'absent',
  }
}

// ─── Préparation d'une surface ──────────────────────────────────────────────────────────

async function poserCookieAcces(page: Page): Promise<void> {
  const token = process.env.E2E_ACCESS_TOKEN
  if (!token) return
  await page.context().addCookies([{ name: 'obs_access', value: token, url: E2E_BASE_URL }])
}

const route = (id: string): RouteVisiteur => {
  const r = ROUTES_VISITEUR.find((x) => x.id === id)
  if (!r) throw new Error(`Route visiteur inconnue : ${id}`)
  return r
}

/**
 * Prépare une surface par `ROUTES_VISITEUR` (mocks + premier chargement), puis, si `requete` est
 * donnée, la recharge avec ce paramètre : les routes posées par `preparer` restent actives.
 * Rend la raison si la page n'est pas mesurable, `null` sinon.
 */
async function preparerSurface(page: Page, r: RouteVisiteur, requete?: string): Promise<string | null> {
  const skip = raisonDeSkip(r)
  if (skip) return skip
  await poserCookieAcces(page)
  await r.preparer(page)
  if (page.url().includes('/acces')) {
    return `${r.libelle} : redirigée vers /acces (site_access actif, E2E_ACCESS_TOKEN absent ou refusé)`
  }
  if (requete) {
    await page.goto(`${r.url}?${requete}`)
    await page.waitForLoadState('domcontentloaded')
    await page.getByRole('main').first().waitFor({ state: 'attached', timeout: 25_000 })
  }
  await attendrePolices(page)
  await installerOutils(page)
  return null
}

// ─── M1 et M2 : cartes de stat ──────────────────────────────────────────────────────────

/**
 * Clés allumables d'une fiche : ses natives `fiche.*` et les stats territoire promues, filtrées par
 * le même prédicat de capacité que la restauration de `?stats=` (`buildFicheRestoreOptions`).
 */
const clesFiche = (contexte: 'espece' | 'taxon') =>
  [...FICHE_VISU_REGISTRY.map((e) => e.key), ...STATS_REGISTRY.map((s) => s.key)].filter((k, i, t) =>
    t.indexOf(k) === i && availableContextsForKey(k).includes(contexte),
  )

const SURFACES_STATS = [
  { id: 'fiche-territoire', cles: STATS_REGISTRY.map((s) => s.key) },
  { id: 'fiche-espece', cles: clesFiche('espece') },
  { id: 'fiche-taxon', cles: clesFiche('taxon') },
] as const

/** Plancher déclaré par clé : `STATS_REGISTRY` en territoire, le résolveur des fiches ailleurs. */
function plancher(surface: string, cle: string): number | null {
  if (surface === 'fiche-territoire') return STATS_REGISTRY.find((s) => s.key === cle)?.mobileMinWidth ?? null
  return ficheStatMobileMinWidth(cle) ?? null
}

function natureDe(cle: string): string {
  return (
    FICHE_VISU_REGISTRY.find((e) => e.key === cle)?.kind ??
    STATS_REGISTRY.find((s) => s.key === cle)?.kind ??
    'inconnue'
  )
}

interface LigneCarte {
  cle: string | null
  largeurZone: number | null
  largeurCarte: number
  margeInterieureGauche: number | null
  margeInterieureDroite: number | null
  bordGauche: number
  bordDroit: number
  defile: boolean
  etatVide: boolean
  titre: null | {
    texte: string
    lignes: number
    largeurNaturelle: number
    largeurDisponible: number
    marge: number
    icone: number | null
    pilule: number | null
    cause: string | null
  }
}

/** Mesure toutes les cartes de stat rendues. Exécuté dans la page. */
function mesurerCartes(selecteur: string): LigneCarte[] {
  const R = (window as unknown as { __releves: Record<string, (...a: unknown[]) => unknown> }).__releves
  const rect = R.rectangle as (el: Element) => { left: number; right: number; top: number; bottom: number; width: number; height: number }
  const lignes = R.lignesDuTexte as (el: Element) => number
  const naturelle = R.largeurNaturelle as (el: Element) => number
  const vw = document.documentElement.clientWidth
  const arrondi = (n: number) => Math.round(n * 10) / 10
  const cartes = Array.from(document.querySelectorAll(selecteur)).filter((c) => c.getBoundingClientRect().width > 0)
  return cartes.map((carte) => {
    const zone = carte.querySelector(':scope > [data-chart-key], [data-testid^="fiche-chart-"]')
    const tid = carte.getAttribute('data-testid')
    const cle = zone?.getAttribute('data-chart-key') ?? (tid ? tid.replace(/^fiche-card-/, '') : null)
    const rc = rect(carte)
    const rz = zone ? rect(zone) : null
    const defileur = zone?.querySelector('.overflow-x-auto') as HTMLElement | null
    const defile = !!defileur && defileur.scrollWidth > defileur.clientWidth + 1
    // État vide (`NoDataAnimation`, message en #9b9b9b) : `MobileScrollContainer` ne défile JAMAIS
    // sur un état vide (28-2.4), quel que soit le plancher. Sans ce drapeau, un « ne défile pas »
    // sur les données des mocks se lirait comme un plancher respecté.
    const etatVide = !!zone && Array.from(zone.querySelectorAll('p')).some((p) => p.style.color === 'rgb(155, 155, 155)')

    let titre: LigneCarte['titre'] = null
    const h3 = carte.querySelector('h3')
    const span = h3?.querySelector(':scope > .text-gradient') as HTMLElement | null
    if (h3 && span) {
      const entete = h3.parentElement as HTMLElement
      const cs = getComputedStyle(entete)
      const gapH3 = parseFloat(getComputedStyle(h3).columnGap) || 0
      const gapEntete = parseFloat(cs.columnGap) || 0
      const enteteLargeur = entete.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
      const rh = rect(h3)
      // Les sœurs du titre posées sur SA ligne (le groupe de droite quand il n'est pas passé dessous).
      let occupe = 0
      for (const s of Array.from(entete.children)) {
        if (s === h3) continue
        const r = rect(s)
        if (r.width === 0) continue
        if (r.top < rh.top + 4 && r.bottom > rh.top) occupe += r.width + gapEntete
      }
      const icone = h3.querySelector(':scope > svg')
      const autres = Array.from(h3.children).filter((c) => c !== span && c !== icone && rect(c).width > 0)
      const largeurIcone = icone ? rect(icone).width + gapH3 : 0
      const largeurPilule = autres.reduce((t, c) => t + rect(c).width + gapH3, 0)
      const dispo = arrondi(enteteLargeur - occupe - largeurIcone - largeurPilule)
      const nat = naturelle(span)
      const n = lignes(span)
      let cause: string | null = null
      if (n >= 2) {
        if (icone && nat <= dispo + largeurIcone) cause = "tient sans l'icône"
        else if (largeurPilule > 0 && nat <= dispo + largeurPilule) cause = 'tient sans la pilule'
        else cause = 'trop long en soi'
      }
      titre = {
        texte: (span.textContent ?? '').trim(),
        lignes: n,
        largeurNaturelle: nat,
        largeurDisponible: dispo,
        marge: arrondi(dispo - nat),
        icone: icone ? arrondi(largeurIcone) : null,
        pilule: largeurPilule > 0 ? arrondi(largeurPilule) : null,
        cause,
      }
    }
    return {
      cle,
      largeurZone: rz ? rz.width : null,
      largeurCarte: rc.width,
      margeInterieureGauche: rz ? arrondi(rz.left - rc.left) : null,
      margeInterieureDroite: rz ? arrondi(rc.right - rz.right) : null,
      bordGauche: rc.left,
      bordDroit: arrondi(vw - rc.right),
      defile,
      etatVide,
      titre,
    }
  })
}

async function mesurerAvecTitres(page: Page) {
  const parTaille: Record<string, LigneCarte[]> = {}
  for (const px of TAILLES_TITRE) {
    if (px === 20) await annulerSimulation(page, FEUILLE_TITRE)
    else await simuler(page, FEUILLE_TITRE, cssTitre(px))
    parTaille[`${px}px`] = await page.evaluate(mesurerCartes, CARTES_DE_STAT)
  }
  await annulerSimulation(page, FEUILLE_TITRE)
  return parTaille
}

async function relevesStats(page: Page, largeur: number) {
  await page.setViewportSize({ width: largeur, height: 844 })
  const parSurface: Record<string, unknown> = {}
  for (const s of SURFACES_STATS) {
    const r = route(s.id)
    const raison = await preparerSurface(page, r, `stats=${s.cles.join(',')}`)
    if (raison) {
      parSurface[s.id] = { nonMesure: raison }
      continue
    }
    await parcourirLaPage(page)
    const actuel = await mesurerAvecTitres(page)
    if (actuel['20px'].length === 0) {
      parSurface[s.id] = { nonMesure: `${r.libelle} : aucune carte de stat rendue (sélecteur ${CARTES_DE_STAT})` }
      continue
    }
    let projete: unknown = `sans objet à ${largeur} px : P4-1 ne retire le cadre que sous ${GABARIT_TELEPHONE} px`
    if (largeur < GABARIT_TELEPHONE) {
      await simuler(page, FEUILLE_SANS_CADRE, CSS_SANS_CADRE)
      await page.waitForTimeout(300) // les `ResizeObserver` de `MobileScrollContainer` re-décident
      projete = await mesurerAvecTitres(page)
      await annulerSimulation(page, FEUILLE_SANS_CADRE)
    }
    const planchers = Object.fromEntries(
      actuel['20px'].filter((l) => l.cle).map((l) => [l.cle as string, plancher(s.id, l.cle as string)]),
    )
    const rendues = new Set(actuel['20px'].map((l) => l.cle))
    parSurface[s.id] = {
      url: page.url().replace(E2E_BASE_URL, ''),
      clesDemandees: s.cles.length,
      cartesRendues: actuel['20px'].length,
      // Une clé demandée sans carte : KPI, table ou carte (autre gabarit), ou stat que la page ne
      // monte pas sur ces données. Écrite, pas tue : le compte des cartes en dépend.
      clesNonRendues: s.cles.filter((k) => !rendues.has(k)).map((k) => `${k} (${natureDe(k)})`),
      planchers,
      actuel,
      projete,
    }
  }
  return parSurface
}

for (const largeur of [390, 768] as const) {
  test(`M1 et M2 : largeur utile et titres des cartes de stat à ${largeur} px`, async ({ page }, testInfo) => {
    const releve = await relevesStats(page, largeur)
    ecrireReleve(String(largeur) as '390' | '768', await contexteExecution(page, testInfo), 'M1_M2', releve)
  })
}

// ─── M3 : légende des mailles de la fiche espèce (AC5) ──────────────────────────────────

/**
 * Fixture de mailles NON VIDE, forme de `src/app/api/especes/[cd_ref]/mailles/route.ts` :
 * 36 carrés d'environ 10 km autour d'Amiens, `nb_obs` étalés de 1 à ~2 600 (cinq classes de
 * quantiles), période renseignée. Seule fixture neuve de la spec (AC2).
 */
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

/** Style minimal servi à la place de MapTiler : la carte s'initialise sans tuile (patron de smartphone-1). */
const STYLE_MINIMAL = {
  version: 8,
  sources: { fond: { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, attribution: '© MapTiler © OpenStreetMap contributors' } },
  layers: [
    { id: 'fond-uni', type: 'background', paint: { 'background-color': '#eef2ea' } },
    { id: 'fond-surfaces', type: 'fill', source: 'fond' },
  ],
}

const NOTE_REDUITE = 'Mailles sans observation non affichées.'

interface EtatLegende {
  carte: unknown
  legende: unknown
  rapportSurfaces: number
  rapportLargeurs: number
  hauteurLegende: number
  lignesNote: number
  texteNote: string
  attribution: unknown
  chevaucheAttribution: boolean | null
}

/** Mesure la carte de la fiche espèce et sa légende de mailles. Exécuté dans la page. */
function mesurerLegende(): EtatLegende | { nonMesure: string } {
  const R = (window as unknown as { __releves: Record<string, (...a: unknown[]) => unknown> }).__releves
  const rect = R.rectangle as (el: Element) => { left: number; right: number; top: number; bottom: number; width: number; height: number }
  const lignes = R.lignesDuTexte as (el: Element) => number
  const carte = document.querySelector('[data-testid="espece-map"]')
  if (!carte) return { nonMesure: 'carte de la fiche espèce absente du DOM ([data-testid="espece-map"])' }
  const note = Array.from(carte.querySelectorAll('p')).find((p) => /sans observation/.test(p.textContent ?? ''))
  const legende = note?.parentElement
  if (!note || !legende) return { nonMesure: 'légende des mailles non rendue (aucune note « sans observation » dans la carte)' }
  const rc = rect(carte)
  const rl = rect(legende)
  const attrib = carte.querySelector('.maplibregl-ctrl-attrib-button')
  const ra = attrib ? rect(attrib) : null
  const chevauche = ra && ra.width > 0
    ? !(ra.right <= rl.left || ra.left >= rl.right || ra.bottom <= rl.top || ra.top >= rl.bottom)
    : null
  const r3 = (n: number) => Math.round(n * 1000) / 1000
  return {
    carte: rc,
    legende: rl,
    rapportSurfaces: r3((rl.width * rl.height) / (rc.width * rc.height)),
    rapportLargeurs: r3(rl.width / rc.width),
    hauteurLegende: rl.height,
    lignesNote: lignes(note),
    texteNote: (note.textContent ?? '').replace(/\s+/g, ' ').trim(),
    attribution: ra,
    chevaucheAttribution: chevauche,
  }
}

/** P4-4 : la carte au bord de l'écran, par retouche de style de SON nœud (retirée ensuite). */
function poserCarteAuBord(): void {
  const carte = document.querySelector('[data-testid="espece-map"]') as HTMLElement | null
  if (!carte) return
  carte.dataset.relevesStyle = carte.getAttribute('style') ?? ''
  const gauche = carte.getBoundingClientRect().left
  carte.style.marginLeft = `${-gauche}px`
  carte.style.width = `${document.documentElement.clientWidth}px`
  carte.style.maxWidth = 'none'
  carte.style.borderRadius = '0'
  for (let p = carte.parentElement; p && p !== document.body; p = p.parentElement) {
    if (getComputedStyle(p).overflow !== 'visible') {
      p.dataset.relevesOverflow = p.style.overflow
      p.style.overflow = 'visible'
    }
  }
}

function retirerCarteAuBord(): void {
  const carte = document.querySelector('[data-testid="espece-map"]') as HTMLElement | null
  if (carte && carte.dataset.relevesStyle !== undefined) {
    carte.setAttribute('style', carte.dataset.relevesStyle)
    delete carte.dataset.relevesStyle
  }
  for (const p of Array.from(document.querySelectorAll<HTMLElement>('[data-releves-overflow]'))) {
    p.style.overflow = p.dataset.relevesOverflow ?? ''
    delete p.dataset.relevesOverflow
  }
}

/** P4-5 : la note réduite à une ligne, « N classes (quantiles) » retirée. Rend le texte d'origine. */
function reduireNote(texte: string): string | null {
  const carte = document.querySelector('[data-testid="espece-map"]')
  const note = carte && Array.from(carte.querySelectorAll('p')).find((p) => /sans observation/.test(p.textContent ?? ''))
  if (!note) return null
  const avant = note.textContent
  note.textContent = texte
  return avant
}

async function relevesLegende(page: Page, largeur: number) {
  await page.setViewportSize({ width: largeur, height: 844 })
  const r = route('fiche-espece')
  const skip = raisonDeSkip(r)
  if (skip) return { nonMesure: skip }
  // `preparer` pose les mocks de la fiche (dont `/mailles` VIDE) ; la fixture et le style sont
  // posés APRÈS : Playwright essaie les routes de la plus récente à la plus ancienne.
  await poserCookieAcces(page)
  await r.preparer(page)
  if (page.url().includes('/acces')) return { nonMesure: `${r.libelle} : redirigée vers /acces` }
  const base = `/api/especes/${new URL(page.url()).pathname.split('/').filter(Boolean)[1]}`
  await page.route((url) => memeChemin(url, `${base}/mailles`), (rt) =>
    rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fixtureMailles()) }),
  )
  await page.route('**/api.maptiler.com/**', (rt) =>
    rt.request().url().includes('style.json')
      ? rt.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(STYLE_MINIMAL) })
      : rt.abort(),
  )
  await page.goto(`${r.url}?map=mailles`)
  await page.waitForLoadState('domcontentloaded')
  await attendrePolices(page)
  if (!(await defilerJusqua(page, '[data-testid="espece-map"]'))) {
    return { nonMesure: 'carte de la fiche espèce jamais montée en descendant la page (montage au défilement)' }
  }
  try {
    await page.getByTestId('espece-map').scrollIntoViewIfNeeded()
    await page.getByText(/sans observation/).first().waitFor({ state: 'attached', timeout: 20_000 })
  } catch {
    return { nonMesure: 'légende des mailles non rendue en 20 s : la carte ne s’est pas initialisée (WebGL) ou la fixture n’a pas été servie' }
  }
  await page.waitForTimeout(800) // la carte et ses contrôles se posent (attribution, redimensionnement)
  await installerOutils(page)
  const actuel = await page.evaluate(mesurerLegende)
  if (largeur >= GABARIT_TELEPHONE) {
    return { url: page.url().replace(E2E_BASE_URL, ''), actuel, simulations: `sans objet à ${largeur} px : P4-4 et P4-5 visent le téléphone (sous ${GABARIT_TELEPHONE} px)` }
  }
  await page.evaluate(poserCarteAuBord)
  await page.waitForTimeout(500)
  const carteAuBord = await page.evaluate(mesurerLegende)
  const texteAvant = await page.evaluate(reduireNote, NOTE_REDUITE)
  await deuxImages(page)
  const carteAuBordNoteReduite = await page.evaluate(mesurerLegende)
  if (texteAvant !== null) await page.evaluate(reduireNote, texteAvant)
  await page.evaluate(retirerCarteAuBord)
  return { url: page.url().replace(E2E_BASE_URL, ''), actuel, carteAuBord, carteAuBordNoteReduite }
}

test('M3 : légende des mailles de la fiche espèce à 360, 390 et 768 px', async ({ page }, testInfo) => {
  const releve: Record<string, unknown> = {}
  for (const largeur of [360, 390] as const) releve[`${largeur}px`] = await relevesLegende(page, largeur)
  ecrireReleve('390', await contexteExecution(page, testInfo), 'M3', releve)
  const releve768 = { '768px': await relevesLegende(page, 768) }
  ecrireReleve('768', await contexteExecution(page, testInfo), 'M3', releve768)
})

// ─── M4 : listes de filtres et leur longueur (AC6) ──────────────────────────────────────

/** Plafond d'une action : sans lui, un toucher intercepté attend jusqu'au plafond du TEST. */
const ACTION_MS = 8_000

/** Trace de progression, seulement si `RELEVES_DEBUG` est posé. */
function journal(m: string): void {
  if (process.env.RELEVES_DEBUG) console.log(`[releves] ${m}`)
}

interface Etape {
  nom: string
  cible: (page: Page) => Locator
}

interface SurfaceFiltres {
  id: string
  /** Page réelle de la passe AVEC base (aucun mock) : un territoire, une espèce, un taxon de la base. */
  urlAvecBase: string
  /**
   * Une ou plusieurs OUVERTURES : chacune est la suite de déclencheurs à toucher, sur une page
   * fraîchement chargée, pour faire paraître un groupe de listes. Plusieurs quand le panneau est un
   * accordéon (déplier une section replie l'autre).
   */
  ouvertures: ReadonlyArray<ReadonlyArray<Etape>>
  /** Le panneau ouvert : seules ses listes sont comptées (pas les recherches de la page derrière). */
  portee: string
}

const parSelecteur = (sel: string): Etape => ({ nom: sel, cible: (page) => page.locator(sel) })
const parBouton = (nom: RegExp): Etape => ({ nom: `bouton ${nom}`, cible: (page) => page.getByRole('button', { name: nom }) })
// backlog-bandeau-3 : sur la page territoire et les fiches, les filtres sont dans le menu de la page,
// écran « Filtres » (le corps de l'ancienne feuille).
const FEUILLE_FILTRES: readonly Etape[] = [
  parSelecteur('[data-testid="menu-page-trigger"]'),
  parSelecteur('[data-testid="menu-filtres-modifier"]'),
]

const SURFACES_FILTRES: readonly SurfaceFiltres[] = [
  {
    id: 'accueil-espece',
    urlAvecBase: '/especes',
    // Story backlog-bandeau-7 : le menu de la page, puis son écran « Filtres » (« Modifier les filtres »).
    ouvertures: [[parSelecteur('[data-tour="especes.tiroir"]'), parSelecteur('[data-testid="menu-filtres-modifier"]')]],
    portee: '#especes-mobile-drawer',
  },
  {
    id: 'accueil-territoire',
    urlAvecBase: '/territoires',
    // Accordéon du menu : « Territoires » (dépliée à l'ouverture), puis « Couches » (fonds de plan,
    // choroplèthe), qui replie la première.
    ouvertures: [
      [parSelecteur('[data-tour="accueil.tiroir"]')],
      [parSelecteur('[data-tour="accueil.tiroir"]'), parBouton(/^Couches/)],
    ],
    portee: '#mobile-menu-panel',
  },
  // Amiens (INSEE 80021) : une commune d'une base réelle, la surface où les listes de données sont longues.
  { id: 'fiche-territoire', urlAvecBase: '/territoire/com/80021', ouvertures: [FEUILLE_FILTRES], portee: '[role="dialog"]' },
  { id: 'fiche-espece', urlAvecBase: route('fiche-espece').url, ouvertures: [FEUILLE_FILTRES], portee: '[role="dialog"]' },
  {
    id: 'fiche-taxon',
    urlAvecBase: route('fiche-taxon').url,
    // Les filtres d'une fiche taxon attendent l'opt-in du visiteur (`fiche_config`, état client seul),
    // puis s'affichent dans la page, sans feuille.
    ouvertures: [[parSelecteur('[data-testid="fiche-optin-bouton"]')]],
    portee: '#fiche-filtres-collapsible',
  },
]

/**
 * Source d'une liste, par son libellé, d'après le code qui l'alimente (`FilterBar.tsx`,
 * `FicheFiltres.tsx`, `Sidebar.tsx`, `MonthSelect.tsx`, `ChampRangSuggestions.tsx`,
 * `TerritoireSelector.tsx`, `ChoroplethTaxoSearch.tsx`).
 */
function sourceDe(libelle: string): string {
  if (/mois/i.test(libelle)) return 'fixée par le code (12 mois)'
  if (/fonds? de plan/i.test(libelle)) return "fixée par le code et la configuration de l'instance (`basemaps`)"
  if (/^(communes|znieff|ens|pnr|rnn|epci|intercommunalit|mailles|parcs|réserves|espaces)/i.test(libelle)) {
    return "fixée par le code et la configuration de l'instance (types de territoire)"
  }
  if (/commune|territoire/i.test(libelle)) return 'alimentée par les données (référentiel géographique)'
  if (/règne|phylum|classe|ordre|famille|genre|groupe|statut|liste|rouge|réglementaire|espèce|taxon/i.test(libelle)) {
    return 'alimentée par les données'
  }
  return 'à classer (libellé inconnu de la table de la spec)'
}

/**
 * Une liste : un déclencheur `aria-haspopup="listbox"` (bouton de `CustomSelect`, sélecteur de
 * type de territoire) OU un champ `role="combobox"` (recherche par saisie, que
 * `ChoroplethTaxoSearch` pose sans `aria-haspopup`).
 */
const DECLENCHEURS_LISTE = '[aria-haspopup="listbox"]:visible, [role="combobox"]:visible'

interface LigneListe {
  libelle: string
  recherche: boolean
  options: number | null
  restantesAnnoncees: number | null
  source: string
  remarque?: string
}

async function derouler(page: Page, s: SurfaceFiltres, etapes: ReadonlyArray<Etape>): Promise<string | null> {
  for (const etape of etapes) {
    journal(`${s.id} · ouvrir ${etape.nom}`)
    const cible = etape.cible(page).first()
    try {
      await cible.waitFor({ state: 'visible', timeout: 15_000 })
      await cible.click({ timeout: ACTION_MS })
      await page.waitForTimeout(400)
    } catch {
      return `déclencheur introuvable ou invisible : ${etape.nom}`
    }
  }
  return null
}

const libelleDe = (el: Element) =>
  (el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.textContent || '(sans libellé)')
    .replace(/\s+/g, ' ')
    .trim()

const listesDe = (page: Page, s: SurfaceFiltres) => page.locator(s.portee).locator(DECLENCHEURS_LISTE)

/** Libellés des listes visibles du panneau, dans l'ordre du DOM. */
async function libellesVisibles(page: Page, s: SurfaceFiltres): Promise<string[]> {
  const els = await listesDe(page, s).all()
  const out: string[] = []
  for (const el of els) {
    const l = await el.evaluate(libelleDe, undefined, { timeout: ACTION_MS }).catch(() => null)
    if (l !== null) out.push(l)
  }
  return out
}

/** Le déclencheur visible qui porte ce libellé, ou `null`. */
async function declencheurDe(page: Page, s: SurfaceFiltres, libelle: string): Promise<Locator | null> {
  for (const el of await listesDe(page, s).all()) {
    if ((await el.evaluate(libelleDe, undefined, { timeout: ACTION_MS }).catch(() => null)) === libelle) return el
  }
  return null
}

/** Ouvre chaque liste visible après `etapes`, compte ses options, la referme. */
async function inventorierListes(
  page: Page,
  s: SurfaceFiltres,
  etapes: ReadonlyArray<Etape>,
): Promise<LigneListe[] | { nonMesure: string }> {
  const raison = await derouler(page, s, etapes)
  if (raison) return { nonMesure: raison }
  const libelles = await libellesVisibles(page, s)
  if (libelles.length === 0) return { nonMesure: 'aucune liste visible une fois le panneau ouvert' }
  const lignes: LigneListe[] = []
  for (const [i, libelle] of libelles.entries()) {
    journal(`${s.id} · liste ${i + 1}/${libelles.length} : ${libelle}`)
    let declencheur = await declencheurDe(page, s, libelle)
    if (!declencheur) {
      // La fermeture précédente se pose encore : une relecture, puis seulement on rouvre le panneau.
      await page.waitForTimeout(600)
      declencheur = await declencheurDe(page, s, libelle)
    }
    if (!declencheur) {
      journal(`  introuvable ; visibles : ${JSON.stringify(await libellesVisibles(page, s))}`)
      await derouler(page, s, etapes)
      declencheur = await declencheurDe(page, s, libelle)
    }
    if (!declencheur) {
      lignes.push({ libelle, recherche: false, options: null, restantesAnnoncees: null, source: sourceDe(libelle), remarque: 'non mesuré : liste disparue du panneau entre deux lectures' })
      continue
    }
    const saisie = await declencheur.evaluate((el) => el.tagName === 'INPUT', undefined, { timeout: ACTION_MS })
    try {
      await declencheur.click({ timeout: ACTION_MS })
    } catch (e) {
      lignes.push({ libelle, recherche: saisie, options: null, restantesAnnoncees: null, source: sourceDe(libelle), remarque: `non mesuré : toucher refusé (${String(e).split('\n')[0].slice(0, 160)})` })
      continue
    }
    await page.waitForTimeout(400)
    const compte = await declencheur.evaluate((el) => {
      const id = el.getAttribute('aria-controls')
      const visibles = Array.from(document.querySelectorAll('[role="listbox"]')).filter((l) => l.getBoundingClientRect().height > 0)
      const lb = (id && document.getElementById(id)) || visibles[visibles.length - 1] || null
      if (!lb || lb.getBoundingClientRect().height === 0) return null
      // « … et N autres : précisez la saisie » vit HORS du listbox (`ChampRangSuggestions`), chez son parent.
      const reste = /(\d[\d\s\u202f\u00a0]*)\s+autres?/.exec(lb.parentElement?.textContent ?? lb.textContent ?? '')
      return {
        options: lb.querySelectorAll('[role="option"]').length,
        restantes: reste ? Number(reste[1].replace(/\D/g, '')) : null,
        champDansListe: !!lb.querySelector('input'),
      }
    }, undefined, { timeout: ACTION_MS }).catch(() => null)
    lignes.push({
      libelle,
      recherche: saisie || !!compte?.champDansListe,
      options: compte ? compte.options : null,
      restantesAnnoncees: compte?.restantes ?? null,
      source: sourceDe(libelle),
      ...(compte
        ? {}
        : { remarque: saisie ? 'champ de recherche : aucune liste avant la saisie (non mesuré)' : 'liste non trouvée après le toucher (non mesuré)' }),
    })
    // Refermer : un champ de saisie se referme en perdant le focus, un bouton en le retouchant.
    if (saisie) await page.keyboard.press('Tab')
    else if ((await declencheur.getAttribute('aria-expanded', { timeout: ACTION_MS }).catch(() => null)) === 'true') {
      await declencheur.click({ force: true, timeout: ACTION_MS }).catch(() => {})
    }
    await page.waitForTimeout(250)
  }
  return lignes
}

async function inventorierSurface(page: Page, s: SurfaceFiltres, charger: () => Promise<string | null>) {
  const listes: LigneListe[] = []
  for (const etapes of s.ouvertures) {
    const raison = await charger()
    if (raison) return { nonMesure: raison }
    const r = await inventorierListes(page, s, etapes)
    if (!Array.isArray(r)) return r
    for (const l of r) if (!listes.some((x) => x.libelle === l.libelle)) listes.push(l)
  }
  return listes
}

async function relevesFiltres(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 })
  const sansBase: Record<string, unknown> = {}
  for (const s of SURFACES_FILTRES) {
    journal(`M4 sans base · ${s.id}`)
    sansBase[s.id] = await inventorierSurface(page, s, () => preparerSurface(page, route(s.id)))
  }
  const avecBase: Record<string, unknown> = {}
  if (AVEC_BASE) await page.unrouteAll({ behavior: 'ignoreErrors' }) // aucun mock : la page lit la base
  for (const s of SURFACES_FILTRES) {
    if (!AVEC_BASE) {
      avecBase[s.id] = { nonMesure: 'passe avec base non jouée (RELEVES_AVEC_BASE absent) : les comptes des listes de données restent à relever' }
      continue
    }
    journal(`M4 avec base · ${s.id}`)
    // La garde SSR des fiches lit la base : le bypass n'est pas requis ici.
    avecBase[s.id] = {
      url: s.urlAvecBase,
      listes: await inventorierSurface(page, s, async () => {
        await poserCookieAcces(page)
        await page.goto(s.urlAvecBase)
        await page.waitForLoadState('domcontentloaded')
        if (page.url().includes('/acces')) return `${s.urlAvecBase} : redirigée vers /acces (E2E_ACCESS_TOKEN absent ou refusé)`
        await page.getByRole('main').first().waitFor({ state: 'attached', timeout: 25_000 })
        await page.waitForLoadState('networkidle', { timeout: 30_000 }).catch(() => {}) // les listes de données arrivent avec la base
        return null
      }),
    }
  }
  return { sansBase, avecBase }
}

test('M4 : listes de filtres, source, recherche et longueur, à 390 px', async ({ page }, testInfo) => {
  const releve = await relevesFiltres(page)
  ecrireReleve('390', await contexteExecution(page, testInfo), 'M4', releve)
})
