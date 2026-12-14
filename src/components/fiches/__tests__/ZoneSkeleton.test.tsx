// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — `ZoneSkeleton` primitive de présentation pure (story
 * backlog-skeleton-iso-layout-fiches-perf, AC1 / INV-A / INV-B).
 *
 * Vérifie :
 *   - rend N blocs dans l'ORDRE des slots (honnête par construction) ;
 *   - chaque bloc porte le `data-slot-kind` + la hauteur attendue par `kind` ;
 *   - `data-testid` forwardé sur le wrapper racine (INV-B) ;
 *   - GARDE STRUCTURELLE INV-A : le source n'importe AUCUN store.
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import ZoneSkeleton from '../ZoneSkeleton'
import { ficheUnifiedSlots, type FicheRenderSlot } from '@/lib/visu/ficheVisibility'
import { ordreHistoriqueFiche } from '@/test/ordreHistoriqueFiche'

describe('ZoneSkeleton — rendu honnête slots-aware (AC1)', () => {
  it('rend un bloc par slot, dans l\'ordre, avec le data-slot-kind attendu', () => {
    const slots: FicheRenderSlot[] = [
      { kind: 'analytics' },
      { kind: 'editorial', key: 'fiche.apropos' },
      { kind: 'especes' },
    ]
    const { container } = render(<ZoneSkeleton slots={slots} />)
    const blocks = Array.from(container.querySelectorAll('[data-slot-kind]'))
    expect(blocks).toHaveLength(3)
    expect(blocks.map((b) => b.getAttribute('data-slot-kind'))).toEqual([
      'analytics',
      'editorial',
      'especes',
    ])
  })

  it('reflète l\'ordre RÉEL du flux unifié taxon (même source que le rendu, D2)', () => {
    // visuConfig réordonné : éditoriaux AVANT l'analytique, table en dernier.
    const visuConfig = {
      order: {
        fiche: [
          'fiche.positionTaxo', 'fiche.apropos', 'fiche.repartitionMonde', 'fiche.galeriePhotos',
          'fiche.pheno', 'fiche.kpi', 'fiche.topTerritoires', 'fiche.map',
          'fiche.especes',
        ],
      },
    }
    const slots = ficheUnifiedSlots('taxon', {}, ordreHistoriqueFiche(visuConfig))
    const { container } = render(<ZoneSkeleton slots={slots} />)
    const kinds = Array.from(container.querySelectorAll('[data-slot-kind]')).map((b) =>
      b.getAttribute('data-slot-kind'),
    )
    // Story 18-14 (dé-épinglage) : les 4 éditoriaux listés en tête passent AU-DESSUS de la grille
    // analytique (émise à la 1ʳᵉ stat), puis la table espèces — à l'identique du rendu réel.
    // Story v3-s1 : fiche.capsule (éditorial) ABSENTE de cet order custom → appendée en fin (5ᵉ éditorial).
    expect(kinds).toEqual(['editorial', 'editorial', 'editorial', 'editorial', 'analytics', 'especes', 'editorial'])
  })

  it('applique la hauteur de réglage par kind (un seul point de réglage)', () => {
    const slots: FicheRenderSlot[] = [
      { kind: 'analytics' },
      { kind: 'editorial', key: 'fiche.apropos' },
      { kind: 'especes' },
    ]
    const { container } = render(<ZoneSkeleton slots={slots} />)
    const byKind = (k: string) => container.querySelector(`[data-slot-kind="${k}"]`)!
    expect(byKind('analytics').className).toContain('min-h-80')
    expect(byKind('editorial').className).toContain('min-h-32')
    expect(byKind('especes').className).toContain('min-h-64')
  })

  it('forwarde data-testid sur le wrapper racine + animate-pulse + aria-hidden (INV-B)', () => {
    const { getByTestId } = render(
      <ZoneSkeleton slots={[{ kind: 'analytics' }]} data-testid="stats-skeleton" />,
    )
    const root = getByTestId('stats-skeleton')
    expect(root).toHaveAttribute('aria-hidden', 'true')
    expect(root.className).toContain('animate-pulse')
  })

  it('GARDE STRUCTURELLE INV-A : le source de ZoneSkeleton n\'importe AUCUN store', () => {
    const src = readFileSync(
      path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../ZoneSkeleton.tsx'),
      'utf8',
    )
    // On contrôle les lignes `import` réelles (le commentaire INV-A cite légitimement
    // les noms de stores qu'il s'interdit d'importer).
    const importLines = (src.match(/^\s*import\b[^\n]*$/gm) ?? []).join('\n')
    expect(importLines).not.toMatch(/useAppStore/)
    expect(importLines).not.toMatch(/useFicheStore/)
    expect(importLines).not.toMatch(/['"]@\/store/)
  })
})
