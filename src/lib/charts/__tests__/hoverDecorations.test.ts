// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `spec-export-png-sans-infobulle` (2ᵉ passe) — le crosshair Nivo se gate AU RENDU.
 *
 * ⛔ Pourquoi pas un filtre à la sérialisation, comme pour l'infobulle : `html-to-image` ne visite
 * JAMAIS les descendants d'un `<svg>` (démontré par le test de caractérisation dans
 * `src/utils/__tests__/exportCaptureFilter.test.tsx`). Le crosshair est un `<line>` du SVG ⇒ il est
 * hors d'atteinte de tout `filter`. Première tentative : prédicat juste, tests verts, pointillés
 * toujours visibles sur l'export réel d'« Abancourt ».
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import url from 'url'
import { showHoverDecorations } from '../hoverDecorations'

describe('showHoverDecorations', () => {
  it('coupe les décorations de survol pendant une capture d’export', () => {
    expect(showHoverDecorations('export-capture')).toBe(false)
  })

  it('les conserve partout ailleurs — le gate ne dégrade PAS l’usage interactif', () => {
    // `export-fullscreen` est un mode de CONSULTATION (dialogue plein écran), pas une capture :
    // y couper le crosshair retirerait une affordance de lecture sans rien exporter.
    expect(showHoverDecorations('dashboard')).toBe(true)
    expect(showHoverDecorations('export-fullscreen')).toBe(true)
  })
})

const here = path.dirname(url.fileURLToPath(import.meta.url))
const presentationDir = path.join(here, '../../../components/dashboards/presentation')

describe('contrat statique — toute présentation @nivo/line gate son crosshair', () => {
  // Garde TRANSVERSE, pas une liste figée : elle se découvre elle-même, donc une 5ᵉ présentation
  // `@nivo/line` ajoutée demain sans le gate fait rougir ce test — alors qu'une liste en dur
  // l'aurait accueillie en silence. C'est le mode de défaillance qui a coûté cette 2ᵉ passe.
  const lineePresentations = fs
    .readdirSync(presentationDir)
    .filter((f) => f.endsWith('.tsx'))
    .filter((f) => /from '@nivo\/line'/.test(fs.readFileSync(path.join(presentationDir, f), 'utf8')))

  it('en détecte au moins les 4 connues (le scan lui-même doit être vivant)', () => {
    expect(lineePresentations.length).toBeGreaterThanOrEqual(4)
  })

  lineePresentations.forEach((file) => {
    it(`${file} passe enableCrosshair={showHoverDecorations(mode)}`, () => {
      const source = fs.readFileSync(path.join(presentationDir, file), 'utf8')
      expect(source).toMatch(/enableCrosshair=\{showHoverDecorations\(mode\)\}/)
      expect(source).toMatch(/from '@\/lib\/charts\/hoverDecorations'/)
    })
  })
})
