// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-10 (AC5, AC7) : les garde-fous de sortie du brouillon.
 */
import { render, screen, fireEvent, act } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach } from 'vitest'

const push = vi.fn()
let chemin = '/admin/partage'
vi.mock('next/navigation', () => ({
  usePathname: () => chemin,
  useRouter: () => ({ push }),
}))
vi.mock('@/hooks/useAdminConfig', () => ({
  useAdminConfig: () => ({
    saveMany: vi.fn(),
    dernierRefusSandbox: () => false,
    ouvrirPreview: vi.fn(),
    toast: { visible: false, message: '', isError: false },
  }),
}))

import { AdminDraftProvider, cheminDeBrouillon, phrasePerte } from '../AdminDraftProvider'
import { LienAdmin } from '../LienAdmin'
import { useAdminDraft, type AdminDraft } from '@/hooks/useAdminDraft'

let draft: AdminDraft
function Page() {
  draft = useAdminDraft()
  return (
    <>
      <LienAdmin href="/admin/fonctions-en-test">Fonctions en test</LienAdmin>
      <LienAdmin href="/admin/partage?monde=especes">Espèces</LienAdmin>
    </>
  )
}

const monter = () => render(<AdminDraftProvider><Page /></AdminDraftProvider>)

/** Deux modifications sur la page courante. */
const modifierDeux = () => {
  act(() => draft.charger('share_config', { a: 1, b: 1 }, 'v1'))
  act(() => draft.modifier<{ a: number; b: number }>('share_config', () => ({ a: 2, b: 2 })))
}

/** Un `beforeunload` annulable, comme celui du navigateur. */
const quitterLaPage = () => {
  const e = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(e)
  return e.defaultPrevented
}

/** Clic gauche simple ; le lien est neutralisé ensuite pour que jsdom ne navigue pas. */
const cliquer = (nom: string, init: MouseEventInit = {}) => {
  const lien = screen.getByRole('link', { name: nom })
  const neutre = (e: Event) => e.preventDefault()
  window.addEventListener('click', neutre)
  fireEvent.click(lien, { button: 0, ...init })
  window.removeEventListener('click', neutre)
}

beforeEach(() => {
  push.mockReset()
  chemin = '/admin/partage'
})

describe('cheminDeBrouillon', () => {
  it('ôte la query et la barre finale', () => {
    expect(cheminDeBrouillon('/admin/partage/?monde=especes')).toBe('/admin/partage')
    expect(cheminDeBrouillon('/admin/partage')).toBe('/admin/partage')
    expect(cheminDeBrouillon('/')).toBe('/')
    expect(cheminDeBrouillon(null)).toBe('')
  })
})

describe('AC7 : beforeunload', () => {
  it('posé tant qu’une modification est en cours, retiré ensuite', () => {
    monter()
    expect(quitterLaPage()).toBe(false)
    modifierDeux()
    expect(quitterLaPage()).toBe(true)
    act(() => draft.annuler())
    expect(quitterLaPage()).toBe(false)
  })
})

describe('AC7 : confirmation au clic d’un lien de l’admin', () => {
  it('aucune confirmation sans modification', () => {
    monter()
    cliquer('Fonctions en test')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('quitter la page avec des modifications ouvre la confirmation', () => {
    monter()
    modifierDeux()
    cliquer('Fonctions en test')
    const dialogue = screen.getByRole('dialog', { name: 'Quitter sans enregistrer ?' })
    expect(dialogue).toHaveAttribute('aria-modal', 'true')
    expect(dialogue).toHaveTextContent('Vos 2 modifications seront perdues.')
    expect(screen.getByRole('button', { name: 'Rester' })).toBeInTheDocument()
    expect(push).not.toHaveBeenCalled()
  })

  it('Échap vaut « Rester » : rien ne part, le brouillon reste', () => {
    monter()
    modifierDeux()
    cliquer('Fonctions en test')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(push).not.toHaveBeenCalled()
    expect(draft.nbModifications).toBe(2)
  })

  it('« Rester » ferme sans naviguer', () => {
    monter()
    modifierDeux()
    cliquer('Fonctions en test')
    fireEvent.click(screen.getByRole('button', { name: 'Rester' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(push).not.toHaveBeenCalled()
  })

  it('« Quitter sans enregistrer » abandonne le brouillon de la page et navigue', () => {
    monter()
    modifierDeux()
    cliquer('Fonctions en test')
    fireEvent.click(screen.getByRole('button', { name: 'Quitter sans enregistrer' }))
    expect(push).toHaveBeenCalledWith('/admin/fonctions-en-test')
    expect(draft.nbModifications).toBe(0)
    expect(quitterLaPage()).toBe(false)
  })

  it('⛔ changer d’onglet Territoires / Espèces ne demande rien : le brouillon survit', () => {
    monter()
    modifierDeux()
    cliquer('Espèces')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('un clic qui ouvre un nouvel onglet (Ctrl, Cmd) ne demande rien', () => {
    monter()
    modifierDeux()
    cliquer('Fonctions en test', { metaKey: true })
    cliquer('Fonctions en test', { ctrlKey: true })
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('phrasePerte', () => {
  it('s’accorde', () => {
    expect(phrasePerte(1)).toBe('Votre modification sera perdue.')
    expect(phrasePerte(3)).toBe('Vos 3 modifications seront perdues.')
  })
})
