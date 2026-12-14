// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bandeau-4-accordeon-sections` (AC1, AC5) : la fiche en disposition `lateral` rend
 * par sections même avec `titres: 'sommaire'`, et l'accordéon actif ne monte que les sections déjà
 * ouvertes, n'en montre qu'une, et laisse les groupes de racine à leur rang.
 */
import React, { useEffect } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render } from '@testing-library/react'
import GroupesFichePage from '../GroupesFichePage'
import { FicheStoreProvider } from '@/store/FicheStoreProvider'
import { RenduStatFicheProvider, type RenduStatFiche } from '@/contexts/RenduStatFicheContext'
import { PreviewProvider } from '@/components/PreviewProvider'
import { affichageFicheDeTest } from '@/test/dispositifFixture'
import type { Bloc } from '@/lib/layoutMonde'
import type { AccordeonPage } from '@/hooks/useAccordeonSections'

const BLOCS: readonly Bloc[] = [
  { type: 'stat', cle: 'fiche.kpi' },
  { type: 'section', id: 'sec-saisons', titre: 'Saisons', blocs: [{ type: 'stat', cle: 'phenologie' }] },
  { type: 'section', id: 'sec-calendrier', titre: 'Calendrier', blocs: [{ type: 'stat', cle: 'calendarObs' }] },
  { type: 'section', id: 'sec-carte001', titre: 'Carte', blocs: [{ type: 'stat', cle: 'fiche.map' }] },
]
const STATS = ['fiche.kpi', 'phenologie', 'calendarObs', 'fiche.map']

const montages = new Map<string, number>()
function Compteur({ cle }: { cle: string }) {
  useEffect(() => {
    montages.set(cle, (montages.get(cle) ?? 0) + 1)
  }, [cle])
  return <div data-testid={`carte-${cle}`} />
}
const RENDU: RenduStatFiche = { renderStat: (k) => <Compteur cle={k} />, ecartees: new Set() }

function accordeon(montees: readonly string[], ouverte: string): AccordeonPage {
  return {
    actif: true,
    interrupteur: false,
    uneALaFois: true,
    ouverte,
    ligneChangement: null,
    ligneImpression: null,
    doitMonter: (id) => montees.includes(id) || id === ouverte,
    estVisible: (id) => id === ouverte,
    voisines: () => ({ precedente: null, suivante: null }),
    ouvrirParGeste: vi.fn(),
    basculerInterrupteur: vi.fn(),
    envelopperBascule: (b) => b,
  }
}

function Arbre({ acc, disposition }: { acc?: AccordeonPage; disposition: 'classique' | 'lateral' }) {
  const affichage = React.useMemo(() => {
    const a = affichageFicheDeTest('espece', BLOCS, 'sommaire')
    return { ...a, monde: { ...a.monde, presentation: { ...a.monde.presentation, disposition } } }
  }, [disposition])
  return (
    <PreviewProvider valeur="brouillon">
      <FicheStoreProvider statsOrder={[...STATS]} visibleStats={Object.fromEntries(STATS.map((k) => [k, true]))}>
        <RenduStatFicheProvider value={RENDU}>
          <GroupesFichePage affichage={affichage} editoriaux={[]} pilotables={new Set(STATS)} allumees={new Set(STATS)} rendreHorsGrille={() => null} accordeon={acc} />
        </RenduStatFicheProvider>
      </FicheStoreProvider>
    </PreviewProvider>
  )
}

const groupe = (c: HTMLElement, id: string) =>
  Array.from(c.querySelectorAll<HTMLElement>('[data-groupe-page]')).find((n) => n.getAttribute('data-groupe-page') === id) ?? null

beforeEach(() => montages.clear())

describe('GroupesFichePage en disposition lateral', () => {
  it('AC1 : par sections même avec titres « sommaire »', () => {
    const { container } = render(<Arbre disposition="lateral" />)
    expect(groupe(container, 'sec-saisons')).not.toBeNull()
  })

  it('AC5 : seule la section ouverte est visible ; jamais ouverte, pas montée ; racine montée', () => {
    const { container } = render(<Arbre disposition="lateral" acc={accordeon(['sec-calendrier'], 'sec-saisons')} />)
    expect(groupe(container, 'sec-saisons')!.hidden).toBe(false)
    expect(groupe(container, 'sec-calendrier')!.hidden).toBe(true)
    expect(groupe(container, 'sec-carte001')).toBeNull()
    expect(montages.get('fiche.map')).toBeUndefined()
    expect(montages.get('fiche.kpi')).toBe(1)
    expect(groupe(container, 'sec-saisons')!.id).toBe('accordeon-sec-saisons')
  })
})
