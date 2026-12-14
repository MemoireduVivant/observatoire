// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-arbre-couleurs-4` (AC6) : **garde statique, aucun `useChartRamp` ni `*Representation`
 * sous `src/app/admin/couleurs/`.**
 *
 * Le mode d'échec, muet : `useChartRamp` relit les variables CSS de `<html>`, que l'écran Couleurs ne
 * touche pas (le brouillon vit en style inline sur l'aperçu). Un aperçu monté par un
 * `SunburstRepresentation` peindrait donc la rampe ENREGISTRÉE, pas celle qu'on règle : il
 * s'afficherait normalement, et il mentirait. Les aperçus passent la rampe du brouillon en props
 * aux charts purs (`docs/admin-config/theme.md`).
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'

const DOSSIER = path.resolve(__dirname, '..')

const HOOK_RAMPE = /\buseChartRamp\b/
/** Un import depuis un module dont le nom finit par `Representation` (`.../SunburstRepresentation`). */
const IMPORT_REPRESENTATION = /from\s+['"][^'"]*Representation['"]/

function sources(dossier: string): string[] {
  return fs.readdirSync(dossier, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dossier, e.name)
    if (e.isDirectory()) return e.name === '__tests__' ? [] : sources(p)
    return /\.tsx?$/.test(e.name) ? [p] : []
  })
}

describe('AC6 : les aperçus de l’écran Couleurs ne passent pas par les représentations', () => {
  const fichiers = sources(DOSSIER)

  it('anti-vide : la garde lit le composant des aperçus, qui monte bien un chart pur', () => {
    const apercu = fichiers.find((f) => f.endsWith('ApercuArbreCouleurs.tsx'))
    expect(apercu).toBeDefined()
    expect(stripComments(fs.readFileSync(apercu!, 'utf8'))).toMatch(/from\s+['"][^'"]*representations\/SunburstChart['"]/)
  })

  it('anti-tautologie : les motifs reconnaissent la faute et épargnent le chart pur', () => {
    expect(HOOK_RAMPE.test("const ramp = useChartRamp()")).toBe(true)
    expect(IMPORT_REPRESENTATION.test("import X from '@/components/dashboards/representations/SunburstRepresentation'")).toBe(true)
    expect(IMPORT_REPRESENTATION.test("import SunburstChart from '@/components/dashboards/representations/SunburstChart'")).toBe(false)
  })

  it('aucun fichier n’importe `useChartRamp` ni un `*Representation`', () => {
    const fautes = fichiers.flatMap((f) => {
      const code = stripComments(fs.readFileSync(f, 'utf8'))
      return [
        ...(HOOK_RAMPE.test(code) ? [`${path.relative(DOSSIER, f)} : useChartRamp`] : []),
        ...(IMPORT_REPRESENTATION.test(code) ? [`${path.relative(DOSSIER, f)} : import d’un *Representation`] : []),
      ]
    })
    expect(fautes).toEqual([])
  })
})
