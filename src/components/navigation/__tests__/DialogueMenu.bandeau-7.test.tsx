// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le dialogue et le bouton du menu, extraits de `MenuPage` pour les deux accueils (story
 * backlog-bandeau-7, D7-1 à D7-5) : contrat de modale, deux défilements, pied optionnel, fermeture
 * au passage à 1024 px, Escape sur `window` (après les écouteurs de `document`), bouton partagé.
 *
 * ⛔ jsdom ne calcule aucune mise en page : la liste qui défile jusqu'en bas se prouve en E2E
 * (`e2e/mobile/tiroir-accueils-bandeau-7.spec.ts`).
 */
import React, { useEffect } from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react'
import { installerFauxCloseWatcher } from '@/test/fauxCloseWatcher'
import FilterSheetFooter from '@/components/filters/FilterSheetFooter'
import type { Gabarit } from '@/hooks/useGabarit'

let gabarit: Gabarit | null = 'petit'
vi.mock('@/hooks/useGabarit', () => ({ useGabarit: () => gabarit }))

import { BoutonMenu, DialogueMenu, useEtatMenu, type DialogueMenuProps } from '../MenuPage'

/** Un hôte d'accueil minimal : son bouton, son dialogue, son état. */
function Accueil({
  nbFiltres = 0,
  dialogue = {},
  enfants,
}: {
  nbFiltres?: number
  dialogue?: Partial<DialogueMenuProps>
  enfants?: React.ReactNode
}) {
  const { ouvert, ouvrir, fermer } = useEtatMenu(nbFiltres)
  return (
    <>
      <BoutonMenu
        nbFiltres={nbFiltres}
        ouvert={ouvert}
        onOuvrir={ouvrir}
        idDialogue="mobile-menu-panel"
        apparence="entete"
        className="relative p-3 min-w-[60px] h-full"
        dataTour="accueil.tiroir"
      />
      <DialogueMenu ouvert={ouvert} onFermer={fermer} id="mobile-menu-panel" titre="Menu" etiquetteFermer="Fermer le menu" defilement="contenu" {...dialogue}>
        {enfants ?? <p>Contenu</p>}
      </DialogueMenu>
    </>
  )
}

beforeEach(() => {
  document.body.innerHTML = ''
  gabarit = 'petit'
})
afterEach(() => cleanup())

const bouton = () => screen.getByTestId('menu-page-trigger')
const ouvrir = () => fireEvent.click(bouton())
const dialogue = () => screen.getByRole('dialog')

describe('backlog-bandeau-7 · le bouton partagé (D7-2)', () => {
  it('ouvre seulement, nom « Menu de la page », aria-controls posé menu ouvert seulement', () => {
    render(<Accueil />)
    expect(bouton()).toHaveAttribute('type', 'button')
    expect(bouton()).toHaveAttribute('aria-haspopup', 'dialog')
    expect(bouton()).toHaveAttribute('aria-expanded', 'false')
    expect(bouton()).not.toHaveAttribute('aria-controls')
    expect(bouton()).toHaveAccessibleName('Menu de la page')
    expect(bouton()).toHaveAttribute('data-tour', 'accueil.tiroir')
    expect(bouton()).toHaveTextContent('Menu')
    ouvrir()
    expect(bouton()).toHaveAttribute('aria-controls', 'mobile-menu-panel')
    expect(bouton()).toHaveAttribute('aria-expanded', 'true')
    // Le bouton n'est pas une bascule : un second clic ne referme rien.
    fireEvent.click(bouton())
    expect(dialogue()).toBeTruthy()
  })

  it('badge sur l’accent, absent à 0, nombre dans le nom accessible', () => {
    const { rerender } = render(<Accueil nbFiltres={0} />)
    expect(screen.queryByTestId('menu-page-trigger-count')).toBeNull()
    rerender(<Accueil nbFiltres={3} />)
    const badge = screen.getByTestId('menu-page-trigger-count')
    expect(badge).toHaveTextContent('3')
    expect(badge).toHaveAttribute('aria-hidden', 'true')
    expect(badge.className).toContain('bg-(--color-accent)')
    expect(badge.className).toContain('text-(--color-on-accent)')
    expect(bouton()).toHaveAccessibleName('Menu de la page, 3 filtres actifs')
  })

  it('aucune couleur en dur sur l’icône', () => {
    render(<Accueil />)
    const svg = bouton().querySelector('svg')!
    expect(svg.getAttribute('stroke') ?? svg.getAttribute('color')).not.toMatch(/^#/)
  })

  it('aucune région `aria-live` : l’en-tête de l’accueil territoire n’en porte pas (28-4.3a, D5)', () => {
    const { container } = render(<Accueil />)
    expect(container.querySelector('[aria-live]')).toBeNull()
  })
})

describe('backlog-bandeau-7 · le dialogue partagé (D7-1, D7-3, D7-5)', () => {
  it('contrat de modale : portail, rôle, nom par le titre, id de l’hôte, surface du tenant', () => {
    render(<Accueil />)
    expect(screen.queryByRole('dialog')).toBeNull()
    ouvrir()
    const d = dialogue()
    expect(d.parentElement?.closest('body')).toBe(document.body)
    expect(d).toHaveAttribute('id', 'mobile-menu-panel')
    expect(d).toHaveAttribute('aria-modal', 'true')
    expect(d).toHaveAttribute('tabindex', '-1')
    expect(d).toHaveAccessibleName('Menu')
    expect(d.className).toContain('sidebar-overlay-solid')
    expect(d.className).toContain('h-[100dvh]')
    expect(d.getAttribute('style')).toBeNull()
  })

  it('défilement par le contenu : pas de défileur du dialogue ; pied absent : pas de pied', () => {
    render(<Accueil />)
    ouvrir()
    expect(screen.queryByTestId('menu-page-defilement')).toBeNull()
    const contenu = screen.getByTestId('menu-page-contenu')
    expect(contenu.className).toContain('overflow-hidden')
    expect(contenu.className).toContain('min-h-0')
    expect(screen.queryByTestId('filter-sheet-footer')).toBeNull()
  })

  it('défilement unique par défaut, et le pied reçoit la fermeture', () => {
    render(
      <Accueil
        nbFiltres={0}
        dialogue={{ defilement: 'unique', pied: (fermer) => <FilterSheetFooter variante="menu" compte={{ n: 12, libelle: '12 espèces' }} onClose={fermer} /> }}
      />,
    )
    ouvrir()
    expect(screen.getByTestId('menu-page-defilement').className).toContain('overscroll-contain')
    fireEvent.click(screen.getByRole('button', { name: 'Voir 12 espèces' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('X : ferme et rend le focus au bouton', async () => {
    render(<Accueil />)
    bouton().focus()
    ouvrir()
    fireEvent.click(screen.getByTestId('menu-page-close'))
    expect(screen.queryByRole('dialog')).toBeNull()
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(document.activeElement).toBe(bouton())
  })

  it('la fenêtre passe à 1024 px ou plus : le dialogue se ferme (D3-13, sans gabarit chez l’hôte)', () => {
    const { rerender } = render(<Accueil />)
    ouvrir()
    gabarit = 'large'
    rerender(<Accueil />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('retour d’Android : un watcher, qui ferme', () => {
    const faux = installerFauxCloseWatcher()
    try {
      render(<Accueil />)
      ouvrir()
      expect(faux.vivants.filter((w) => !w.detruit)).toHaveLength(1)
      act(() => faux.demanderFermeture())
      expect(screen.queryByRole('dialog')).toBeNull()
    } finally {
      faux.desinstaller()
    }
  })
})

/**
 * Un contenu qui replie quelque chose sur Escape, comme le panneau des types de la `Sidebar`
 * (`Sidebar.tsx`, écouteur sur `document` qui `preventDefault`).
 */
function ContenuQuiReplie({ onReplie }: { onReplie: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      onReplie()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onReplie])
  return <p>Panneau des types déplié</p>
}

describe('backlog-bandeau-7 · Escape sur window (D7-4, repli Safari)', () => {
  it('le contenu replie d’abord, le menu reste ouvert ; sans contenu à replier, le menu se ferme', () => {
    const replie = vi.fn()
    // Le panneau se déplie APRÈS l'ouverture du menu, comme dans la `Sidebar` : son écouteur est
    // inscrit après celui du dialogue. Sur le même nœud, le dialogue passerait donc en premier.
    const { rerender } = render(<Accueil enfants={<p>Liste</p>} />)
    ouvrir()
    rerender(<Accueil enfants={<ContenuQuiReplie onReplie={replie} />} />)
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    expect(replie).toHaveBeenCalledTimes(1)
    expect(dialogue()).toBeTruthy()
    rerender(<Accueil enfants={<p>Liste</p>} />)
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
