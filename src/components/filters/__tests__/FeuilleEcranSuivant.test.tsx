// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * La primitive « écran suivant » d'une feuille plein écran (backlog-smartphone-3 D6, au contrat de
 * la D2 de backlog-smartphone-4, qui la reprend).
 *
 * ⛔ jsdom ne calcule aucun layout : la couverture du viewport, l'absence de `transform` résiduel
 * et le défilement unique se prouvent en E2E (`e2e/mobile/partager-plein-ecran-backlog-smartphone-3.spec.ts`).
 */
import React, { useState } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { FeuilleEcranSuivant, EcranSuivant, useEcranSuivant, type InscrireRetour } from '../FeuilleEcranSuivant'

function Feuille({ inscrireRetour, titreInitial = 'Famille' }: { inscrireRetour?: InscrireRetour; titreInitial?: string }) {
  const [ouvert, setOuvert] = useState(false)
  const [n, setN] = useState(0)
  return (
    <div className="fixed inset-0 flex flex-col" data-testid="feuille">
      <FeuilleEcranSuivant inscrireRetour={inscrireRetour}>
        <button type="button" onClick={() => setOuvert(true)}>Ouvrir</button>
        <p data-testid="compteur-menu">{n}</p>
        {ouvert && (
          <EcranSuivant titre={titreInitial} onRetour={() => setOuvert(false)} testId="ecran">
            {/* Contenu déclaré à chaque rendu : il suit l'état courant du parent. */}
            <button type="button" onClick={() => setN((v) => v + 1)}>Incrémenter {n}</button>
          </EcranSuivant>
        )}
      </FeuilleEcranSuivant>
    </div>
  )
}

function ouvrir() {
  const b = screen.getByRole('button', { name: 'Ouvrir' })
  b.focus()
  fireEvent.click(b)
  return b
}

describe('FeuilleEcranSuivant — le contenant décide', () => {
  it('hors feuille, `useEcranSuivant()` vaut `null` et `EcranSuivant` ne rend rien', () => {
    let lu: unknown = 'non lu'
    function Sonde() {
      lu = useEcranSuivant()
      return null
    }
    render(
      <>
        <Sonde />
        <EcranSuivant titre="X" onRetour={() => {}} testId="orphelin">contenu</EcranSuivant>
      </>,
    )
    expect(lu).toBeNull()
    expect(screen.queryByTestId('orphelin')).toBeNull()
  })

  it('dans une feuille, le contexte porte l’emplacement', () => {
    let lu: ReturnType<typeof useEcranSuivant> = null
    function Sonde() {
      lu = useEcranSuivant()
      return null
    }
    render(
      <FeuilleEcranSuivant>
        <Sonde />
      </FeuilleEcranSuivant>,
    )
    expect(lu).not.toBeNull()
    expect(lu!.emplacement).toBe(screen.getByTestId('feuille-ecran-suivant-emplacement'))
  })
})

describe('FeuilleEcranSuivant — l’écran suivant', () => {
  it('rend une région nommée par son titre, dans l’emplacement, focalisée, premier niveau inerte', () => {
    render(<Feuille />)
    ouvrir()
    const ecran = screen.getByTestId('ecran')
    expect(screen.getByRole('region', { name: 'Famille' })).toBe(ecran)
    expect(ecran.getAttribute('role')).toBeNull()
    expect(screen.getByTestId('feuille-ecran-suivant-emplacement').contains(ecran)).toBe(true)
    expect(screen.getByTestId('feuille').contains(ecran)).toBe(true)
    expect(document.activeElement).toBe(ecran)
    expect(screen.getByTestId('feuille-premier-niveau').hasAttribute('inert')).toBe(true)
    // Couvre la feuille, et n'a qu'une sortie visible : « Retour ».
    expect(ecran.className).toContain('absolute')
    expect(ecran.className).toContain('inset-0')
    expect(screen.queryByRole('button', { name: /Fermer|Terminé/ })).toBeNull()
  })

  it('⛔ aucun `transform` ni `translate` posé à demeure : l’entrée est une animation sans fill-mode', () => {
    render(<Feuille />)
    ouvrir()
    const cls = screen.getByTestId('ecran').className
    expect(cls).toContain('animate-ecran-suivant')
    expect(cls).not.toMatch(/(^|\s)-?(translate|transform)/)
  })

  it('le contenu est déclaré à chaque rendu : il suit l’état du parent', () => {
    render(<Feuille />)
    ouvrir()
    fireEvent.click(screen.getByRole('button', { name: 'Incrémenter 0' }))
    expect(screen.getByRole('button', { name: 'Incrémenter 1' })).toBeDefined()
  })

  it('« Retour » démonte l’écran, retire `inert` et rend le focus au déclencheur', () => {
    render(<Feuille />)
    const declencheur = ouvrir()
    fireEvent.click(screen.getByRole('button', { name: 'Retour' }))
    expect(screen.queryByTestId('ecran')).toBeNull()
    expect(screen.getByTestId('feuille-premier-niveau').hasAttribute('inert')).toBe(false)
    expect(document.activeElement).toBe(declencheur)
  })

  it('s’inscrit UNE fois auprès de la feuille, et l’action inscrite est le retour courant', () => {
    const retirer = vi.fn()
    const inscrits: Array<() => void> = []
    const inscrireRetour: InscrireRetour = (r) => {
      inscrits.push(r)
      return retirer
    }
    render(<Feuille inscrireRetour={inscrireRetour} />)
    ouvrir()
    // Un re-rendu du parent ne réinscrit pas l'écran (action stable par ouverture).
    fireEvent.click(screen.getByRole('button', { name: 'Incrémenter 0' }))
    expect(inscrits).toHaveLength(1)
    // L'action inscrite, appelée comme le ferait l'Escape de la feuille, revient au premier niveau.
    React.act(() => inscrits[0]())
    expect(screen.queryByTestId('ecran')).toBeNull()
    expect(retirer).toHaveBeenCalledTimes(1)
  })

  it('⛔ n’écoute pas le clavier : Escape appartient au gestionnaire de la feuille', () => {
    const ajout = vi.spyOn(document, 'addEventListener')
    render(<Feuille />)
    ouvrir()
    expect(ajout.mock.calls.filter(([type]) => type === 'keydown')).toHaveLength(0)
    ajout.mockRestore()
  })
})

describe('FeuilleEcranSuivant : le pied (backlog-smartphone-4, P6-5)', () => {
  function AvecPied({ pied }: { pied?: React.ReactNode }) {
    return (
      <div className="fixed inset-0 flex flex-col">
        <FeuilleEcranSuivant>
          <EcranSuivant titre="Famille" onRetour={() => {}} testId="ecran" pied={pied}>
            <p>liste</p>
          </EcranSuivant>
        </FeuilleEcranSuivant>
      </div>
    )
  }

  it('sans pied : la réserve basse de zone sûre est sur le défilement', () => {
    render(<AvecPied />)
    const defilement = screen.getByTestId('ecran-suivant-defilement')
    expect(defilement.className).toContain('safe-area-inset-bottom')
    expect(defilement.className).toContain('overscroll-contain')
    expect(defilement.nextElementSibling).toBeNull()
  })

  it('avec pied : rendu HORS du défilement, après lui, et c’est lui qui porte la réserve basse', () => {
    render(<AvecPied pied={<button type="button">Retour · 3 espèces</button>} />)
    const defilement = screen.getByTestId('ecran-suivant-defilement')
    const pied = screen.getByRole('button', { name: 'Retour · 3 espèces' })
    expect(defilement.contains(pied)).toBe(false)
    expect(defilement.nextElementSibling!.contains(pied)).toBe(true)
    expect(defilement.className).not.toContain('safe-area-inset-bottom')
    expect(defilement.nextElementSibling!.className).toContain('safe-area-inset-bottom')
  })
})
