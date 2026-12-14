// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-chargement-orbes` (AC7) : forme, animation et couleurs du chargement sur la page
 * Couleurs, avec les vrais réglages et le vrai aperçu.
 *
 * ⚠️ jsdom n'a pas de canvas : la librairie est remplacée par un témoin qui expose ses props.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import type { ChangementAdmin, ResultatLot } from '@/hooks/useAdminConfig'

const saveMany = vi.fn(
  async (changes: ChangementAdmin[]): Promise<ResultatLot | null> => ({
    updated_at: Object.fromEntries(changes.map((c) => [c.key, '2026-10-20T12:00:00.000Z'])),
    versions: Object.fromEntries(changes.map((c) => [c.key, `v2-${c.key}`])),
  }),
)
vi.mock('@/hooks/useAdminConfig', () => ({
  useAdminConfig: () => ({
    saveMany,
    toast: { visible: false, message: '', isError: false },
    dernierRefusSandbox: () => false,
    ouvrirPreview: vi.fn(),
  }),
}))
vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/couleurs',
  useRouter: () => ({ push: vi.fn() }),
}))
const loadAdminConfig = vi.fn()
vi.mock('@/lib/data/admin', () => ({
  loadAdminConfig: (...a: unknown[]) => loadAdminConfig(...a),
}))
// Story backlog-arbre-couleurs-4 : les aperçus de l'arbre lisent le catalogue ; il reste en vol ici.
vi.mock('@/utils/csvLoader', () => ({ loadCatalogueEspeces: () => new Promise(() => {}) }))
vi.mock('@/lib/sandboxAdmin', () => ({ isSandboxAdminEnabled: () => false }))
vi.mock('thinking-orbs', () => ({
  ThinkingOrb: (props: { state: string; color: string }) => (
    <canvas data-testid="orbe-canvas" data-etat={props.state} data-couleur={props.color} />
  ),
}))

import CouleursPageClient from '../CouleursPageClient'

const STOCKE = {
  primary_ramp: ['#2d5016', '#3d6b20', '#4a7c59', '#6b9e6b', '#8fbc8f'],
  background_auto: true,
  accent_color: '#a76528',
  spinner_color: '#1d4ed8',
}

beforeEach(() => {
  saveMany.mockClear()
  loadAdminConfig.mockReset()
})

async function rendre(theme: Record<string, unknown> = STOCKE) {
  loadAdminConfig.mockResolvedValue({ config: { theme }, updatedAt: {}, versions: { theme: 'v-theme' } })
  render(<CouleursPageClient />)
  await screen.findByRole('heading', { name: 'Forme du chargement' })
}

const reglage = (titre: string) =>
  screen.getByRole('heading', { level: 3, name: titre }).closest('[data-reglage]') as HTMLElement
const groupe = (titre: string) => within(reglage(titre)).getByRole('radiogroup')
const option = (titre: string, nom: RegExp | string) => within(groupe(titre)).getByRole('radio', { name: nom })
const retablir = (titre: string) => within(reglage(titre)).getByRole('button', { name: 'Rétablir le réglage par défaut' })
const enregistrer = () =>
  fireEvent.click(within(screen.getByTestId('save-bar')).getByRole('button', { name: 'Enregistrer' }))

async function entreeTheme(): Promise<Record<string, unknown>> {
  await waitFor(() => expect(saveMany).toHaveBeenCalledOnce())
  return saveMany.mock.calls[0][0][0].data as Record<string, unknown>
}

describe('Forme du chargement', () => {
  it('rangée à côté de « Couleur de chargement », étiquetée par son titre, la roue cochée par défaut', async () => {
    await rendre()
    expect(groupe('Forme du chargement').getAttribute('aria-labelledby')).toBe('titre-reglage-formeChargement')
    expect(option('Forme du chargement', 'Roue').getAttribute('aria-checked')).toBe('true')
    expect(option('Forme du chargement', 'Orbe').getAttribute('aria-checked')).toBe('false')
    expect(retablir('Forme du chargement')).toBeDisabled()
    // Sans l'orbe, aucun choix d'animation.
    expect(screen.queryByRole('heading', { name: 'Animation de l’orbe' })).toBeNull()
  })

  it('choisir l’orbe : l’animation apparaît, l’aperçu passe à l’orbe avant l’enregistrement, et le champ part', async () => {
    await rendre()
    fireEvent.click(option('Forme du chargement', 'Orbe'))
    expect(await screen.findByRole('heading', { name: 'Animation de l’orbe' })).toBeDefined()
    // L'aperçu de la page suit le brouillon : sa vignette devient l'orbe, dans la couleur de chargement.
    const apercu = screen.getByTestId('apercu-site')
    await waitFor(() => expect(within(apercu).getByTestId('orbe-canvas')).toBeDefined())
    expect(within(apercu).getByTestId('orbe-canvas').getAttribute('data-couleur')).toBe('#1d4ed8')
    enregistrer()
    expect(await entreeTheme()).toMatchObject({ spinner_style: 'orbe', spinner_color: '#1d4ed8' })
  })

  it('« Rétablir » retire le champ, il n’écrit jamais `roue`', async () => {
    await rendre({ ...STOCKE, spinner_style: 'orbe' })
    fireEvent.click(retablir('Forme du chargement'))
    expect(option('Forme du chargement', 'Roue').getAttribute('aria-checked')).toBe('true')
    enregistrer()
    expect(await entreeTheme()).not.toHaveProperty('spinner_style')
  })

  it('flèches : déplacent le focus et la sélection, en boucle', async () => {
    await rendre()
    const roue = option('Forme du chargement', 'Roue')
    roue.focus()
    fireEvent.keyDown(roue, { key: 'ArrowRight' })
    expect(option('Forme du chargement', 'Orbe').getAttribute('aria-checked')).toBe('true')
    expect(document.activeElement).toBe(option('Forme du chargement', 'Orbe'))
    fireEvent.keyDown(option('Forme du chargement', 'Orbe'), { key: 'ArrowRight' })
    expect(option('Forme du chargement', 'Roue').getAttribute('aria-checked')).toBe('true')
  })
})

describe('Animation de l’orbe', () => {
  it('les neuf animations, en français, chacune animée dans la couleur de chargement', async () => {
    await rendre({ ...STOCKE, spinner_style: 'orbe' })
    const radios = within(groupe('Animation de l’orbe')).getAllByRole('radio')
    expect(radios.map((r) => r.textContent)).toEqual([
      'Respiration',
      'Maillage',
      'Tressage',
      'Recherche',
      'Orbites',
      'Ondulation',
      'Ruban',
      'Quarts de tour',
      'Formes',
    ])
    expect(radios[0].getAttribute('aria-checked')).toBe('true')
    await waitFor(() => expect(within(groupe('Animation de l’orbe')).getAllByTestId('orbe-canvas')).toHaveLength(9))
    const canvas = within(groupe('Animation de l’orbe')).getAllByTestId('orbe-canvas')
    expect(canvas.map((c) => c.getAttribute('data-etat'))).toEqual([
      'breathing',
      'connecting',
      'weaving',
      'searching',
      'working',
      'listening',
      'composing',
      'solving',
      'shaping',
    ])
    expect(new Set(canvas.map((c) => c.getAttribute('data-couleur')))).toEqual(new Set(['#1d4ed8']))
  })

  it('le choix part dans `theme`, « Rétablir » le retire', async () => {
    await rendre({ ...STOCKE, spinner_style: 'orbe' })
    fireEvent.click(option('Animation de l’orbe', 'Tressage'))
    expect(option('Animation de l’orbe', 'Tressage').getAttribute('aria-checked')).toBe('true')
    fireEvent.click(retablir('Animation de l’orbe'))
    expect(option('Animation de l’orbe', 'Respiration').getAttribute('aria-checked')).toBe('true')
    fireEvent.click(option('Animation de l’orbe', 'Ruban'))
    enregistrer()
    expect(await entreeTheme()).toMatchObject({ spinner_orbe_etat: 'composing' })
  })
})

describe('Couleurs du chargement', () => {
  it('une seule couleur par défaut, couleurs des graphiques au choix, « Rétablir » retire le champ', async () => {
    await rendre()
    expect(option('Couleurs du chargement', 'Une seule couleur').getAttribute('aria-checked')).toBe('true')
    fireEvent.click(option('Couleurs du chargement', 'Couleurs des graphiques'))
    expect(retablir('Couleurs du chargement')).not.toBeDisabled()
    enregistrer()
    expect(await entreeTheme()).toMatchObject({ spinner_teinte: 'rampe' })
  })

  it('l’aide dit que les fiches gardent la couleur de chargement', async () => {
    await rendre()
    expect(within(reglage('Couleurs du chargement')).getByText(/Les fiches gardent toujours la couleur de chargement\./)).toBeDefined()
  })
})

describe('Taille de l’orbe des fiches', () => {
  const curseur = () => within(reglage('Taille de l’orbe des fiches')).getByTestId('taille-orbe-fiche') as HTMLInputElement

  it('rendue seulement avec la forme Orbe', async () => {
    await rendre()
    expect(screen.queryByRole('heading', { name: 'Taille de l’orbe des fiches' })).toBeNull()
    fireEvent.click(option('Forme du chargement', 'Orbe'))
    expect(await screen.findByRole('heading', { name: 'Taille de l’orbe des fiches' })).toBeDefined()
  })

  it('curseur de 64 à 240 px, 160 par défaut, étiqueté par son titre, la valeur dite en px', async () => {
    await rendre({ ...STOCKE, spinner_style: 'orbe' })
    expect([curseur().min, curseur().max, curseur().value]).toEqual(['64', '240', '160'])
    expect(curseur().getAttribute('aria-labelledby')).toBe('titre-reglage-tailleOrbeFiche')
    expect(curseur().getAttribute('aria-valuetext')).toBe('160 px')
    expect(within(reglage('Taille de l’orbe des fiches')).getByText('160 px')).toBeDefined()
    expect(within(reglage('Taille de l’orbe des fiches')).getByRole('button', { name: 'Rétablir le réglage par défaut' })).toBeDisabled()
  })

  it('l’orbe d’exemple suit le curseur, et la taille part dans `theme`', async () => {
    await rendre({ ...STOCKE, spinner_style: 'orbe' })
    fireEvent.change(curseur(), { target: { value: '200' } })
    await waitFor(() => expect(screen.getByTestId('apercu-orbe-fiche').style.width).toBe('200px'))
    enregistrer()
    expect(await entreeTheme()).toMatchObject({ spinner_orbe_taille_fiche: 200 })
  })

  it('« Rétablir » retire le champ', async () => {
    await rendre({ ...STOCKE, spinner_style: 'orbe', spinner_orbe_taille_fiche: 120 })
    expect(curseur().value).toBe('120')
    fireEvent.click(within(reglage('Taille de l’orbe des fiches')).getByRole('button', { name: 'Rétablir le réglage par défaut' }))
    expect(curseur().value).toBe('160')
    enregistrer()
    expect(await entreeTheme()).not.toHaveProperty('spinner_orbe_taille_fiche')
  })
})
