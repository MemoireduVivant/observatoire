// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le flux d'une fiche en mode « titres dans la page » (story
 * `backlog-sommaire-13a-titres-dans-la-page-rendu`, AC7, AC9, AC11, AC12, AC14, AC15, AC18) : le
 * composant de groupes partagé par les deux explorables, nourri par le contexte de rendu du binding.
 *
 * Le binding est remplacé par un fournisseur de test (`RenduStatFicheProvider`) : ce qui est prouvé
 * ici est le contrat du composant de groupes (une grille par groupe, éditoriaux à leur rang, pilules,
 * « Tout effacer », clés stables). Le binding lui-même est couvert par `FicheExplorable.modePage13a`.
 */
import React, { useEffect } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, render, screen, within, fireEvent } from '@testing-library/react'
import GroupesFichePage from '../GroupesFichePage'
import { FicheStoreProvider, useFicheStoreApi } from '@/store/FicheStoreProvider'
import { RenduStatFicheProvider, type RenduStatFiche } from '@/contexts/RenduStatFicheContext'
import { PreviewProvider } from '@/components/PreviewProvider'
import { affichageFicheDeTest } from '@/test/dispositifFixture'
import { ficheVisuLabel } from '@/lib/fiches/registry'
import type { Bloc } from '@/lib/layoutMonde'
import type { FicheStore } from '@/store/ficheStore'
import { TitreBloc } from '@/contexts/NiveauTitreContext'

const BLOCS: readonly Bloc[] = [
  { type: 'stat', cle: 'fiche.kpi' },
  {
    type: 'section',
    id: 'sec-saisons',
    titre: 'Saisons',
    blocs: [{ type: 'stat', cle: 'phenologie' }, { type: 'stat', cle: 'fiche.capsule' }, { type: 'stat', cle: 'radialBarPheno' }],
  },
  { type: 'section', id: 'sec-calendrier', titre: 'Calendrier', blocs: [{ type: 'stat', cle: 'calendarObs' }, { type: 'stat', cle: 'fiche.map' }] },
]
const STATS = ['fiche.kpi', 'phenologie', 'radialBarPheno', 'calendarObs', 'fiche.map']
const EDITORIAUX: readonly string[] = ['fiche.capsule']
const PILOTABLES: ReadonlySet<string> = new Set(STATS)

/** Compteur de montage : un nœud monté une fois garde son compte à 1, quoi qu'il arrive ailleurs. */
const montages = new Map<string, number>()
function Compteur({ cle }: { cle: string }) {
  useEffect(() => {
    montages.set(cle, (montages.get(cle) ?? 0) + 1)
  }, [cle])
  return <div data-testid={`carte-${cle}`} />
}

const RENDU: RenduStatFiche = { renderStat: (k) => <Compteur cle={k} />, ecartees: new Set() }

function Capte({ onApi }: { onApi: (api: FicheStore) => void }) {
  onApi(useFicheStoreApi())
  return null
}

let api: FicheStore

/** Un bloc hors grille titré comme les blocs de fiche (`TitreBloc`), pour le plan des titres. */
function BlocTitre({ cle }: { cle: string }) {
  return (
    <>
      <Compteur cle={cle} />
      <TitreBloc>{`Titre ${cle}`}</TitreBloc>
      <TitreBloc decalage={1}>{`Sous-titre ${cle}`}</TitreBloc>
    </>
  )
}

function Arbre({ rendu, repli, blocs = BLOCS, editoriaux = EDITORIAUX }: { rendu: RenduStatFiche | null; repli?: React.ReactNode; blocs?: readonly Bloc[]; editoriaux?: readonly string[] }) {
  const affichage = React.useMemo(() => affichageFicheDeTest('espece', blocs, 'page'), [blocs])
  return (
    <PreviewProvider valeur="brouillon">
      <FicheStoreProvider statsOrder={[...STATS]} visibleStats={Object.fromEntries(STATS.map((k) => [k, true]))}>
        <Capte onApi={(a) => { api = a }} />
        <RenduStatFicheProvider value={rendu}>
          <GroupesFichePage
            affichage={affichage}
            editoriaux={editoriaux}
            pilotables={PILOTABLES}
            allumees={new Set(STATS)}
            rendreHorsGrille={(k) => <BlocTitre cle={k} />}
            repli={repli}
          />
        </RenduStatFicheProvider>
      </FicheStoreProvider>
    </PreviewProvider>
  )
}

const grilles = (c: HTMLElement) => [...c.querySelectorAll('[data-groupe-affiche]')]
const ordreDe = (grille: Element) => [...grille.querySelectorAll('[data-testid^="carte-"]')].map((n) => n.getAttribute('data-testid')!.slice('carte-'.length))

beforeEach(() => {
  montages.clear()
})

describe('AC9, AC15 : une grille par groupe, éditoriaux à leur rang', () => {
  it('trois groupes, une grille chacun, dans l’ordre du layout ; l’éditorial suit la paire de `half`', () => {
    const { container } = render(<Arbre rendu={RENDU} />)
    const g = grilles(container)
    expect(g.map((n) => n.getAttribute('data-groupe-affiche'))).toEqual(['racine:fiche.kpi', 'sec-saisons', 'sec-calendrier'])
    expect(ordreDe(g[0])).toEqual(['fiche.kpi'])
    // H1, ED, H2 → H1, H2, ED : la paire de `half` se fait face, l'éditorial passe après.
    expect(ordreDe(g[1])).toEqual(['phenologie', 'radialBarPheno', 'fiche.capsule'])
    expect(ordreDe(g[2])).toEqual(['calendarObs', 'fiche.map'])
  })

  it('les `half` appariés en demi-largeur, l’éditorial et les `full` en pleine largeur', () => {
    const { container } = render(<Arbre rendu={RENDU} />)
    const conteneur = (cle: string) => screen.getByTestId(`carte-${cle}`).parentElement!
    expect(conteneur('phenologie').className).toMatch(/^col-span-1 empty:hidden$/)
    expect(conteneur('radialBarPheno').className).toMatch(/^col-span-1 empty:hidden$/)
    expect(conteneur('fiche.capsule').className).toContain('lg:col-span-2')
    expect(conteneur('calendarObs').className).toContain('lg:col-span-2')
    // Les éditoriaux ne portent pas `data-visu` (ce ne sont pas des cartes de grille).
    expect(conteneur('fiche.capsule').hasAttribute('data-visu')).toBe(false)
    expect(container.querySelectorAll('[data-pile-cadres]').length).toBe(3)
  })

  it('un `h2` par section, aucun pour le groupe sans titre en tête de page', () => {
    render(<Arbre rendu={RENDU} />)
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Saisons', 'Calendrier'])
  })
})

describe('AC14 : binding inerte (contexte `null`)', () => {
  it('les sections à éditorial et leurs éditoriaux restent, aucune carte de grille, repli une fois avant le premier groupe', () => {
    const { container } = render(<Arbre rendu={null} repli={<p data-testid="repli">Données limitées</p>} />)
    expect(container.querySelectorAll('[data-visu]').length).toBe(0)
    expect(screen.getByTestId('carte-fiche.capsule')).toBeTruthy()
    // Story 13b (AC10) : « Calendrier », toute analytique, n'est plus rendue sous données limitées
    // (position provisoire de la 13a remplacée) ; le repli est au premier groupe analytique, ici le premier.
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Saisons'])
    expect(screen.getAllByTestId('repli')).toHaveLength(1)
    const premierGroupe = container.querySelector('[data-groupe-page]')!
    expect(screen.getByTestId('repli').compareDocumentPosition(premierGroupe) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('passer d’inerte à actif ne remonte pas l’éditorial (la position ne dépend pas de l’état)', () => {
    const { rerender } = render(<Arbre rendu={null} />)
    expect(montages.get('fiche.capsule')).toBe(1)
    rerender(<Arbre rendu={RENDU} />)
    rerender(<Arbre rendu={null} />)
    expect(montages.get('fiche.capsule')).toBe(1)
  })
})

describe('AC7 : « Tout effacer » consomme `masquerStats`', () => {
  it('un appel, les clés pilotables du groupe dans l’ordre des pilules, rien d’autre', () => {
    render(<Arbre rendu={RENDU} />)
    const espion = vi.fn()
    act(() => api.setState({ masquerStats: espion }))
    fireEvent.click(screen.getByRole('button', { name: 'Tout effacer les statistiques de la section Saisons' }))
    expect(espion).toHaveBeenCalledTimes(1)
    // L'éditorial n'est pas pilotable : il n'a ni pilule ni place dans l'appel.
    expect(espion).toHaveBeenCalledWith(['phenologie', 'radialBarPheno'])
  })

  it('sur le vrai store : le groupe s’éteint, les autres groupes ne bougent pas', () => {
    render(<Arbre rendu={RENDU} />)
    fireEvent.click(screen.getByRole('button', { name: 'Tout effacer les statistiques de la section Saisons' }))
    expect(api.getState().statsOrder).toEqual(['fiche.kpi', 'calendarObs', 'fiche.map'])
  })
})

describe('AC11, AC12 : couverture des pilules, noms distincts', () => {
  it('chaque clé pilotable a exactement une pilule dans la page', () => {
    render(<Arbre rendu={RENDU} />)
    // Story `backlog-sommaire-17` : la pilule masquée porte un « + » `aria-hidden`, hors du nom.
    const noms = screen.getAllByTestId('sommaire-pilule').map((b) => b.querySelector(':scope > :not([aria-hidden="true"])')?.textContent)
    expect([...noms].sort()).toEqual([...PILOTABLES].map(ficheVisuLabel).sort())
  })

  it('les noms des rangées et des boutons sont distincts sur toute la page', () => {
    render(<Arbre rendu={RENDU} />)
    const groupes = screen.getAllByRole('group').map((g) => g.getAttribute('aria-label'))
    const boutons = screen.getAllByRole('button', { name: /^Tout effacer/ }).map((b) => b.getAttribute('aria-label'))
    expect(new Set(groupes).size).toBe(groupes.length)
    expect(new Set(boutons).size).toBe(boutons.length)
    expect(groupes[0]).toMatch(/^Autres statistiques, avant la section Saisons, /)
    expect(within(screen.getByRole('group', { name: /^Statistiques de la section Calendrier/ })).getAllByTestId('sommaire-pilule')).toHaveLength(2)
  })
})

describe('AC18 : pas de remontage gratuit', () => {
  it('masquer un graphique d’un groupe ne remonte ni les autres groupes, ni l’éditorial, ni la carte', () => {
    render(<Arbre rendu={RENDU} />)
    act(() => api.getState().toggleStat('calendarObs'))
    expect(screen.queryByTestId('carte-calendarObs')).toBeNull()
    for (const cle of ['fiche.kpi', 'phenologie', 'radialBarPheno', 'fiche.capsule', 'fiche.map']) expect(montages.get(cle)).toBe(1)
  })

  it('« Tout effacer » d’un groupe ne remonte rien ailleurs', () => {
    render(<Arbre rendu={RENDU} />)
    fireEvent.click(screen.getByRole('button', { name: 'Tout effacer les statistiques de la section Saisons' }))
    for (const cle of ['fiche.kpi', 'calendarObs', 'fiche.map', 'fiche.capsule']) expect(montages.get(cle)).toBe(1)
  })
})

describe('AC13 : plan des titres', () => {
  it('un bloc titré dans une section passe en h3 (sous-titre h4) ; hors section, il reste en h2', () => {
    const blocs: readonly Bloc[] = [
      { type: 'section', id: 'sec-savoir', titre: 'Savoir', blocs: [{ type: 'stat', cle: 'fiche.capsule' }] },
      { type: 'stat', cle: 'fiche.apropos' },
    ]
    render(<Arbre rendu={RENDU} blocs={blocs} editoriaux={['fiche.capsule', 'fiche.apropos']} />)
    const balise = (nom: string) => screen.getByRole('heading', { name: nom }).tagName
    expect(balise('Savoir')).toBe('H2')
    expect(balise('Titre fiche.capsule')).toBe('H3')
    expect(balise('Sous-titre fiche.capsule')).toBe('H4')
    // Le groupe sans titre qui suit une section porte son `h2` masqué ; ses blocs gardent le niveau 2.
    // (Deux ici : la suite de racine, puis `racine:fin` qui reçoit les stats hors layout.)
    expect(screen.getAllByRole('heading', { name: 'Autres statistiques' }).map((h) => h.tagName)).toEqual(['H2', 'H2'])
    expect(balise('Titre fiche.apropos')).toBe('H2')
  })

  it('l’en-tête porte `data-section-entete`, lu par `getAttribute`', () => {
    const { container } = render(<Arbre rendu={RENDU} />)
    expect([...container.querySelectorAll('[data-section-entete]')].map((n) => n.getAttribute('data-section-entete'))).toEqual(['racine:fiche.kpi', 'sec-saisons', 'sec-calendrier'])
  })
})

describe('AC20 : le compte est annoncé dans le nom de la rangée', () => {
  it('« Statistiques de la section Calendrier, 2 statistiques affichées »', () => {
    render(<Arbre rendu={RENDU} />)
    expect(screen.getByRole('group', { name: 'Statistiques de la section Calendrier, 2 statistiques affichées' })).toBeTruthy()
  })
})
