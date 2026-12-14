// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-arbre-couleurs-2` (AC7, D2-6) : **« Groupe INPN : Reptiles » dans l'infobulle.**
 *
 * TaxRef ne donne aucune classe aux reptiles : l'arbre montre l'ordre `Squamata` sans inventer de
 * nœud « Reptiles » (AC9). Le mot du visiteur arrive par l'infobulle, depuis `group2_inpn`, et
 * seulement quand toutes les espèces du nœud partagent le même groupe.
 */
import React from 'react'
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { render, fireEvent, screen } from '@testing-library/react'
import IcicleRepresentation from '../IcicleRepresentation'
import RepresentationTooltip from '../RepresentationTooltip'
import { buildTreeSource } from '@/components/especes/treeSourceAdapter'
import type { EspeceCatalogue } from '@/types/espece-catalogue'

function espece(o: Partial<EspeceCatalogue>): EspeceCatalogue {
  return {
    cd_ref: 1, nom_valide: null, nom_vern: null, group1_inpn: null, group2_inpn: null,
    regne: null, phylum: null, classe: null, ordre: null, famille: null,
    cd_ref_regne: null, cd_ref_phylum: null, cd_ref_classe: null, cd_ref_ordre: null, cd_ref_famille: null,
    nb_obs: 0, nb_communes: 0,
    ...o,
  } as EspeceCatalogue
}

const HERPETO: EspeceCatalogue[] = [
  espece({ cd_ref: 1, cd_ref_sp: 1, group2_inpn: 'Amphibiens', regne: 'Animalia', phylum: 'Chordata', classe: 'Amphibia', ordre: 'Anura', famille: 'Ranidae' }),
  espece({ cd_ref: 2, cd_ref_sp: 2, group2_inpn: 'Amphibiens', regne: 'Animalia', phylum: 'Chordata', classe: 'Amphibia', ordre: 'Urodela', famille: 'Salamandridae' }),
  espece({ cd_ref: 3, cd_ref_sp: 3, group2_inpn: 'Reptiles', regne: 'Animalia', phylum: 'Chordata', ordre: 'Squamata', famille: 'Lacertidae' }),
  espece({ cd_ref: 4, cd_ref_sp: 4, group2_inpn: 'Reptiles', regne: 'Animalia', phylum: 'Chordata', ordre: 'Squamata', famille: 'Colubridae' }),
]

describe('groupeParNoeud (pur)', () => {
  const { groupeParNoeud } = buildTreeSource(HERPETO)

  it('groupe unique sous le nœud ⇒ présent', () => {
    expect(groupeParNoeud?.get('ordre:Squamata')).toBe('Reptiles')
    expect(groupeParNoeud?.get('famille:Lacertidae')).toBe('Reptiles')
    expect(groupeParNoeud?.get('classe:Amphibia')).toBe('Amphibiens')
  })

  it('groupes multiples ⇒ absent (Chordata porte Amphibiens et Reptiles)', () => {
    expect(groupeParNoeud?.has('phylum:Chordata')).toBe(false)
    expect(groupeParNoeud?.has('regne:Animalia')).toBe(false)
  })

  it('une espèce sans groupe rend le nœud muet, quel que soit l’ordre de lecture', () => {
    const sansGroupe = espece({ cd_ref: 5, regne: 'Animalia', phylum: 'Chordata', ordre: 'Squamata', famille: 'Viperidae' })
    expect(buildTreeSource([...HERPETO, sansGroupe]).groupeParNoeud?.has('ordre:Squamata')).toBe(false)
    expect(buildTreeSource([sansGroupe, ...HERPETO]).groupeParNoeud?.has('ordre:Squamata')).toBe(false)
  })
})

describe('RepresentationTooltip : la ligne Groupe INPN', () => {
  it('rendue sous le rang quand `groupe` est passé, absente sinon', () => {
    const { rerender } = render(<RepresentationTooltip name="Squamata" rang="ordre" count={2} color="#000" groupe="Reptiles" />)
    expect(screen.getByTestId('repr-tooltip-groupe').textContent).toBe('Groupe INPN : Reptiles')
    rerender(<RepresentationTooltip name="Chordata" rang="phylum" count={4} color="#000" />)
    expect(screen.queryByTestId('repr-tooltip-groupe')).toBeNull()
  })
})

describe('AC7 : l’hôte Empilement passe le groupe du nœud survolé', () => {
  let w: PropertyDescriptor | undefined
  let h: PropertyDescriptor | undefined
  beforeAll(() => {
    vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} })
    w = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientWidth')
    h = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight')
    Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 1200 })
    Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 600 })
  })
  afterAll(() => {
    vi.unstubAllGlobals()
    if (w) Object.defineProperty(HTMLElement.prototype, 'clientWidth', w)
    else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth
    if (h) Object.defineProperty(HTMLElement.prototype, 'clientHeight', h)
    else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientHeight
  })

  const cas: Array<[string, string | null]> = [
    ['ordre:Squamata', 'Groupe INPN : Reptiles'],
    ['famille:Lacertidae', 'Groupe INPN : Reptiles'],
    ['classe:Amphibia', 'Groupe INPN : Amphibiens'],
    ['phylum:Chordata', null],
  ]
  it.each(cas)('%s ⇒ %s', (cle, attendu) => {
    const { container, unmount } = render(
      <IcicleRepresentation
        source={buildTreeSource(HERPETO)}
        activeSelection={null}
        onFilterNode={vi.fn()}
        onNavigateSpecies={vi.fn()}
      />,
    )
    fireEvent.mouseEnter(container.querySelector(`[data-node-key="${cle}"]`)!, { clientX: 50, clientY: 50 })
    expect(screen.queryByTestId('repr-tooltip-groupe')?.textContent ?? null).toBe(attendu)
    unmount()
  })
})
