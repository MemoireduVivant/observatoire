// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le niveau 3 d'une feuille plein écran (backlog-bandeau-3, T0 et D3-10) : le menu de la page,
 * puis l'écran « Filtres », puis un écran de choix. L'écran du niveau 2 est `imbrique` : il
 * accueille lui-même un écran suivant, sans second `FocusLock` ni `role="dialog"`.
 */
import React, { useCallback, useRef, useState } from 'react'
import { describe, it, expect, afterEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'
import {
  FeuilleEcranSuivant,
  EcranSuivant,
  useEcranSuivant,
  usePublierCompteFeuille,
  type InscrireRetour,
} from '../FeuilleEcranSuivant'
import { installerFauxCloseWatcher } from '@/test/fauxCloseWatcher'

function PiedQuiPublie() {
  usePublierCompteFeuille('1 234 observations')
  return null
}

function CompteLu() {
  return <p data-testid="compte-lu">{useEcranSuivant()?.compte ?? 'aucun'}</p>
}

/** La pile de retours de la feuille (patron du menu de la page) : Escape dépile le dernier. */
function useRetoursEnPile() {
  const pile = useRef<Array<() => void>>([])
  const inscrire = useCallback<InscrireRetour>((retour) => {
    pile.current.push(retour)
    return () => {
      pile.current = pile.current.filter((r) => r !== retour)
    }
  }, [])
  const depiler = () => {
    const dernier = pile.current[pile.current.length - 1]
    dernier?.()
    return dernier !== undefined
  }
  return { inscrire, depiler, pile }
}

let sonde: ReturnType<typeof useRetoursEnPile> | null = null

function Menu() {
  const [filtres, setFiltres] = useState(false)
  const [choix, setChoix] = useState(false)
  const retours = useRetoursEnPile()
  sonde = retours
  return (
    <div className="fixed inset-0 flex flex-col" data-testid="menu">
      <FeuilleEcranSuivant inscrireRetour={retours.inscrire}>
        <button type="button" onClick={() => setFiltres(true)}>Modifier les filtres</button>
        <PiedQuiPublie />
        {filtres && (
          <EcranSuivant titre="Filtres" onRetour={() => setFiltres(false)} testId="ecran-filtres" imbrique>
            <button type="button" onClick={() => setChoix(true)}>Famille : Toutes</button>
            {choix && (
              <EcranSuivant titre="Famille" onRetour={() => setChoix(false)} testId="ecran-choix">
                <CompteLu />
              </EcranSuivant>
            )}
          </EcranSuivant>
        )}
      </FeuilleEcranSuivant>
    </div>
  )
}

function cliquer(nom: string) {
  const b = screen.getByRole('button', { name: nom })
  b.focus()
  fireEvent.click(b)
  return b
}

afterEach(() => {
  sonde = null
})

describe('EcranSuivant imbrique : le niveau 3', () => {
  it('le niveau 3 couvre le niveau 2, qui devient inerte tout entier, en-tête compris', () => {
    render(<Menu />)
    cliquer('Modifier les filtres')
    const filtres = screen.getByTestId('ecran-filtres')
    const ligne = cliquer('Famille : Toutes')
    const choix = screen.getByTestId('ecran-choix')

    // Rendu DANS l'écran du niveau 2 (il le couvre), jamais dans l'emplacement du menu.
    expect(filtres.contains(choix)).toBe(true)
    expect(document.activeElement).toBe(choix)
    // Le premier niveau de l'écran « Filtres » est inerte : sa ligne ET son « Retour ».
    const premierNiveauFiltres = filtres.querySelector('[data-testid="feuille-premier-niveau"]')!
    expect(premierNiveauFiltres.hasAttribute('inert')).toBe(true)
    expect(premierNiveauFiltres.contains(ligne)).toBe(true)
    expect(premierNiveauFiltres.textContent).toContain('Retour')
    // Aucun second dialogue.
    expect(screen.getByTestId('menu').querySelectorAll('[role="dialog"]')).toHaveLength(0)
  })

  it('Retour du niveau 3 ramène au niveau 2, focus sur la ligne, inert retiré', () => {
    render(<Menu />)
    cliquer('Modifier les filtres')
    const ligne = cliquer('Famille : Toutes')
    const choix = screen.getByTestId('ecran-choix')
    fireEvent.click(choix.querySelector('button')!) // le « Retour » de l'en-tête du niveau 3
    expect(screen.queryByTestId('ecran-choix')).toBeNull()
    expect(screen.getByTestId('ecran-filtres')).toBeTruthy()
    expect(document.activeElement).toBe(ligne)
    const premierNiveauFiltres = screen.getByTestId('ecran-filtres').querySelector('[data-testid="feuille-premier-niveau"]')!
    expect(premierNiveauFiltres.hasAttribute('inert')).toBe(false)
  })

  it('le niveau 3 lit le nombre publié par le pied de la feuille (aucun second calcul)', () => {
    render(<Menu />)
    cliquer('Modifier les filtres')
    cliquer('Famille : Toutes')
    expect(screen.getByTestId('compte-lu').textContent).toBe('1 234 observations')
  })

  it('Escape de repli (Safari) : la pile dépile un niveau à la fois', () => {
    render(<Menu />)
    cliquer('Modifier les filtres')
    cliquer('Famille : Toutes')
    expect(sonde!.pile.current).toHaveLength(2)
    act(() => {
      sonde!.depiler()
    })
    expect(screen.queryByTestId('ecran-choix')).toBeNull()
    expect(screen.getByTestId('ecran-filtres')).toBeTruthy()
    act(() => {
      sonde!.depiler()
    })
    expect(screen.queryByTestId('ecran-filtres')).toBeNull()
    expect(sonde!.pile.current).toHaveLength(0)
  })

  it('retour d’Android : un CloseWatcher par niveau, le plus haut ferme d’abord', () => {
    const faux = installerFauxCloseWatcher()
    try {
      render(<Menu />)
      cliquer('Modifier les filtres')
      cliquer('Famille : Toutes')
      expect(faux.vivants).toHaveLength(2)
      act(() => faux.demanderFermeture())
      expect(screen.queryByTestId('ecran-choix')).toBeNull()
      expect(screen.getByTestId('ecran-filtres')).toBeTruthy()
      act(() => faux.demanderFermeture())
      expect(screen.queryByTestId('ecran-filtres')).toBeNull()
    } finally {
      faux.desinstaller()
    }
  })

  it('sans `imbrique`, le markup de l’écran est inchangé (pas de fournisseur imbriqué)', () => {
    render(<Menu />)
    cliquer('Modifier les filtres')
    // L'écran « Filtres » est imbriqué : il porte son propre premier niveau.
    expect(screen.getByTestId('ecran-filtres').querySelector('[data-testid="feuille-premier-niveau"]')).not.toBeNull()
    cliquer('Famille : Toutes')
    // L'écran de choix ne l'est pas.
    expect(screen.getByTestId('ecran-choix').querySelector('[data-testid="feuille-premier-niveau"]')).toBeNull()
  })
})
