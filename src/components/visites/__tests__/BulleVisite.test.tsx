// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-6-v2-herpeto` (D6-4, AC3) : le bouton qui navigue, dans la bulle.
 * Story `backlog-visites-8-habillage` (D8-4, AC4 à AC6) : le pied, au style de l'infobulle.
 */
import { describe, it, expect, vi } from 'vitest'
import fs from 'fs'
import path from 'path'
import { fireEvent, render, screen } from '@testing-library/react'
import { BulleVisiteContenu } from '../BulleVisite'
import type { BulleVisite } from '@/lib/visites/rendu'
import { LIBELLE_RECOMMENCER } from '@/lib/visites/constantes'
import { stripComments } from '../../../test/stripComments'

const BULLE: BulleVisite = {
  etapeId: '2.8a', titre: 'Revenez.', introuvable: false, boutonJaiVu: null, bouton: 'Revenir aux espèces vulnérables',
  relance: false, geste: true, gesteParEtiquette: false, numero: 10, total: 13,
}
const rappelsDe = () => ({ passer: vi.fn(), quitter: vi.fn(), jaiVu: vi.fn() })

describe('visites · bulle, bouton de navigation (backlog-visites-6-v2-herpeto, AC3)', () => {
  it('le bouton est rendu avec son libellé et appelle son rappel ; « Passer » et « Quitter » restent', () => {
    const bouton = vi.fn()
    render(<BulleVisiteContenu bulle={BULLE} rappels={{ ...rappelsDe(), bouton }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Revenir aux espèces vulnérables' }))
    expect(bouton).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Passer' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Quitter' })).toBeTruthy()
  })

  it('sans bouton déclaré : aucun bouton de navigation', () => {
    render(<BulleVisiteContenu bulle={{ ...BULLE, bouton: null }} rappels={rappelsDe()} />)
    expect(screen.queryByRole('button', { name: 'Revenir aux espèces vulnérables' })).toBeNull()
  })
})

describe('visites · bulle, le pied (backlog-visites-8-habillage, D8-4, AC5, AC6)', () => {
  it('AC5 : le contenu avant le pied ; un seul conteneur porte tous les boutons, « Passer » compris', () => {
    const { container } = render(
      <BulleVisiteContenu
        bulle={{ ...BULLE, bouton: null, boutonJaiVu: 'jaiVu', contenu: () => <span data-testid="contenu">x</span> }}
        rappels={{ ...rappelsDe(), recommencer: vi.fn() }}
      />,
    )
    const pieds = container.querySelectorAll('[data-visite-pied]')
    expect(pieds).toHaveLength(1)
    const boutons = Array.from(container.querySelectorAll('button'))
    expect(boutons.every((b) => pieds[0].contains(b))).toBe(true)
    expect(boutons.map((b) => b.textContent)).toEqual(['Visiteur suivant', 'Quitter', 'Passer', 'J’ai vu'])
    const contenu = screen.getByTestId('contenu')
    expect(contenu.compareDocumentPosition(pieds[0]) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    // Le compteur a quitté le pied pour le surtitre (posé par l'adaptateur).
    expect(container.textContent).not.toMatch(/Étape \d+ sur/)
  })

  it('AC6 : « Visiteur suivant » a pour nom accessible « Recommencer pour le visiteur suivant »', () => {
    const recommencer = vi.fn()
    render(<BulleVisiteContenu bulle={BULLE} rappels={{ ...rappelsDe(), recommencer }} />)
    const b = screen.getByRole('button', { name: LIBELLE_RECOMMENCER })
    expect(b.textContent).toBe('Visiteur suivant')
    fireEvent.click(b)
    expect(recommencer).toHaveBeenCalledTimes(1)
  })

  it('« J’ai vu » garde son libellé', () => {
    render(<BulleVisiteContenu bulle={{ ...BULLE, bouton: null, boutonJaiVu: 'jaiVu' }} rappels={rappelsDe()} />)
    expect(screen.getByRole('button', { name: 'J’ai vu' })).toBeTruthy()
  })
})

// AC4 : la bulle, son adaptateur et sa surcharge ne portent aucune couleur en dur (hexadécimale,
// `rgb(`, `hsl(`, fond blanc). Les gris d'atténuation viennent de la palette Tailwind, comme ailleurs.
describe('visites · aucune couleur en dur dans la bulle (backlog-visites-8-habillage, AC4)', () => {
  const COULEUR_EN_DUR = /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(|\bbg-white\b/i
  const FICHIERS = ['driverSurcharge.css', 'BulleVisite.tsx', 'renduDriver.ts']
  const lire = (f: string) => stripComments(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'))

  it.each(FICHIERS)('`%s` : aucune couleur en dur', (f) => {
    const fautes = lire(f).split('\n').filter((l) => COULEUR_EN_DUR.test(l))
    expect(fautes).toEqual([])
  })

  it('anti-tautologie : le motif mord sur une couleur hexadécimale, rgb(, hsl( et bg-white', () => {
    for (const l of ['color: #fff;', 'background: rgb(0 0 0);', 'fill: hsl(1 2% 3%);', 'className="bg-white"']) {
      expect(COULEUR_EN_DUR.test(l)).toBe(true)
    }
    expect(COULEUR_EN_DUR.test('outline: 3px solid var(--color-accent);')).toBe(false)
  })
})
