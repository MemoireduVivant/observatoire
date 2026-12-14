// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le harnais commun des E2E « par famille de marques » de l'étiquette tactile (story
 * backlog-smartphone-11, AC5 et AC6) : le doigt (`e2e/mobile/…-familles-…`) et la souris
 * (`e2e/etiquette-tactile-souris-familles-…`) touchent les mêmes graphiques, sur les mêmes données.
 *
 * Harnais sans base, ENRICHI (huit espèces, statuts, calendrier, entonnoir) : les routes
 * surchargées après `mockTerritoireAPIs` l'emportent (Playwright sert la dernière enregistrée).
 */
import { test, type Locator, type Page } from '@playwright/test'
import { MOCK_ZONE_CODE } from './mock-api'
import { mockTerritoireWithSpecies, type SpeciesSeed } from '../fiches-especes/fixtures'
import { memeChemin } from './memeChemin'

export const TYPE = 'znieff'
export const URL_TERRITOIRE = `/territoire/${TYPE}/${MOCK_ZONE_CODE}`

const taxo = (group1: string, group2: string, classe: string, ordre: string, famille: string) =>
  ({ regne: 'Animalia', phylum: 'Chordata', classe, ordre, famille, group1, group2 })
const ANCETRES = { regne: 183716, phylum: 185694, classe: 186206, ordre: 186212, famille: 186215 }

/** Huit espèces : quatre groupes, sept familles, cinq catégories Liste rouge, des années étalées. */
const ESPECES: SpeciesSeed[] = [
  { cdRef: 4001, nomVern: 'Merle noir', nomScientifique: 'Turdus merula', taxo: taxo('Oiseaux', 'Oiseaux', 'Aves', 'Passeriformes', 'Turdidae'), cdRefAncetres: ANCETRES, nbObs: 420, anObs: 2024, lrCode: 'LC' },
  { cdRef: 4002, nomVern: 'Rougegorge familier', nomScientifique: 'Erithacus rubecula', taxo: taxo('Oiseaux', 'Oiseaux', 'Aves', 'Passeriformes', 'Muscicapidae'), cdRefAncetres: ANCETRES, nbObs: 310, anObs: 2023, lrCode: 'NT' },
  { cdRef: 4003, nomVern: 'Corneille noire', nomScientifique: 'Corvus corone', taxo: taxo('Oiseaux', 'Oiseaux', 'Aves', 'Passeriformes', 'Corvidae'), cdRefAncetres: ANCETRES, nbObs: 260, anObs: 2022, lrCode: 'VU' },
  { cdRef: 60630, nomVern: "Loutre d'Europe", nomScientifique: 'Lutra lutra', taxo: taxo('Mammifères', 'Mammifères', 'Mammalia', 'Carnivora', 'Mustelidae'), cdRefAncetres: ANCETRES, nbObs: 190, anObs: 2021, lrCode: 'EN' },
  { cdRef: 60295, nomVern: 'Grand Rhinolophe', nomScientifique: 'Rhinolophus ferrumequinum', taxo: taxo('Mammifères', 'Mammifères', 'Mammalia', 'Chiroptera', 'Rhinolophidae'), cdRefAncetres: ANCETRES, nbObs: 80, anObs: 2020, lrCode: 'CR' },
  { cdRef: 9001, nomVern: 'Carabe doré', nomScientifique: 'Carabus auratus', taxo: taxo('Insectes', 'Coléoptères', 'Insecta', 'Coleoptera', 'Carabidae'), cdRefAncetres: ANCETRES, nbObs: 150, anObs: 2024, lrCode: 'LC' },
  { cdRef: 9002, nomVern: 'Lucane cerf-volant', nomScientifique: 'Lucanus cervus', taxo: taxo('Insectes', 'Coléoptères', 'Insecta', 'Coleoptera', 'Lucanidae'), cdRefAncetres: ANCETRES, nbObs: 120, anObs: 2023, lrCode: 'NT' },
  { cdRef: 9101, nomVern: 'Crapaud commun', nomScientifique: 'Bufo bufo', taxo: taxo('Amphibiens', 'Amphibiens', 'Amphibia', 'Anura', 'Bufonidae'), cdRefAncetres: ANCETRES, nbObs: 95, anObs: 2022, lrCode: 'VU' },
]

const json = (body: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) })
const duTerritoire = (endpoint: string) => (url: URL) =>
  memeChemin(url, `/api/territoires/${endpoint}`) && url.searchParams.get('code') === MOCK_ZONE_CODE

export async function preparer(page: Page): Promise<boolean> {
  await mockTerritoireWithSpecies(page, TYPE, MOCK_ZONE_CODE, ESPECES)
  // Statuts : Liste rouge France pour chacune, deux protections nationales.
  await page.route((u) => duTerritoire('statuts')(new URL(u)), (r) => r.fulfill(json({
    listesRouges: ESPECES.map((s) => ({
      'CD NOM (lists!rouges)': String(s.cdRef), 'Code Statut': s.lrCode, 'Label Statut': s.lrCode,
      'Lb Adm Tr': 'France', 'Lb Type Statut': 'LR France',
    })),
    statuts: [60630, 60295, 9002].map((cd) => ({
      'CD NOM (statuts)': String(cd), 'CD TYPE STATUT (statuts)': 'PN', 'CODE STATUT (statuts)': 'PN',
      'LABEL STATUT (statuts)': 'Protection nationale', 'LB TYPE STATUT (statuts)': 'PN',
      'REGROUPEMENT TYPE (statuts)': 'Protection',
    })),
  })))
  // Synthèse étalée sur six années, pour les graphiques d'évolution (bump, aires, courbes).
  await page.route((u) => duTerritoire('synthese')(new URL(u)), (r) => r.fulfill(json(
    ESPECES.flatMap((s, i) => [2019, 2020, 2021, 2022, 2023, 2024].map((an, j) => ({
      'Insee (Synthese!Insee)': MOCK_ZONE_CODE, 'An Obs': an, 'Cd Ref': String(s.cdRef), 'Nb Obs': 10 + ((i * 7 + j * 5) % 40),
    }))),
  )))
  await page.route((u) => duTerritoire('pheno')(new URL(u)), (r) => r.fulfill(json(
    ESPECES.flatMap((s, i) => [3, 4, 5, 6, 7].map((m) => ({
      'Insee (Pheno!Mois!Insee)': MOCK_ZONE_CODE, 'Mois Obs': m, 'CD REF (pheno!mois!insee)': String(s.cdRef), 'Nb Donnees': 5 + ((i + m) % 9),
    }))),
  )))
  await page.route((u) => duTerritoire('calendar')(new URL(u)), (r) => r.fulfill(json(
    Array.from({ length: 40 }, (_, i) => ({ day: `2024-0${3 + Math.floor(i / 20)}-${String(1 + (i % 20)).padStart(2, '0')}`, value: 1 + (i % 6) })),
  )))
  await page.route((u) => duTerritoire('funnel')(new URL(u)), (r) => r.fulfill(json({
    species: { total: 8, fresh: 3, recent: 5, old: 7, ancient: 8 },
    observations: { total: 1625, fresh: 300, recent: 800, old: 1300, ancient: 1625 },
  })))
  return true
}

export const bandeau = (page: Page) => page.locator('[data-bandeau-etiquette]')
export const gateActif = (page: Page) => page.url().includes('/acces')
export function nonMesure(raison: string) {
  test.info().annotations.push({ type: 'non mesuré', description: raison })
}

export async function compteFiltres(zone: Locator): Promise<string | null> {
  const p = zone.locator('xpath=ancestor::*[@data-stat-calque-hote][1]').locator('[data-entonnoir-stat]')
  return (await p.count()) ? p.first().getAttribute('aria-label') : null
}

/**
 * Le point d'une marque réellement touchable : parmi `selecteur`, la première (par aire décroissante,
 * ou croissante avec `petitesDabord`) dont un point, à l'écran, est bien elle (`elementFromPoint`).
 * Pour un tracé sans remplissage (ligne fine), le point est pris SUR le tracé, à mi-longueur, pas au
 * centre de sa boîte. Rend aussi le nombre de marques trouvées, pour l'annotation « non mesuré ».
 */
export async function pointTouchable(
  zone: Locator,
  selecteur: string,
  petitesDabord = false,
): Promise<{ point: { x: number; y: number } | null; trouvees: number }> {
  return zone.evaluate((racine, { sel, petites }) => {
    const toutes = Array.from(racine.querySelectorAll<SVGGraphicsElement | HTMLElement>(sel))
      .filter((el) => !el.closest('[data-halo-etiquette]'))
      // L'icône de l'état vide dessine aussi des tracés : jamais une marque.
      .filter((el) => !el.closest('[data-etat-vide]'))
      .filter((el) => getComputedStyle(el).pointerEvents !== 'none' && getComputedStyle(el).visibility !== 'hidden')
    const visibles = toutes
      .map((el) => ({ el, b: el.getBoundingClientRect() }))
      .filter(({ b }) => b.width >= 4 || b.height >= 4)
      // Aire décroissante par défaut ; croissante avec `petitesDabord`.
      .sort((a, z) => (petites ? -1 : 1) * (z.b.width * z.b.height - a.b.width * a.b.height))
    const pointDe = (el: Element): { x: number; y: number } => {
      if (el instanceof SVGPathElement && getComputedStyle(el).fill === 'none') {
        const p = el.getPointAtLength(el.getTotalLength() / 2)
        const m = el.getScreenCTM()
        if (m) return { x: p.x * m.a + p.y * m.c + m.e, y: p.x * m.b + p.y * m.d + m.f }
      }
      const b = el.getBoundingClientRect()
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
    }
    for (const { el } of visibles.slice(0, 15)) {
      el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' as ScrollBehavior })
      const { x, y } = pointDe(el)
      if (y > window.innerHeight - 200 || y < 60 || x < 2 || x > window.innerWidth - 2) continue
      const touche = document.elementFromPoint(x, y)
      if (touche && (touche === el || el.contains(touche))) return { point: { x, y }, trouvees: toutes.length }
    }
    return { point: null, trouvees: toutes.length }
  }, { sel: selecteur, petites: petitesDabord })
}

export interface Surface {
  stat: string
  marque: string
  /** Sélecteur des marques touchables dans la zone du graphique. */
  selecteur: string
  /** Toucher la plus petite marque d'abord (treemap : la plus grande est la racine, inerte). */
  petitesDabord?: boolean
}

export const SURFACES: Surface[] = [
  { stat: 'listesRouges', marque: 'barre', selecteur: '[data-testid^="bar.item."]' },
  { stat: 'decouvertesAnnuelles', marque: 'barre', selecteur: '[data-testid^="bar.item."]' },
  { stat: 'observationsAnnuelles', marque: 'barre empilée', selecteur: '[data-testid^="bar.item."]' },
  { stat: 'richesseAnnuelle', marque: 'barre empilée', selecteur: '[data-testid^="bar.item."]' },
  { stat: 'topEspeces', marque: 'barre horizontale', selecteur: '[data-testid^="bar.item."]' },
  { stat: 'accumulationCurve', marque: 'ligne à maillage', selecteur: 'svg path[fill="red"], svg rect[fill="red"]' },
  { stat: 'effortRichesse', marque: 'ligne à maillage', selecteur: 'svg path[fill="red"], svg rect[fill="red"]' },
  { stat: 'calendarObs', marque: 'cellule de calendrier', selecteur: 'svg rect:not([fill="#f3f4f6"]):not([fill="none"])' },
  { stat: 'heatmapGroupe', marque: 'cellule de heatmap', selecteur: 'svg g > rect' },
  { stat: 'statutsReglementaires', marque: 'rectangle de treemap', selecteur: 'svg g > rect', petitesDabord: true },
  { stat: 'treemapTaxo', marque: 'rectangle de treemap', selecteur: 'svg g > rect', petitesDabord: true },
  { stat: 'waffleStatuts', marque: 'cellule de gaufre', selecteur: 'svg path, svg rect' },
  { stat: 'marimekkoGroupesStatuts', marque: 'cellule de marimekko', selecteur: 'svg g > rect' },
  { stat: 'chordStatuts', marque: 'arc et ruban de chord', selecteur: 'svg path' },
  { stat: 'sankeyGroupesStatuts', marque: 'nœud et lien de sankey', selecteur: 'svg rect, svg path' },
  { stat: 'sunburstTaxo', marque: 'arc de sunburst', selecteur: 'svg path' },
  { stat: 'pieGroupes', marque: 'secteur', selecteur: 'svg path' },
  { stat: 'radialBarPheno', marque: 'barre radiale', selecteur: 'svg path[data-role="track"], svg path' },
  { stat: 'funnelFraicheur', marque: 'tranche d\'entonnoir', selecteur: 'svg path' },
  { stat: 'areaBumpFamilles', marque: 'aire de classement', selecteur: 'svg path' },
  { stat: 'bumpFamilles', marque: 'ligne de classement', selecteur: 'svg path' },
  { stat: 'bumpStatutsLR', marque: 'point de classement (maillage)', selecteur: 'svg path[fill="red"], svg rect[fill="red"], svg circle' },
  { stat: 'swarmplotEspeces', marque: 'bulle de swarmplot', selecteur: 'svg circle' },
  { stat: 'scatterRichesse', marque: 'point de nuage (maillage)', selecteur: 'svg path[fill="red"], svg rect[fill="red"], svg circle' },
  { stat: 'networkGalaxie', marque: 'nœud de réseau', selecteur: 'svg circle' },
  { stat: 'parallelCoordFamilles', marque: 'ligne de coordonnées parallèles', selecteur: 'path[data-test-id^="pcf.line_"]' },
  { stat: 'evolutionGroupes', marque: 'zone de flux (année)', selecteur: 'svg path' },
]
