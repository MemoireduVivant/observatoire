// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-sensibilite-7 (AC5) : les trois phénologies du territoire calculent leurs mois (ou
 * cellules) non localisés sur les MÊMES lignes filtrées que leur tracé, et les présentations les
 * hachurent avec le motif partagé. Un maillon coupé rendrait un mois entièrement non précis en
 * plein (critère négatif 9), sans rien casser d'autre : garde statique.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const SRC = path.resolve(__dirname, '..', '..')
const lire = (rel: string) => stripComments(readFileSync(path.join(SRC, rel), 'utf8'))

describe('hachures « non localisé » : câblage des phénologies', () => {
  // Story backlog-vue-tableau-5 : la courbe et la Heatmap calculent dans leur constructeur partagé
  // avec la Vue tableau ; la courbe reçoit du constructeur les lignes qui la dessinent, la Heatmap
  // passe le signal au constructeur, qui marque ses cellules.
  it.each([
    ['components/dashboards/PhenoLine.tsx', /setMoisNonLocalises\(calculerMoisNonLocalises\(observationsDessinees\)\)/, /moisNonLocalises=\{hachures \? moisNonLocalises : AUCUN_NON_LOCALISE\}/],
    ['components/dashboards/RadialBarPhenologie.tsx', /setMoisNonLocalises\(calculerMoisNonLocalises\(filtered\)\)/, /moisNonLocalises=\{hachures \? moisNonLocalises : AUCUN_NON_LOCALISE\}/],
    ['components/dashboards/HeatmapMoisGroupe.tsx', /construireHeatmapGroupeMois\([^)]*\{ hachures \}\)/, /rows=\{heatState\.rows\}/],
    ['lib/charts/construire/heatmapGroupeMois.ts', /nbDiluees\(obs\)/, /const nonLocalise = hachures && /],
    ['lib/charts/construire/phenologie.ts', /observationsDessinees: dessinees/, /filterObservations\([^)]*selectedMois: null/],
  ])('%s calcule sur ses lignes filtrées et transmet', (fichier, calcul, transmission) => {
    const code = lire(fichier)
    expect(code).toMatch(calcul)
    expect(code).toMatch(transmission)
  })

  it.each([
    'components/dashboards/presentation/PhenoLinePresentation.tsx',
    'components/dashboards/presentation/RadialBarPhenologiePresentation.tsx',
    'components/dashboards/presentation/HeatmapMoisGroupePresentation.tsx',
  ])('%s hachure par le motif partagé et rend la légende', (fichier) => {
    const code = lire(fichier)
    expect(code).toMatch(/<MotifHachures id=\{/)
    expect(code).toMatch(/<LegendeNonLocalise\b/)
  })
})

describe('story backlog-sensibilite-11 (AC9) : le signal `hachures` coupe la trame dans les quatre conteneurs', () => {
  it.each([
    'components/dashboards/PhenoLine.tsx',
    'components/dashboards/RadialBarPhenologie.tsx',
    'components/dashboards/HeatmapMoisGroupe.tsx',
    'components/dashboards/CalendarObservations.tsx',
  ])('%s lit le signal par son prédicat', (fichier) => {
    expect(lire(fichier)).toMatch(/const hachures = hachuresDiffusionVisible\(useDiffusionAffichage\(\)\)/)
  })

  it('le calendrier retire `non_localise` des jours avant la présentation quand le signal est coupé', () => {
    expect(lire('components/dashboards/CalendarObservations.tsx')).toMatch(
      /\(hachures \? data : data\.map\(\(\{ non_localise: _nl, \.\.\.jour \}\) => jour\)\)\.filter\(/,
    )
  })
})
