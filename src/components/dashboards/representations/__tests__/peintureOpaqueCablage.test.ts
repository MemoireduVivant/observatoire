// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-arbre-couleurs-1` (AC8), **garde de câblage : aucune opacité de remplissage ne
 * revient sur les segments ni sur les libellés des quatre SVG maison.**
 *
 * ⭐ **Pourquoi une garde de source et pas seulement un test au DOM.** Le défaut fermé par la story
 * était muet : un `fill-opacity` posé sur un segment laisse le navigateur composer une couleur que
 * le calcul de contraste ne voit pas (dans la Mosaïque, quatre ou cinq couches empilées sous un
 * libellé jugé sur une seule). Les tests au DOM (`pariteSeptRepresentations.test.tsx`) prouvent la
 * fixture ; celui-ci attrape la réintroduction dans n'importe quelle branche du rendu.
 *
 * Valve : `opacite-remplissage-exempt: <raison>`, sur la ligne ou la ligne au-dessus, et pour elle
 * seule. Le scan lit le CODE, jamais les commentaires (`stripComments`).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { stripComments } from '@/test/stripComments'

const FICHIERS = [
  'src/components/dashboards/representations/TreemapChart.tsx',
  'src/components/dashboards/representations/PartitionChart.tsx',
  'src/components/dashboards/representations/SunburstChart.tsx',
  'src/components/dashboards/representations/RadialTreeChart.tsx',
] as const

const VALVE = /opacite-remplissage-exempt:\s*\S/
const INTERDIT = /\bfillOpacity\b|fill-opacity/

export function violationsOpaciteRemplissage(chemin: string, brut: string): string[] {
  const code = stripComments(brut).split('\n')
  const lignes = brut.split('\n')
  const out: string[] = []
  code.forEach((l, i) => {
    if (!INTERDIT.test(l)) return
    if (VALVE.test(lignes[i]) || (i > 0 && VALVE.test(lignes[i - 1]))) return
    out.push(`${chemin}:${i + 1}  ${lignes[i].trim()}`)
  })
  return out
}

describe('AC8, plus aucune opacité de remplissage dans les quatre SVG maison', () => {
  it.each(FICHIERS)('%s', (fichier) => {
    const brut = readFileSync(join(process.cwd(), fichier), 'utf8')
    expect(violationsOpaciteRemplissage(fichier, brut)).toEqual([])
    // Le pré-mélange est bien le chemin emprunté.
    expect(brut).toMatch(/couleurPeinte\(/)
  })

  it('la garde MORD : attribut, style, transition et valve', () => {
    expect(violationsOpaciteRemplissage('x.tsx', '<rect fillOpacity={0.5} />')).toHaveLength(1)
    expect(violationsOpaciteRemplissage('x.tsx', `<text style={{ fillOpacity: 0.8 }} />`)).toHaveLength(1)
    expect(violationsOpaciteRemplissage('x.tsx', `transition: 'fill-opacity 150ms ease'`)).toHaveLength(1)
    // Un commentaire qui RACONTE l'histoire ne compte pas.
    expect(violationsOpaciteRemplissage('x.tsx', '// avant : fillOpacity={opacity}\n<rect fill={p} />')).toEqual([])
    // Valve bornée à sa ligne (ou à la ligne au-dessus), avec une raison.
    expect(violationsOpaciteRemplissage('x.tsx', '<rect fillOpacity={0.5} /> {/* opacite-remplissage-exempt: test */}')).toEqual([])
    expect(
      violationsOpaciteRemplissage('x.tsx', '// opacite-remplissage-exempt: test\n<rect fillOpacity={0.5} />\n<rect fillOpacity={0.5} />'),
    ).toHaveLength(1)
    expect(violationsOpaciteRemplissage('x.tsx', '<rect fillOpacity={0.5} /> // opacite-remplissage-exempt:')).toHaveLength(1)
  })
})
