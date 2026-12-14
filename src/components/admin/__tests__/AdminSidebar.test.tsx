// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests unitaires — src/components/admin/AdminSidebar.tsx
 *
 * Verifie :
 * - Sans logo : pas de balise <img> dans le header
 * - Avec logoData : <img> rendue avec le bon src et alt
 * - logoAlt par defaut a "Logo" si non fourni
 * - Les liens de navigation sont presents
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, within, act, fireEvent } from '@testing-library/react'
import { AdminSidebar } from '../AdminSidebar'
import { GROUPES_NAV } from '../adminNav'

// Mocks Next.js
vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/securite',
}))

vi.mock('next/link', () => ({
  default: ({ href, children, className, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} className={className} {...rest}>{children}</a>
  ),
}))

beforeEach(() => {
  vi.clearAllMocks()
})

describe('AdminSidebar - logo', () => {
  it('n affiche pas d img quand logoData est absent', () => {
    render(<AdminSidebar />)
    const imgs = screen.queryAllByRole('img')
    expect(imgs).toHaveLength(0)
  })

  it('n affiche pas d img quand logoData est une chaine vide', () => {
    render(<AdminSidebar logoData="" logoAlt="Mon logo" />)
    const imgs = screen.queryAllByRole('img')
    expect(imgs).toHaveLength(0)
  })

  it('affiche img quand logoData est fourni', () => {
    const fakeData = 'data:image/png;base64,abc123'
    render(<AdminSidebar logoData={fakeData} logoAlt="Logo Observatoire Exemple" />)
    const img = screen.getByRole('img')
    expect(img).toBeInTheDocument()
    expect(img).toHaveAttribute('src', fakeData)
    expect(img).toHaveAttribute('alt', 'Logo Observatoire Exemple')
  })

  it('utilise "Logo" comme alt par defaut si logoAlt absent', () => {
    const fakeData = 'data:image/png;base64,xyz'
    render(<AdminSidebar logoData={fakeData} />)
    const img = screen.getByRole('img')
    expect(img).toHaveAttribute('alt', 'Logo')
  })

  it('affiche les liens de navigation independamment du logo', () => {
    render(<AdminSidebar />)
    expect(screen.getByText(/Administration/)).toBeInTheDocument()
    expect(screen.getByText('Retour au site')).toBeInTheDocument()
  })
})

describe('AdminSidebar - entrée « Fréquentation » (story analytics-3, AC5)', () => {
  it('expose une entrée « Fréquentation » pointant /admin/analytics', () => {
    render(<AdminSidebar />)
    const lien = screen.getByRole('link', { name: /Fréquentation/ })
    expect(lien).toHaveAttribute('href', '/admin/analytics')
  })

  it('aucune entrée ne s’appelle « Statistiques » (collision de sens interdite)', () => {
    // Story backlog-admin-14a (S3-D5) : les réglages des graphiques s'appellent « Graphiques » ;
    // l'audience reste « Fréquentation ». Aucun libellé ne doit les confondre.
    render(<AdminSidebar />)
    expect(screen.queryAllByRole('link', { name: /^Statistiques$/ })).toHaveLength(0)
  })

  it('« Fréquentation » vit dans le groupe « Fonctions et suivi », après « Fonctions en test »', () => {
    render(<AdminSidebar />)
    const groupe = screen.getByRole('list', { name: 'Fonctions et suivi' })
    expect(within(groupe).getAllByRole('link').map((l) => l.textContent?.trim())).toEqual([
      'Fonctions en test',
      'Fréquentation',
    ])
  })
})

describe('AdminSidebar — navigation par monde (story backlog-admin-14a)', () => {
  const titresDeGroupes = () => screen.queryAllByRole('heading', { level: 3 }).map((h) => h.textContent)

  it('AC1 — « Accueil », puis six groupes titrés, dans l’ordre de l’arbre', () => {
    const { container } = render(<AdminSidebar />)
    const liens = within(container.querySelector('nav') as HTMLElement).getAllByRole('link').map((l) => l.textContent?.trim())
    expect(liens[0]).toBe('Accueil')
    expect(titresDeGroupes()).toEqual(['Général', 'Apparence', 'Territoires', 'Espèces', 'Fonctions et suivi', 'Sécurité'])
    // L'ordre des pages, dérivé du registre et jamais recopié : chaque groupe est une liste nommée.
    for (const g of GROUPES_NAV) {
      const liste = screen.getByRole('list', { name: g.label })
      expect(within(liste).getAllByRole('link').map((l) => l.getAttribute('href'))).toEqual(g.entrees.map((e) => e.href))
    }
  })

  it('AC1 — les deux « Graphiques » sont distincts par leur groupe (`aria-labelledby`)', () => {
    render(<AdminSidebar />)
    const graphiques = screen.getAllByRole('link', { name: 'Graphiques' })
    expect(graphiques.map((l) => l.getAttribute('href'))).toEqual(['/admin/territoires/graphiques', '/admin/especes/graphiques'])
    expect(within(screen.getByRole('list', { name: 'Territoires' })).getByRole('link', { name: 'Graphiques' }))
      .toHaveAttribute('href', '/admin/territoires/graphiques')
    expect(within(screen.getByRole('list', { name: 'Espèces' })).getByRole('link', { name: 'Graphiques' }))
      .toHaveAttribute('href', '/admin/especes/graphiques')
  })

  it('AC3 — mode `territoire` : le groupe Espèces n’est PAS rendu (ni titre, ni lien, ni grisé)', () => {
    const { container } = render(<AdminSidebar appMode="territoire" />)
    expect(titresDeGroupes()).not.toContain('Espèces')
    expect(container.querySelector('a[href^="/admin/especes"]')).toBeNull()
    expect(container.querySelector('[aria-disabled]')).toBeNull()
    expect(titresDeGroupes()).toContain('Territoires')
  })

  it('AC3 — mode `espece` : symétrique, le groupe Territoires disparaît', () => {
    const { container } = render(<AdminSidebar appMode="espece" />)
    expect(titresDeGroupes()).not.toContain('Territoires')
    expect(container.querySelector('a[href^="/admin/territoires"]')).toBeNull()
    expect(titresDeGroupes()).toContain('Espèces')
  })

  it('bac à sable : Fréquentation et Sécurité retirées, et le groupe Sécurité, VIDE, n’est pas rendu', () => {
    render(<AdminSidebar sandbox />)
    expect(screen.queryByRole('link', { name: 'Fréquentation' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Sécurité' })).toBeNull()
    expect(titresDeGroupes()).not.toContain('Sécurité')
    // Le groupe « Fonctions et suivi » garde « Fonctions en test » : il reste.
    expect(titresDeGroupes()).toContain('Fonctions et suivi')
  })

  it('le lien « Types de territoire » n’est pas actif sur une sous-page du groupe (plus long préfixe)', () => {
    // `usePathname` est mocké sur `/admin/securite` ; on vérifie ici la règle sur le registre réel.
    render(<AdminSidebar />)
    expect(screen.getByRole('link', { name: 'Types de territoire' })).not.toHaveAttribute('aria-current')
  })
})

describe('AdminSidebar - a11y (sweep 30 composants)', () => {
  it('expose aria-current="page" sur le lien nav actif (route /admin/securite mockée)', () => {
    render(<AdminSidebar />)
    const activeLink = screen.getByRole('link', { name: /sécurité/i })
    expect(activeLink).toHaveAttribute('aria-current', 'page')
  })

  it('n expose pas aria-current sur les liens nav inactifs', () => {
    render(<AdminSidebar />)
    const inactiveLink = screen.getByRole('link', { name: /territoire/i })
    expect(inactiveLink).not.toHaveAttribute('aria-current')
  })
})

// ─── Story backlog-admin-22 : version du logiciel en pied de menu ──────────────────────────

describe('AdminSidebar : version du logiciel (story backlog-admin-22)', () => {
  const SHA = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678'
  const AVEC_SHA = {
    libelle: 'Version a1b2c3d · 2 oct. 2026',
    titre: SHA,
    aCopier: `a1b2c3d (${SHA}) · 2026-10-02 · obs.example.org`,
  }
  const SEMVER = { libelle: 'Version 0.1.0 · 2 oct. 2026', titre: null, aCopier: '0.1.0 · 2026-10-02 · obs.example.org' }

  const bouton = () => screen.getByRole('button', { name: /^Copier la version du logiciel/ })

  function clipboard(writeText: (t: string) => Promise<void>) {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn(writeText) }, configurable: true })
    return navigator.clipboard.writeText as ReturnType<typeof vi.fn>
  }

  afterEach(() => {
    vi.useRealTimers()
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
  })

  it('AC5 : SHA connu, libellé et SHA complet en `title`, sous « Retour au site »', () => {
    const { container } = render(<AdminSidebar version={AVEC_SHA} />)
    expect(bouton()).toHaveTextContent('Version a1b2c3d · 2 oct. 2026')
    expect(bouton()).toHaveAttribute('title', SHA)
    expect(bouton()).toHaveAttribute('type', 'button')
    // D2 : dans le pied de menu, APRÈS le lien de retour, sans icône.
    const pied = screen.getByText('Retour au site').closest('div')!
    expect(pied).toContainElement(bouton())
    expect(screen.getByText('Retour au site').compareDocumentPosition(bouton()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(bouton().querySelector('svg')).toBeNull()
    expect(container.querySelector('nav')).not.toContainElement(bouton())
  })

  it('AC5 : SemVer, `Version 0.1.0 · …`, aucun `title`', () => {
    render(<AdminSidebar version={SEMVER} />)
    expect(bouton()).toHaveTextContent('Version 0.1.0 · 2 oct. 2026')
    expect(bouton()).not.toHaveAttribute('title')
  })

  it('AC5 : rien de résoluble, aucune ligne et aucun nœud vide', () => {
    const { container } = render(<AdminSidebar version={null} />)
    expect(screen.queryByRole('button', { name: /version/i })).toBeNull()
    expect(container.querySelector('[aria-live]')).toBeNull()
    expect(container.textContent).not.toMatch(/Version|undefined|null/)
  })

  it('AC5 : prop absente (bac à sable anonyme), aucune ligne', () => {
    render(<AdminSidebar />)
    expect(screen.queryByRole('button', { name: /version/i })).toBeNull()
  })

  it('AC10 : la ligne lit un jeton sémantique de l’admin, pas une classe de palette brute', () => {
    render(<AdminSidebar version={AVEC_SHA} />)
    expect(bouton().className).toMatch(/text-\(--admin-text-muted\)/)
    expect(bouton().className).not.toMatch(/(?<![\w-])text-(?:gray|slate|white|black)/)
  })

  it('AC9 : un clic copie la chaîne complète et annonce « Copié » pendant 2 s', async () => {
    vi.useFakeTimers()
    const ecrire = clipboard(async () => {})
    render(<AdminSidebar version={AVEC_SHA} />)
    const annonce = document.querySelector('[aria-live="polite"]')!
    expect(annonce).toBeInTheDocument()
    expect(annonce).toHaveTextContent('')

    await act(async () => { fireEvent.click(bouton()) })
    expect(ecrire).toHaveBeenCalledWith(AVEC_SHA.aCopier)
    expect(annonce).toHaveTextContent('Copié')

    await act(async () => { vi.advanceTimersByTime(1999) })
    expect(annonce).toHaveTextContent('Copié')
    await act(async () => { vi.advanceTimersByTime(1) })
    expect(annonce).toHaveTextContent('')
  })

  it('AC9 : copie rejetée, le texte à copier est affiché et sélectionné', async () => {
    clipboard(async () => { throw new Error('NotAllowedError') })
    render(<AdminSidebar version={AVEC_SHA} />)
    await act(async () => { fireEvent.click(bouton()) })
    const texte = screen.getByText(AVEC_SHA.aCopier)
    expect(window.getSelection()?.toString()).toBe(AVEC_SHA.aCopier)
    expect(texte).toBeInTheDocument()
    expect(document.querySelector('[aria-live="polite"]')).not.toHaveTextContent('Copié')
  })

  it('AC9 : sans `navigator.clipboard` (contexte non sécurisé), même repli', async () => {
    render(<AdminSidebar version={SEMVER} />)
    await act(async () => { fireEvent.click(bouton()) })
    expect(window.getSelection()?.toString()).toBe(SEMVER.aCopier)
  })
})
