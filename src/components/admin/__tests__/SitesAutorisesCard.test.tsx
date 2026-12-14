// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-embed-sites-autorises, T4 (AC13-AC16) : la carte « Sites autorisés à afficher vos
 * graphiques ». L'aide à la saisie réutilise le noyau ; le serveur reste strict.
 */
import React, { useState } from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { SitesAutorisesCard, type SitesAutorisesCardProps } from '../SitesAutorisesCard'

type Props = Partial<Omit<SitesAutorisesCardProps, 'liste' | 'onChange'>> & {
  initiale?: string[]
  espion?: (l: string[]) => void
}

/** La carte branchée sur un état local, comme le brouillon de la page. */
function Harnais({ initiale = [], espion, ...props }: Props) {
  const [liste, setListe] = useState<string[]>(initiale)
  return (
    <SitesAutorisesCard
      desactivee={false}
      protegeeParMotDePasse={false}
      {...props}
      liste={liste}
      onChange={(l) => {
        espion?.(l)
        setListe(l)
      }}
    />
  )
}

const champ = () => screen.getByLabelText('Adresse du site') as HTMLInputElement
const saisir = (v: string) => fireEvent.change(champ(), { target: { value: v } })
const ajouter = () => fireEvent.click(screen.getByRole('button', { name: 'Ajouter' }))
const message = () => document.getElementById(champ().getAttribute('aria-describedby')!.split(' ')[0])

describe('contenu (AC13)', () => {
  it('titre, aide, texte indicatif, état vide et ligne de propagation', () => {
    render(<Harnais />)
    expect(screen.getByText('Sites autorisés à afficher vos graphiques')).toBeTruthy()
    expect(
      screen.getByText(
        'Seuls ces sites pourront afficher vos graphiques dans leurs pages. Ajoutez l’adresse du site, sans la page. Attention : www.exemple.fr et exemple.fr sont deux sites différents, ajoutez les deux si besoin.'
      )
    ).toBeTruthy()
    expect(champ().placeholder).toBe('https://www.mon-association.fr')
    expect(
      screen.getByText('Aucun site autorisé pour l’instant. Vos graphiques ne s’affichent que sur cet observatoire.')
    ).toBeTruthy()
    expect(screen.getByText('Un changement s’applique sous 30 secondes après l’enregistrement.')).toBeTruthy()
  })

  it('la liste est une <ul>, chaque « Retirer » nomme son site (AC16)', () => {
    render(<Harnais initiale={['https://www.gon.fr', 'https://a.fr']} />)
    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0].closest('ul')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Retirer https://www.gon.fr' })).toHaveTextContent('Retirer')
    expect(screen.queryByText(/Aucun site autorisé/)).toBeNull()
  })
})

describe('ajout et aide à la saisie (AC14)', () => {
  it('une origine propre s’ajoute, sans message, et le champ se vide', () => {
    const espion = vi.fn()
    render(<Harnais espion={espion} />)
    saisir('https://www.gon.fr')
    ajouter()
    expect(espion).toHaveBeenLastCalledWith(['https://www.gon.fr'])
    expect(champ().value).toBe('')
    expect(message()?.textContent).toBe('')
  })

  it('la touche Entrée ajoute aussi', () => {
    const espion = vi.fn()
    render(<Harnais espion={espion} />)
    saisir('https://a.fr')
    fireEvent.submit(champ().closest('form')!)
    expect(espion).toHaveBeenLastCalledWith(['https://a.fr'])
  })

  it.each([
    ['https://www.gon.fr/page-contact/', 'https://www.gon.fr'],
    ['gon.fr', 'https://gon.fr'],
  ])('%s est simplifié en %s, avec le message discret', (saisie, origine) => {
    const espion = vi.fn()
    render(<Harnais espion={espion} />)
    saisir(saisie)
    ajouter()
    expect(espion).toHaveBeenLastCalledWith([origine])
    expect(message()?.textContent).toBe('Adresse simplifiée : seul le site compte, pas la page.')
  })

  it.each([
    ['http://gon.fr', 'Les sites en http ne sont pas pris en charge. Utilisez l’adresse en https.'],
    ['https://*.gon.fr', 'Les adresses avec * ne sont pas acceptées. Ajoutez chaque site séparément.'],
    ['pas une adresse', 'Cette adresse n’est pas valide. Exemple : https://www.mon-association.fr'],
  ])('%s est refusé : %s', (saisie, texte) => {
    const espion = vi.fn()
    render(<Harnais espion={espion} />)
    saisir(saisie)
    ajouter()
    expect(espion).not.toHaveBeenCalled()
    expect(message()?.textContent).toBe(texte)
    // La saisie refusée reste dans le champ, pour être corrigée.
    expect(champ().value).toBe(saisie)
  })

  it('un doublon (après normalisation) est refusé', () => {
    const espion = vi.fn()
    render(<Harnais initiale={['https://www.gon.fr']} espion={espion} />)
    saisir('https://WWW.gon.fr/contact')
    ajouter()
    expect(espion).not.toHaveBeenCalled()
    expect(message()?.textContent).toBe('Ce site est déjà dans la liste.')
  })

  it('20 entrées : champ et bouton désactivés, message « 20 sites au plus. »', () => {
    const vingt = Array.from({ length: 20 }, (_, i) => `https://s${i}.fr`)
    render(<Harnais initiale={vingt} />)
    expect(champ()).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Ajouter' })).toBeDisabled()
    expect(screen.getByText('20 sites au plus.')).toBeTruthy()
  })

  it('les messages sont annoncés et reliés au champ (AC16)', () => {
    render(<Harnais />)
    const m = message()!
    expect(m.getAttribute('aria-live')).toBe('polite')
    expect(champ().getAttribute('aria-describedby')).toContain(m.id)
  })
})

describe('retrait', () => {
  it('« Retirer » enlève le site de la liste', () => {
    const espion = vi.fn()
    render(<Harnais initiale={['https://www.gon.fr', 'https://a.fr']} espion={espion} />)
    fireEvent.click(screen.getByRole('button', { name: 'Retirer https://www.gon.fr' }))
    expect(espion).toHaveBeenLastCalledWith(['https://a.fr'])
  })
})

describe('états (AC15)', () => {
  it('option désactivée : carte grisée, champ et boutons désactivés, liste affichée et conservée', () => {
    const espion = vi.fn()
    render(<Harnais desactivee initiale={['https://www.gon.fr']} espion={espion} />)
    expect(screen.getByText('Activez l’option ci-dessus pour choisir les sites autorisés.')).toBeTruthy()
    expect(champ()).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Ajouter' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Retirer https://www.gon.fr' })).toBeDisabled()
    expect(screen.getByText('https://www.gon.fr')).toBeTruthy()
    expect(espion).not.toHaveBeenCalled()
  })

  it('instance protégée par mot de passe : l’encart et son lien vers Sécurité, sans rien bloquer', () => {
    render(<Harnais protegeeParMotDePasse />)
    expect(
      screen.getByText(
        /Votre observatoire est protégé par un mot de passe\. Les visiteurs de vos sites partenaires verront « Contenu réservé » à la place des graphiques\./
      )
    ).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Modifier la protection' })).toHaveAttribute('href', '/admin/securite')
    expect(champ()).not.toBeDisabled()
  })

  it('instance ouverte : pas d’encart', () => {
    render(<Harnais />)
    expect(screen.queryByText(/protégé par un mot de passe/)).toBeNull()
  })
})
