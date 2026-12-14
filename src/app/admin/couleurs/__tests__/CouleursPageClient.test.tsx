// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests de la page Couleurs (story backlog-admin-13a) : structure au kit, un seul lot avec la
 * version, brouillon parti de la valeur stockée, fond de page posté comme avant la migration.
 *
 * Story backlog-admin-25 : la page est rangée en sections (`SECTIONS_COULEURS`) ; les réglages
 * se trouvent par leur titre (`<h3>`), jamais par leur position.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import type { ChangementAdmin, ResultatLot } from '@/hooks/useAdminConfig'

const saveMany = vi.fn(
  async (changes: ChangementAdmin[]): Promise<ResultatLot | null> => ({
    updated_at: Object.fromEntries(changes.map((c) => [c.key, '2026-10-02T12:05:00.000Z'])),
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

// Story backlog-admin-21 : le mock garde l'id de description que la page passe (AC2).
vi.mock('@/components/admin/RampPicker', () => ({
  RampPicker: ({ nColors, descriptionId }: { nColors: number; descriptionId?: string }) => (
    <div data-testid={`rampe-${nColors}`} data-description={descriptionId} />
  ),
}))
vi.mock('@/lib/sandboxAdmin', () => ({ isSandboxAdminEnabled: () => false }))

import CouleursPageClient, { themeAPoster } from '../CouleursPageClient'
import CouleursPage from '../page'

const STOCKE = {
  primary_ramp: ['#2d5016', '#3d6b20', '#4a7c59', '#6b9e6b', '#8fbc8f'],
  chart_ramp: ['#1a7a43', '#12a074', '#1f8fb0', '#8a4f9c', '#c9512a', '#d99514', '#6ba32b'],
  background_auto: true,
  accent_color: '#a76528',
  polygon_color_light: '#2d5016',
  polygon_color_dark: '#ffffff',
  icon_color: '#a76528',
}

const SECTIONS = ['Identité', 'Graphiques', 'Interface', 'Sommaire']

const REGLAGES = [
  'Couleur primaire',
  'Couleur d’accentuation',
  'Texte sur la couleur d’accentuation',
  'Noms de territoire et icônes de liste',
  'Fond de page',
  'Couleurs des graphiques',
  'Couleurs de l’arbre du vivant',
  'Contours de polygone',
  'Bordure des champs',
  // Story backlog-chargement-orbes : « Animation de l’orbe » n'est rendue qu'avec la forme Orbe.
  'Forme du chargement',
  'Couleur de chargement',
  'Couleurs du chargement',
  'Statistiques non affichées',
  'Texte secondaire',
  'Texte du sommaire',
  'Icônes et surbrillance du sommaire',
]

function charge(theme: Record<string, unknown> = STOCKE, updatedAt: Record<string, string> = {}) {
  return { config: { theme }, updatedAt, versions: { theme: 'v-theme' } }
}

beforeEach(() => {
  saveMany.mockClear()
  loadAdminConfig.mockReset()
})

async function rendre(payload: unknown = charge()) {
  loadAdminConfig.mockResolvedValue(payload)
  render(<CouleursPageClient />)
  await screen.findByRole('heading', { name: 'Couleur primaire' })
}

const section = (titre: string) =>
  screen.getByRole('heading', { level: 2, name: titre }).closest('.modern-card') as HTMLElement
const reglage = (titre: string) =>
  screen.getByRole('heading', { level: 3, name: titre }).closest('[data-reglage]') as HTMLElement
const couleur = (titre: string, i = 0) => reglage(titre).querySelectorAll('input[type="color"]')[i] as HTMLInputElement
const barre = () => screen.getByTestId('save-bar')
const enregistrer = () => fireEvent.click(within(barre()).getByRole('button', { name: 'Enregistrer' }))
const basculerAuto = () => fireEvent.click(screen.getByRole('switch', { name: /Dériver automatiquement/ }))

async function lotPoste(): Promise<ChangementAdmin[]> {
  await waitFor(() => expect(saveMany).toHaveBeenCalledOnce())
  return saveMany.mock.calls[0][0]
}

// ─── Structure (AC6, AC4) ────────────────────────────────────────────────────

describe('CouleursPage : structure de page (AC6)', () => {
  it('un seul h1 à l’icône du menu, `max-w-5xl`, la phrase-contrat, aucune grille de page', async () => {
    loadAdminConfig.mockResolvedValue(charge())
    const { container } = render(await CouleursPage())
    await screen.findByRole('heading', { name: 'Couleur primaire' })

    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Couleurs')
    expect(container.querySelector('.max-w-5xl')).not.toBeNull()
    expect(container.querySelector('[class*="xl:grid-cols-2"]')).toBeNull()
    expect(screen.getByText(/^Ce que vos visiteurs voient : /)).toBeDefined()
  })

  it('« Modifié le » n’est plus dans l’en-tête : chaque section, qui écrit `theme`, porte la date une fois', async () => {
    await rendre(charge(STOCKE, { theme: '01/10/2026 à 09:00' }))
    for (const titre of SECTIONS) {
      expect(within(section(titre)).getAllByText('Modifié le 01/10/2026 à 09:00')).toHaveLength(1)
    }
    expect(screen.getAllByText(/Modifié le/)).toHaveLength(SECTIONS.length)
  })

  it('aucun bouton d’enregistrement avant une modification', async () => {
    await rendre()
    // Le « Enregistrer » du volet « Administration » de l'aperçu (story 21) est sous `inert`, hors
    // de l'arbre d'accessibilité du navigateur ; jsdom n'applique pas `inert` aux rôles.
    const actifs = screen.queryAllByRole('button', { name: /^Enregistrer/ }).filter((b) => !b.closest('[inert]'))
    expect(actifs).toEqual([])
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })
})

// ─── Sections (story 25, AC1, AC3, AC10) ─────────────────────────────────────

describe('CouleursPage : quatre sections au kit, un `<h3>` par réglage (story 25, story backlog-sommaire-3b)', () => {
  it('les sections rendues, dans l’ordre, en `<h2>` de carte (Interface depuis la story 20)', async () => {
    await rendre()
    const cartes = [...document.querySelectorAll('.modern-card')]
    expect(cartes.map((c) => c.querySelector('h2')?.textContent)).toEqual(SECTIONS)
  })

  it('chaque section porte sa phrase sous le titre', async () => {
    await rendre()
    expect(within(section('Identité')).getByText('Les couleurs de votre marque, reprises dans tout l’observatoire.')).toBeDefined()
    expect(
      within(section('Graphiques')).getByText('Les couleurs qui dessinent vos données : graphiques et contours sur la carte.'),
    ).toBeDefined()
  })

  it('un `<h3>` par réglage, dans l’ordre déclaré, chacun dans sa section', async () => {
    await rendre()
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(REGLAGES)
    expect(within(section('Identité')).getAllByRole('heading', { level: 3 })).toHaveLength(5)
    expect(within(section('Graphiques')).getAllByRole('heading', { level: 3 })).toHaveLength(3)
    expect(within(section('Interface')).getAllByRole('heading', { level: 3 })).toHaveLength(6)
    expect(within(section('Sommaire')).getAllByRole('heading', { level: 3 })).toHaveLength(2)
  })

  it('aucune carte imbriquée, aucune grille de page', async () => {
    loadAdminConfig.mockResolvedValue(charge())
    const { container } = render(<CouleursPageClient />)
    await screen.findByRole('heading', { name: 'Couleur primaire' })
    expect(container.querySelector('.modern-card .modern-card')).toBeNull()
    expect(container.querySelector('[class*="grid-cols-2"]')).toBeNull()
  })

  it('les anciens titres « Primaire UI » et « Graphiques » de réglage ont disparu (AC10)', async () => {
    await rendre()
    expect(screen.queryByRole('heading', { name: 'Primaire UI' })).toBeNull()
    expect(screen.queryByRole('heading', { level: 3, name: 'Graphiques' })).toBeNull()
  })

  it('un réglage focalisé n’est pas masqué par l’aperçu : marge de défilement sur le bloc et ses descendants (AC7)', async () => {
    await rendre()
    for (const titre of REGLAGES) {
      expect(reglage(titre).className).toContain('md:scroll-mt-[180px]')
      expect(reglage(titre).className).toContain('md:[&_*]:scroll-mt-[180px]')
    }
  })
})

// ─── Le lot (AC2, AC3, AC9) ──────────────────────────────────────────────────

describe('CouleursPage : un seul lot, la valeur stockée, la version (AC2, AC3, AC9)', () => {
  it('deux cartes modifiées partent en UNE entrée `theme`, avec sa version', async () => {
    await rendre()
    fireEvent.change(couleur('Couleur d’accentuation'), { target: { value: '#c0392b' } })
    fireEvent.change(couleur('Contours de polygone', 1), { target: { value: '#eeeeee' } })
    expect(within(barre()).getByText('2 modifications non enregistrées')).toBeDefined()
    enregistrer()

    const lot = await lotPoste()
    expect(lot).toHaveLength(1)
    expect(lot[0].key).toBe('theme')
    expect(lot[0].version).toBe('v-theme')
    expect(lot[0].data).toEqual({ ...STOCKE, accent_color: '#c0392b', polygon_color_dark: '#eeeeee' })
  })

  it('un réglage d’Identité et un de Graphiques : la même entrée `theme` qu’avant la story (AC9)', async () => {
    await rendre()
    fireEvent.change(couleur('Noms de territoire et icônes de liste'), { target: { value: '#112233' } })
    fireEvent.change(couleur('Contours de polygone', 0), { target: { value: '#445566' } })
    enregistrer()

    const lot = await lotPoste()
    expect(lot).toHaveLength(1)
    expect(lot[0].data).toEqual({ ...STOCKE, icon_color: '#112233', polygon_color_light: '#445566' })
  })

  it('un champ que la base ne porte pas reste absent (méta-patron 6), un champ inconnu est gardé', async () => {
    const stocke = { primary_ramp: ['#0b3d0b'], champ_futur: 'garde' }
    await rendre(charge(stocke))
    fireEvent.change(couleur('Couleur d’accentuation'), { target: { value: '#c0392b' } })
    enregistrer()

    const lot = await lotPoste()
    expect(lot[0].data).toEqual({ primary_ramp: ['#0b3d0b'], champ_futur: 'garde', accent_color: '#c0392b' })
  })

  it('après le succès, chaque carte affiche la nouvelle date (fuseau de Paris) et la barre disparaît', async () => {
    await rendre()
    fireEvent.change(couleur('Couleur d’accentuation'), { target: { value: '#c0392b' } })
    enregistrer()

    await within(section('Identité')).findByText('Modifié le 02/10/2026 à 14:05')
    expect(within(section('Graphiques')).getByText('Modifié le 02/10/2026 à 14:05')).toBeDefined()
    await waitFor(() => expect(screen.queryByTestId('save-bar')).toBeNull())
  })
})

// ─── Fond de page ────────────────────────────────────────────────────────────

describe('CouleursPage : fond de page, posté comme avant la migration (AC9)', () => {
  it('passer en manuel sans teintes stockées poste les deux teintes affichées par défaut', async () => {
    await rendre()
    basculerAuto()
    enregistrer()

    const lot = await lotPoste()
    expect(lot[0].data).toEqual({ ...STOCKE, background_auto: false, background_ramp: ['#a76528', '#22c55e'] })
  })

  it('repasser en automatique revient à la valeur stockée : aucune modification', async () => {
    await rendre()
    basculerAuto()
    fireEvent.change(couleur('Fond de page', 0), { target: { value: '#111111' } })
    basculerAuto()
    // Revue 13a : les teintes saisies ne partent pas en automatique, elles ne comptent donc pas.
    // Sans cela, « Enregistrer » écrivait la valeur stockée à vide (version et date avancées).
    expect(screen.queryByTestId('save-bar')).toBeNull()

    // Repasser en manuel rend les teintes saisies.
    basculerAuto()
    expect(couleur('Fond de page', 0).value).toBe('#111111')
  })

  it('un thème manuel repassé en automatique puis en manuel garde ses teintes stockées', async () => {
    await rendre(charge({ ...STOCKE, background_auto: false, background_ramp: ['#000000', '#ffffff'] }))
    basculerAuto()
    basculerAuto()
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })

  it('l’aperçu d’une icône non réglée suit l’accent, comme le site public (`resolveTheme`)', async () => {
    const { icon_color: _icone, ...sansIcone } = STOCKE
    void _icone
    await rendre(charge({ ...sansIcone, accent_color: '#123456' }))
    expect(couleur('Noms de territoire et icônes de liste').value).toBe('#123456')
  })

  it('un thème sans `background_auto` (automatique par défaut) le reste après un aller-retour', async () => {
    const { background_auto: _auto, ...sansAuto } = STOCKE
    void _auto
    await rendre(charge(sansAuto))
    basculerAuto()
    basculerAuto()
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })

  it('en manuel, une teinte modifiée part avec sa voisine', async () => {
    await rendre(charge({ ...STOCKE, background_auto: false, background_ramp: ['#000000', '#ffffff'] }))
    fireEvent.change(couleur('Fond de page', 1), { target: { value: '#00ff00' } })
    enregistrer()

    const lot = await lotPoste()
    expect((lot[0].data as { background_ramp: string[] }).background_ramp).toEqual(['#000000', '#00ff00'])
  })
})

// ─── Statistiques non affichées (story backlog-admin-20) ─────────────────────

describe('CouleursPage : « Statistiques non affichées » (story 20, AC6, AC7)', () => {
  const hex = () => screen.getByLabelText('Statistiques non affichées : code hexadécimal') as HTMLInputElement
  const selecteur = () => screen.getByLabelText('Statistiques non affichées : sélecteur') as HTMLInputElement
  const retablir = () => within(reglage('Statistiques non affichées')).getByRole('button', { name: 'Rétablir la couleur par défaut' })
  const avertissement = () => within(reglage('Statistiques non affichées')).queryByText(/Libellé peu lisible/)

  it('rangé dans Interface, avec son aide ; champ absent : le gris par défaut est montré', async () => {
    await rendre()
    expect(within(section('Interface')).getByRole('heading', { level: 3, name: 'Statistiques non affichées' })).toBeDefined()
    expect(within(reglage('Statistiques non affichées')).getByText(/Le libellé est écrit en blanc/)).toBeDefined()
    expect(hex().value).toBe('#6b7280')
    expect(retablir()).toBeDisabled()
  })

  it('la couleur choisie part dans l’entrée `theme` du lot, le reste tel que stocké', async () => {
    await rendre()
    fireEvent.change(selecteur(), { target: { value: '#374151' } })
    enregistrer()
    const lot = await lotPoste()
    expect(lot).toHaveLength(1)
    expect(lot[0].data).toEqual({ ...STOCKE, stat_inactive_color: '#374151' })
  })

  it('« Rétablir » retire le champ stocké : il ne part plus, aucun défaut n’est écrit', async () => {
    await rendre(charge({ ...STOCKE, stat_inactive_color: '#374151' }))
    expect(hex().value).toBe('#374151')
    fireEvent.click(retablir())
    expect(hex().value).toBe('#6b7280')
    enregistrer()
    const lot = await lotPoste()
    expect(lot[0].data).toEqual(STOCKE)
    expect(lot[0].data).not.toHaveProperty('stat_inactive_color')
  })

  it('choisir puis rétablir un champ absent : aucune modification', async () => {
    await rendre()
    fireEvent.change(selecteur(), { target: { value: '#374151' } })
    fireEvent.click(retablir())
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })

  it('sous 4,5:1, un avertissement non bloquant donne le ratio mesuré ; « Enregistrer » reste actif', async () => {
    await rendre()
    fireEvent.change(selecteur(), { target: { value: '#9ca3af' } })
    // « Avertissement : » est le libellé de ton lu par les lecteurs d'écran (`AdminNotice`).
    expect(avertissement()?.textContent).toBe('Avertissement : Libellé peu lisible : 2,5:1, il faut au moins 4,5:1')
    expect(within(barre()).getByRole('button', { name: 'Enregistrer' })).not.toBeDisabled()
    enregistrer()
    const lot = await lotPoste()
    expect(lot[0].data).toMatchObject({ stat_inactive_color: '#9ca3af' })
  })

  it('au-dessus de 4,5:1, aucun avertissement (défaut compris)', async () => {
    await rendre()
    expect(avertissement()).toBeNull()
    fireEvent.change(selecteur(), { target: { value: '#374151' } })
    expect(avertissement()).toBeNull()
  })
})

// ─── Couleur de chargement (story backlog-admin-18) ──────────────────────────

describe('CouleursPage : « Couleur de chargement » (story 18, AC5)', () => {
  const hex = () => screen.getByLabelText('Couleur de chargement : code hexadécimal') as HTMLInputElement
  const selecteur = () => screen.getByLabelText('Couleur de chargement : sélecteur') as HTMLInputElement
  const retablir = () => within(reglage('Couleur de chargement')).getByRole('button', { name: 'Rétablir la couleur par défaut' })

  it('rangé dans Interface, devant « Statistiques non affichées », avec son aide', async () => {
    await rendre()
    const titres = within(section('Interface'))
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent)
    expect(titres).toEqual([
      'Bordure des champs',
      'Forme du chargement',
      'Couleur de chargement',
      'Couleurs du chargement',
      'Statistiques non affichées',
      'Texte secondaire',
    ])
    expect(
      within(reglage('Couleur de chargement')).getByText(
        'Roue ou orbe affichée pendant le chargement des pages, de la carte et des listes. Par défaut : ambre.',
      ),
    ).toBeDefined()
  })

  it('le réglage dit que l’icône de mise à jour des fiches suit l’accent, pas cette couleur (AC6)', async () => {
    await rendre()
    expect(
      within(reglage('Couleur de chargement')).getByText(
        'L’icône « Mise à jour des statistiques… » des fiches suit la couleur d’accentuation.',
      ),
    ).toBeDefined()
  })

  it('champ absent : le sélecteur part de l’ambre en hex (`#e17100`), sans l’écrire', async () => {
    await rendre()
    expect(hex().value).toBe('#e17100')
    expect(selecteur().value).toBe('#e17100')
    expect(retablir()).toBeDisabled()
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })

  it('la couleur choisie part dans l’entrée `theme` du lot, le reste tel que stocké', async () => {
    await rendre()
    fireEvent.change(selecteur(), { target: { value: '#1d4ed8' } })
    enregistrer()
    const lot = await lotPoste()
    expect(lot).toHaveLength(1)
    expect(lot[0].data).toEqual({ ...STOCKE, spinner_color: '#1d4ed8' })
  })

  it('« Rétablir » retire le champ stocké : il ne part plus, aucun défaut n’est écrit', async () => {
    await rendre(charge({ ...STOCKE, spinner_color: '#1d4ed8' }))
    expect(hex().value).toBe('#1d4ed8')
    fireEvent.click(retablir())
    expect(hex().value).toBe('#e17100')
    enregistrer()
    const lot = await lotPoste()
    expect(lot[0].data).toEqual(STOCKE)
    expect(lot[0].data).not.toHaveProperty('spinner_color')
  })

  it('choisir puis rétablir un champ absent : aucune modification', async () => {
    await rendre()
    fireEvent.change(selecteur(), { target: { value: '#1d4ed8' } })
    fireEvent.click(retablir())
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })
})

// ─── Bordure des champs (story backlog-admin-19) ─────────────────────────────

describe('CouleursPage : « Bordure des champs » (story 19, AC5)', () => {
  const hex = () => screen.getByLabelText('Bordure des champs : code hexadécimal') as HTMLInputElement
  const selecteur = () => screen.getByLabelText('Bordure des champs : sélecteur') as HTMLInputElement
  const retablir = () => within(reglage('Bordure des champs')).getByRole('button', { name: 'Rétablir la couleur par défaut' })

  it('première place de la section Interface, avec son aide', async () => {
    await rendre()
    const titres = within(section('Interface'))
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent)
    expect(titres[0]).toBe('Bordure des champs')
    expect(
      within(reglage('Bordure des champs')).getByText(
        'Contour des champs de recherche, des listes déroulantes et des déclencheurs de filtres. ' +
          'Chaque emplacement garde sa propre transparence. Par défaut : doré clair.',
      ),
    ).toBeDefined()
  })

  it('champ absent : le sélecteur part du doré clair en hex (`#fee685`), sans l’écrire', async () => {
    await rendre()
    expect(hex().value).toBe('#fee685')
    expect(selecteur().value).toBe('#fee685')
    expect(retablir()).toBeDisabled()
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })

  it('la couleur choisie part dans l’entrée `theme` du lot, le reste tel que stocké', async () => {
    await rendre()
    fireEvent.change(selecteur(), { target: { value: '#1d4ed8' } })
    enregistrer()
    const lot = await lotPoste()
    expect(lot).toHaveLength(1)
    expect(lot[0].data).toEqual({ ...STOCKE, field_border_color: '#1d4ed8' })
  })

  it('« Rétablir » retire le champ stocké : il ne part plus, aucun défaut n’est écrit', async () => {
    await rendre(charge({ ...STOCKE, field_border_color: '#1d4ed8' }))
    expect(hex().value).toBe('#1d4ed8')
    fireEvent.click(retablir())
    expect(hex().value).toBe('#fee685')
    enregistrer()
    const lot = await lotPoste()
    expect(lot[0].data).toEqual(STOCKE)
    expect(lot[0].data).not.toHaveProperty('field_border_color')
  })
})

// ─── Texte secondaire (story backlog-admin-34) ───────────────────────────────

describe('CouleursPage : « Texte secondaire » (story 34, AC5, AC6)', () => {
  const hex = () => screen.getByLabelText('Texte secondaire : code hexadécimal') as HTMLInputElement
  const selecteur = () => screen.getByLabelText('Texte secondaire : sélecteur') as HTMLInputElement
  const retablir = () => within(reglage('Texte secondaire')).getByRole('button', { name: 'Rétablir la couleur par défaut' })
  const badge = () => within(reglage('Texte secondaire')).getByTestId('badge-lisibilite')

  it('dernière place de la section Interface, avec son aide et la phrase de section complétée', async () => {
    await rendre()
    const titres = within(section('Interface'))
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent)
    expect(titres.at(-1)).toBe('Texte secondaire')
    expect(
      within(reglage('Texte secondaire')).getByText(
        'Phrases d’aide, sources, crédits des photos et compteurs discrets des fiches. ' +
          'Choisissez une teinte assez soutenue pour le fond de vos pages. Par défaut : gris clair.',
      ),
    ).toBeDefined()
    expect(
      within(section('Interface')).getByText('Les couleurs des commandes que vos visiteurs manipulent, et de leurs textes d’appoint.'),
    ).toBeDefined()
  })

  it('la note dit la limite de la mesure (fond uni des pages)', async () => {
    await rendre()
    expect(
      within(reglage('Texte secondaire')).getByText(
        'Mesuré sur le fond uni des pages ; sous une tache de couleur du fond, le texte est moins lisible.',
      ),
    ).toBeDefined()
  })

  it('champ absent : le sélecteur part du gris 400 en hex (`#99a1af`), sans l’écrire ; badge peu lisible', async () => {
    await rendre()
    expect(hex().value).toBe('#99a1af')
    expect(selecteur().value).toBe('#99a1af')
    expect(retablir()).toBeDisabled()
    expect(badge().textContent).toBe('Peu lisible sur fond clair · 2,3:1')
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })

  it('le badge mesure sur le fond du site public : le gris 500 y est peu lisible (4,3:1), lisible sur les cards (4,5:1)', async () => {
    await rendre()
    fireEvent.change(selecteur(), { target: { value: '#6a7282' } })
    expect(badge().textContent).toBe('Peu lisible sur fond clair · 4,3:1')
    fireEvent.change(selecteur(), { target: { value: '#4a5565' } })
    expect(badge().textContent).toBe('Lisible · 6,8:1')
  })

  it('le badge ne bloque jamais : sous le seuil, « Enregistrer » reste actif', async () => {
    await rendre()
    fireEvent.change(selecteur(), { target: { value: '#cccccc' } })
    expect(badge().getAttribute('data-lisible')).toBe('false')
    expect(within(barre()).getByRole('button', { name: 'Enregistrer' })).not.toBeDisabled()
  })

  it('la couleur choisie part dans l’entrée `theme` du lot, le reste tel que stocké', async () => {
    await rendre()
    fireEvent.change(selecteur(), { target: { value: '#4a5565' } })
    enregistrer()
    const lot = await lotPoste()
    expect(lot).toHaveLength(1)
    expect(lot[0].data).toEqual({ ...STOCKE, muted_text_color: '#4a5565' })
  })

  it('« Rétablir » retire le champ stocké : il ne part plus, aucun défaut n’est écrit', async () => {
    await rendre(charge({ ...STOCKE, muted_text_color: '#4a5565' }))
    expect(hex().value).toBe('#4a5565')
    fireEvent.click(retablir())
    expect(hex().value).toBe('#99a1af')
    enregistrer()
    const lot = await lotPoste()
    expect(lot[0].data).toEqual(STOCKE)
    expect(lot[0].data).not.toHaveProperty('muted_text_color')
  })
})

// ─── Sommaire (story backlog-sommaire-3b) ────────────────────────────────────

describe('CouleursPage : section « Sommaire » (story backlog-sommaire-3b, AC3 à AC5)', () => {
  const TEXTE = 'Texte du sommaire'
  const ACCENT = 'Icônes et surbrillance du sommaire'
  const hex = (titre: string) => screen.getByLabelText(`${titre} : code hexadécimal`) as HTMLInputElement
  const selecteur = (titre: string) => screen.getByLabelText(`${titre} : sélecteur`) as HTMLInputElement
  const retablir = (titre: string) => within(reglage(titre)).getByRole('button', { name: 'Rétablir la couleur par défaut' })
  const badge = (titre: string) => within(reglage(titre)).getByTestId('badge-lisibilite')

  it('dernière section, après Interface, avec sa phrase et ses deux réglages', async () => {
    await rendre()
    expect(
      within(section('Sommaire')).getByText(
        'Les couleurs du sommaire qui mène vos visiteurs d’une section à l’autre, dans les fiches et les pages de territoire.',
      ),
    ).toBeDefined()
    expect(within(section('Sommaire')).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([TEXTE, ACCENT])
  })

  it('champs absents : les sélecteurs partent des encres du site, sans les écrire', async () => {
    await rendre()
    expect(hex(TEXTE).value).toBe('#2d5016')
    expect(hex(ACCENT).value).toBe('#a76528')
    expect(retablir(TEXTE)).toBeDisabled()
    expect(retablir(ACCENT)).toBeDisabled()
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })

  it('défaut vivant (AC4) : un accent ou un primaire changé dans le brouillon déplace le point de départ', async () => {
    await rendre()
    fireEvent.change(couleur('Couleur d’accentuation'), { target: { value: '#ffe600' } })
    // L'encre d'accent du site pour #ffe600 (cible 3:1 sur #f3f4f6), celle que le sommaire peindra.
    expect(hex(ACCENT).value).toBe('#9f8e00')
    expect(hex(TEXTE).value).toBe('#2d5016')
  })

  it('badges sur la vraie surface : sous accent jaune et primaire clair, les deux défauts sont « peu lisibles », « Enregistrer » reste actif', async () => {
    await rendre(charge({ ...STOCKE, accent_color: '#ffe600', primary_ramp: ['#cde8c0'] }))
    expect(badge(TEXTE).textContent).toBe('Peu lisible sur fond clair · 2,5:1')
    expect(badge(ACCENT).textContent).toBe('Peu lisible sur fond clair · 2,5:1')
    fireEvent.change(selecteur(TEXTE), { target: { value: '#ccdd00' } })
    expect(within(barre()).getByRole('button', { name: 'Enregistrer' })).not.toBeDisabled()
  })

  it('les deux couleurs choisies partent dans l’entrée `theme` du lot, le reste tel que stocké', async () => {
    await rendre()
    fireEvent.change(selecteur(TEXTE), { target: { value: '#1e3a8a' } })
    fireEvent.change(selecteur(ACCENT), { target: { value: '#7c2d12' } })
    enregistrer()
    const lot = await lotPoste()
    expect(lot).toHaveLength(1)
    expect(lot[0].data).toEqual({ ...STOCKE, toc_text_color: '#1e3a8a', toc_accent_color: '#7c2d12' })
  })

  it('l’accent réglé change la surface du badge du texte (fonds teintés de l’accent réglé)', async () => {
    await rendre()
    fireEvent.change(selecteur(ACCENT), { target: { value: '#000000' } })
    // Ligne courante à 12 % de noir : la pire surface fonce, le texte vert y perd du contraste.
    expect(badge(TEXTE).textContent).toBe('Lisible · 4,8:1')
  })

  it('« Rétablir » retire le champ stocké : il ne part plus, le sélecteur revient au défaut vivant', async () => {
    await rendre(charge({ ...STOCKE, toc_text_color: '#1e3a8a', toc_accent_color: '#7c2d12' }))
    expect(hex(TEXTE).value).toBe('#1e3a8a')
    fireEvent.click(retablir(TEXTE))
    fireEvent.click(retablir(ACCENT))
    expect(hex(TEXTE).value).toBe('#2d5016')
    expect(hex(ACCENT).value).toBe('#a76528')
    enregistrer()
    const lot = await lotPoste()
    expect(lot[0].data).toEqual(STOCKE)
    expect(lot[0].data).not.toHaveProperty('toc_text_color')
    expect(lot[0].data).not.toHaveProperty('toc_accent_color')
  })
})

// ─── Lisibilité des couleurs (story backlog-admin-21) ────────────────────────

describe('CouleursPage : un badge de lisibilité par couleur unique (story 21, AC1, AC2)', () => {
  const badgeDe = (titre: string) => within(reglage(titre)).queryByTestId('badge-lisibilite')

  it.each([
    // Réglage, verdict attendu sur le thème stocké (mesuré sur #f7f7f6).
    ['Couleur d’accentuation', 'Peu lisible sur fond clair · 4,3:1 L’administration utilisera une teinte plus foncée.'],
    ['Couleur primaire', 'Lisible · 8,6:1'],
    // Story 29 : le blanc de l'automatique, mesuré sur l'accent (#a76528), pas sur le fond des cards.
    ['Texte sur la couleur d’accentuation', 'Lisible · 4,6:1'],
    ['Noms de territoire et icônes de liste', 'Lisible · 4,3:1'],
    ['Couleur de chargement', 'Peu lisible sur fond clair · 2,9:1'],
    ['Bordure des champs', 'Peu lisible sur fond clair · 1,1:1'],
    // Story 34 : mesuré sur le fond du site public (#f3f4f6), pas sur celui des cards.
    ['Texte secondaire', 'Peu lisible sur fond clair · 2,3:1'],
    // Story backlog-sommaire-3b (AC5) : mesurés sur la pire surface du sommaire (#eadbcd), pas sur les cards.
    ['Texte du sommaire', 'Lisible · 6,1:1'],
    ['Icônes et surbrillance du sommaire', 'Lisible · 3:1'],
  ])('%s : « %s »', async (titre, attendu) => {
    await rendre()
    expect(badgeDe(titre)?.textContent).toBe(attendu)
  })

  it('aucun badge sur les rampes des graphiques, le fond, les contours ; les statistiques non affichées gardent leur contrôle', async () => {
    await rendre()
    for (const titre of ['Couleurs des graphiques', 'Fond de page', 'Contours de polygone', 'Statistiques non affichées']) {
      expect(badgeDe(titre), titre).toBeNull()
    }
    expect(screen.getAllByTestId('badge-lisibilite')).toHaveLength(9)
  })

  it('chaque badge est cité par le `aria-describedby` de son champ', async () => {
    await rendre()
    const decrit = (champ: Element) => champ.getAttribute('aria-describedby')
    expect(decrit(couleur('Couleur d’accentuation'))).toBe(badgeDe('Couleur d’accentuation')!.id)
    expect(decrit(couleur('Noms de territoire et icônes de liste'))).toBe(badgeDe('Noms de territoire et icônes de liste')!.id)
    expect(within(reglage('Couleur primaire')).getByTestId('rampe-5').getAttribute('data-description')).toBe(
      badgeDe('Couleur primaire')!.id,
    )
    for (const titre of ['Couleur de chargement', 'Bordure des champs', 'Texte secondaire', 'Texte du sommaire', 'Icônes et surbrillance du sommaire']) {
      const id = badgeDe(titre)!.id
      expect(decrit(within(reglage(titre)).getByLabelText(`${titre} : sélecteur`)), titre).toBe(id)
      expect(decrit(within(reglage(titre)).getByLabelText(`${titre} : code hexadécimal`)), titre).toBe(id)
    }
    const ids = screen.getAllByTestId('badge-lisibilite').map((b) => b.id)
    expect(new Set(ids).size).toBe(ids.length)
    // Chaque id est cité (le mock de `RampPicker` rend l'id reçu en `data-description`).
    for (const id of ids) {
      expect(document.querySelectorAll(`[aria-describedby~="${id}"], [data-description="${id}"]`).length, id).toBeGreaterThan(0)
    }
  })

  it('le badge suit la couleur en direct, sans enregistrer', async () => {
    await rendre()
    fireEvent.change(couleur('Couleur d’accentuation'), { target: { value: '#2d5016' } })
    expect(badgeDe('Couleur d’accentuation')?.textContent).toBe('Lisible · 8,6:1')
    fireEvent.change(within(reglage('Bordure des champs')).getByLabelText('Bordure des champs : sélecteur'), {
      target: { value: '#6b7280' },
    })
    expect(badgeDe('Bordure des champs')?.textContent).toBe('Lisible · 4,5:1')
    expect(saveMany).not.toHaveBeenCalled()
  })

  it('l’icône non réglée suit l’accent, son badge aussi (règle de `resolveTheme`)', async () => {
    const { icon_color: _icone, ...sansIcone } = STOCKE
    void _icone
    await rendre(charge(sansIcone))
    fireEvent.change(couleur('Couleur d’accentuation'), { target: { value: '#cde8c0' } })
    expect(badgeDe('Noms de territoire et icônes de liste')?.textContent).toBe('Peu lisible sur fond clair · 1,2:1')
  })

  it('primaire : la 1re couleur de la rampe est mesurée, une rampe absente mesure celle du noyau', async () => {
    const { primary_ramp: _rampe, ...sansRampe } = STOCKE
    void _rampe
    await rendre(charge({ ...sansRampe }))
    expect(badgeDe('Couleur primaire')?.textContent).toBe('Lisible · 8,6:1')
  })
})

describe('CouleursPage : « Texte sur la couleur d’accentuation » (story 29, AC6 à AC9)', () => {
  const TITRE = 'Texte sur la couleur d’accentuation'
  const groupe = () => within(reglage(TITRE)).getByRole('radiogroup')
  const option = (nom: RegExp) => within(groupe()).getByRole('radio', { name: nom })
  const badge = () => within(reglage(TITRE)).getByTestId('badge-lisibilite')
  const changerAccent = (valeur: string) => fireEvent.change(couleur('Couleur d’accentuation'), { target: { value: valeur } })

  it('rangé dans Identité, juste après l’accent, avec son aide (AC6)', async () => {
    await rendre()
    const titres = within(section('Identité'))
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent)
    expect(titres.indexOf(TITRE)).toBe(titres.indexOf('Couleur d’accentuation') + 1)
    expect(
      within(reglage(TITRE)).getByText(
        'Libellés des boutons, pastilles et menus peints avec la couleur d’accentuation, sur le site comme dans l’administration. Par défaut : automatique, le plus lisible des deux.',
      ),
    ).toBeDefined()
  })

  it('un radiogroup étiqueté par le titre, trois options, l’automatique coché et explicite (AC6)', async () => {
    await rendre()
    expect(screen.getByRole('radiogroup', { name: TITRE })).toBe(groupe())
    const radios = within(groupe()).getAllByRole('radio')
    expect(radios.map((r) => r.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false'])
    expect(radios[0]).toHaveAccessibleName('Automatique (ici : blanc)')
    expect(radios[1]).toHaveAccessibleName('Blanc')
    expect(radios[2]).toHaveAccessibleName('Foncé')
    // Roving tabindex : seule l'option cochée est dans l'ordre de tabulation.
    expect(radios.map((r) => r.tabIndex)).toEqual([0, -1, -1])
  })

  it('l’automatique dit ce qu’il retient sur l’accent du brouillon', async () => {
    await rendre()
    changerAccent('#cd853f')
    expect(option(/^Automatique/)).toHaveAccessibleName('Automatique (ici : foncé)')
  })

  it('chaque option porte un échantillon « Infos » peint de l’accent, dans sa couleur, avec son ratio', async () => {
    await rendre()
    changerAccent('#cd853f')
    const echantillons = within(groupe()).getAllByTestId('echantillon-texte-accent')
    expect(echantillons.map((e) => [e.textContent, e.style.color, e.style.backgroundColor])).toEqual([
      ['Infos', 'rgb(26, 26, 26)', 'rgb(205, 133, 63)'],
      ['Infos', 'rgb(255, 255, 255)', 'rgb(205, 133, 63)'],
      ['Infos', 'rgb(26, 26, 26)', 'rgb(205, 133, 63)'],
    ])
    expect(within(groupe()).getAllByTestId('ratio-texte-accent').map((e) => e.textContent)).toEqual(['5,8:1', '2,9:1', '5,8:1'])
  })

  it('les flèches déplacent le focus et la sélection, en boucle', async () => {
    await rendre()
    const radios = () => within(groupe()).getAllByRole('radio')
    radios()[0].focus()
    fireEvent.keyDown(radios()[0], { key: 'ArrowRight' })
    expect(radios()[1]).toHaveAttribute('aria-checked', 'true')
    expect(document.activeElement).toBe(radios()[1])
    fireEvent.keyDown(radios()[1], { key: 'ArrowLeft' })
    fireEvent.keyDown(radios()[0], { key: 'ArrowUp' })
    expect(radios()[2]).toHaveAttribute('aria-checked', 'true')
    expect(radios().map((r) => r.tabIndex)).toEqual([-1, -1, 0])
  })

  it('« Blanc » part dans l’entrée `theme` du lot, le reste tel que stocké (AC7)', async () => {
    await rendre()
    fireEvent.click(option(/^Blanc/))
    enregistrer()
    const lot = await lotPoste()
    expect(lot[0].data).toEqual({ ...STOCKE, on_accent_text: 'white' })
  })

  it('base sans le champ : Blanc puis Automatique, brouillon propre, aucune modification (AC7)', async () => {
    await rendre()
    fireEvent.click(option(/^Blanc/))
    expect(screen.getByTestId('save-bar')).toBeDefined()
    fireEvent.click(option(/^Automatique/))
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })

  it('base à `auto` explicite (seed) : Foncé puis Automatique rend `auto`, aucune modification (AC7)', async () => {
    await rendre(charge({ ...STOCKE, on_accent_text: 'auto' }))
    expect(option(/^Automatique/)).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(option(/^Foncé/))
    fireEvent.click(option(/^Automatique/))
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })

  it('base à `white` : Automatique retire le champ, il ne part plus (AC7)', async () => {
    await rendre(charge({ ...STOCKE, on_accent_text: 'white' }))
    expect(option(/^Blanc/)).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(option(/^Automatique/))
    enregistrer()
    const lot = await lotPoste()
    expect(lot[0].data).toEqual(STOCKE)
    expect(lot[0].data).not.toHaveProperty('on_accent_text')
  })

  it('le badge mesure le texte choisi sur l’accent, et ne bloque jamais (AC8)', async () => {
    await rendre()
    changerAccent('#cd853f')
    expect(badge().textContent).toBe('Lisible · 5,8:1')
    fireEvent.click(option(/^Blanc/))
    expect(badge()).toHaveAttribute('data-lisible', 'false')
    expect(badge().textContent).toBe(
      'Peu lisible sur la couleur d’accentuation · 2,9:1. Pour garder un texte blanc lisible, foncez un peu la couleur d’accentuation.',
    )
    expect(within(barre()).getByRole('button', { name: 'Enregistrer' })).not.toBeDisabled()
    enregistrer()
    const lot = await lotPoste()
    expect(lot[0].data).toMatchObject({ accent_color: '#cd853f', on_accent_text: 'white' })
  })

  it('le badge se recalcule quand l’accent change sous un blanc forcé (AC8, D4)', async () => {
    await rendre()
    fireEvent.click(option(/^Blanc/))
    changerAccent('#2d5016')
    expect(badge()).toHaveAttribute('data-lisible', 'true')
    changerAccent('#ffe600')
    expect(badge()).toHaveAttribute('data-lisible', 'false')
  })

  it('foncé forcé sur un accent foncé : peu lisible, sans le conseil propre au blanc', async () => {
    await rendre()
    changerAccent('#2d5016')
    fireEvent.click(option(/^Foncé/))
    expect(badge()).toHaveAttribute('data-lisible', 'false')
    expect(badge().textContent).toMatch(/^Peu lisible sur la couleur d’accentuation · [\d,]+:1$/)
  })

  it('le groupe cite le badge dans son `aria-describedby` (AC8)', async () => {
    await rendre()
    expect(groupe().getAttribute('aria-describedby')).toBe(badge().id)
  })

  it('l’aide de l’accent dit ce que l’accent peint (AC9)', async () => {
    await rendre()
    expect(
      within(reglage('Couleur d’accentuation')).getByText(
        'Dégradés des titres, boutons et pastilles d’action du site et de l’administration.',
      ),
    ).toBeDefined()
  })
})

describe('CouleursPage : avertir, jamais bloquer (story 21, AC3)', () => {
  it('un thème à 1,2:1 s’enregistre : « Enregistrer » actif, aucune confirmation, le lot part tel quel', async () => {
    await rendre()
    fireEvent.change(couleur('Couleur d’accentuation'), { target: { value: '#cde8c0' } })
    expect(within(reglage('Couleur d’accentuation')).getByTestId('badge-lisibilite').textContent).toContain('1,2:1')
    const bouton = within(barre()).getByRole('button', { name: 'Enregistrer' })
    expect(bouton).not.toBeDisabled()
    enregistrer()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('alertdialog')).toBeNull()
    const lot = await lotPoste()
    expect(lot).toHaveLength(1)
    expect(lot[0].data).toEqual({ ...STOCKE, accent_color: '#cde8c0' })
  })
})

describe('themeAPoster (adaptateur du brouillon)', () => {
  it('automatique : `background_ramp` ne part pas, le reste est la valeur telle quelle', () => {
    expect(themeAPoster({ ...STOCKE, background_ramp: ['#1', '#2'] } as never)).toEqual(STOCKE)
  })

  it('story 20 : un champ du lot posé passe tel quel, absent reste absent', () => {
    expect(themeAPoster({ ...STOCKE, stat_inactive_color: '#374151' } as never)).toEqual({
      ...STOCKE,
      stat_inactive_color: '#374151',
    })
    expect(themeAPoster(STOCKE as never)).not.toHaveProperty('stat_inactive_color')
  })

  it('manuel sans teintes : les deux teintes par défaut', () => {
    expect(themeAPoster({ background_auto: false } as never)).toEqual({
      background_auto: false,
      background_ramp: ['#a76528', '#22c55e'],
    })
  })
})
