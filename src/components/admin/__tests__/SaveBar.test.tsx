// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-10 (AC6, AC8) : la barre d'enregistrement.
 */
import { render, screen, fireEvent } from '@testing-library/react'
import { vi, describe, it, expect } from 'vitest'
import { SaveBar } from '../SaveBar'
import type { AdminDraft } from '@/hooks/useAdminDraft'

const draft = (surcharge: Partial<AdminDraft> = {}): AdminDraft => ({
  charger: vi.fn(),
  modifier: vi.fn(),
  valeur: vi.fn(),
  annuler: vi.fn(),
  enregistrer: vi.fn(async () => 'enregistre' as const),
  previsualiser: vi.fn(async () => {}),
  apercu: vi.fn(async () => {}),
  nbModifications: 0,
  clesModifiees: [],
  enCours: false,
  conflit: null,
  toast: { visible: false, message: '', isError: false },
  ...surcharge,
})

describe('SaveBar', () => {
  it('absente quand rien n’est modifié', () => {
    render(<SaveBar draft={draft()} previewDisponible />)
    expect(screen.queryByTestId('save-bar')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Enregistrer' })).toBeNull()
  })

  it('s’accorde au nombre, dans une région `aria-live="polite"`', () => {
    const { rerender } = render(<SaveBar draft={draft({ nbModifications: 1 })} previewDisponible={false} />)
    const statut = screen.getByRole('status')
    expect(statut).toHaveAttribute('aria-live', 'polite')
    expect(statut).toHaveTextContent('1 modification non enregistrée')
    rerender(<SaveBar draft={draft({ nbModifications: 3 })} previewDisponible={false} />)
    expect(screen.getByRole('status')).toHaveTextContent('3 modifications non enregistrées')
  })

  it('story backlog-sommaire-14b (AC13) : l’annonce de l’écran va dans la MÊME région, dans son propre nœud', () => {
    const { rerender } = render(<SaveBar draft={draft({ nbModifications: 1 })} previewDisponible={false} annonce="« Carte » : position 2 sur 3 hors section." />)
    const statut = screen.getByRole('status')
    expect(statut).toHaveTextContent('« Carte » : position 2 sur 3 hors section. 1 modification non enregistrée')
    // Deux nœuds : un lecteur d'écran ne relit que celui qui change.
    expect([...statut.children].map((n) => n.textContent)).toEqual(['« Carte » : position 2 sur 3 hors section.', '1 modification non enregistrée'])
    // Sans modification au brouillon (un geste revenu à la référence), l'annonce est lue quand même.
    rerender(<SaveBar draft={draft()} previewDisponible={false} annonce="« Carte » : position 1 sur 3 hors section." />)
    expect(screen.getByRole('status')).toHaveTextContent('« Carte » : position 1 sur 3 hors section.')
    expect(document.querySelectorAll('[role="status"]')).toHaveLength(1)
  })

  it('la région d’annonce existe AVANT la première modification', () => {
    render(<SaveBar draft={draft()} previewDisponible={false} />)
    expect(screen.getByRole('status')).toHaveTextContent('')
  })

  it('Annuler, Prévisualiser et Enregistrer appellent le brouillon', () => {
    const d = draft({ nbModifications: 2 })
    render(<SaveBar draft={d} previewDisponible />)
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    fireEvent.click(screen.getByRole('button', { name: 'Prévisualiser' }))
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(d.annuler).toHaveBeenCalledTimes(1)
    expect(d.previsualiser).toHaveBeenCalledTimes(1)
    expect(d.enregistrer).toHaveBeenCalledTimes(1)
  })

  it('story backlog-admin-13c : `bloque` désactive Enregistrer et Prévisualiser et dit pourquoi, Annuler reste', () => {
    const d = draft({ nbModifications: 1 })
    render(<SaveBar draft={d} previewDisponible bloque="Un nombre entier entre 1 et 50." />)
    const enregistrerBtn = screen.getByRole('button', { name: 'Enregistrer' })
    expect(enregistrerBtn).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Prévisualiser' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeEnabled()
    // La raison est lue avec le bouton, pas seulement affichée à côté.
    expect(enregistrerBtn).toHaveAccessibleDescription('Un nombre entier entre 1 et 50.')
    fireEvent.click(enregistrerBtn)
    expect(d.enregistrer).not.toHaveBeenCalled()
  })

  it('sans `bloque` (ou `null`), rien n’est désactivé ni décrit', () => {
    render(<SaveBar draft={draft({ nbModifications: 1 })} previewDisponible={false} bloque={null} />)
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Enregistrer' })).not.toHaveAttribute('aria-describedby')
  })

  it('⛔ Prévisualiser est ABSENT quand le transport du preview est fermé (Q10-1, a)', () => {
    render(<SaveBar draft={draft({ nbModifications: 2 })} previewDisponible={false} />)
    expect(screen.queryByRole('button', { name: 'Prévisualiser' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeInTheDocument()
  })

  it('pendant l’écriture : « Enregistrement… », boutons désactivés', () => {
    render(<SaveBar draft={draft({ nbModifications: 2, enCours: true })} previewDisponible />)
    expect(screen.getByRole('button', { name: 'Enregistrement…' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Annuler' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Prévisualiser' })).toBeDisabled()
  })

  it('ne vole pas le focus en apparaissant', () => {
    const avant = document.activeElement
    render(<SaveBar draft={draft({ nbModifications: 1 })} previewDisponible />)
    expect(document.activeElement).toBe(avant)
  })

  it('les boutons sont atteignables au clavier (de vrais `<button>`, sans tabindex négatif)', () => {
    render(<SaveBar draft={draft({ nbModifications: 1 })} previewDisponible />)
    for (const b of screen.getAllByRole('button')) {
      expect(b.tagName).toBe('BUTTON')
      expect(b.getAttribute('tabindex')).not.toBe('-1')
    }
  })

  it('le toast reste rendu quand la barre a disparu (succès)', () => {
    render(
      <SaveBar
        draft={draft({ toast: { visible: true, message: 'Modifications enregistrées', isError: false } })}
        previewDisponible={false}
      />
    )
    expect(screen.getByText('Modifications enregistrées')).toBeInTheDocument()
  })

  describe('story backlog-admin-14b (AC9b) : le conflit de version', () => {
    const MESSAGE =
      'Ces réglages ont été modifiés ailleurs depuis l’ouverture de la page : le panneau « Couches ». Rechargez la page pour voir la version actuelle.'

    it('la barre reste et dit le conflit, la région d’annonce le lit', () => {
      render(<SaveBar draft={draft({ nbModifications: 1, conflit: MESSAGE })} previewDisponible={false} />)
      const barre = screen.getByTestId('save-bar')
      expect(barre).toHaveTextContent(MESSAGE)
      expect(screen.getByRole('status')).toHaveTextContent(MESSAGE)
    })

    it('le toast du même conflit n’est pas affiché une seconde fois par-dessus la barre', () => {
      render(
        <SaveBar
          draft={draft({ nbModifications: 1, conflit: MESSAGE, toast: { visible: true, message: MESSAGE, isError: true } })}
          previewDisponible={false}
        />
      )
      // La phrase de la barre et sa région d'annonce : pas une troisième dans le toast.
      expect(screen.getAllByText(MESSAGE)).toHaveLength(2)
    })

    it('rien n’est désactivé : réessayer reste un geste de l’admin', () => {
      const d = draft({ nbModifications: 1, conflit: MESSAGE })
      render(<SaveBar draft={d} previewDisponible />)
      for (const b of screen.getAllByRole('button')) expect(b).toBeEnabled()
      expect(d.enregistrer).not.toHaveBeenCalled()
    })
  })
})
