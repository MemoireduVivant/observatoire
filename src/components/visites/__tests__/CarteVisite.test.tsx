// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-visites-2-cartes` (D2-1 à D2-6, D2-8, AC1, AC2, AC3, AC6) : la carte plein écran
 * d'une visite, en ses deux variantes.
 *
 * ⚠️ `react-focus-lock` n'est PAS simulé ici : sous jsdom, le vrai piège pose le focus sur
 * `data-autofocus`, ramène un focus sorti du piège et rend le focus à la fermeture (mesuré). Le
 * simuler ferait tester la simulation.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import CarteVisite from '../CarteVisite'
import { ATTR_CARTE_VISITE } from '@/lib/visites/cible'
import type { EtapeCarte } from '@/lib/visites/types'

const chapitre: EtapeCarte = {
  id: 'ouverture',
  forme: 'carte',
  variante: 'chapitre',
  surtitre: 'Visite guidée',
  titre: 'Élise, naturaliste du parc',
  corps: 'Une ornière va être comblée. Que sait-on de ce qui y vit ?',
  duree: 'Environ 4 min',
  avertissement: 'Élise est imaginaire, les données sont réelles.',
  pourVotreStructure: 'Vos bénévoles posent cette question.',
  boutons: [
    { libelle: 'Quitter', action: 'quitter' },
    { libelle: 'Commencer', action: 'commencer' },
  ],
}

const recompense: EtapeCarte = {
  id: 'fin',
  forme: 'carte',
  variante: 'recompense',
  titre: 'Ce que vous venez de faire',
  corps: 'Votre base peut le faire.',
  boutons: [
    { libelle: 'Essayer sur ma base', href: 'https://exemple.org/essai', nouvelOnglet: true },
    { libelle: 'Voir l’autre observatoire', href: 'https://autre.exemple.org/visite/suite/' },
    { libelle: 'Bouton sans adresse', href: '' },
    { libelle: 'Bouton à définir', href: 'A_DEFINIR', nouvelOnglet: true },
    { libelle: 'Quitter', action: 'quitter' },
  ],
}

const attendre = () => act(async () => {
  await new Promise((r) => setTimeout(r, 30))
})

beforeEach(() => {
  document.body.innerHTML = ''
})

describe('visites · carte chapitre (AC1)', () => {
  it('rend titre, corps, durée, avertissement et « Pour votre structure » dans une modale nommée par son titre', async () => {
    render(<CarteVisite carte={chapitre} mouvementReduit={false} onAction={vi.fn()} />)
    await attendre()
    const dialogue = screen.getByRole('dialog', { name: 'Élise, naturaliste du parc' })
    expect(dialogue.getAttribute('aria-modal')).toBe('true')
    expect(dialogue.textContent).toContain('Une ornière va être comblée.')
    expect(dialogue.textContent).toContain('Environ 4 min')
    expect(dialogue.textContent).toContain('Élise est imaginaire, les données sont réelles.')
    expect(screen.getByText('Vos bénévoles posent cette question.')).toBeTruthy()
    expect(dialogue.closest('[data-focus-lock-disabled="false"]')).not.toBeNull()
  })

  it('« Commencer » est focalisé à l’ouverture, seul porteur de `data-autofocus`', async () => {
    render(<CarteVisite carte={chapitre} mouvementReduit={false} onAction={vi.fn()} />)
    await attendre()
    const commencer = screen.getByRole('button', { name: 'Commencer' })
    expect(document.activeElement).toBe(commencer)
    expect(document.querySelectorAll('[data-autofocus]')).toHaveLength(1)
  })

  it('vit dans un portail sous `document.body`, sans aucune ancre de visite', async () => {
    const hote = document.createElement('main')
    document.body.appendChild(hote)
    render(<CarteVisite carte={chapitre} mouvementReduit={false} onAction={vi.fn()} />, { container: hote })
    await attendre()
    const dialogue = screen.getByRole('dialog')
    expect(hote.contains(dialogue)).toBe(false)
    expect(document.querySelector('[data-tour]')).toBeNull()
    // Story backlog-visites-5-v1-pnr : la carte se déclare, pour n'être jamais prise pour une modale
    // de la page qui cacherait la cible d'une étape (`cible.ts`).
    expect(dialogue.hasAttribute(ATTR_CARTE_VISITE)).toBe(true)
  })

  it('les boutons appellent l’action qu’ils portent', async () => {
    const onAction = vi.fn()
    render(<CarteVisite carte={chapitre} mouvementReduit={false} onAction={onAction} />)
    await attendre()
    fireEvent.click(screen.getByRole('button', { name: 'Commencer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Quitter' }))
    expect(onAction.mock.calls).toEqual([['commencer'], ['quitter']])
  })

  it('couleurs du thème du tenant, jamais une couleur en dur (D2-8)', async () => {
    render(<CarteVisite carte={chapitre} mouvementReduit={false} onAction={vi.fn()} />)
    await attendre()
    const html = screen.getByRole('dialog').outerHTML
    expect(html).toContain('var(--color-primary)')
    expect(html).not.toMatch(/#[0-9a-f]{3,8}\b/i)
  })
})

describe('visites · carte récompense (AC2)', () => {
  it('les boutons `href` sont des liens ; sortants en nouvel onglet, autre instance dans le même', async () => {
    render(<CarteVisite carte={recompense} mouvementReduit={false} onAction={vi.fn()} />)
    await attendre()
    const sortant = screen.getByRole('link', { name: 'Essayer sur ma base' })
    expect(sortant.getAttribute('href')).toBe('https://exemple.org/essai')
    expect(sortant.getAttribute('target')).toBe('_blank')
    expect(sortant.getAttribute('rel')).toBe('noopener noreferrer')

    const instance = screen.getByRole('link', { name: 'Voir l’autre observatoire' })
    expect(instance.getAttribute('target')).toBeNull()
    expect(instance.getAttribute('rel')).toBe('noopener')
  })

  it('un `href` vide ou `A_DEFINIR` n’est pas rendu', async () => {
    render(<CarteVisite carte={recompense} mouvementReduit={false} onAction={vi.fn()} />)
    await attendre()
    expect(screen.queryByText('Bouton sans adresse')).toBeNull()
    expect(screen.queryByText('Bouton à définir')).toBeNull()
  })

  it('le lien du même onglet emmène le visiteur ailleurs : la visite continue (et se termine si c’est la fin)', async () => {
    const onAction = vi.fn()
    render(<CarteVisite carte={recompense} mouvementReduit={false} onAction={onAction} />)
    await attendre()
    const lien = screen.getByRole('link', { name: 'Voir l’autre observatoire' })
    lien.addEventListener('click', (e) => e.preventDefault())
    fireEvent.click(lien)
    expect(onAction).toHaveBeenCalledWith('continuer')
  })

  it('le bouton principal est « Explorer librement l’observatoire », avant les boutons du contenu (story 4, D4-2)', async () => {
    render(<CarteVisite carte={recompense} mouvementReduit={false} onAction={vi.fn()} />)
    await attendre()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Explorer librement l’observatoire' }))
    expect(document.querySelectorAll('[data-autofocus]')).toHaveLength(1)
  })

  it('aucun bouton rendu ne permet de sortir : « Quitter » est ajouté, le visiteur n’est jamais bloqué', async () => {
    // Une carte de chapitre : celle de récompense porte toujours « Explorer librement l’observatoire » (story 4, D4-2).
    const vide: EtapeCarte = { ...chapitre, boutons: [{ libelle: 'À venir', href: 'A_DEFINIR' }] }
    const onAction = vi.fn()
    render(<CarteVisite carte={vide} mouvementReduit={false} onAction={onAction} />)
    await attendre()
    fireEvent.click(screen.getByRole('button', { name: 'Quitter' }))
    expect(onAction).toHaveBeenCalledWith('quitter')
  })
})

describe('visites · clavier de la carte (AC3)', () => {
  function Hote({ onAction }: { onAction: (a: string) => void }) {
    const [ouverte, setOuverte] = useState(false)
    return (
      <div>
        <button type="button" onClick={() => setOuverte(true)}>
          Lancer
        </button>
        <button type="button">Dehors</button>
        {ouverte && (
          <CarteVisite
            carte={chapitre}
            mouvementReduit={false}
            onAction={(a) => {
              onAction(a)
              setOuverte(false)
            }}
          />
        )}
      </div>
    )
  }

  it('le focus reste dans la carte, Échap déclenche « Quitter », le focus revient au déclencheur', async () => {
    const onAction = vi.fn()
    render(<Hote onAction={onAction} />)
    const lancer = screen.getByRole('button', { name: 'Lancer' })
    lancer.focus()
    fireEvent.click(lancer)
    await attendre()
    const dialogue = screen.getByRole('dialog')
    expect(dialogue.contains(document.activeElement)).toBe(true)

    // Un focus poussé hors de la carte (ce que ferait Tab au bout de la liste) y est ramené.
    screen.getByRole('button', { name: 'Dehors' }).focus()
    await attendre()
    expect(dialogue.contains(document.activeElement)).toBe(true)

    fireEvent.keyDown(document, { key: 'Escape' })
    await attendre()
    expect(onAction).toHaveBeenCalledWith('quitter')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(lancer)
  })

  it('un Échap déjà pris par la page, ou en composition IME, ne quitte pas', async () => {
    const onAction = vi.fn()
    render(<CarteVisite carte={chapitre} mouvementReduit={false} onAction={onAction} />)
    await attendre()
    const pris = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true })
    pris.preventDefault()
    document.dispatchEvent(pris)
    fireEvent.keyDown(document, { key: 'Escape', isComposing: true })
    expect(onAction).not.toHaveBeenCalled()
  })
})

describe('visites · mouvement réduit (AC6)', () => {
  it('sans réglage : apparition en fondu, par une classe CSS', async () => {
    render(<CarteVisite carte={chapitre} mouvementReduit={false} onAction={vi.fn()} />)
    await attendre()
    expect(screen.getByRole('dialog').className).toContain('fade-in-scale')
  })

  it('sous prefers-reduced-motion : aucune animation sur l’apparition', async () => {
    render(<CarteVisite carte={chapitre} mouvementReduit onAction={vi.fn()} />)
    await attendre()
    const dialogue = screen.getByRole('dialog')
    expect(dialogue.className).not.toMatch(/fade-in|animate-|transition/)
    expect(dialogue.getAttribute('style') ?? '').not.toMatch(/transition|animation/)
  })
})

describe('visites · fin de visite (story backlog-visites-4-etat-visiteur, D4-2, D4-5, AC2)', () => {
  const finSimple: EtapeCarte = {
    id: 'fin',
    forme: 'carte',
    variante: 'recompense',
    titre: 'Ce que vous venez de faire',
    corps: 'Votre base peut le faire.',
    boutons: [{ libelle: 'Essayer sur ma base', href: 'https://exemple.org/essai', nouvelOnglet: true }],
  }

  it('« Explorer librement l’observatoire » est le défaut, focalisé, et termine la visite', async () => {
    const onAction = vi.fn()
    render(<CarteVisite carte={finSimple} mouvementReduit={false} onAction={onAction} vueDeDepart={false} />)
    await attendre()
    const garder = screen.getByRole('button', { name: 'Explorer librement l’observatoire' })
    expect(document.activeElement).toBe(garder)
    expect(document.querySelectorAll('[data-autofocus]')).toHaveLength(1)
    fireEvent.click(garder)
    expect(onAction).toHaveBeenCalledWith('garder')
  })

  it('« Revenir à ma vue de départ » n’est proposé qu’avec une vue de départ', async () => {
    const onAction = vi.fn()
    const { unmount } = render(<CarteVisite carte={finSimple} mouvementReduit={false} onAction={onAction} vueDeDepart={false} />)
    await attendre()
    expect(screen.queryByRole('button', { name: 'Revenir à ma vue de départ' })).toBeNull()
    unmount()

    render(<CarteVisite carte={finSimple} mouvementReduit={false} onAction={onAction} vueDeDepart />)
    await attendre()
    // Le défaut ne change pas : on ne revient jamais de force.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Explorer librement l’observatoire' }))
    fireEvent.click(screen.getByRole('button', { name: 'Revenir à ma vue de départ' }))
    expect(onAction).toHaveBeenCalledWith('revenir')
  })

  it('« Recommencer pour le visiteur suivant » n’apparaît qu’avec la liaison `recommencer`', async () => {
    const onAction = vi.fn()
    const { unmount } = render(<CarteVisite carte={finSimple} mouvementReduit={false} onAction={onAction} />)
    await attendre()
    expect(screen.queryByRole('button', { name: 'Recommencer pour le visiteur suivant' })).toBeNull()
    unmount()

    render(<CarteVisite carte={finSimple} mouvementReduit={false} onAction={onAction} recommencer />)
    await attendre()
    fireEvent.click(screen.getByRole('button', { name: 'Recommencer pour le visiteur suivant' }))
    expect(onAction).toHaveBeenCalledWith('recommencer')
  })

  it('une carte d’ouverture ne porte aucun bouton de fin', async () => {
    render(<CarteVisite carte={chapitre} mouvementReduit={false} onAction={vi.fn()} vueDeDepart recommencer />)
    await attendre()
    expect(screen.queryByRole('button', { name: 'Explorer librement l’observatoire' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Revenir à ma vue de départ' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Recommencer pour le visiteur suivant' })).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Commencer' }))
  })
})
