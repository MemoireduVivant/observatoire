// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-smartphone-12-stats-sans-cadre-et-titres` (D1, T6) — GARDE LÉGÈRE de la variante
 * « stat sans cadre » sur téléphone.
 *
 * ⚠️ Deux modes d'échec, muets tous les deux :
 *
 *  - **Un émetteur de trop** : `data-cadre-stat` posé sur un cadre que P4-1 laisse encadré (KPI
 *    épinglé, comparaison, tête de fiche, section éditoriale, accueil, modale). La page se rend,
 *    aucun test ne rougit, et ce cadre perd son verre sur téléphone. La liste est donc NOMMÉE, en
 *    égalité stricte (patron `pileCadresCablage.test.ts`) : en ajouter un se fait ici, en le
 *    regardant.
 *  - **La règle qui fuit hors du téléphone** : un `[data-cadre-stat]` écrit hors de
 *    `@media (max-width: 639px)` retirerait le cadre en gabarit moyen et large, que P4-1 garde.
 *
 * Ce que cette garde ne prouve PAS : le rendu (8 px, filet, rangée). C'est l'E2E
 * `e2e/mobile/stats-sans-cadre-backlog-smartphone-12.spec.ts`.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'
import { PETIT_MAX } from '@/lib/responsive/breakpoints'

const SRC = path.join(process.cwd(), 'src')

/**
 * Les émetteurs, et le nombre de lignes qui posent l'attribut dans chacun (D6).
 *  - `ZoneDashboards.tsx` : les cartes de graphique et la carte des observations ;
 *  - `FichePromotedChartCard.tsx` : toutes les stats de fiche (F1) ;
 *  - `KpiCards.tsx`, `EspeceKpiCards.tsx` : les KPI, sous condition `cadreStat` (mode `'flux'`
 *    seulement, F2 ; le KPI épinglé et la comparaison ne passent pas la prop).
 *  - `EspeceCarteOccurrenceSection.tsx`, `FicheTaxonCrossFilterBinding.tsx` : la section de la
 *    carte d'occurrence, fiche espèce et fiche taxon (story `backlog-smartphone-13`, F1, D7). La
 *    story 12 l'avait laissée hors de sa variante (D6) ; la 13 la lui applique, la même, pour
 *    mettre la carte au bord de l'écran.
 */
const EMETTEURS_ATTENDUS: Record<string, number> = {
  'components/ZoneDashboards.tsx': 2,
  'components/fiche-taxon/sections/FichePromotedChartCard.tsx': 1,
  'components/dashboards/KpiCards.tsx': 1,
  'components/fiche-taxon/sections/EspeceKpiCards.tsx': 1,
  'components/fiche-taxon/sections/EspeceCarteOccurrenceSection.tsx': 1,
  'components/fiche-taxon/FicheTaxonCrossFilterBinding.tsx': 1,
}

const ATTRIBUT = /\bdata-cadre-stat\b(?!-)/

function lignesEmettrices(src: string): number {
  return stripComments(src).split('\n').filter((l) => ATTRIBUT.test(l)).length
}

function* fichiersTs(dossier: string): Generator<string> {
  for (const e of fs.readdirSync(dossier, { withFileTypes: true })) {
    const p = path.join(dossier, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules') continue
      yield* fichiersTs(p)
    } else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) {
      yield p
    }
  }
}

/** Les plages `[début, fin]` des blocs `@media (max-width: 639px) { … }` d'un CSS sans commentaires. */
function blocsTelephone(css: string): Array<[number, number]> {
  const plages: Array<[number, number]> = []
  const ouverture = new RegExp(`@media\\s*\\(max-width:\\s*${PETIT_MAX}px\\)\\s*\\{`, 'g')
  for (let m = ouverture.exec(css); m; m = ouverture.exec(css)) {
    let profondeur = 1
    let i = m.index + m[0].length
    for (; i < css.length && profondeur > 0; i++) {
      if (css[i] === '{') profondeur++
      else if (css[i] === '}') profondeur--
    }
    plages.push([m.index, i])
  }
  return plages
}

const CSS = fs
  .readFileSync(path.join(SRC, 'styles', 'globals.css'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, (bloc) => bloc.replace(/[^\n]/g, ' '))

describe('Stats sans cadre sur téléphone (backlog-smartphone-12)', () => {
  it('la liste des émetteurs de `data-cadre-stat` est exactement celle de D6', () => {
    const trouves: Record<string, number> = {}
    for (const f of fichiersTs(SRC)) {
      const n = lignesEmettrices(fs.readFileSync(f, 'utf8'))
      if (n > 0) trouves[path.relative(SRC, f)] = n
    }
    expect(trouves).toEqual(EMETTEURS_ATTENDUS)
  })

  it('chaque sélecteur `[data-cadre-stat]` de `globals.css` vit sous `@media (max-width: 639px)`', () => {
    const plages = blocsTelephone(CSS)
    const occurrences = [...CSS.matchAll(/\[data-cadre-stat\]/g)].map((m) => m.index!)
    expect(occurrences.length, 'la règle de la variante doit exister').toBeGreaterThan(0)
    const dehors = occurrences.filter((i) => !plages.some(([a, b]) => i > a && i < b))
    expect(
      dehors.map((i) => `globals.css:${CSS.slice(0, i).split('\n').length}`),
      'hors du téléphone, le cadre reste (P4-1)',
    ).toEqual([])
  })

  it('la règle neutralise les cinq habillages et pose le filet et la marge de D2', () => {
    const regle = blocsTelephone(CSS)
      .map(([a, b]) => CSS.slice(a, b))
      .find((bloc) => bloc.includes('[data-cadre-stat]'))!
    const decl = regle.replace(/\s+/g, ' ')
    for (const attendu of [
      'backdrop-filter: none',
      '-webkit-backdrop-filter: none',
      'box-shadow: none',
      'border-radius: 0',
      'background: none',
      'content: none',
      'padding-inline: 0',
      'margin-inline: -1rem',
      'border-bottom: 1px solid',
    ]) {
      expect(decl, `déclaration attendue : ${attendu}`).toContain(attendu)
    }
  })

  it('témoin : une ligne commentée ou un attribut voisin ne comptent pas', () => {
    expect(lignesEmettrices('{/* data-cadre-stat */}')).toBe(0)
    expect(lignesEmettrices('<div data-cadre-stat-demande="oui" />')).toBe(0)
    expect(lignesEmettrices('<div className="modern-card" data-cadre-stat>')).toBe(1)
  })
})
