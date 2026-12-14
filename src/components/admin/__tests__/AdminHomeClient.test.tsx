// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests — AdminHomeClient : l'Accueil de l'admin, écran de LECTURE depuis la story backlog-admin-14a
 * (ses réglages sont partis sur « Périmètre et accueil » et « Présentation des fiches »).
 *
 * Repris de l'ancien `AdminHomeClient.test.tsx` (story backlog-monde-par-defaut-url-racine) :
 * AC5.6 (« État des lieux » dérivé de `landingFor`) et AC16 (« Voir mon site »).
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import type { AppMode, Monde } from '@/lib/appModeCore'
import { AdminHomeClient } from '../AdminHomeClient'
import type { ItemResteAFaire } from '@/lib/resteAFaire'

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a href={href} {...rest}>{children}</a>
  ),
}))

function renderAccueil(
  mode: AppMode,
  world: Monde | null,
  mondeImposeParEnv: Monde | null = null,
  derniereModif: string | null = null,
  items: ItemResteAFaire[] | null = [],
) {
  return render(
    <AdminHomeClient
      mode={mode}
      defaultWorld={world}
      mondeImposeParEnv={mondeImposeParEnv}
      nbTerritoires={3}
      nbVisus={12}
      derniereModif={derniereModif}
      resteAFaire={items}
    />,
  )
}

describe('AC5.6 — « État des lieux » dérivé de landingFor (D12)', () => {
  // Ligne PERMANENTE : elle porte la valeur EFFECTIVE, quel que soit le mode.
  const cas: Array<[AppMode, Monde | null, string]> = [
    ['dual', 'espece', 'Espèces'],
    ['dual', 'territoire', 'Territoires'],
    ['dual', null, 'Territoires'],
    // Périmètre > préférence : l'état des lieux dit la VÉRITÉ, pas l'intention.
    ['territoire', 'espece', 'Territoires'],
    ['espece', 'territoire', 'Espèces'],
  ]

  for (const [mode, world, attendu] of cas) {
    it(`mode=${mode}, stocké=${world} → « ${attendu} »`, () => {
      renderAccueil(mode, world)
      const li = screen.getByText(/arrivent d’abord sur/i).closest('li')
      expect(li?.textContent).toContain(attendu)
    })
  }

  it('`APP_DEFAULT_WORLD` posé : le monde IMPOSÉ, pas la valeur stockée', () => {
    renderAccueil('dual', 'territoire', 'espece')
    expect(screen.getByText(/arrivent d’abord sur/i).closest('li')?.textContent).toContain('Espèces')
  })
})

describe('AC16 — non-régression « Voir mon site »', () => {
  it('pointe sur la racine NUE — c’est ce qui rend le réglage vérifiable en un clic', () => {
    renderAccueil('dual', 'espece')
    expect(screen.getByRole('link', { name: /voir mon site/i })).toHaveAttribute('href', '/')
  })
})

describe('backlog-admin-14a — l’Accueil est un écran de lecture', () => {
  it('un seul h1, « Accueil », sans fil d’Ariane (hors groupe)', () => {
    renderAccueil('dual', null)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Accueil')
    expect(screen.queryByRole('navigation', { name: /fil d.ariane/i })).toBeNull()
  })

  it('aucun bouton « Enregistrer » : les réglages vivent sur leurs pages', () => {
    renderAccueil('dual', null)
    expect(screen.queryByRole('button', { name: /enregistrer/i })).toBeNull()
  })
})

describe('backlog-admin-13b (AC4, AC5) : une seule mention de date, celle du kit', () => {
  it('« État des lieux » porte « Modifié le » sous son titre, jamais « Dernière modification le »', () => {
    renderAccueil('dual', null, null, '02/10/2026 à 14:05')
    expect(screen.getByText('Modifié le 02/10/2026 à 14:05')).toBeTruthy()
    expect(screen.queryByText(/Dernière modification/)).toBeNull()
    // La date est celle de la carte, juste sous son titre (`AdminCard`).
    const titre = screen.getByRole('heading', { name: /État des lieux/ })
    expect(titre.nextElementSibling?.textContent).toBe('Modifié le 02/10/2026 à 14:05')
  })

  it('aucune ligne lue : aucune date, et l’état des lieux reste affiché', () => {
    renderAccueil('dual', null)
    expect(screen.queryByText(/Modifié le/)).toBeNull()
    expect(screen.getByText(/arrivent d’abord sur/i)).toBeTruthy()
  })
})

// ─── Story backlog-admin-15 : l'Accueil devient un tableau de bord ────────────────────────────

describe('backlog-admin-15 (AC7) : en-tête, « État des lieux », « Reste à faire », dans cet ordre', () => {
  it('les deux cartes suivent l’en-tête, sans aucun réglage', () => {
    renderAccueil('dual', null)
    const titres = screen.getAllByRole('heading').map((h) => h.textContent?.trim())
    expect(titres).toEqual(['Accueil', 'État des lieux', 'Reste à faire'])
    for (const role of ['radio', 'radiogroup', 'checkbox', 'switch', 'textbox'] as const) {
      expect(screen.queryAllByRole(role)).toHaveLength(0)
    }
  })
})

describe('backlog-admin-15 (AC8) : chaque ligne de l’état des lieux mène à la page qui la règle', () => {
  const lien = (texte: RegExp) => screen.getByRole('link', { name: texte })

  it('mode double : quatre lignes, quatre liens', () => {
    renderAccueil('dual', 'espece')
    expect(lien(/Votre application/)).toHaveAttribute('href', '/admin/perimetre')
    expect(lien(/arrivent d’abord sur/)).toHaveAttribute('href', '/admin/perimetre')
    expect(lien(/types? de territoire proposés?/)).toHaveAttribute('href', '/admin/territoires')
    expect(lien(/visualisations? actives?/)).toHaveAttribute('href', '/admin/territoires/graphiques')
  })

  it('le lien porte toute la ligne : son nom dit ce qu’il ouvre, valeur comprise', () => {
    renderAccueil('dual', 'espece')
    expect(lien(/Votre application/).textContent).toMatch(/Votre application : Territoires \+ Espèces/)
  })
})

describe('backlog-admin-15 (AC11) : en mode Espèces seul, rien ne renvoie au groupe Territoires', () => {
  it('ni ligne ni lien vers une page Territoires', () => {
    renderAccueil('espece', null)
    expect(screen.queryByText(/types? de territoire/)).toBeNull()
    expect(screen.queryByText(/visualisations? actives?/)).toBeNull()
    for (const a of screen.getAllByRole('link')) {
      expect(a.getAttribute('href') ?? '').not.toMatch(/^\/admin\/territoires/)
    }
    // Les lignes communes aux deux mondes restent.
    expect(screen.getByRole('link', { name: /Votre application/ })).toBeTruthy()
    expect(screen.getByRole('link', { name: /arrivent d’abord sur/ })).toBeTruthy()
  })

  it('mode Territoires seul : les lignes Territoires sont là', () => {
    renderAccueil('territoire', null)
    expect(screen.getByRole('link', { name: /types? de territoire/ })).toBeTruthy()
  })
})

describe('backlog-admin-15 (AC9) : la carte « Reste à faire »', () => {
  const carte = () => screen.getByRole('heading', { name: 'Reste à faire' }).closest('.modern-card') as HTMLElement

  it('un lien par item, dans l’ordre reçu, vers sa page', () => {
    renderAccueil('dual', null, null, null, [
      { phrase: 'Ajouter votre logo', href: '/admin/identite' },
      { phrase: 'Proposer au moins un type de territoire', href: '/admin/territoires' },
    ])
    const liens = within(carte()).getAllByRole('link')
    expect(liens.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Ajouter votre logo', '/admin/identite'],
      ['Proposer au moins un type de territoire', '/admin/territoires'],
    ])
    expect(within(carte()).queryByText(/Rien à signaler/)).toBeNull()
  })

  it('liste vide : « Rien à signaler pour l’instant », jamais une liste vide sous le titre', () => {
    renderAccueil('dual', null)
    expect(within(carte()).getByText('Rien à signaler pour l’instant.')).toBeTruthy()
    expect(within(carte()).queryByRole('list')).toBeNull()
  })

  it('base muette : le dit, jamais « Rien à signaler » (une lecture ratée n’est pas une instance complète)', () => {
    renderAccueil('dual', null, null, null, null)
    expect(within(carte()).getByText('Impossible de lire la configuration pour l’instant.')).toBeTruthy()
    expect(within(carte()).queryByText(/Rien à signaler/)).toBeNull()
  })
})
