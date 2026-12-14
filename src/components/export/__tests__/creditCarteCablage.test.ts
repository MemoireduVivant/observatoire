// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-carte-credits-3 (AC1, AC7) : garde statique de câblage du crédit de carte.
 *
 * (1) Tout élément JSX de `src/**` qui reçoit `mapImageDataUrl=` reçoit aussi `creditCarte=` : une
 *     image de carte ne part jamais dans un document sans sa ligne de crédit. Auto-découverte : un
 *     document NEUF, ou un nouvel appel, rougit ici sans qu'on ait à l'inscrire.
 * (2) Aucun texte de crédit écrit à la main dans un composant d'export : les mentions des ayants
 *     droit n'apparaissent dans `src/components/export/**` que par le formateur.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { stripComments } from '@/test/stripComments'

const RACINE = path.resolve(__dirname, '../../../..')

function fichiers(dossier: string): string[] {
  return readdirSync(dossier).flatMap((nom) => {
    const chemin = path.join(dossier, nom)
    if (statSync(chemin).isDirectory()) return nom === '__tests__' ? [] : fichiers(chemin)
    return /\.tsx?$/.test(nom) ? [chemin] : []
  })
}

/** Les éléments JSX (de `<Nom` à la fermeture de la balise ouvrante) qui portent `attribut=`. */
export function elementsPortant(source: string, attribut: string): string[] {
  const elements: string[] = []
  let depuis = 0
  for (;;) {
    const i = source.indexOf(`${attribut}=`, depuis)
    if (i === -1) return elements
    depuis = i + attribut.length
    const debut = source.lastIndexOf('<', i)
    if (debut === -1 || !/[A-Za-z]/.test(source[debut + 1] ?? '')) continue
    let profondeur = 0
    let fin = -1
    for (let j = debut + 1; j < source.length; j++) {
      const c = source[j]
      if (c === '{') profondeur++
      else if (c === '}') profondeur--
      else if (c === '>' && profondeur === 0) {
        fin = j
        break
      }
    }
    if (fin > i) elements.push(source.slice(debut, fin + 1))
  }
}

describe('câblage du crédit de carte', () => {
  it('le motif voit un élément sans crédit (anti-tautologie)', () => {
    const sans = `<SynthesePDFDocument\n  nomZone={x}\n  mapImageDataUrl={url}\n  groupColors={a.length > 0 ? b : c}\n/>`
    const avec = sans.replace('/>', '  creditCarte={credit}\n/>')
    expect(elementsPortant(sans, 'mapImageDataUrl')).toHaveLength(1)
    expect(elementsPortant(sans, 'mapImageDataUrl')[0]).not.toContain('creditCarte=')
    expect(elementsPortant(avec, 'mapImageDataUrl')[0]).toContain('creditCarte=')
  })

  it('tout document qui reçoit une image de carte reçoit aussi son crédit (AC7)', () => {
    const fautes: string[] = []
    let vus = 0
    for (const fichier of fichiers(path.join(RACINE, 'src'))) {
      const source = stripComments(readFileSync(fichier, 'utf8'))
      for (const element of elementsPortant(source, 'mapImageDataUrl')) {
        vus++
        if (!element.includes('creditCarte=')) fautes.push(`${path.relative(RACINE, fichier)} : ${element.split('\n')[0]}`)
      }
    }
    // Les trois documents de ShareExportModal, plus la fiche synthèse du ZIP.
    expect(vus).toBeGreaterThanOrEqual(4)
    expect(fautes).toEqual([])
  })

  it('aucune mention d’ayant droit écrite à la main dans un composant d’export (AC1)', () => {
    const MENTIONS = /©\s*(MapTiler|OpenStreetMap|IGN)|openstreetmap\.org\/copyright/
    const fautes = fichiers(path.join(RACINE, 'src/components/export')).filter((f) =>
      MENTIONS.test(stripComments(readFileSync(f, 'utf8'))),
    )
    expect(fautes.map((f) => path.relative(RACINE, f))).toEqual([])
  })

  it('PNG de la carte : le « i » est exclu de la capture ET le pied porte le crédit, jamais l’un sans l’autre (AC5)', () => {
    const obsMap = stripComments(readFileSync(path.join(RACINE, 'src/components/ObsMap.tsx'), 'utf8'))
    const zone = stripComments(readFileSync(path.join(RACINE, 'src/components/ZoneDashboards.tsx'), 'utf8'))
    // Le contrôle d'attribution de la carte live porte le marqueur d'exclusion partagé…
    expect(obsMap).toMatch(/\.maplibregl-ctrl-attrib[^;]*\)\?\.setAttribute\(EXPORT_EXCLUDE_ATTR/)
    // …et le host qui sert sa carte d'export lui donne le crédit du fond affiché.
    const host = zone.slice(zone.indexOf('createTerritoireChartActionsHost({'))
    expect(host.slice(0, host.indexOf('}),'))).toMatch(/creditCarte:\s*\(\)\s*=>\s*creditCarteDepuisEtat\(useAppStore\.getState\(\), 'affiche'\)/)
  })
})
