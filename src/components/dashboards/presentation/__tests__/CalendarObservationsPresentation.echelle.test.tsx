// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story 28-4.2 — AC2, AC3 et AC-NEG-2 : le Calendrier partage son échelle de couleur entre
 * les deux colonnes de la comparaison, sous la MÊME métrique seulement, et reste en
 * `'auto'` partout ailleurs.
 *
 * ⚠️ Les deux enjeux de ce fichier sont asymétriques, et le second est le plus coûteux.
 * AC2/AC3 prouvent ce que la story ajoute ; AC-NEG-2 protège ce qu'elle ne doit pas
 * toucher — le rendu de la fiche espèce, de la fiche taxon et de la fiche territoire, où
 * l'échelle est PAR ANNÉE (une `<ResponsiveCalendar>` par entrée de `years`, chacune en
 * `maxValue="auto"` sur ses propres jours). Un branchement inconditionnel les ferait
 * toutes basculer sur une échelle commune, visiblement, sans qu'aucun autre test ne rougisse.
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render } from '@testing-library/react'
import { ComparisonScaleProvider } from '@/contexts/ComparisonScaleContext'
import type { CalendarDay } from '@/types'
import CalendarObservationsPresentation from '../CalendarObservationsPresentation'
import type { CalendarYearWindow } from '../CalendarObservationsPresentation'

// Mock du composant Nivo pour capter la prop qui nous intéresse — patron des mocks de
// `CalendarObservations.comparison.test.tsx`. La valeur est exposée dans le DOM plutôt que
// dans une variable de module : c'est ce qui permet de l'attribuer à SA colonne et à SON
// année, là où un tableau d'appels mélangerait les deux instances.
vi.mock('@nivo/calendar', () => ({
  ResponsiveCalendar: ({ maxValue, from }: { maxValue: number | 'auto'; from: string }) => (
    <div data-testid="calendar" data-max={String(maxValue)} data-from={from} />
  ),
}))

const ANNEES: CalendarYearWindow[] = [
  { year: 2024, from: '2024-01-01', to: '2024-12-31', isCurrent: false },
  { year: 2025, from: '2025-01-01', to: '2025-12-31', isCurrent: true },
]

/** Jours d'essai : une année creuse et une année pleine, pour voir l'échelle inter-années. */
function jours(max2024: number, max2025: number): CalendarDay[] {
  return [
    { day: '2024-03-15', value: Math.round(max2024 / 2) },
    { day: '2024-06-15', value: max2024 },
    { day: '2025-03-15', value: Math.round(max2025 / 2) },
    { day: '2025-06-15', value: max2025 },
  ]
}

const maxRendus = (racine: HTMLElement): string[] =>
  Array.from(racine.querySelectorAll('[data-testid="calendar"]')).map(
    (n) => n.getAttribute('data-max') ?? '',
  )

const zone = (container: HTMLElement, id: string) =>
  container.querySelector(`[data-testid="${id}"]`) as HTMLElement

describe('28-4.2 / Calendrier — échelle partagée', () => {
  it('AC2 — sous provider et à métrique égale, les deux colonnes reçoivent le même max, sur chacune de leurs années', () => {
    const { container } = render(
      <ComparisonScaleProvider resetKey="80021">
        <div data-testid="gauche">
          <CalendarObservationsPresentation years={ANNEES} data={jours(40, 90)} metric="obs" />
        </div>
        <div data-testid="droite">
          <CalendarObservationsPresentation years={ANNEES} data={jours(12, 25)} metric="obs" />
        </div>
      </ComparisonScaleProvider>,
    )

    // Une seule valeur pour les quatre calendriers : le partage entre colonnes, et la
    // cohérence entre années à l'intérieur d'une colonne, arrivent du même geste.
    expect(maxRendus(zone(container, 'gauche'))).toEqual(['90', '90'])
    expect(maxRendus(zone(container, 'droite'))).toEqual(['90', '90'])
  })

  it('AC3 — sous provider, deux métriques différentes ne partagent RIEN', () => {
    const { container } = render(
      <ComparisonScaleProvider resetKey="80021">
        <div data-testid="gauche">
          <CalendarObservationsPresentation years={ANNEES} data={jours(40, 90)} metric="obs" />
        </div>
        <div data-testid="droite">
          <CalendarObservationsPresentation years={ANNEES} data={jours(12, 25)} metric="especes" />
        </div>
      </ComparisonScaleProvider>,
    )

    // Des observations graduées sur un maximum d'espèces distinctes seraient une échelle
    // partagée FAUSSE — plus trompeuse que deux échelles indépendantes, parce qu'elle porte
    // la promesse que la comparaison est valide. Chaque colonne reste sur son propre max.
    expect(maxRendus(zone(container, 'gauche'))).toEqual(['90', '90'])
    expect(maxRendus(zone(container, 'droite'))).toEqual(['25', '25'])
  })

  it('AC-NEG-2 — hors provider, chaque année repart en `auto`, comme avant la story', () => {
    const { container } = render(
      <CalendarObservationsPresentation years={ANNEES} data={jours(40, 90)} metric="obs" />,
    )
    expect(maxRendus(container)).toEqual(['auto', 'auto'])
  })

  it('revue 28-4.2 — le max ne vient QUE des jours peints, années non contiguës comprises', () => {
    // Relevé en revue adverse. `data` arrive du conteneur filtré sur un INTERVALLE CONTINU
    // (`dataInRange`), alors que `years` peut être NON CONTIGU : la sélection d'années est
    // multiple. Les jours des années intermédiaires sont donc PRÉSENTS dans `data` et
    // rendus par AUCUN calendrier. S'ils entraient dans le max publié, les deux colonnes
    // se peindraient sur un dénominateur que rien à l'écran ne justifie.
    const ANNEES_TROUEES: CalendarYearWindow[] = [
      { year: 2015, from: '2015-01-01', to: '2015-12-31', isCurrent: false },
      { year: 2025, from: '2025-01-01', to: '2025-12-31', isCurrent: false },
    ]
    const avecAnneeIntermediaire: CalendarDay[] = [
      { day: '2015-06-15', value: 20 },
      { day: '2020-06-15', value: 300 }, // année NON sélectionnée : aucun calendrier ne la rend
      { day: '2025-06-15', value: 18 },
    ]
    const { container } = render(
      <ComparisonScaleProvider resetKey="80021">
        <div data-testid="gauche">
          <CalendarObservationsPresentation
            years={ANNEES_TROUEES}
            data={avecAnneeIntermediaire}
            metric="obs"
          />
        </div>
      </ComparisonScaleProvider>,
    )
    // 20, le max des jours réellement peints — jamais 300.
    expect(maxRendus(zone(container, 'gauche'))).toEqual(['20', '20'])
  })

  it('AC-NEG-2 — hors provider, `auto` même quand une seule année porte des données', () => {
    const { container } = render(
      <CalendarObservationsPresentation
        years={ANNEES}
        data={[{ day: '2025-06-15', value: 90 }]}
        metric="obs"
      />,
    )
    // L'année creuse ne doit pas hériter d'un domaine numérique : ce serait précisément le
    // changement de rendu que la story refuse de faire sur les trois surfaces de fiche.
    expect(maxRendus(container)).toEqual(['auto', 'auto'])
  })
})
