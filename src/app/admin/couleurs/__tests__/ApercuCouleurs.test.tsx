// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-25 : l'aperçu vivant de la page Couleurs (AC4, AC5, AC8).
 * Story backlog-admin-21 (AC4) : un second volet, « Administration », dans le même conteneur.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, within } from '@testing-library/react'
import type { ChangementAdmin, ResultatLot } from '@/hooks/useAdminConfig'
import { resolveTheme, resolveThemeVars } from '@/lib/themeResolve'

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

/** Rampe choisie d'un clic : le vrai `RampPicker` n'est pas le sujet. */
const RAMPE_CHOISIE = ['#000001', '#000002', '#000003', '#000004', '#000005', '#000006', '#000007']
vi.mock('@/components/admin/RampPicker', () => ({
  RampPicker: ({ nColors, onChange }: { nColors: number; onChange: (r: string[]) => void }) => (
    <button type="button" data-testid={`rampe-${nColors}`} onClick={() => onChange(RAMPE_CHOISIE.slice(0, nColors))}>
      rampe
    </button>
  ),
}))

import CouleursPageClient from '../CouleursPageClient'
import { ApercuCouleurs } from '../ApercuCouleurs'

const STOCKE = {
  primary_ramp: ['#2d5016', '#3d6b20', '#4a7c59', '#6b9e6b', '#8fbc8f'],
  chart_ramp: ['#1a7a43', '#12a074', '#1f8fb0', '#8a4f9c', '#c9512a', '#d99514', '#6ba32b'],
  background_auto: true,
  accent_color: '#a76528',
  polygon_color_light: '#2d5016',
  polygon_color_dark: '#ffffff',
  icon_color: '#a76528',
}

afterEach(() => {
  document.documentElement.style.removeProperty('--color-toc-accent')
  document.documentElement.style.removeProperty('--color-toc-text')
})

beforeEach(() => {
  saveMany.mockClear()
  loadAdminConfig.mockReset()
  document.documentElement.removeAttribute('style')
})

async function rendrePage() {
  loadAdminConfig.mockResolvedValue({ config: { theme: STOCKE }, updatedAt: {}, versions: { theme: 'v' } })
  render(<CouleursPageClient />)
  await screen.findByRole('heading', { name: 'Couleur primaire' })
}

const scene = () => screen.getByTestId('apercu-site')
/** Le conteneur des deux volets : il porte les variables du brouillon (story 21, AC4). */
const volets = () => screen.getByTestId('apercu-volets')
const voletAdmin = () => screen.getByTestId('apercu-admin')
const reglage = (titre: string) =>
  screen.getByRole('heading', { level: 3, name: titre }).closest('[data-reglage]') as HTMLElement
const variable = (nom: string) => volets().style.getPropertyValue(nom)
const accent = () =>
  (screen.getByRole('heading', { level: 3, name: 'Couleur d’accentuation' }).closest('[data-reglage]') as HTMLElement)
    .querySelector('input[type="color"]') as HTMLInputElement

// ─── AC4 : le contenu ────────────────────────────────────────────────────────

describe('ApercuCouleurs : contenu (AC4)', () => {
  it('le vrai déclencheur de filtre, avec sa pastille', () => {
    render(<ApercuCouleurs theme={STOCKE} />)
    const declencheur = screen.getByTestId('apercu-declencheur')
    expect(declencheur.textContent).toContain('Tous les groupes d’espèces')
    expect(screen.getByTestId('apercu-declencheur-count').textContent).toBe('2')
    expect(declencheur.getAttribute('aria-expanded')).toBe('false')
  })

  it('une case cochée et une case décochée, les vraies cases du chipset', () => {
    render(<ApercuCouleurs theme={STOCKE} />)
    expect(screen.getByTestId('chipset-case-active').textContent).toContain('Espèces protégées')
    expect(screen.getByTestId('chipset-case-inactive').textContent).toContain('Phénologie')
  })

  it('la roue de chargement est la vraie (`<Spinner>`, story 18), à la taille des roues de liste', () => {
    render(<ApercuCouleurs theme={STOCKE} />)
    expect(screen.getByTestId('apercu-roue').className).toBe('animate-spin rounded-full h-8 w-8 border-b-2 border-spinner')
  })

  it('un mini-donut et 7 barres, peints `--color-chart-1` à `-7` dans l’ordre de la rampe', () => {
    render(<ApercuCouleurs theme={STOCKE} />)
    const attendu = [1, 2, 3, 4, 5, 6, 7].map((i) => `var(--color-chart-${i})`)
    const remplissages = (testId: string, balise: string) =>
      [...screen.getByTestId(testId).querySelectorAll(balise)].map((e) => e.getAttribute('fill'))
    expect(remplissages('apercu-donut', 'path')).toEqual(attendu)
    expect(remplissages('apercu-barres', 'rect')).toEqual(attendu)
  })

  it('story 34 : une ligne de texte secondaire réelle, qui lit le jeton par son utilitaire', () => {
    render(<ApercuCouleurs theme={STOCKE} />)
    const ligne = within(scene()).getByTestId('apercu-texte-secondaire')
    expect(ligne.textContent).toBe('10 espèces illustrées sur 83')
    expect(ligne.className.split(/\s+/)).toEqual(expect.arrayContaining(['text-xs', 'text-muted-text']))
  })

  it('l’ordre : déclencheur, texte secondaire (story 34, première rangée), cases, roue, donut, barres', () => {
    render(<ApercuCouleurs theme={STOCKE} />)
    const ordre = [
      'apercu-declencheur',
      'apercu-texte-secondaire',
      'chipset-case-active',
      'chipset-case-inactive',
      'apercu-roue',
      'apercu-donut',
      'apercu-barres',
    ]
    const tous = [...scene().querySelectorAll('[data-testid]')].map((e) => e.getAttribute('data-testid'))
    expect(tous.filter((t) => ordre.includes(t!))).toEqual(ordre)
  })
})

// ─── AC8 : accessibilité ─────────────────────────────────────────────────────

describe('ApercuCouleurs : accessibilité (AC8) et fidélité (AC6)', () => {
  it('un titre « Aperçu » et sa phrase, visibles', () => {
    render(<ApercuCouleurs theme={STOCKE} />)
    const panneau = screen.getByRole('region', { name: 'Aperçu' })
    expect(
      within(panneau).getByText('Le site public et l’administration avec les couleurs en cours de réglage, avant l’enregistrement.'),
    ).toBeDefined()
  })

  it('les deux volets sont sous `inert` (story 21) ; la scène est marquée `data-apercu-site`, sans `aria-live` hors du déclencheur', () => {
    render(<ApercuCouleurs theme={STOCKE} />)
    expect(volets().hasAttribute('inert')).toBe(true)
    expect(volets().contains(scene())).toBe(true)
    expect(volets().contains(voletAdmin())).toBe(true)
    expect(scene().hasAttribute('data-apercu-site')).toBe(true)
    // La seule région `aria-live` est celle du déclencheur réutilisé, neutralisée par `inert`.
    const vivantes = [...screen.getByTestId('apercu-couleurs').querySelectorAll('[aria-live]')]
    expect(vivantes).toHaveLength(1)
    expect(screen.getByTestId('apercu-declencheur').contains(vivantes[0])).toBe(true)
  })

  it('collant à partir de `md` seulement, au plus 180 px (AC7)', () => {
    render(<ApercuCouleurs theme={STOCKE} />)
    const classes = screen.getByTestId('apercu-couleurs').className.split(/\s+/)
    expect(classes).toEqual(expect.arrayContaining(['md:sticky', 'md:top-0', 'md:max-h-[180px]']))
    expect(classes).not.toContain('sticky')
  })
})

// ─── Story 21, AC4 : le volet « Administration » ─────────────────────────────

describe('ApercuCouleurs : volet « Administration » (story 21, AC4)', () => {
  it('un titre en `.text-gradient` à l’icône de carte, un interrupteur activé, « Enregistrer » et une note', () => {
    render(<ApercuCouleurs theme={STOCKE} />)
    const admin = voletAdmin()
    const titre = admin.querySelector('.text-gradient') as HTMLElement
    expect(titre?.textContent).toBe('Réglages de la carte')
    expect(titre.querySelector('svg')?.getAttribute('style')).toContain('var(--color-accent-ink)')
    // `inert` retire le volet de l'arbre d'accessibilité réel ; jsdom ne l'applique pas aux rôles.
    expect(within(admin).getByRole('switch').getAttribute('aria-checked')).toBe('true')
    expect(within(admin).getByRole('button', { name: 'Enregistrer' })).toBeDefined()
    const note = within(admin).getByRole('note')
    expect(note.textContent).toBe('Information : Une note d’aide.')
  })

  it('le volet est HORS du sous-arbre `[data-apercu-site]` : son dégradé lit les encres, pas les couleurs brutes', () => {
    render(<ApercuCouleurs theme={STOCKE} />)
    expect(voletAdmin().closest('[data-apercu-site]')).toBeNull()
    expect(scene().contains(voletAdmin())).toBe(false)
    expect(voletAdmin().hasAttribute('data-apercu-admin')).toBe(true)
  })

  it('un seul conteneur porte les variables, encres et texte « on » compris ; les volets n’en posent aucune', () => {
    render(<ApercuCouleurs theme={STOCKE} />)
    const attendu = resolveThemeVars(resolveTheme(STOCKE))
    for (const nom of ['--color-accent-ink', '--color-primary-ink', '--color-on-accent', '--color-on-primary'] as const) {
      expect(variable(nom), nom).toBe(attendu[nom])
    }
    // Posées, pas lues : la scène LIT `var(--color-bg-gradient-*)` pour ses taches de fond.
    const posees = (e: HTMLElement) => [...Array.from({ length: e.style.length }, (_, i) => e.style[i])].filter((p) => p.startsWith('--'))
    expect(posees(scene())).toEqual([])
    expect(posees(voletAdmin())).toEqual([])
    expect(posees(volets())).toEqual(expect.arrayContaining(Object.keys(attendu)))
  })

  it('suit le brouillon : un accent illisible donne une encre plus foncée et un texte « on » sombre, sans enregistrer', async () => {
    await rendrePage()
    fireEvent.change(accent(), { target: { value: '#ffe600' } })
    const attendu = resolveThemeVars(resolveTheme({ ...STOCKE, accent_color: '#ffe600' }))
    expect(variable('--color-accent')).toBe('#ffe600')
    expect(variable('--color-accent-ink')).toBe(attendu['--color-accent-ink'])
    expect(variable('--color-accent-ink')).not.toBe('#ffe600')
    expect(variable('--color-on-accent')).toBe('#1a1a1a')
    expect(saveMany).not.toHaveBeenCalled()
  })

  it('2026-10-20 : l’interrupteur de la vignette lit l’encre d’accent posée par le brouillon, sans enregistrer', async () => {
    // Plus la palette produit : la piste lit `var(--color-accent-ink)` tel quel, et le seul ancêtre
    // qui pose cette variable est le conteneur des volets, nourri du brouillon. Un alias sur `:root`
    // (`--x: var(--color-accent-ink)`) serait résolu à la racine et ne suivrait pas le brouillon :
    // `adminJetonsSemantiques.test.ts` l'interdit.
    await rendrePage()
    const piste = () => within(voletAdmin()).getByRole('switch').querySelector('span') as HTMLElement
    const posePar = (el: HTMLElement) => {
      for (let e: HTMLElement | null = el.parentElement; e; e = e.parentElement) {
        if (e.style.getPropertyValue('--color-accent-ink')) return e
      }
      return null
    }
    expect(piste().style.background).toBe('var(--color-accent-ink)')
    expect(posePar(piste())).toBe(volets())
    // Anti-tautologie : la recherche d'ancêtre ne trouve rien hors du conteneur des volets (le
    // champ d'accent de la page n'a aucun ancêtre qui pose l'encre en style en ligne).
    expect(posePar(accent())).toBeNull()

    fireEvent.change(accent(), { target: { value: '#7b2cbf' } })
    const encreBrouillon = resolveThemeVars(resolveTheme({ ...STOCKE, accent_color: '#7b2cbf' }))['--color-accent-ink']
    expect(variable('--color-accent-ink')).toBe(encreBrouillon)
    expect(variable('--color-accent-ink')).not.toBe(resolveThemeVars(resolveTheme(STOCKE))['--color-accent-ink'])
    expect(piste().style.background).toBe('var(--color-accent-ink)')
    expect(posePar(piste())).toBe(volets())
    expect(saveMany).not.toHaveBeenCalled()
  })

  it('story 29 (AC10) : le texte sur l’accent choisi dans le brouillon est posé sur les volets', () => {
    render(<ApercuCouleurs theme={{ ...STOCKE, accent_color: '#cd853f', on_accent_text: 'white' }} />)
    expect(variable('--color-on-accent')).toBe('#ffffff')
  })

  it('les deux volets côte à côte quand la place le permet, l’un sous l’autre sinon : jamais une grille de page', () => {
    render(<ApercuCouleurs theme={STOCKE} />)
    const classes = volets().className.split(/\s+/)
    expect(classes).toEqual(expect.arrayContaining(['flex', 'flex-wrap']))
    expect(volets().className).not.toMatch(/\bgrid\b|grid-cols/)
  })
})

// ─── Story backlog-sommaire-3b (AC6) : une ligne de sommaire dans la scène ───

describe('ApercuCouleurs : vignette du sommaire (story backlog-sommaire-3b, AC6)', () => {
  const vignette = () => within(scene()).getByTestId('apercu-sommaire')

  it('dans la scène du site, sur la surface du panneau, faite des classes `.sommaire-*` de `SectionTOC`', () => {
    render(<ApercuCouleurs theme={STOCKE} />)
    expect(vignette().classList).toContain('sidebar-overlay-solid')
    const entree = vignette().querySelector('.sommaire-entree') as HTMLElement
    expect(entree).not.toBeNull()
    // L'entrée courante : barre, fond et gras viennent des règles lues sur `aria-current`.
    expect(entree.getAttribute('aria-current')).toBe('true')
    expect(entree.querySelector('.sommaire-pastille')).not.toBeNull()
    expect(vignette().querySelector('.sommaire-icone')).not.toBeNull()
  })

  it('aucune couleur recopiée : ni style en ligne, ni utilitaire de couleur sur la vignette', () => {
    render(<ApercuCouleurs theme={STOCKE} />)
    for (const e of [vignette(), ...vignette().querySelectorAll<HTMLElement>('*')]) {
      expect(e.getAttribute('style'), e.className).toBeNull()
      expect(e.getAttribute('class') ?? '', e.className).not.toMatch(/(?<![\w-])(?:text|bg|border|ring|outline)-(?:black|white|gray|amber|\[)/)
    }
  })

  it('champs absents : le conteneur pose les défauts `var(--color-*-ink-site)`, à côté des encres du brouillon', () => {
    render(<ApercuCouleurs theme={{ ...STOCKE, accent_color: '#ffe600' }} />)
    expect(variable('--color-toc-text')).toBe('var(--color-primary-ink-site)')
    expect(variable('--color-toc-accent')).toBe('var(--color-accent-ink-site)')
    expect(variable('--color-accent-ink-site')).toBe(resolveThemeVars(resolveTheme({ ...STOCKE, accent_color: '#ffe600' }))['--color-accent-ink-site'])
  })

  it('suit le brouillon : un champ réglé est posé, « Rétablir » ramène le défaut, jamais la valeur de `<html>`', async () => {
    document.documentElement.style.setProperty('--color-toc-accent', '#7c2d12')
    loadAdminConfig.mockResolvedValue({
      config: { theme: { ...STOCKE, toc_accent_color: '#7c2d12' } },
      updatedAt: {},
      versions: { theme: 'v' },
    })
    render(<CouleursPageClient />)
    await screen.findByRole('heading', { name: 'Couleur primaire' })
    expect(variable('--color-toc-accent')).toBe('#7c2d12')
    fireEvent.change(screen.getByLabelText('Texte du sommaire : sélecteur'), { target: { value: '#1e3a8a' } })
    expect(variable('--color-toc-text')).toBe('#1e3a8a')
    fireEvent.click(
      within(reglage('Icônes et surbrillance du sommaire')).getByRole('button', { name: 'Rétablir la couleur par défaut' }),
    )
    expect(variable('--color-toc-accent'), 'la scène hériterait de `<html>`').toBe('var(--color-accent-ink-site)')
    expect(saveMany).not.toHaveBeenCalled()
  })
})

// ─── AC5 : l'aperçu suit le brouillon ────────────────────────────────────────

describe('ApercuCouleurs : suit le brouillon de la page (AC5)', () => {
  it('la scène porte la sortie de `resolveThemeVars(resolveTheme(brouillon))`', async () => {
    await rendrePage()
    const attendu = resolveThemeVars(resolveTheme(STOCKE))
    for (const [nom, valeur] of Object.entries(attendu)) expect(variable(nom), nom).toBe(valeur)
  })

  it('un thème vide ou absent rend quand même toutes les variables (aucune dépendance à `<html>`)', () => {
    render(<ApercuCouleurs theme={undefined} />)
    for (const [nom, valeur] of Object.entries(resolveThemeVars(resolveTheme(undefined)))) {
      expect(variable(nom), nom).toBe(valeur)
    }
  })

  it('un changement d’accent et de rampe des graphiques se voit sans enregistrer', async () => {
    await rendrePage()
    fireEvent.change(accent(), { target: { value: '#c0392b' } })
    expect(variable('--color-accent')).toBe('#c0392b')
    // Mode automatique : la tache chaude du fond suit l'accent.
    expect(variable('--color-bg-gradient-start')).toBe('#c0392b')

    fireEvent.click(screen.getByTestId('rampe-7'))
    RAMPE_CHOISIE.forEach((c, i) => expect(variable(`--color-chart-${i + 1}`)).toBe(c))
    expect(saveMany).not.toHaveBeenCalled()
  })

  it('« Annuler » ramène l’aperçu à la valeur enregistrée', async () => {
    await rendrePage()
    fireEvent.change(accent(), { target: { value: '#c0392b' } })
    fireEvent.click(within(screen.getByTestId('save-bar')).getByRole('button', { name: 'Annuler' }))
    expect(variable('--color-accent')).toBe('#a76528')
  })

  it('story 20 : la case décochée de l’aperçu lit le jeton, que la scène pose depuis le brouillon', async () => {
    await rendrePage()
    const caseInactive = within(scene()).getByTestId('chipset-case-inactive')
    expect(caseInactive.style.backgroundColor).toBe('var(--color-stat-inactive)')
    fireEvent.change(screen.getByLabelText('Statistiques non affichées : sélecteur'), { target: { value: '#374151' } })
    expect(variable('--color-stat-inactive')).toBe('#374151')
  })

  it('story 20 : champ absent du brouillon, la scène pose le défaut de `@theme`, jamais la valeur de `<html>`', async () => {
    // Le thème ENREGISTRÉ porte la couleur, posée sur `<html>` par le layout.
    document.documentElement.style.setProperty('--color-stat-inactive', '#374151')
    loadAdminConfig.mockResolvedValue({
      config: { theme: { ...STOCKE, stat_inactive_color: '#374151' } },
      updatedAt: {},
      versions: { theme: 'v' },
    })
    render(<CouleursPageClient />)
    await screen.findByRole('heading', { name: 'Couleur primaire' })
    expect(variable('--color-stat-inactive')).toBe('#374151')

    fireEvent.click(within(reglage('Statistiques non affichées')).getByRole('button', { name: 'Rétablir la couleur par défaut' }))
    expect(variable('--color-stat-inactive'), 'la scène hériterait de `<html>`').toBe('#6b7280')
  })

  it('story 18 : un brouillon portant `spinner_color` colore la roue de l’aperçu, sans enregistrer', async () => {
    await rendrePage()
    // La roue lit le jeton par son utilitaire ; la scène pose le jeton depuis le brouillon.
    expect(within(scene()).getByTestId('apercu-roue').className).toContain('border-spinner')
    expect(variable('--color-spinner')).toBe('var(--color-amber-600)')
    fireEvent.change(screen.getByLabelText('Couleur de chargement : sélecteur'), { target: { value: '#1d4ed8' } })
    expect(variable('--color-spinner')).toBe('#1d4ed8')
    expect(saveMany).not.toHaveBeenCalled()
  })

  it('story 18 : « Rétablir » montre le défaut de `@theme` (l’ambre), jamais la valeur enregistrée de `<html>`', async () => {
    document.documentElement.style.setProperty('--color-spinner', '#1d4ed8')
    loadAdminConfig.mockResolvedValue({
      config: { theme: { ...STOCKE, spinner_color: '#1d4ed8' } },
      updatedAt: {},
      versions: { theme: 'v' },
    })
    render(<CouleursPageClient />)
    await screen.findByRole('heading', { name: 'Couleur primaire' })
    expect(variable('--color-spinner')).toBe('#1d4ed8')

    fireEvent.click(within(reglage('Couleur de chargement')).getByRole('button', { name: 'Rétablir la couleur par défaut' }))
    expect(variable('--color-spinner'), 'la scène hériterait de `<html>`').toBe('var(--color-amber-600)')
  })

  it('story 19 : un brouillon portant `field_border_color` change la bordure du déclencheur de l’aperçu, sans enregistrer', async () => {
    await rendrePage()
    // Le vrai `FilterSheetTrigger` lit le jeton par son utilitaire, alpha compris ; la scène pose le jeton.
    expect(within(scene()).getByTestId('apercu-declencheur').className).toContain('border-field-border/50')
    expect(within(scene()).getByTestId('apercu-declencheur').className).not.toContain('amber-200')
    expect(variable('--color-field-border')).toBe('var(--color-amber-200)')
    fireEvent.change(screen.getByLabelText('Bordure des champs : sélecteur'), { target: { value: '#1d4ed8' } })
    expect(variable('--color-field-border')).toBe('#1d4ed8')
    expect(saveMany).not.toHaveBeenCalled()
  })

  it('story 19 : « Rétablir » montre le doré par défaut de `@theme`, jamais la valeur enregistrée de `<html>`', async () => {
    document.documentElement.style.setProperty('--color-field-border', '#1d4ed8')
    loadAdminConfig.mockResolvedValue({
      config: { theme: { ...STOCKE, field_border_color: '#1d4ed8' } },
      updatedAt: {},
      versions: { theme: 'v' },
    })
    render(<CouleursPageClient />)
    await screen.findByRole('heading', { name: 'Couleur primaire' })
    expect(variable('--color-field-border')).toBe('#1d4ed8')

    fireEvent.click(within(reglage('Bordure des champs')).getByRole('button', { name: 'Rétablir la couleur par défaut' }))
    expect(variable('--color-field-border'), 'la scène hériterait de `<html>`').toBe('var(--color-amber-200)')
  })

  it('story 34 : un brouillon portant `muted_text_color` change le texte secondaire de l’aperçu, sans enregistrer', async () => {
    await rendrePage()
    expect(variable('--color-muted-text')).toBe('var(--color-gray-400)')
    fireEvent.change(screen.getByLabelText('Texte secondaire : sélecteur'), { target: { value: '#4a5565' } })
    expect(variable('--color-muted-text')).toBe('#4a5565')
    expect(saveMany).not.toHaveBeenCalled()
  })

  it('story 34 : « Rétablir » montre le gris 400 de `@theme`, jamais la valeur enregistrée de `<html>`', async () => {
    document.documentElement.style.setProperty('--color-muted-text', '#4a5565')
    loadAdminConfig.mockResolvedValue({
      config: { theme: { ...STOCKE, muted_text_color: '#4a5565' } },
      updatedAt: {},
      versions: { theme: 'v' },
    })
    render(<CouleursPageClient />)
    await screen.findByRole('heading', { name: 'Couleur primaire' })
    expect(variable('--color-muted-text')).toBe('#4a5565')

    fireEvent.click(within(reglage('Texte secondaire')).getByRole('button', { name: 'Rétablir la couleur par défaut' }))
    expect(variable('--color-muted-text'), 'la scène hériterait de `<html>`').toBe('var(--color-gray-400)')
  })

  it('aucune variable de thème n’est écrite sur `<html>`', async () => {
    await rendrePage()
    fireEvent.change(accent(), { target: { value: '#c0392b' } })
    expect(document.documentElement.style.getPropertyValue('--color-accent')).toBe('')
    expect(document.documentElement.getAttribute('style') ?? '').not.toContain('--color-')
  })
})
