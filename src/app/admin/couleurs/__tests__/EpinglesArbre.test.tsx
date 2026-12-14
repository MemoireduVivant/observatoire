// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-arbre-couleurs-7` : la sous-partie « Couleurs fixées » de l'écran Couleurs. Les
 * mocks sont ceux de `CouleursPageClient.apercuArbre.test.tsx` (catalogue herpéto : Amphibia,
 * `cd_ref` 3 ; Squamata, ordre sans classe, `cd_ref` 4). AC1 côté valeur postée : étendu dans
 * `couleurs-poste-stocke.bas07.test.tsx`.
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import type { ChangementAdmin, ResultatLot } from '@/hooks/useAdminConfig'
import { messageRefusValeur } from '@/lib/adminMessagesEcriture'
import { HERPETO, espece } from './fixtures/catalogueHerpeto'

const saveMany = vi.fn(
  async (changes: ChangementAdmin[]): Promise<ResultatLot | null> => ({
    updated_at: Object.fromEntries(changes.map((c) => [c.key, '2026-10-27T12:05:00.000Z'])),
    versions: Object.fromEntries(changes.map((c) => [c.key, `v2-${c.key}`])),
  }),
)
let toast = { visible: false, message: '', isError: false }
vi.mock('@/hooks/useAdminConfig', () => ({
  useAdminConfig: () => ({
    saveMany,
    toast,
    dernierConflit: () => [],
    dernierCodeEchec: () => null,
    dernierEchec: () => null,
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
vi.mock('@/components/admin/RampPicker', () => ({ RampPicker: () => <div /> }))
vi.mock('@/lib/sandboxAdmin', () => ({ isSandboxAdminEnabled: () => false }))

const loadCatalogueEspeces = vi.fn()
vi.mock('@/utils/csvLoader', () => ({
  loadCatalogueEspeces: (...a: unknown[]) => loadCatalogueEspeces(...a),
}))

import CouleursPageClient from '../CouleursPageClient'

const RAMP = ['#1a7a43', '#12a074', '#1f8fb0', '#8a4f9c', '#c9512a', '#d99514', '#6ba32b']
const THEME = {
  primary_ramp: ['#2d5016', '#3d6b20', '#4a7c59', '#6b9e6b', '#8fbc8f'],
  chart_ramp: RAMP,
  background_auto: true,
  accent_color: '#a76528',
}
const AMPHIBIA = 3
const SQUAMATA = 4

function charger(theme: Record<string, unknown> = THEME) {
  loadAdminConfig.mockResolvedValue({ config: { theme }, updatedAt: {}, versions: { theme: 'v-theme' } })
}

beforeEach(() => {
  saveMany.mockClear()
  loadAdminConfig.mockReset()
  loadCatalogueEspeces.mockReset()
  loadCatalogueEspeces.mockResolvedValue(HERPETO)
  toast = { visible: false, message: '', isError: false }
  charger()
})

async function rendre() {
  render(<CouleursPageClient />)
  await screen.findByLabelText('À l’intérieur de :')
  return screen.getByTestId('couleurs-fixees')
}

const lignes = () => screen.queryAllByTestId('couleur-fixee')
const boutonAjout = () => screen.getByRole('button', { name: 'Fixer la couleur d’un grand groupe' })
const enregistrer = async () => {
  fireEvent.click(within(screen.getByTestId('save-bar')).getByRole('button', { name: 'Enregistrer' }))
  await waitFor(() => expect(saveMany).toHaveBeenCalledTimes(1))
  return saveMany.mock.calls[0][0][0].data as Record<string, unknown>
}
const fill = (apercu: 'tout' | 'groupe', cle: string) =>
  screen.getByTestId(`apercu-arbre-${apercu}`).querySelector(`[data-node-key="${cle}"] path`)!.getAttribute('fill')

/** Ouvre l'ajout, choisit le groupe, puis la couleur par le nuancier (`n`, 1 à 7) ou par le champ hex. */
function fixer(cle: string, couleur: number | string) {
  fireEvent.click(boutonAjout())
  fireEvent.change(screen.getByLabelText('Grand groupe'), { target: { value: cle } })
  if (typeof couleur === 'number') fireEvent.click(screen.getByRole('button', { name: `Couleur ${couleur} des graphiques` }))
  else fireEvent.change(screen.getByLabelText('Autre couleur : code hexadécimal'), { target: { value: couleur } })
  fireEvent.click(screen.getByRole('button', { name: 'Fixer cette couleur' }))
}

describe('ajouter une couleur fixée (AC1, D7-2, D7-3, D7-7)', () => {
  it('rendue dans le réglage « Couleurs de l’arbre du vivant », sans ligne au départ', async () => {
    const bloc = await rendre()
    expect(bloc.closest('[data-reglage]')!.getAttribute('data-reglage')).toBe('arbre')
    expect(within(bloc).getByRole('heading', { name: 'Couleurs fixées' })).toBeInTheDocument()
    expect(within(bloc).getByText('La teinte est conservée, la clarté s’adapte au rang du groupe pour rester lisible.')).toBeInTheDocument()
    expect(lignes()).toHaveLength(0)
  })

  it('la liste propose les grands groupes avec leur rang ; choisir un groupe bascule l’aperçu « À l’intérieur de »', async () => {
    await rendre()
    fireEvent.click(boutonAjout())
    const liste = screen.getByLabelText('Grand groupe') as HTMLSelectElement
    expect(within(liste).getAllByRole('option').map((o) => o.textContent)).toEqual(['Amphibiens · classe', 'Squamates · ordre'])
    fireEvent.change(liste, { target: { value: 'ordre:Squamata' } })
    expect((screen.getByLabelText('À l’intérieur de :') as HTMLSelectElement).value).toBe('ordre:Squamata')
  })

  it('l’épingle se voit dans les aperçus sans enregistrer ; la ligne montre la couleur choisie et la couleur rendue', async () => {
    await rendre()
    const avant = fill('tout', 'classe:Amphibia')
    const squamates = fill('tout', 'ordre:Squamata')
    fixer('classe:Amphibia', 3)
    await waitFor(() => expect(fill('tout', 'classe:Amphibia')).not.toBe(avant))
    expect(fill('tout', 'ordre:Squamata')).toBe(squamates)
    expect(saveMany).not.toHaveBeenCalled()

    const [ligne] = lignes()
    expect(ligne).toHaveTextContent('Amphibiens · classe')
    expect(within(ligne).getByTestId('pastille-choisie').getAttribute('data-couleur')).toBe(RAMP[2])
    expect(within(ligne).getByTestId('pastille-rendue').getAttribute('data-couleur')).toBe(fill('tout', 'classe:Amphibia'))
  })

  it('un groupe déjà fixé ne se propose plus', async () => {
    charger({ ...THEME, arbre_epingles: [{ cd_ref: AMPHIBIA, couleur: '#2f9e44' }] })
    await rendre()
    fireEvent.click(boutonAjout())
    const liste = screen.getByLabelText('Grand groupe')
    expect(within(liste).getAllByRole('option').map((o) => o.textContent)).toEqual(['Squamates · ordre'])
  })

  it('un grand groupe sans cd_ref est listé grisé, avec sa raison', async () => {
    loadCatalogueEspeces.mockResolvedValue([
      ...HERPETO.slice(0, 3),
      { ...espece(4, { ordre: 'Squamata', famille: 'Lacertidae' }), cd_ref_ordre: null },
    ])
    await rendre()
    fireEvent.click(boutonAjout())
    const options = within(screen.getByLabelText('Grand groupe')).getAllByRole('option') as HTMLOptionElement[]
    const grise = options.find((o) => o.value === 'ordre:Squamata')!
    expect(grise.disabled).toBe(true)
    expect(grise.textContent).toBe('Squamates · ordre (ce groupe ne peut pas recevoir de couleur fixe)')
    expect((screen.getByLabelText('Grand groupe') as HTMLSelectElement).value).toBe('classe:Amphibia')
  })
})

describe('retirer, revenir aux couleurs d’origine, annuler (AC2, D7-6)', () => {
  const DEUX = [
    { cd_ref: AMPHIBIA, couleur: '#2f9e44' },
    { cd_ref: SQUAMATA, couleur: '#c9a36b' },
  ]

  it('« Retirer » ôte une seule ligne ; la valeur postée garde l’autre', async () => {
    charger({ ...THEME, arbre_epingles: DEUX })
    await rendre()
    fireEvent.click(screen.getByRole('button', { name: 'Retirer la couleur fixée de Amphibiens' }))
    expect(lignes()).toHaveLength(1)
    expect((await enregistrer()).arbre_epingles).toEqual([DEUX[1]])
  })

  it('retirer la dernière ligne retire le champ (jamais un tableau vide écrit)', async () => {
    charger({ ...THEME, arbre_epingles: [DEUX[0]] })
    await rendre()
    fireEvent.click(screen.getByRole('button', { name: 'Retirer la couleur fixée de Amphibiens' }))
    expect(await enregistrer()).not.toHaveProperty('arbre_epingles')
  })

  it('« Revenir aux couleurs d’origine » demande confirmation en ligne, sans fenêtre du navigateur', async () => {
    const confirm = vi.spyOn(window, 'confirm')
    charger({ ...THEME, arbre_epingles: DEUX })
    await rendre()
    fireEvent.click(screen.getByTestId('couleurs-origine'))
    expect(screen.getByText('Toutes les couleurs fixées seront retirées.')).toBeInTheDocument()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Retirer les couleurs fixées' }))

    fireEvent.click(screen.getByRole('button', { name: 'Garder les couleurs fixées' }))
    expect(lignes()).toHaveLength(2)

    fireEvent.click(screen.getByTestId('couleurs-origine'))
    fireEvent.click(screen.getByRole('button', { name: 'Retirer les couleurs fixées' }))
    expect(lignes()).toHaveLength(0)
    expect(confirm).not.toHaveBeenCalled()
    expect(await enregistrer()).not.toHaveProperty('arbre_epingles')
    confirm.mockRestore()
  })

  it('« Revenir aux couleurs d’origine » est inactif sans couleur fixée stockée', async () => {
    await rendre()
    expect((screen.getByTestId('couleurs-origine') as HTMLButtonElement).disabled).toBe(true)
  })

  it('Annuler de la barre rend l’état enregistré', async () => {
    charger({ ...THEME, arbre_epingles: [DEUX[0]] })
    await rendre()
    fireEvent.click(screen.getByRole('button', { name: 'Retirer la couleur fixée de Amphibiens' }))
    fixer('ordre:Squamata', 5)
    expect(lignes().map((l) => l.getAttribute('data-cd-ref'))).toEqual([String(SQUAMATA)])
    fireEvent.click(within(screen.getByTestId('save-bar')).getByRole('button', { name: 'Annuler' }))
    await waitFor(() => expect(lignes().map((l) => l.getAttribute('data-cd-ref'))).toEqual([String(AMPHIBIA)]))
  })
})

describe('épingle orpheline (AC3, D7-4)', () => {
  it('marquée « Introuvable dans l’arbre actuel », retirable, conservée au re-post', async () => {
    const orpheline = { cd_ref: 999999, couleur: '#aa3300' }
    charger({ ...THEME, arbre_epingles: [orpheline] })
    await rendre()
    const [ligne] = lignes()
    expect(ligne).toHaveTextContent('Groupe TaxRef n° 999999')
    expect(within(ligne).getByText('Introuvable dans l’arbre actuel')).toBeInTheDocument()
    expect(within(ligne).queryByTestId('pastille-rendue')).toBeNull()
    expect(within(ligne).getByRole('button', { name: /Retirer/ })).toBeInTheDocument()

    fixer('classe:Amphibia', 1)
    expect((await enregistrer()).arbre_epingles).toEqual([orpheline, { cd_ref: AMPHIBIA, couleur: RAMP[0] }])
  })

  it('catalogue encore en vol : aucune ligne n’est déclarée introuvable', async () => {
    loadCatalogueEspeces.mockReturnValue(new Promise(() => {}))
    charger({ ...THEME, arbre_epingles: [{ cd_ref: AMPHIBIA, couleur: '#2f9e44' }] })
    render(<CouleursPageClient />)
    await screen.findByTestId('couleurs-fixees')
    expect(lignes()).toHaveLength(1)
    expect(screen.queryByTestId('couleur-fixee-orpheline')).toBeNull()
    expect(boutonAjout()).toBeDisabled()
    expect(screen.getByTestId('fixer-couleur-raison')).toHaveTextContent('Chargement de la liste des grands groupes…')
  })
})

describe('avertissement de ressemblance (AC4, D7-5)', () => {
  it('deux sœurs proches : avertissement, et Enregistrer reste actif', async () => {
    charger({
      ...THEME,
      arbre_epingles: [
        { cd_ref: AMPHIBIA, couleur: '#2f9e44' },
        { cd_ref: SQUAMATA, couleur: '#2f9e45' },
      ],
    })
    await rendre()
    expect(screen.getByText('Les Amphibiens et les Squamates se ressemblent beaucoup.')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Retirer la couleur fixée de Squamates' }))
    fixer('ordre:Squamata', '#2f9e46')
    expect(within(screen.getByTestId('save-bar')).getByRole('button', { name: 'Enregistrer' })).toBeEnabled()
    expect((await enregistrer()).arbre_epingles).toEqual([
      { cd_ref: AMPHIBIA, couleur: '#2f9e44' },
      { cd_ref: SQUAMATA, couleur: '#2f9e46' },
    ])
  })

  it('deux couleurs éloignées : aucun avertissement', async () => {
    charger({
      ...THEME,
      arbre_epingles: [
        { cd_ref: AMPHIBIA, couleur: '#2f9e44' },
        { cd_ref: SQUAMATA, couleur: '#c9a36b' },
      ],
    })
    await rendre()
    expect(screen.queryByText(/se ressemblent beaucoup/)).toBeNull()
  })
})

describe('plafond et refus du serveur (AC5)', () => {
  it('douze couleurs fixées : ajout désactivé, la raison écrite', async () => {
    const douze = Array.from({ length: 12 }, (_, i) => ({ cd_ref: 900000 + i, couleur: '#aa3300' }))
    charger({ ...THEME, arbre_epingles: douze })
    await rendre()
    expect(boutonAjout()).toBeDisabled()
    const raison = screen.getByTestId('fixer-couleur-raison')
    expect(raison).toHaveTextContent('Douze couleurs fixées au plus : retirez-en une pour fixer celle d’un autre groupe.')
    expect(boutonAjout()).toHaveAttribute('aria-describedby', raison.id)

    fireEvent.click(screen.getAllByRole('button', { name: /^Retirer la couleur fixée/ })[0])
    expect(boutonAjout()).toBeEnabled()
  })

  it('un 422 du serveur s’affiche avec le message de refus, et les couleurs fixées restent à l’écran', async () => {
    const message = messageRefusValeur({ cle: 'theme', champ: 'arbre_epingles.0.couleur', raison: 'Couleur invalide' })
    saveMany.mockImplementationOnce(async () => {
      toast = { visible: true, message, isError: true }
      return null
    })
    await rendre()
    fixer('classe:Amphibia', 2)
    fireEvent.click(within(screen.getByTestId('save-bar')).getByRole('button', { name: 'Enregistrer' }))
    await waitFor(() => expect(saveMany).toHaveBeenCalledTimes(1))
    // Le toast vient du hook : un rendu de plus le lit.
    fireEvent.click(screen.getByRole('radio', { name: /Des couleurs voisines/ }))
    expect(await screen.findByText(message)).toBeInTheDocument()
    expect(lignes()).toHaveLength(1)
  })
})

describe('clavier (AC6)', () => {
  it('le parcours se fait au clavier ; le focus revient au bouton d’ajout après l’ajout', async () => {
    await rendre()
    fireEvent.click(boutonAjout())
    expect(boutonAjout()).toHaveAttribute('aria-expanded', 'true')
    const liste = screen.getByLabelText('Grand groupe')
    expect(liste.tagName).toBe('SELECT')
    const nuance = screen.getByRole('button', { name: 'Couleur 4 des graphiques' })
    fireEvent.click(nuance)
    expect(nuance).toHaveAttribute('aria-pressed', 'true')
    // Le champ hex suit le nuancier, et le remplace.
    const hex = screen.getByLabelText('Autre couleur : code hexadécimal') as HTMLInputElement
    expect(hex.value).toBe(RAMP[3])
    fireEvent.change(hex, { target: { value: '#2F9E44' } })
    expect(nuance).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(screen.getByRole('button', { name: 'Fixer cette couleur' }))
    await waitFor(() => expect(document.activeElement).toBe(boutonAjout()))
    expect(within(lignes()[0]).getByTestId('pastille-choisie').getAttribute('data-couleur')).toBe('#2f9e44')
  })

  it('Échap ferme l’ajout sans rien fixer et rend le focus au bouton', async () => {
    await rendre()
    fireEvent.click(boutonAjout())
    const liste = screen.getByLabelText('Grand groupe')
    liste.focus()
    fireEvent.keyDown(liste, { key: 'Escape' })
    expect(screen.queryByTestId('fixer-couleur-form')).toBeNull()
    await waitFor(() => expect(document.activeElement).toBe(boutonAjout()))
    expect(lignes()).toHaveLength(0)
  })

  it('après « Retirer », le focus revient au bouton d’ajout', async () => {
    charger({ ...THEME, arbre_epingles: [{ cd_ref: AMPHIBIA, couleur: '#2f9e44' }] })
    await rendre()
    fireEvent.click(screen.getByRole('button', { name: 'Retirer la couleur fixée de Amphibiens' }))
    await waitFor(() => expect(document.activeElement).toBe(boutonAjout()))
  })
})
