// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde de câblage de `diffusion_affichage` (story `backlog-sensibilite-7`, AC1). Chaque maillon se
 * coupe sans un bruit : hors fournisseur, la page rendrait le défaut (les quatre signaux), qui est le
 * comportement de toute instance sans réglage. Seule une garde statique voit la coupure.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const SRC = path.resolve(__dirname, '..', '..')
const lire = (rel: string) => stripComments(readFileSync(path.join(SRC, rel), 'utf8'))

describe('diffusion_affichage : la valeur résolue va de la page serveur aux deux surfaces', () => {
  it('page.tsx résout la clé depuis la configuration EFFECTIVE (aperçu compris)', () => {
    expect(lire('app/territoire/[type]/[code]/page.tsx')).toMatch(
      /diffusionAffichage=\{resolveDiffusionAffichage\(adminConfig\.diffusion_affichage\)\}/,
    )
  })
  it('le loader client la pose en contexte, liée à la prop', () => {
    expect(lire('app/territoire/[type]/[code]/TerritoirePageClientLoader.tsx')).toMatch(
      /<DiffusionAffichageProvider value=\{diffusionAffichage\}>/,
    )
  })
  it('la liste (pilules) et l’encart la lisent, par leurs prédicats ; le bandeau ne la lit plus', () => {
    const liste = lire('components/SpeciesTable.tsx')
    expect(liste).toMatch(/useDiffusionAffichage\(\)/)
    expect(liste).toMatch(/pilulesDiffusionVisible\(/)
    const encart = lire('components/EncartDiffusionTerritoire.tsx')
    expect(encart).toMatch(/encartDiffusionVisible\(useDiffusionAffichage\(\)\)/)
    expect(lire('components/TerritoireKpiBandeau.tsx')).not.toMatch(/useDiffusionAffichage|useDiffusionTerritoire|MentionDiffusion/)
  })
  it('l’encart est monté une fois par la page, à sa place fixe : après le bandeau épinglé, avant le cadre Filtres (D11-11)', () => {
    const page = lire('app/territoire/[type]/[code]/TerritoirePageClient.tsx')
    // Story backlog-bandeau-3 (D3-7) : un second montage, DANS le menu de la page sous 1024 px
    // (les `blocs` de `MenuPage`, montés menu ouvert seulement). L'encart de la page reste le premier,
    // à sa place fixe.
    // Story backlog-bandeau-5 (D5-4) : un troisième montage, dans le bandeau latéral (`sousLaTete`,
    // disposition `lateral` seulement), où il garde sa place : après le bandeau épinglé, avant le
    // résumé des filtres. L'encart de la page n'est rendu qu'hors `lateral` : jamais deux à l'écran.
    expect(page.match(/<EncartDiffusionTerritoire /g)).toHaveLength(3)
    const iMenu = page.indexOf('<MenuPage')
    const iBlocs = page.indexOf('blocs={', iMenu)
    const iSecond = page.indexOf('<EncartDiffusionTerritoire ', iBlocs)
    expect(iMenu).toBeGreaterThan(-1)
    expect(iSecond).toBeGreaterThan(iBlocs)
    expect(iSecond).toBeLessThan(page.indexOf('sommaire={{', iMenu))
    // `classique` : après le bandeau épinglé, avant la barre de filtres de la page (la dernière).
    const iEpingle = page.indexOf('{!lateral && kpiBandeauEpingle && (')
    const iEncart = page.indexOf('{!lateral && <EncartDiffusionTerritoire codeZone={code} />}')
    const iFiltres = page.lastIndexOf('<FilterBar')
    expect(iEpingle).toBeGreaterThan(-1)
    expect(iEpingle).toBeLessThan(iEncart)
    expect(iEncart).toBeLessThan(iFiltres)
    // `lateral` : la même place, dans le bandeau latéral.
    const iSous = page.indexOf('sousLaTete={')
    const iEpingleBandeau = page.indexOf('{kpiBandeauEpingle && (', iSous)
    const iEncartBandeau = page.indexOf('<EncartDiffusionTerritoire codeZone={code} />', iSous)
    const iFiltresBandeau = page.indexOf('<FilterBar', iSous)
    expect(iSous).toBeGreaterThan(-1)
    expect(iEpingleBandeau).toBeLessThan(iEncartBandeau)
    expect(iEncartBandeau).toBeLessThan(iFiltresBandeau)
    expect(iFiltresBandeau).toBeLessThan(iMenu)
  })
  it('aucun autre fichier ne lit la clé brute pour décider d’un rendu', () => {
    const lecteurs: string[] = []
    const parcourir = (dir: string) => {
      for (const e of require('node:fs').readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name)
        if (e.isDirectory()) {
          if (e.name !== '__tests__' && e.name !== 'node_modules') parcourir(p)
        } else if (/\.tsx?$/.test(e.name) && /\.diffusion_affichage\b/.test(stripComments(readFileSync(p, 'utf8')))) {
          lecteurs.push(path.relative(SRC, p).split(path.sep).join('/'))
        }
      }
    }
    parcourir(SRC)
    expect(lecteurs.sort()).toEqual([
      'app/admin/_graphiques/StatistiquesPanel.tsx',
      'app/embed/[type]/[code]/[statKey]/page.tsx',
      'app/territoire/[type]/[code]/comparaison/page.tsx',
      'app/territoire/[type]/[code]/page.tsx',
    ])
  })
})

describe('story backlog-sensibilite-11 : la comparaison, l’intégration et la carte (D11-7, D11-13, AC11)', () => {
  it.each([
    ['app/territoire/[type]/[code]/comparaison/page.tsx', 'app/territoire/[type]/[code]/comparaison/TerritoireComparisonClientLoader.tsx'],
    ['app/embed/[type]/[code]/[statKey]/page.tsx', 'app/embed/[type]/[code]/[statKey]/EmbedChartClientLoader.tsx'],
  ])('%s résout la clé depuis la configuration effective, son loader la pose en contexte', (page, loader) => {
    expect(lire(page)).toMatch(/diffusionAffichage=\{resolveDiffusionAffichage\(adminConfig\.diffusion_affichage\)\}/)
    expect(lire(loader)).toMatch(/<DiffusionAffichageProvider value=\{diffusionAffichage\}>/)
  })
  it('pas d’encart en comparaison (D11-13)', () => {
    expect(lire('app/territoire/[type]/[code]/comparaison/TerritoireComparisonClient.tsx')).not.toMatch(/EncartDiffusionTerritoire/)
    expect(lire('app/territoire/[type]/[code]/comparaison/ComparisonStatsGrid.tsx')).not.toMatch(/EncartDiffusionTerritoire/)
  })
  it('la carte du territoire ne monte son compteur que sous le signal `compteursCarte` ; la fiche espèce n’est pas touchée (D11-14)', () => {
    const carte = lire('components/ObsMap.tsx')
    expect(carte).toMatch(/const compteurDiffusionVisible = compteursCarteDiffusionVisible\(useDiffusionAffichage\(\)\)/)
    expect(carte).toMatch(/\{compteurDiffusionVisible && \(\s*<CompteurDiffusionCarte /)
    expect(lire('components/fiche-taxon/sections/EspeceMap.tsx')).not.toMatch(/useDiffusionAffichage|diffusionAffichageCore/)
  })
})
