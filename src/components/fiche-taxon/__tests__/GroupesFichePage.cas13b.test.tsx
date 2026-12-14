// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le flux d'une fiche en mode page, cas limites (story
 * `backlog-sommaire-13b-titres-dans-la-page-cas-limites`) : section indisponible (AC2, R7-2), cas 2
 * et cas 3 avec les éditoriaux (AC3, AC4, AC8), groupe de racine (AC5), KPI de fiche selon son
 * placement (AC9), données limitées (AC10).
 *
 * Le binding est remplacé par un fournisseur de test (`RenduStatFicheProvider`), comme dans
 * `GroupesFichePage.test.tsx`. ⚠️ jsdom n'applique pas `:has()` : on prouve l'éligibilité au masquage
 * (`data-groupe-masquable`), le masquage réel est au navigateur.
 */
import React from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import GroupesFichePage from '../GroupesFichePage'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import { RenduStatFicheProvider, type RenduStatFiche } from '@/contexts/RenduStatFicheContext'
import { PreviewProvider } from '@/components/PreviewProvider'
import { affichageFicheDeTest } from '@/test/dispositifFixture'
import type { Bloc } from '@/lib/layoutMonde'

const RENDU: RenduStatFiche = { renderStat: (k) => <div data-testid={`carte-${k}`} />, ecartees: new Set() }

interface Options {
  blocs: readonly Bloc[]
  statsOrder: string[]
  pilotables?: ReadonlySet<string>
  editoriaux?: readonly string[]
  rendu?: RenduStatFiche | null
  repli?: React.ReactNode
  /** L'éditorial rend `null` (route vide, `cd_ref` absent) : aucun nœud. */
  editorialNul?: boolean
}

function monter({ blocs, statsOrder, pilotables, editoriaux = [], rendu = RENDU, repli, editorialNul = false }: Options) {
  const affichage = affichageFicheDeTest('espece', blocs, 'page')
  return render(
    <PreviewProvider valeur="brouillon">
      <FicheStoreProvider statsOrder={statsOrder} visibleStats={Object.fromEntries(statsOrder.map((k) => [k, true]))}>
        <RenduStatFicheProvider value={rendu}>
          <GroupesFichePage
            affichage={affichage}
            editoriaux={editoriaux}
            pilotables={pilotables ?? new Set(statsOrder)}
            allumees={new Set(statsOrder)}
            rendreHorsGrille={(k) => (editorialNul ? null : <div data-testid={`editorial-${k}`} />)}
            repli={repli}
          />
        </RenduStatFicheProvider>
      </FicheStoreProvider>
    </PreviewProvider>,
  )
}

const section = (id: string, titre: string, cles: string[], extra: Record<string, unknown> = {}): Bloc =>
  ({ type: 'section', id, titre, blocs: cles.map((cle) => ({ type: 'stat', cle })), ...extra }) as Bloc
const groupe = (c: HTMLElement, id: string) => c.querySelector(`[data-groupe-page="${id}"]`) as HTMLElement | null
const pilulesDe = (el: HTMLElement) => Array.from(el.querySelectorAll('[data-testid="sommaire-pilule"]')).map((p) => p.getAttribute('data-stat-key'))

describe('AC2, cas 1 et R7-2 : une section indisponible sur cette fiche', () => {
  it('n’est pas rendue, et ses graphiques n’apparaissent nulle part, ni carte ni pilule', () => {
    const blocs = [section('sec-saisons', 'Saisons', ['phenologie']), section('sec-taxon', 'Taxon seul', ['calendarObs'], { disponibilite: 'taxon' })]
    const { container } = monter({ blocs, statsOrder: ['phenologie', 'calendarObs'] })
    expect(groupe(container, 'sec-taxon')).toBeNull()
    expect(screen.queryByTestId('carte-calendarObs')).toBeNull()
    expect(pilulesDe(container)).not.toContain('calendarObs')
    // Jamais absorbés par un groupe de racine.
    expect(container.querySelector('[data-groupe-page^="racine:"]')).toBeNull()
  })
})

describe('AC3, AC4, AC8 : sections vides et éditoriaux', () => {
  const BLOCS = [
    section('sec-saisons', 'Saisons', ['phenologie', 'fiche.capsule', 'radialBarPheno']),
    section('sec-calendrier', 'Calendrier', ['calendarObs', 'fiche.map']),
    section('sec-savoir', 'Savoir', ['fiche.apropos']),
  ]
  const EDITORIAUX = ['fiche.capsule', 'fiche.apropos']
  const PILOTABLES = new Set(['phenologie', 'radialBarPheno', 'calendarObs', 'fiche.map'])

  it('tout éteint : la ligne « Aucune statistique affichée » ; jamais sous une section allumée', () => {
    const { container } = monter({ blocs: BLOCS, statsOrder: ['phenologie', 'radialBarPheno'], pilotables: PILOTABLES, editoriaux: EDITORIAUX })
    const calendrier = groupe(container, 'sec-calendrier')!
    expect(calendrier.querySelector('[data-ligne-aucune-statistique]')?.textContent).toBe('Aucune statistique affichée')
    expect(pilulesDe(calendrier)).toEqual(['calendarObs', 'fiche.map'])
    expect(groupe(container, 'sec-saisons')!.querySelector('[data-ligne-aucune-statistique]')).toBeNull()
  })

  it('un éditorial rendu suffit à écarter la ligne, même graphiques éteints', () => {
    const { container } = monter({ blocs: BLOCS, statsOrder: ['calendarObs'], pilotables: PILOTABLES, editoriaux: EDITORIAUX })
    const saisons = groupe(container, 'sec-saisons')!
    expect(saisons.querySelector('[data-ligne-aucune-statistique]')).toBeNull()
    expect(within(saisons).getByTestId('editorial-fiche.capsule')).toBeTruthy()
  })

  it('une section d’éditoriaux seuls est éligible au masquage, jamais lue comme vide tant qu’un éditorial rend', () => {
    const { container } = monter({ blocs: BLOCS, statsOrder: [], pilotables: PILOTABLES, editoriaux: EDITORIAUX })
    const savoir = groupe(container, 'sec-savoir')!
    expect(savoir.hasAttribute('data-groupe-masquable')).toBe(true)
    // Le bloc de l'éditorial est un item non vide de la grille : la règle CSS ne cache rien.
    const items = Array.from(savoir.querySelectorAll('[data-groupe-affiche] > *'))
    expect(items.some((n) => n.childNodes.length > 0)).toBe(true)
  })

  it('un éditorial qui rend `null` ne dépose aucun item : la section éligible n’a plus rien à montrer', () => {
    const { container } = monter({ blocs: BLOCS, statsOrder: [], pilotables: PILOTABLES, editoriaux: EDITORIAUX, editorialNul: true })
    const savoir = groupe(container, 'sec-savoir')!
    expect(savoir.hasAttribute('data-groupe-masquable')).toBe(true)
    expect(savoir.querySelectorAll('[data-groupe-affiche] > :not(:empty)')).toHaveLength(0)
  })

  it('A allumée sans données, B éteinte : jamais éligible au masquage (B serait irrattrapable)', () => {
    const rendu: RenduStatFiche = { renderStat: () => null, ecartees: new Set(['calendarObs']) }
    const { container } = monter({ blocs: BLOCS, statsOrder: ['calendarObs'], pilotables: PILOTABLES, editoriaux: EDITORIAUX, rendu })
    const calendrier = groupe(container, 'sec-calendrier')!
    expect(calendrier.hasAttribute('data-groupe-masquable')).toBe(false)
    expect(calendrier.querySelector('[data-ligne-aucune-statistique]')).toBeNull()
    expect(pilulesDe(calendrier)).toEqual(['calendarObs', 'fiche.map'])
  })
})

describe('AC5 : groupe de racine tout éteint', () => {
  it('reste rendu avec ses pilules, sans la ligne du cas 3', () => {
    const blocs = [{ type: 'stat', cle: 'phenologie' } as Bloc, section('sec-calendrier', 'Calendrier', ['calendarObs'])]
    const { container } = monter({ blocs, statsOrder: ['calendarObs'], pilotables: new Set(['phenologie', 'calendarObs']) })
    const racine = groupe(container, 'racine:phenologie')!
    expect(pilulesDe(racine)).toEqual(['phenologie'])
    expect(racine.querySelector('[data-ligne-aucune-statistique]')).toBeNull()
  })
})

describe('AC9 : le KPI de fiche', () => {
  const BLOCS = [section('sec-chiffres', 'Chiffres', ['fiche.kpi', 'phenologie'])]

  it('`flux` : un bloc comme les autres, dans son groupe, avec sa pilule', () => {
    const { container } = monter({ blocs: BLOCS, statsOrder: ['fiche.kpi', 'phenologie'] })
    const chiffres = groupe(container, 'sec-chiffres')!
    expect(within(chiffres).getByTestId('carte-fiche.kpi')).toBeTruthy()
    expect(pilulesDe(chiffres)).toContain('fiche.kpi')
  })

  it('épinglé : ni dans un groupe, ni en pilule (la fiche le retire de ses pilotables et le binding l’écarte)', () => {
    const rendu: RenduStatFiche = { renderStat: (k) => <div data-testid={`carte-${k}`} />, ecartees: new Set(['fiche.kpi']) }
    const { container } = monter({ blocs: BLOCS, statsOrder: ['fiche.kpi', 'phenologie'], pilotables: new Set(['phenologie']), rendu })
    expect(screen.queryByTestId('carte-fiche.kpi')).toBeNull()
    expect(pilulesDe(container)).toEqual(['phenologie'])
  })
})

describe('AC10 : données limitées (binding inerte)', () => {
  const BLOCS = [
    section('sec-presentation', 'Présentation', ['fiche.capsule']),
    section('sec-saisons', 'Saisons', ['phenologie', 'radialBarPheno']),
    section('sec-mixte', 'Mixte', ['calendarObs', 'fiche.apropos']),
  ]
  const EDITORIAUX = ['fiche.capsule', 'fiche.apropos']
  const REPLI = <p data-testid="repli">Données limitées</p>

  it('le repli prend la place de la première section analytique, une fois', () => {
    const { container } = monter({ blocs: BLOCS, statsOrder: ['phenologie', 'radialBarPheno', 'calendarObs'], pilotables: new Set(), editoriaux: EDITORIAUX, rendu: null, repli: REPLI })
    expect(screen.getAllByTestId('repli')).toHaveLength(1)
    const repli = screen.getByTestId('repli')
    const presentation = groupe(container, 'sec-presentation')!
    expect(presentation.compareDocumentPosition(repli) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(repli.compareDocumentPosition(groupe(container, 'sec-mixte')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('une section toute analytique n’est pas rendue ; une section avec éditorial garde titre et éditorial', () => {
    const { container } = monter({ blocs: BLOCS, statsOrder: ['phenologie', 'radialBarPheno', 'calendarObs'], pilotables: new Set(), editoriaux: EDITORIAUX, rendu: null, repli: REPLI })
    expect(groupe(container, 'sec-saisons')).toBeNull()
    const mixte = groupe(container, 'sec-mixte')!
    expect(within(mixte).getByRole('heading', { level: 2, name: 'Mixte' })).toBeTruthy()
    expect(within(mixte).getByTestId('editorial-fiche.apropos')).toBeTruthy()
    expect(within(mixte).queryByTestId('carte-calendarObs')).toBeNull()
  })

  it('aucune pilule, aucune ligne du cas 3', () => {
    const { container } = monter({ blocs: BLOCS, statsOrder: [], pilotables: new Set(), editoriaux: EDITORIAUX, rendu: null, repli: REPLI })
    expect(container.querySelectorAll('[data-testid="sommaire-pilule"]')).toHaveLength(0)
    expect(container.querySelectorAll('[data-ligne-aucune-statistique]')).toHaveLength(0)
  })

  it('sans aucune section analytique, le repli passe avant le premier groupe', () => {
    const blocs = [section('sec-presentation', 'Présentation', ['fiche.capsule'])]
    const { container } = monter({ blocs, statsOrder: [], pilotables: new Set(), editoriaux: ['fiche.capsule'], rendu: null, repli: REPLI })
    expect(screen.getByTestId('repli').compareDocumentPosition(groupe(container, 'sec-presentation')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})
