// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-fiche-espece-perimetre-sous-especes` (D6, D10, AC24) : composant de pastilles PARTAGÉ
 * par le bloc « Observations » de la fiche et par le cadre inline de `/especes`.
 *
 * Remplace `SousEspecesObservees.test.tsx` (bloc retiré) : mêmes garanties de fond : rien sans
 * sous-espèce, un lien par sous-espèce, aucun total inventé quand le catalogue est en retard : sans
 * la phrase ni les communes retirées.
 */
import React from 'react'
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { PastillesSousEspeces, pastillesDepuisCatalogue } from '../PastillesSousEspeces'
import type { SousEspecesPayload } from '@/types/fiche-espece'

const ESPECE = { cd_ref: 3741, nom_valide: 'Motacilla flava', nom_vern: 'Bergeronnette printanière' }
const CATALOGUE: SousEspecesPayload = {
  sous_especes: [
    { cd_ref: 3745, nom_valide: 'Motacilla flava flavissima', nom_vern: 'Bergeronnette flavéole', nb_obs: 672, nb_communes: 287 },
    { cd_ref: 3744, nom_valide: 'Motacilla flava flava', nom_vern: null, nb_obs: 513, nb_communes: 200 },
  ],
  groupe: { nb_obs: 14627, nb_communes: 2545 },
}

describe('pastillesDepuisCatalogue (cadre inline, D10)', () => {
  it('aucune sous-espèce ⇒ aucune pastille (le cadre ne rend rien)', () => {
    expect(pastillesDepuisCatalogue({ sous_especes: [], groupe: null }, ESPECE)).toEqual([])
  })

  it('l’espèce en tête, son compte = total du groupe − sous-espèces (même ligne du catalogue)', () => {
    const p = pastillesDepuisCatalogue(CATALOGUE, ESPECE)
    expect(p.map((x) => [x.cd_ref, x.nb_obs, x.estEspece])).toEqual([
      [3741, 13442, true],
      [3745, 672, false],
      [3744, 513, false],
    ])
  })

  it('total du groupe NULL (VM en retard) ⇒ pas de pastille espèce, jamais un chiffre inventé', () => {
    const p = pastillesDepuisCatalogue({ ...CATALOGUE, groupe: null }, ESPECE)
    expect(p.every((x) => !x.estEspece)).toBe(true)
    expect(p).toHaveLength(2)
  })
})

describe('PastillesSousEspeces : rendu', () => {
  it('lecture seule : ni choix ni phrase ni communes, un lien par sous-espèce', () => {
    const { container } = render(<PastillesSousEspeces pastilles={pastillesDepuisCatalogue(CATALOGUE, ESPECE)} />)
    expect(screen.queryByRole('radiogroup')).toBeNull()
    expect(container.textContent).not.toMatch(/com\.|communes|totalise/)
    const liens = screen.getAllByRole('link')
    expect(liens).toHaveLength(2)
    expect(liens[0].getAttribute('href')).toContain('/espece/3745')
    // L'espèce courante n'est pas un lien, elle se signale comme la page courante.
    expect(container.querySelector('[aria-current="page"]')?.textContent).toContain('Motacilla flava')
  })

  it('vide ⇒ rien n’est rendu', () => {
    const { container } = render(<PastillesSousEspeces pastilles={[]} />)
    expect(container.innerHTML).toBe('')
  })

  it('atténuation : sous-espèces non comptées, et toute pastille à 0', () => {
    render(
      <PastillesSousEspeces
        attenuerSousEspeces
        pastilles={[
          { cd_ref: 1, nom_valide: 'A a', nom_vern: null, nb_obs: 5, estEspece: true },
          { cd_ref: 2, nom_valide: 'A a b', nom_vern: null, nb_obs: 3, estEspece: false },
          { cd_ref: 3, nom_valide: 'A a c', nom_vern: null, nb_obs: 0, estEspece: false },
        ]}
      />,
    )
    const li = screen.getAllByRole('listitem')
    expect(li.map((x) => x.dataset.attenuee)).toEqual(['false', 'true', 'true'])
  })

  it('nom vernaculaire nettoyé (principal), puis scientifique en italique', () => {
    render(
      <PastillesSousEspeces
        pastilles={[{ cd_ref: 1, nom_valide: 'Motacilla flava', nom_vern: 'Bergeronnette printanière, Bergeronnette flavéole', nb_obs: 1, estEspece: true }]}
      />,
    )
    const li = screen.getByRole('listitem')
    expect(li.querySelector('.italic')?.textContent).toBe('Motacilla flava')
    expect(li.textContent).toContain('Bergeronnette printanière')
    expect(li.textContent).not.toContain('Bergeronnette flavéole')
  })
})
