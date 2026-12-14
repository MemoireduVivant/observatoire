// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-27-epaisseur-contours-partout` (AC3) : garde STATIQUE, le facteur
 * d'épaisseur des contours réglé par l'admin arrive à chaque carte. Patron de
 * `fondCarteFicheCablage.test.ts`.
 *
 * La chaîne : `admin_config['choropleth_style']` → Server Component de page
 * (`resolveOutlineWidthFactor(adminConfig.choropleth_style)`) → prop `facteurContour` → client
 * de page (fiches) ou son wrapper `*ClientLoader` (territoire, comparaison) → `EpaisseurContoursProvider` → `useEpaisseurContours()` dans `ObsMap`, `EspeceMap` et
 * `ShareExportModal` (qui le passe à `captureMapImage`).
 *
 * Couper un maillon ne casse rien de visible : la carte retombe sur le facteur 1, l'épaisseur
 * d'avant le réglage, et seul l'admin qui a choisi « Fin » ou « Épais » voit ces cartes l'ignorer.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import path from 'path'
import { renderHook } from '@testing-library/react'
import { createElement, type ReactNode } from 'react'
import { EpaisseurContoursProvider, useEpaisseurContours } from '@/contexts/EpaisseurContoursContext'
import { useCouleursContour } from '@/contexts/CouleursContourContext'
import { FACTEUR_CONTOUR_DEFAUT, couleursContourTheme } from '@/lib/polygonOutline'

const SRC = path.resolve(__dirname, '../..')
const lire = (rel: string) => readFileSync(path.join(SRC, rel), 'utf8')

const PAGES = [
  'app/espece/[cd_ref]/page.tsx',
  'app/taxon/[rang]/[id]/page.tsx',
  'app/territoire/[type]/[code]/page.tsx',
  'app/territoire/[type]/[code]/comparaison/page.tsx',
]

describe('backlog-admin-27 / AC3 : le contexte', () => {
  it('hors fournisseur : le facteur par défaut, 1', () => {
    const { result } = renderHook(() => useEpaisseurContours())
    expect(result.current).toBe(FACTEUR_CONTOUR_DEFAUT)
    expect(result.current).toBe(1)
  })

  it('sous un fournisseur : sa valeur', () => {
    const enveloppe = ({ children }: { children: ReactNode }) =>
      createElement(EpaisseurContoursProvider, { value: 1.5 }, children)
    const { result } = renderHook(() => useEpaisseurContours(), { wrapper: enveloppe })
    expect(result.current).toBe(1.5)
  })
})

describe('backlog-admin-27 / AC3 : le facteur est BRANCHÉ sur la config du tenant', () => {
  it.each(PAGES)('%s résout le facteur et le passe au client', (page) => {
    expect(lire(page)).toMatch(/facteurContour=\{resolveOutlineWidthFactor\(adminConfig\.choropleth_style\)\}/)
  })

  it.each(['app/espece/[cd_ref]/EspecePageClient.tsx', 'app/taxon/[rang]/[id]/TaxonPageClient.tsx'])(
    '%s transmet `facteurContour` à FicheTaxon',
    (client) => {
      expect(lire(client)).toMatch(/facteurContour=\{facteurContour\}/)
    },
  )

  it.each([
    'components/fiche-taxon/FicheTaxon.tsx',
    'app/territoire/[type]/[code]/TerritoirePageClientLoader.tsx',
    'app/territoire/[type]/[code]/comparaison/TerritoireComparisonClientLoader.tsx',
  ])('%s pose le fournisseur', (client) => {
    expect(lire(client)).toMatch(/<EpaisseurContoursProvider value=\{facteurContour/)
  })

  it.each(['components/ObsMap.tsx', 'components/fiche-taxon/sections/EspeceMap.tsx'])(
    '%s lit le facteur du contexte et l’applique aux mailles',
    (carte) => {
      const code = lire(carte)
      expect(code).toMatch(/useEpaisseurContours\(\)/)
      expect(code).toMatch(/largeurContour\(PALIERS_CONTOUR_MAILLES, facteurContour\)/)
    },
  )

  it('ShareExportModal passe le facteur du contexte à chaque `captureMapImage`', () => {
    const code = lire('components/export/ShareExportModal.tsx')
    expect(code).toMatch(/useEpaisseurContours\(\)/)
    const appels = code.match(/captureMapImage\(\{[^}]*\}\)/g) ?? []
    expect(appels.length).toBe(3)
    for (const appel of appels) expect(appel).toMatch(/facteurContour\b/)
  })
})

/**
 * Story `backlog-admin-28-contours-mailles-suivent-le-theme` (AC3, AC4) : la même chaîne pour la
 * couleur des contours du thème. `admin_config['theme']` → page (`couleursContourTheme`) → prop
 * `couleursContour` → `CouleursContourProvider` → `useCouleursContour()` dans `EspeceMap` et
 * `ShareExportModal`. Un maillon coupé : le vert du produit, sans un mot.
 */
describe('backlog-admin-28 : le contexte des couleurs', () => {
  it('hors fournisseur : les défauts du thème', () => {
    const { result } = renderHook(() => useCouleursContour())
    expect(result.current).toEqual(couleursContourTheme(null))
    expect(result.current).toEqual({ claire: '#2d5016', sombre: '#ffffff' })
  })
})

describe('backlog-admin-28 : les couleurs sont BRANCHÉES sur le thème du tenant', () => {
  it.each(PAGES)('%s résout les couleurs et les passe au client', (page) => {
    expect(lire(page)).toMatch(/couleursContour=\{couleursContourTheme\(adminConfig\.theme\)\}/)
  })

  it.each(['app/espece/[cd_ref]/EspecePageClient.tsx', 'app/taxon/[rang]/[id]/TaxonPageClient.tsx'])(
    '%s transmet `couleursContour` à FicheTaxon',
    (client) => {
      expect(lire(client)).toMatch(/couleursContour=\{couleursContour\}/)
    },
  )

  it.each([
    'components/fiche-taxon/FicheTaxon.tsx',
    'app/territoire/[type]/[code]/TerritoirePageClientLoader.tsx',
    'app/territoire/[type]/[code]/comparaison/TerritoireComparisonClientLoader.tsx',
  ])('%s pose le fournisseur', (client) => {
    expect(lire(client)).toMatch(/<CouleursContourProvider value=\{couleursContour/)
  })

  it('EspeceMap prend le ton de son fond', () => {
    const code = lire('components/fiche-taxon/sections/EspeceMap.tsx')
    expect(code).toMatch(/useCouleursContour\(\)/)
    expect(code).toMatch(/fond\.sombre \? couleursContour\.sombre : couleursContour\.claire/)
  })

  it('ShareExportModal passe la couleur claire à chaque `captureMapImage`', () => {
    const code = lire('components/export/ShareExportModal.tsx')
    expect(code).toMatch(/useCouleursContour\(\)\.claire/)
    const appels = code.match(/captureMapImage\(\{[^}]*\}\)/g) ?? []
    expect(appels.length).toBe(3)
    for (const appel of appels) expect(appel).toMatch(/couleurContour\b/)
  })
})
