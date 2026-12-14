// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests ChartTooltipContent (Story 7-18 AC3, source 6-22 D9)
 *
 * Rend le tooltip partagé par tous les graphiques Nivo. Couvre :
 *  - rendu props par défaut (label + valeur + unité)
 *  - badge "Filtré"
 *  - contexte optionnel
 *  - hints d'action
 *  - mode comparaison (valeur + comparison.value + labels)
 *  - comparaison avec comparison.value = null (taxon non observé)
 *  - formatage français des nombres (toLocaleString fr-FR)
 */
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import ChartTooltipContent from '../ChartTooltipContent'
import { EXPORT_EXCLUDE_ATTR, isExcludedFromExportCapture } from '@/utils/exportCaptureFilter'

describe('ChartTooltipContent', () => {
  it("porte le marqueur d'exclusion d'export sur sa RACINE (spec-export-png-sans-infobulle)", () => {
    // Garde anti-régression : ce marqueur est ce qui tient tous les graphiques qui l'importent hors des
    // PNG exportés. Le retirer ne casse RIEN d'autre — l'infobulle réapparaîtrait silencieusement
    // dans les exports, exactement le bug d'origine. On assert le PRÉDICAT réel, pas l'attribut nu :
    // un renommage du marqueur qui oublierait le composant échouerait ici.
    const { container } = render(
      <ChartTooltipContent color="#2d5016" label="Novembre" value={8} unit="observations" />,
    )
    const root = container.firstElementChild as HTMLElement
    expect(root.hasAttribute(EXPORT_EXCLUDE_ATTR)).toBe(true)
    expect(isExcludedFromExportCapture(root)).toBe(true)
  })

  it('sans prop `surtitre`, aucun surtitre (les autres graphiques ne changent pas, backlog-noms-fr-2)', () => {
    render(<ChartTooltipContent color="#2d5016" label="Novembre" value={8} unit="observations" />)
    expect(screen.queryByTestId('chart-tooltip-surtitre')).toBeNull()
  })

  it('le surtitre se rend AU-DESSUS du libellé, romain ou italique selon la prop (D-N10, D-N11)', () => {
    const { container, rerender } = render(
      <ChartTooltipContent color="#2d5016" label="Oiseaux" value={2} unit="espèces" surtitre={{ texte: 'Aves · classe', italique: false }} />,
    )
    const surtitre = screen.getByTestId('chart-tooltip-surtitre')
    expect(surtitre.textContent).toBe('Aves · classe')
    expect(surtitre.className).not.toMatch(/\bitalic\b/)
    // Ordre de lecture : le latin, puis le nom français.
    expect(container.textContent!.indexOf('Aves · classe')).toBeLessThan(container.textContent!.indexOf('Oiseaux'))
    rerender(
      <ChartTooltipContent color="#2d5016" label="Citron" value={2} unit="obs." surtitre={{ texte: 'Gonepteryx rhamni', italique: true }} />,
    )
    expect(screen.getByTestId('chart-tooltip-surtitre').className).toMatch(/\bitalic\b/)
  })

  it('`labelItalique` met le libellé en italique (latin d’espèce sans nom français, backlog-noms-fr-4)', () => {
    const { rerender } = render(<ChartTooltipContent color="#2d5016" label="Xus yus" value={2} unit="obs." labelItalique />)
    expect(screen.getByText('Xus yus').className).toMatch(/\bitalic\b/)
    rerender(<ChartTooltipContent color="#2d5016" label="Novembre" value={2} unit="obs." />)
    expect(screen.getByText('Novembre').className).not.toMatch(/\bitalic\b/)
  })

  it('rend label + valeur + unité par défaut', () => {
    render(
      <ChartTooltipContent color="#2d5016" label="Oiseaux" value={1234} unit="observations" />,
    )
    expect(screen.getByText('Oiseaux')).toBeInTheDocument()
    // valeur formatée fr-FR (espace insécable narrow U+202F comme séparateur)
    expect(screen.getByText(/1[\s  ]234/)).toBeInTheDocument()
    expect(screen.getByText(/observations/)).toBeInTheDocument()
  })

  it('accepte value sous forme de chaîne sans tenter de la formater', () => {
    render(
      <ChartTooltipContent color="#2d5016" label="Famille" value="Turdidae" unit="" />,
    )
    expect(screen.getByText('Turdidae')).toBeInTheDocument()
  })

  it('affiche le badge "Filtré" quand isFiltered=true', () => {
    render(
      <ChartTooltipContent color="#2d5016" label="X" value={10} unit="esp" isFiltered />,
    )
    expect(screen.getByText('Filtré')).toBeInTheDocument()
  })

  it('n\'affiche pas le badge "Filtré" par défaut', () => {
    render(<ChartTooltipContent color="#2d5016" label="X" value={10} unit="esp" />)
    expect(screen.queryByText('Filtré')).not.toBeInTheDocument()
  })

  it('affiche le bloc contexte quand prop context fournie', () => {
    render(
      <ChartTooltipContent
        color="#2d5016"
        label="X"
        value={10}
        unit="esp"
        context={{ key: 'Classe', value: 'Aves' }}
      />,
    )
    expect(screen.getByText('Classe :')).toBeInTheDocument()
    expect(screen.getByText('Aves')).toBeInTheDocument()
  })

  it('affiche un badge "Filtré" sur la ligne contexte quand context.isFiltered=true (prop additive 16-4)', () => {
    render(
      <ChartTooltipContent
        color="#2d5016"
        label="Oiseaux"
        value={30}
        unit="observations"
        context={{ key: 'Année', value: '2020', isFiltered: true }}
      />,
    )
    expect(screen.getByText('Année :')).toBeInTheDocument()
    expect(screen.getByText('Filtré')).toBeInTheDocument()
  })

  it('n\'affiche pas de badge sur la ligne contexte sans context.isFiltered (rétro-compat 9 appelants)', () => {
    render(
      <ChartTooltipContent
        color="#2d5016"
        label="Oiseaux"
        value={30}
        unit="observations"
        context={{ key: 'Année', value: '2020' }}
      />,
    )
    expect(screen.getByText('Année :')).toBeInTheDocument()
    expect(screen.queryByText('Filtré')).not.toBeInTheDocument()
  })

  it('affiche les hints d\'action séparés par " • "', () => {
    render(
      <ChartTooltipContent
        color="#2d5016"
        label="X"
        value={10}
        unit="esp"
        actions={['Clic pour filtrer', 'Double-clic pour reset']}
      />,
    )
    expect(
      screen.getByText('Clic pour filtrer • Double-clic pour reset'),
    ).toBeInTheDocument()
  })

  it('n\'affiche pas le bloc actions quand le tableau est vide', () => {
    const { container } = render(
      <ChartTooltipContent color="#2d5016" label="X" value={10} unit="esp" actions={[]} />,
    )
    // Pas de bordure-top (actions = séparateur)
    expect(container.querySelectorAll('[style*="border-top"]').length).toBe(0)
  })

  describe('mode comparaison', () => {
    it('affiche value et comparison.value avec libellés territoires', () => {
      render(
        <ChartTooltipContent
          color="#2d5016"
          label="Merle noir"
          value={120}
          unit="obs"
          comparison={{ value: 80, territoireLabel: 'Amiens' }}
          currentTerritoireLabel="Laon"
        />,
      )
      expect(screen.getByText(/120/)).toBeInTheDocument()
      expect(screen.getByText(/80/)).toBeInTheDocument()
      expect(screen.getByText(/← Laon/)).toBeInTheDocument()
      expect(screen.getByText(/← Amiens/)).toBeInTheDocument()
    })

    it('affiche "Non observé" quand comparison.value === null', () => {
      render(
        <ChartTooltipContent
          color="#2d5016"
          label="Pie-grièche"
          value={5}
          unit="obs"
          comparison={{ value: null, territoireLabel: 'Laon' }}
          currentTerritoireLabel="Amiens"
        />,
      )
      expect(screen.getByText(/Non observé/)).toBeInTheDocument()
      expect(screen.getByText(/← Laon/)).toBeInTheDocument()
    })

    it('affiche le noValueLabel custom quand comparison.value === null (ex: "Hors top 10")', () => {
      render(
        <ChartTooltipContent
          color="#2d5016"
          label="Anatidae"
          value={3}
          unit="(rang)"
          comparison={{ value: null, territoireLabel: 'Amiens', noValueLabel: 'Hors top 10' }}
          currentTerritoireLabel="Abbeville"
        />,
      )
      expect(screen.getByText(/Hors top 10/)).toBeInTheDocument()
      expect(screen.queryByText(/Non observé/)).not.toBeInTheDocument()
      expect(screen.getByText(/← Amiens/)).toBeInTheDocument()
    })

    it('ignore noValueLabel quand comparison.value est un nombre', () => {
      render(
        <ChartTooltipContent
          color="#2d5016"
          label="Anatidae"
          value={3}
          unit="(rang)"
          comparison={{ value: 7, territoireLabel: 'Amiens', noValueLabel: 'Hors top 10' }}
          currentTerritoireLabel="Abbeville"
        />,
      )
      expect(screen.queryByText(/Hors top 10/)).not.toBeInTheDocument()
      expect(screen.getByText(/← Amiens/)).toBeInTheDocument()
    })
  })
})
