// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-embed-sites-autorises, T5 (AC17, D8) : ne plus distribuer de code d'intégration qui
 * affiche « Graphique introuvable ». Un prédicat unique, et les trois producteurs passent par lui.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { STATS_REGISTRY, statEstIntegrable } from '../index'
import { stripComments } from '@/test/stripComments'

describe('statEstIntegrable (AC17)', () => {
  it('vrai pour une stat qui a un rendu intégré', () => {
    expect(statEstIntegrable('phenologie')).toBe(true)
    expect(statEstIntegrable('groupes')).toBe(true)
  })

  it('faux pour les deux stats sans composant (cartePointages, listeEspeces)', () => {
    expect(statEstIntegrable('cartePointages')).toBe(false)
    expect(statEstIntegrable('listeEspeces')).toBe(false)
  })

  it('faux pour une clé inconnue', () => {
    expect(statEstIntegrable('inexistante')).toBe(false)
    expect(statEstIntegrable('')).toBe(false)
  })

  it('suit exactement `component !== null` sur tout le registre', () => {
    for (const s of STATS_REGISTRY) expect(statEstIntegrable(s.key), s.key).toBe(s.component !== null)
  })
})

describe('câblage : les trois producteurs de code d’intégration passent par le prédicat (AC17)', () => {
  const SRC = path.resolve(__dirname, '..', '..', '..')
  const PRODUCTEURS = [
    { fichier: 'components/ZoneDashboards.tsx', attendus: 2 },
    // Story `backlog-sommaire-13b` (AC7) : la carte de la liste des espèces, extraite de la page.
    { fichier: 'components/territoire/CartesTablesTerritoire.tsx', attendus: 1 },
  ]

  it.each(PRODUCTEURS)('$fichier : chaque `onEmbed=` est conditionné par statEstIntegrable', ({ fichier, attendus }) => {
    const source = stripComments(fs.readFileSync(path.join(SRC, fichier), 'utf8'))
    const passages = [...source.matchAll(/onEmbed=\{([^}]*)\}/g)].map((m) => m[1])
    expect(passages, 'aucun passage trouvé : la garde passerait à vide').toHaveLength(attendus)
    for (const p of passages) expect(p).toMatch(/^\s*statEstIntegrable\(/)
  })

  it('aucun autre composant de production ne passe `onEmbed=`', () => {
    const trouves: string[] = []
    const parcourir = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name)
        if (e.isDirectory()) {
          if (e.name !== '__tests__') parcourir(p)
        } else if (/\.tsx$/.test(e.name) && /onEmbed=\{/.test(stripComments(fs.readFileSync(p, 'utf8')))) {
          trouves.push(path.relative(SRC, p))
        }
      }
    }
    parcourir(SRC)
    // `ChartExportButton` relaie la prop au menu : il ne PRODUIT pas de code d'intégration.
    expect(trouves.sort()).toEqual(
      [
        'components/territoire/CartesTablesTerritoire.tsx',
        'components/ZoneDashboards.tsx',
        'components/export/ChartExportButton.tsx',
      ].sort()
    )
  })
})
