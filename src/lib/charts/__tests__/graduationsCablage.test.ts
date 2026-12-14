// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde de CÂBLAGE des axes Nivo sur `ticksPour` (story `backlog-mobile-6-axes-lisibles`, D10, AC7).
 *
 * ⚠️ **Ce que cette garde protège.** La règle « une graduation se calcule depuis la place réellement
 * rendue » vit dans `ticksPour` (`src/lib/charts/graduations.ts`). Un axe neuf laissé aux graduations
 * de d3, ou pivoté à -45°, ne casse rien et ne rougit aucun test : il ramène seulement les chiffres
 * qui se chevauchent et les libellés coupés des captures iPhone. D'où la règle : **tout axe non nul
 * de `src/components/dashboards/**` porte un `tickValues`, dans un fichier qui importe
 * `@/lib/charts/graduations`, et aucun `tickRotation` non nul.**
 *
 * **Cliquet.** 21 axes, antérieurs à la règle, sont listés dans `AXES_A_MIGRER` (migration par lots,
 * stories ultérieures). La liste est anti-périmée : un site listé qui passe la règle, ou qui a
 * disparu, rougit tant qu'il n'est pas retiré. Elle ne peut que raccourcir.
 *
 * Valve sur la ligne de l'axe : `graduations-exempt: <raison>`, pour un domaine intentionnellement
 * fixe (échelle log, axe de rang, catégories étiquetées une à une).
 *
 * Découpage des commentaires par le module PARTAGÉ `@/test/stripComments`.
 */
import { describe, it, expect } from 'vitest'
import { readdirSync, statSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { stripComments } from '@/test/stripComments'

const RACINE = join(__dirname, '..', '..', '..', '..')
const DOSSIER = join(RACINE, 'src', 'components', 'dashboards')
const VALVE = /graduations-exempt:\s*\S/
const IMPORT_GRADUATIONS = /from\s+['"]@\/lib\/charts\/graduations['"]/

type Axe = 'axisLeft' | 'axisBottom' | 'axisRight' | 'axisTop'

/** Les 21 axes antérieurs à la règle. Retirer une ligne dès que son axe est migré. */
const AXES_A_MIGRER: ReadonlyArray<{ fichier: string; axe: Axe }> = [
  { fichier: 'src/components/dashboards/presentation/MarimekkoGroupesStatutsPresentation.tsx', axe: 'axisBottom' },
  { fichier: 'src/components/dashboards/presentation/MarimekkoGroupesStatutsPresentation.tsx', axe: 'axisLeft' },
  { fichier: 'src/components/dashboards/presentation/AreaBumpFamillesPresentation.tsx', axe: 'axisBottom' },
  { fichier: 'src/components/dashboards/presentation/BumpFamillesPresentation.tsx', axe: 'axisBottom' },
  { fichier: 'src/components/dashboards/presentation/BumpFamillesPresentation.tsx', axe: 'axisLeft' },
  { fichier: 'src/components/dashboards/presentation/BumpStatutsLRPresentation.tsx', axe: 'axisBottom' },
  { fichier: 'src/components/dashboards/presentation/BumpStatutsLRPresentation.tsx', axe: 'axisLeft' },
  { fichier: 'src/components/dashboards/presentation/EffortRichesseLinePresentation.tsx', axe: 'axisBottom' },
  { fichier: 'src/components/dashboards/presentation/EffortRichesseLinePresentation.tsx', axe: 'axisLeft' },
  { fichier: 'src/components/dashboards/presentation/GroupsEvolutionStreamPresentation.tsx', axe: 'axisBottom' },
  { fichier: 'src/components/dashboards/presentation/GroupsEvolutionStreamPresentation.tsx', axe: 'axisLeft' },
  { fichier: 'src/components/dashboards/presentation/HeatmapMoisGroupePresentation.tsx', axe: 'axisBottom' },
  { fichier: 'src/components/dashboards/presentation/HeatmapMoisGroupePresentation.tsx', axe: 'axisLeft' },
  { fichier: 'src/components/dashboards/presentation/PhenoLinePresentation.tsx', axe: 'axisBottom' },
  { fichier: 'src/components/dashboards/presentation/PhenoLinePresentation.tsx', axe: 'axisLeft' },
  { fichier: 'src/components/dashboards/presentation/ScatterRichesseAbondancePresentation.tsx', axe: 'axisBottom' },
  { fichier: 'src/components/dashboards/presentation/ScatterRichesseAbondancePresentation.tsx', axe: 'axisLeft' },
  { fichier: 'src/components/dashboards/presentation/SwarmplotEspecesPresentation.tsx', axe: 'axisBottom' },
  { fichier: 'src/components/dashboards/presentation/SwarmplotEspecesPresentation.tsx', axe: 'axisLeft' },
  { fichier: 'src/components/dashboards/presentation/TopEspecesBarPresentation.tsx', axe: 'axisBottom' },
  { fichier: 'src/components/dashboards/presentation/TopEspecesBarPresentation.tsx', axe: 'axisLeft' },
]

function fichiersTsx(dossier: string): string[] {
  const out: string[] = []
  for (const nom of readdirSync(dossier)) {
    const chemin = join(dossier, nom)
    if (statSync(chemin).isDirectory()) {
      if (nom === '__tests__') continue
      out.push(...fichiersTsx(chemin))
    } else if (nom.endsWith('.tsx') && !nom.includes('.test.')) {
      out.push(chemin)
    }
  }
  return out
}

/** Expression entre accolades équilibrées à partir de l'accolade ouvrante `debut`. */
function expressionAccolades(source: string, debut: number): string {
  let profondeur = 0
  for (let i = debut; i < source.length; i++) {
    if (source[i] === '{') profondeur++
    else if (source[i] === '}') {
      profondeur--
      if (profondeur === 0) return source.slice(debut + 1, i)
    }
  }
  return source.slice(debut + 1)
}

interface SiteAxe {
  axe: Axe
  ligne: number
  conforme: boolean
  raison: string
}

/**
 * Tous les axes non nuls d'une source, avec leur verdict. Fonction PURE : le témoin en mémoire et
 * le disque passent par elle, la garde ne peut donc pas être verte par construction.
 */
function sitesAxes(source: string): SiteAxe[] {
  const code = stripComments(source)
  const brut = source.split('\n')
  const importe = IMPORT_GRADUATIONS.test(code)
  const sites: SiteAxe[] = []
  const motif = /\b(axisLeft|axisBottom|axisRight|axisTop)=\{/g
  let m: RegExpExecArray | null
  while ((m = motif.exec(code)) !== null) {
    const accolade = m.index + m[0].length - 1
    const expression = expressionAccolades(code, accolade).trim()
    if (expression === 'null') continue
    const ligne = code.slice(0, m.index).split('\n').length
    const axe = m[1] as Axe
    const rotation = /\btickRotation\s*:\s*([^,\n}]+)/.exec(expression)
    const pivote = rotation !== null && !/^0(\.0+)?$/.test(rotation[1].trim())
    // Valve sur la ligne de l'axe ou sur la première ligne de son objet : elle dispense de
    // `ticksPour` (domaine fixe), jamais de l'interdiction de pivoter.
    if (VALVE.test(brut[ligne - 1] ?? '') || VALVE.test(brut[ligne] ?? '')) {
      sites.push({ axe, ligne, conforme: !pivote, raison: pivote ? `tickRotation: ${rotation![1].trim()}` : 'valve' })
      continue
    }
    // Une liste littérale n'est pas une graduation calculée, même dans un fichier qui importe `ticksPour`.
    const gradue = /\btickValues\s*:/.test(expression) && !/\btickValues\s*:\s*\[/.test(expression) && importe
    const raison = pivote ? `tickRotation: ${rotation![1].trim()}` : gradue ? 'ok' : 'tickValues absent ou sans import de graduations'
    sites.push({ axe, ligne, conforme: !pivote && gradue, raison })
  }
  return sites
}

/** Verdict du cliquet : axes non conformes hors liste, et sites listés qui n'ont plus rien à faire là. */
function verdictCliquet(vus: ReadonlyMap<string, SiteAxe>, listes: ReadonlySet<string>) {
  const violations = [...vus.entries()]
    .filter(([cle, s]) => !s.conforme && !listes.has(cle))
    .map(([cle, s]) => `${cle}:${s.ligne} → ${s.raison}`)
  const perimes = [...listes].filter(cle => !vus.has(cle) || vus.get(cle)!.conforme)
  return { violations, perimes }
}

const IMPORT = `import { ticksPour } from '@/lib/charts/graduations'\n`

describe('câblage des axes Nivo sur ticksPour (backlog-mobile-6, D10)', () => {
  it('témoin : un axe neuf laissé à d3 rougit, un axe gradué passe', () => {
    expect(sitesAxes(`${IMPORT}<Bar axisLeft={{ tickSize: 5, legend: 'Nb' }} />`).map(s => s.conforme)).toEqual([false])
    expect(sitesAxes(`${IMPORT}<Bar axisLeft={{ tickValues: ticksY, format: f }} />`).map(s => s.conforme)).toEqual([true])
  })

  it('témoin : un tickValues sans import de graduations rougit (une liste codée en dur ne blanchit pas)', () => {
    expect(sitesAxes(`<Bar axisLeft={{ tickValues: [0, 10, 100] }} />`).map(s => s.conforme)).toEqual([false])
  })

  it('témoin : un axe pivoté rougit, même gradué ; une rotation nulle passe', () => {
    expect(sitesAxes(`${IMPORT}<Bar axisBottom={{ tickValues: t, tickRotation: -45 }} />`).map(s => s.conforme)).toEqual([false])
    expect(sitesAxes(`${IMPORT}<Bar axisBottom={{ tickValues: t, tickRotation: angle }} />`).map(s => s.conforme)).toEqual([false])
    expect(sitesAxes(`${IMPORT}<Bar axisBottom={{ tickValues: t, tickRotation: 0 }} />`).map(s => s.conforme)).toEqual([true])
  })

  it('témoin : axe nul ignoré, axe commenté ignoré, valve sur la ligne de l\'axe', () => {
    expect(sitesAxes(`<Bar axisTop={null} />`)).toEqual([])
    expect(sitesAxes(`// axisLeft={{ tickRotation: -45 }}`)).toEqual([])
    const valve = `<Bar\n  axisBottom={{ // graduations-exempt: axe de rang\n    tickRotation: 0,\n  }}\n/>`
    expect(sitesAxes(valve).map(s => s.conforme)).toEqual([true])
    // La valve ne dispense pas de la rotation, ni d'un calcul : une liste littérale reste rouge.
    expect(sitesAxes(valve.replace('tickRotation: 0', 'tickRotation: -45')).map(s => s.conforme)).toEqual([false])
    expect(sitesAxes(`${IMPORT}<Bar axisLeft={{ tickValues: [0, 10, 100] }} />`).map(s => s.conforme)).toEqual([false])
  })

  it('témoin : un site listé qui passe la règle, ou qui a disparu, rougit tant qu\'il reste listé', () => {
    const gradue = sitesAxes(`${IMPORT}<Bar axisLeft={{ tickValues: t }} />`)[0]
    const d3 = sitesAxes(`<Bar axisLeft={{ tickSize: 5 }} />`)[0]
    const vus = new Map([['a.tsx#axisLeft', gradue], ['b.tsx#axisLeft', d3]])
    expect(verdictCliquet(vus, new Set(['b.tsx#axisLeft']))).toEqual({ violations: [], perimes: [] })
    expect(verdictCliquet(vus, new Set(['a.tsx#axisLeft', 'b.tsx#axisLeft'])).perimes).toEqual(['a.tsx#axisLeft'])
    expect(verdictCliquet(vus, new Set(['b.tsx#axisLeft', 'c.tsx#axisTop'])).perimes).toEqual(['c.tsx#axisTop'])
    expect(verdictCliquet(vus, new Set()).violations).toEqual(['b.tsx#axisLeft:1 → tickValues absent ou sans import de graduations'])
  })

  it('disque : tout axe de dashboards/** passe la règle, sauf les sites listés (cliquet anti-périmé)', () => {
    const vus = new Map<string, SiteAxe>()
    for (const f of fichiersTsx(DOSSIER)) {
      for (const s of sitesAxes(readFileSync(f, 'utf8'))) vus.set(`${relative(RACINE, f)}#${s.axe}`, s)
    }
    const listes = new Set(AXES_A_MIGRER.map(a => `${a.fichier}#${a.axe}`))
    expect(listes.size, 'AXES_A_MIGRER porte un doublon').toBe(AXES_A_MIGRER.length)

    const { violations, perimes } = verdictCliquet(vus, listes)
    expect(violations, 'Axe non gradué : passer par ticksPour (src/lib/charts/graduations.ts)').toEqual([])

    expect(perimes, 'Site migré ou disparu : le retirer de AXES_A_MIGRER').toEqual([])

    // Anti-vacuité : les 10 axes migrés par la story et les 21 listés sont bien vus.
    expect([...vus.values()].filter(s => s.conforme).length).toBeGreaterThanOrEqual(10)
    expect(vus.size).toBeGreaterThanOrEqual(31)
  })
})
