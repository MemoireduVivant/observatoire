// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-4.2 — AC1 et AC-NEG-1 : la Rose phénologique se gradue sur l'échelle partagée
 * du mode comparaison, et ne bouge pas d'un pixel hors de ce mode.
 *
 * ⚠️ Pourquoi ce fichier existe (F7) : les deux `*.comparison.test.tsx` du dépôt ne portent
 * que sur le tooltip miroir. RIEN dans la suite ne prouvait ni n'infirmait le partage
 * d'échelle. Un branchement à moitié fait — hook appelé, valeur non consommée — passait la
 * suite entière au vert. Ces tests de rendu sont donc la seule preuve, pas du confort.
 *
 * ⚠️ `data-frac` n'est porté que par les barres de valeur STRICTEMENT positive : les jeux
 * d'essai sont construits en conséquence, une valeur à zéro n'a pas de nœud à interroger.
 */
import React from 'react'
import { describe, it, expect } from 'vitest'
import { render } from '@testing-library/react'
import { ComparisonScaleProvider } from '@/contexts/ComparisonScaleContext'
import { resolveScaleMaxNumerique } from '@/lib/comparisonScaleFallback'
import RadialBarPhenologiePresentation from '../RadialBarPhenologiePresentation'
import type { RadialBarPhenoSerie } from '../RadialBarPhenologiePresentation'

const MOIS = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc']

/** Douze valeurs → la série unique du mode simple. */
function serie(valeurs: number[]): RadialBarPhenoSerie[] {
  return [{ id: 'Observations', data: MOIS.map((m, i) => ({ x: m, y: valeurs[i] ?? 0 })) }]
}

/** Fractions radiales rendues, dans l'ordre des mois porteurs d'une barre. */
function fracs(racine: HTMLElement): number[] {
  return Array.from(racine.querySelectorAll('path[data-role="bar"]')).map((n) =>
    Number(n.getAttribute('data-frac')),
  )
}

/** Boves ↔ Cayeux de la mesure du 2026-09-04 : deux couronnes au bord, 18 % d'écart. */
const FOURNI = [900, 1100, 1300, 1500, 1700, 1900, 2100, 1800, 1400, 1000, 800, 700] // max 2100
const CREUX = [400, 500, 600, 700, 800, 900, 1000, 850, 650, 500, 400, 300] // max 1000

describe('28-4.2 / Rose phénologique — échelle partagée', () => {
  it('AC1 — sous provider, la colonne la plus fournie touche le bord et l’autre non', () => {
    const { container } = render(
      <ComparisonScaleProvider resetKey="80021">
        <div data-testid="gauche">
          <RadialBarPhenologiePresentation data={serie(FOURNI)} isStacked={false} />
        </div>
        <div data-testid="droite">
          <RadialBarPhenologiePresentation data={serie(CREUX)} isStacked={false} />
        </div>
      </ComparisonScaleProvider>,
    )

    const gauche = container.querySelector('[data-testid="gauche"]') as HTMLElement
    const droite = container.querySelector('[data-testid="droite"]') as HTMLElement

    expect(Math.max(...fracs(gauche))).toBe(1)
    // 1000 / 2100 — la colonne creuse est graduée sur le max de sa voisine, pas sur le sien.
    expect(Math.max(...fracs(droite))).toBeCloseTo(1000 / 2100, 3)
    expect(Math.max(...fracs(droite))).toBeLessThan(1)
  })

  it('AC1 — c’est bien le MÊME dénominateur des deux côtés, mois par mois', () => {
    const { container } = render(
      <ComparisonScaleProvider resetKey="80021">
        <div data-testid="gauche">
          <RadialBarPhenologiePresentation data={serie(FOURNI)} isStacked={false} />
        </div>
        <div data-testid="droite">
          <RadialBarPhenologiePresentation data={serie(CREUX)} isStacked={false} />
        </div>
      </ComparisonScaleProvider>,
    )
    const gauche = container.querySelector('[data-testid="gauche"]') as HTMLElement
    const droite = container.querySelector('[data-testid="droite"]') as HTMLElement

    // Le défaut d'origine : deux dessins visuellement identiques pour des volumes qui
    // diffèrent. Ici le rapport des fractions doit refléter le rapport des VALEURS.
    fracs(gauche).forEach((f, i) => {
      expect(f).toBeCloseTo(FOURNI[i] / 2100, 3)
    })
    fracs(droite).forEach((f, i) => {
      expect(f).toBeCloseTo(CREUX[i] / 2100, 3)
    })
  })

  it('AC-NEG-1 — hors provider, la valeur résolue vaut `Math.max(1, ...monthValues)` pour tout jeu', () => {
    // Équivalence de FORMULE, pas capture d'un rendu : c'est la seule forme qui reste vraie
    // quand le jeu de données change. Le tableau tout à zéro y figure — il n'est pas
    // atteignable par le rendu (`FixedCadranRose` n'est monté que si `total > 0`), mais
    // c'est précisément le cas que le plancher existe pour couvrir.
    const jeux = [
      new Array(12).fill(0),
      FOURNI,
      CREUX,
      [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1],
      [7, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    ]
    for (const v of jeux) {
      const localMax = Math.max(...v)
      expect(resolveScaleMaxNumerique(undefined, localMax, 1)).toBe(Math.max(1, ...v))
    }
  })

  it('AC-NEG-1 — hors provider, le rendu est celui d’avant la story', () => {
    const { container } = render(
      <RadialBarPhenologiePresentation data={serie(CREUX)} isStacked={false} />,
    )
    // Dénominateur = son propre max, jamais celui d'une voisine : la fiche espèce, la fiche
    // taxon et la fiche territoire ne montent aucun provider.
    fracs(container).forEach((f, i) => {
      expect(f).toBeCloseTo(CREUX[i] / Math.max(1, ...CREUX), 3)
    })
    expect(Math.max(...fracs(container))).toBe(1)
  })

  it('AC-NEG-1 — une seule valeur non nulle hors provider : la barre touche le bord', () => {
    const un = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]
    const { container } = render(
      <RadialBarPhenologiePresentation data={serie(un)} isStacked={false} />,
    )
    // Le plancher `1` rendu à la résolution donne exactement `1 / 1` : le comportement du
    // `Math.max(1, …)` d'origine, pas une division par zéro.
    expect(fracs(container)).toEqual([1])
  })
})
