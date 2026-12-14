// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-13c : « Territoires › Types de territoire » passe à la barre d'enregistrement.
 *
 * Une clé (`territories_config`), un bouton et un toast auparavant : le brouillon, la barre, la
 * version lue au lot, la date par le formateur unique. La valeur écrite est celle de l'ancien bouton
 * (ordre affiché, `order` réindexé, AC9).
 */
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react'
import type { ChangementAdmin, ResultatLot } from '@/hooks/useAdminConfig'

const saveMany = vi.fn(
  async (changes: ChangementAdmin[]): Promise<ResultatLot | null> => ({
    updated_at: Object.fromEntries(changes.map((c) => [c.key, '2026-10-05T12:05:00.000Z'])),
    versions: Object.fromEntries(changes.map((c) => [c.key, `v2-${c.key}`])),
  }),
)
vi.mock('@/hooks/useAdminConfig', () => ({
  useAdminConfig: () => ({
    saveMany,
    notify: vi.fn(),
    ouvrirPreview: vi.fn(),
    toast: { visible: false, message: '', isError: false },
    dernierRefusSandbox: () => false,
  }),
}))

vi.mock('next/navigation', () => ({
  usePathname: () => '/admin/territoires',
  useRouter: () => ({ push: vi.fn() }),
}))

const loadAdminConfig = vi.fn()
vi.mock('@/lib/data/admin', () => ({
  loadAdminConfig: (...a: unknown[]) => loadAdminConfig(...a),
}))

vi.mock('@/lib/sandboxAdmin', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/sandboxAdmin')>()),
  isSandboxAdminEnabled: () => false,
}))

// Story backlog-territoires-5 : la page serveur lit la ligne stockée et la résout par le noyau
// pur, sur un registre posé par chaque test (`null` : registre illisible, statu quo).
let registre: LigneRegistreType[] | null = null
let stockeServeur: unknown[] = []
vi.mock('@/lib/adminConfig', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/adminConfig')>()),
  getAdminConfigCached: async () => ({ territories_config: stockeServeur }),
}))
vi.mock('@/lib/territoireConfigServeur', () => ({
  getTypesTerritoire: async (stocke: EntreeTerritoiresConfig[]) =>
    resolveTypesTerritoire({ registre, accueilHistoriques: null, stocke }),
}))

import TerritoiresPage from '../page'
import { resolveTypesTerritoire, type EntreeTerritoiresConfig, type LigneRegistreType } from '@/lib/typesTerritoire'
import { TERRITOIRE_LABELS, TERRITOIRE_ORDER } from '@/lib/territoireConfig'

const TYPES = [
  { key: 'com', label: 'Communes', enabled: true, order: 0 },
  { key: 'epci', label: 'Intercommunalités', enabled: true, order: 5 },
]

function stocker(valeur: unknown[]): void {
  stockeServeur = valeur
  loadAdminConfig.mockResolvedValue({
    config: { territories_config: valeur },
    updatedAt: { territories_config: '01/10/2026 à 09:00' },
    versions: { territories_config: 'v-types' },
  })
}

beforeEach(() => {
  saveMany.mockClear()
  loadAdminConfig.mockReset()
  registre = null
  stocker(TYPES)
})

async function rendre() {
  const vue = render(await TerritoiresPage())
  await screen.findByDisplayValue('Communes')
  await act(async () => {})
  return vue
}

const FAMILLE: Record<string, LigneRegistreType['famille']> = { com: 'administratif', epci: 'administratif', mailles: 'grille' }
/** Une ligne du registre ; `accueil` absent : pas de ligne d'accueil (à construire). */
function ligne(id_type: string, accueil: [number, number] | null, libelle = TERRITOIRE_LABELS[id_type] ?? `Lib ${id_type}`): LigneRegistreType {
  return {
    id_type, code_source: id_type.toUpperCase(), libelle, libelle_singulier: libelle,
    famille: FAMILLE[id_type] ?? (id_type.startsWith('m') ? 'grille' : 'espaces_naturels'),
    construit: accueil !== null, a_des_observations: accueil ? accueil[0] > 0 : null, zones_servies: accueil?.[1] ?? null,
  }
}
/** Herpéto : `com` et `mailles` construits, les 5 autres vides ; plus trois génériques. */
const REGISTRE_HERPETO = TERRITOIRE_ORDER.map((t) => ligne(t, t === 'com' ? [1000, 300] : t === 'mailles' ? [1000, 60] : [0, 0]))
const M5 = ligne('m5', [900, 2000], 'Mailles 5×5 km')
const REG = ligne('reg', [900, 1], 'Régions')
const DEP = ligne('dep', null, 'Départements')

const enregistrer = () =>
  fireEvent.click(within(screen.getByTestId('save-bar')).getByRole('button', { name: 'Enregistrer' }))

describe('Types de territoire : structure (AC6)', () => {
  it('un seul h1, `max-w-5xl`, la date de la carte, aucun bouton local ni barre avant une modification', async () => {
    const { container } = await rendre()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(container.querySelector('.max-w-5xl')).not.toBeNull()
    expect(screen.getByText('Modifié le 01/10/2026 à 09:00')).toBeDefined()
    expect(screen.queryByRole('button', { name: /^Enregistrer/ })).toBeNull()
    expect(screen.queryByTestId('save-bar')).toBeNull()
  })
})

describe('Types de territoire : le lot (AC2, AC3, AC9)', () => {
  it('un type décoché part en UN lot, avec sa version, `order` réindexé comme avant', async () => {
    await rendre()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Activée : Intercommunalités' }))
    expect(within(screen.getByTestId('save-bar')).getByText('1 modification non enregistrée')).toBeDefined()
    enregistrer()
    await waitFor(() => expect(saveMany).toHaveBeenCalledOnce())
    expect(saveMany.mock.calls[0][0]).toEqual([
      {
        key: 'territories_config',
        version: 'v-types',
        // Story backlog-territoires-5 (D5-4) : les historiques absents de la ligne stockée
        // s'ajoutent en fin, éteints ; le menu public n'en change pas.
        data: [
          { key: 'com', label: 'Communes', enabled: true, order: 0 },
          { key: 'epci', label: 'Intercommunalités', enabled: false, order: 1 },
          ...['znieff', 'ens', 'pnr', 'rnn', 'mailles'].map((key, i) => ({ key, label: TERRITOIRE_LABELS[key], enabled: false, order: i + 2 })),
        ],
      },
    ])
    await waitFor(() => expect(screen.getByText('Modifié le 05/10/2026 à 14:05')).toBeDefined())
  })

  it('un aller-retour ne compte rien ; « Annuler » rend la liste', async () => {
    await rendre()
    const epci = () => screen.getByRole('checkbox', { name: 'Activée : Intercommunalités' }) as HTMLInputElement
    fireEvent.click(epci())
    fireEvent.click(epci())
    expect(screen.queryByTestId('save-bar')).toBeNull()
    fireEvent.click(epci())
    fireEvent.click(within(screen.getByTestId('save-bar')).getByRole('button', { name: 'Annuler' }))
    expect(epci().checked).toBe(true)
  })
})

describe('Types de territoire : la liste vient de la base (story backlog-territoires-5, AC4)', () => {
  it('ligne vide, registre illisible : les 7 historiques allumés, sans verrou, l’état inconnu dit', async () => {
    stocker([])
    await rendre()
    for (const key of TERRITOIRE_ORDER) {
      const c = screen.getByRole('checkbox', { name: `Activée : ${TERRITOIRE_LABELS[key]}` }) as HTMLInputElement
      expect(c.checked, key).toBe(true)
      expect(c.disabled, key).toBe(false)
    }
    expect(screen.getByTestId('etat-types-inconnu')).toBeDefined()
  })

  it('ligne aux sept clés : ordre et interrupteurs inchangés, rien de plus à enregistrer', async () => {
    registre = REGISTRE_HERPETO
    const sept = TERRITOIRE_ORDER.map((key, order) => ({ key, label: TERRITOIRE_LABELS[key], enabled: key !== 'mailles', order }))
    stocker(sept)
    await rendre()
    const cases = screen.getAllByRole('checkbox', { name: /^Activée : / }) as HTMLInputElement[]
    expect(cases.map((c) => [c.getAttribute('aria-label'), c.checked])).toEqual(sept.map((t) => [`Activée : ${t.label}`, t.enabled]))
    expect(screen.queryByTestId('save-bar')).toBeNull()
    expect(screen.queryByTestId('etat-types-inconnu')).toBeNull()
  })

  it('trois états : verrou et raison, avertissement d’une seule zone ; un historique vide allumé s’éteint mais ne se rallume pas', async () => {
    registre = [...REGISTRE_HERPETO, M5, REG, DEP]
    stocker([])
    await rendre()
    const caseDe = (label: string) => screen.getByRole('checkbox', { name: `Activée : ${label}` }) as HTMLInputElement

    // Générique construit à plusieurs zones : proposé, allumé, libre.
    expect(caseDe('Mailles 5×5 km')).toMatchObject({ checked: true, disabled: false })
    // Une seule zone (D8T-8, story backlog-territoires-8) : éteint d'office, mais allumable, l'avertissement dit.
    expect(caseDe('Régions')).toMatchObject({ checked: false, disabled: false })
    expect(screen.getByTestId('note-etat-reg').textContent).toBe('Une seule zone pour ce type de territoire : vos visiteurs n’y trouveront qu’une page.')
    fireEvent.click(caseDe('Régions'))
    expect(caseDe('Régions')).toMatchObject({ checked: true, disabled: false })
    expect(screen.getByTestId('note-etat-reg').textContent).toBe('Une seule zone pour ce type de territoire : vos visiteurs n’y trouveront qu’une page.')
    // À construire : éteint, verrouillé, la raison dite.
    expect(caseDe('Départements')).toMatchObject({ checked: false, disabled: true })
    expect(screen.getByTestId('note-etat-dep').textContent).toContain('demandez-le à la personne qui gère la base de données')
    expect(caseDe('Départements').getAttribute('aria-describedby')).toBe('note-etat-dep')

    // ZNIEFF vide, allumée par la ligne vide : la phrase dit ce que coûte de l'éteindre (jamais « ne
    // peut pas être proposé » sous un interrupteur allumé), éteignable, puis verrouillée.
    expect(screen.getByTestId('note-etat-znieff').textContent).toBe('Aucune observation pour ce type de territoire. Désactivé, il ne pourra pas être réactivé.')
    fireEvent.click(caseDe('ZNIEFF Type I'))
    expect(caseDe('ZNIEFF Type I')).toMatchObject({ checked: false, disabled: true })
    expect(screen.getByTestId('note-etat-znieff').textContent).toBe('Aucune observation pour ce type de territoire. Il ne peut pas être proposé.')
  })

  it('générique construit absent d’une ligne réglée : en fin, éteint, et le lot n’envoie que les quatre champs', async () => {
    registre = [...REGISTRE_HERPETO, M5]
    stocker(TERRITOIRE_ORDER.map((key, order) => ({ key, label: TERRITOIRE_LABELS[key], enabled: true, order })))
    await rendre()
    const cases = screen.getAllByRole('checkbox', { name: /^Activée : / }) as HTMLInputElement[]
    expect(cases.at(-1)?.getAttribute('aria-label')).toBe('Activée : Mailles 5×5 km')
    expect(cases.at(-1)?.checked).toBe(false)
    fireEvent.click(cases.at(-1)!)
    enregistrer()
    await waitFor(() => expect(saveMany).toHaveBeenCalledOnce())
    const ecrit = saveMany.mock.calls[0][0][0].data as Array<Record<string, unknown>>
    expect(ecrit.at(-1)).toEqual({ key: 'm5', label: 'Mailles 5×5 km', enabled: true, order: 7 })
    for (const e of ecrit) expect(Object.keys(e).sort()).toEqual(['enabled', 'key', 'label', 'order'])
  })
})

describe('Types de territoire : avertissement des grilles fines (story backlog-territoires-7, D7-6, AC6)', () => {
  const M1 = ligne('m1', null, 'Mailles 1×1 km')
  const M2 = ligne('m2', [500, 30], 'Mailles 2×2 km')
  const M20 = ligne('m20', null, 'Mailles 20×20 km')
  const M50 = ligne('m50', [400, 3], 'Mailles 50×50 km')
  const AVERTIR = /Grille très fine : sur une base d’un million d’observations, elle occupe environ (\S+ Mo) et se construit lentement\. Les observations dont la localisation est floutée n’y apparaissent pas\./

  it('M1 à construire et M2 construite : l’avertissement, avec le volume de chacune ; ni M5, ni M20, ni M50, ni mailles, ni com', async () => {
    registre = [...REGISTRE_HERPETO, M1, M2, M5, M20, M50]
    stocker([])
    await rendre()
    const m1 = screen.getByTestId('note-etat-m1').textContent ?? ''
    expect(m1).toContain('Pas encore construit')
    expect(m1.match(AVERTIR)?.[1]).toBe('500 Mo')
    expect((screen.getByTestId('note-etat-m2').textContent ?? '').match(AVERTIR)?.[1]).toBe('300 Mo')
    expect((screen.getByRole('checkbox', { name: 'Activée : Mailles 2×2 km' }) as HTMLInputElement).checked).toBe(true)
    for (const cle of ['m5', 'm50', 'mailles', 'com']) expect(screen.queryByTestId(`note-etat-${cle}`)).toBeNull()
    expect(screen.getByTestId('note-etat-m20').textContent).not.toMatch(/Grille très fine/)
  })

  // `mailles` (la grille servie) est un historique : il garde sa place parmi les 7 (D5-4) ; les
  // grilles de la base suivent les historiques, rangées par côté (D7-4).
  it('les grilles de la base s’affichent après les historiques, dans l’ordre de leur côté', async () => {
    // Toutes construites : sur une ligne vide, un type « à construire » passe après les proposables (D5-4).
    const construite = (l: LigneRegistreType) => ({ ...l, construit: true, a_des_observations: true, zones_servies: 9 })
    registre = [...REGISTRE_HERPETO, M50, M20, M5, M2, M1].map((l) => (l.famille === 'grille' && l.id_type !== 'mailles' ? construite(l) : l))
    stocker([])
    await rendre()
    const grilles = (screen.getAllByRole('checkbox', { name: /^Activée : Mailles \d+×/ }) as HTMLInputElement[])
      .map((c) => c.getAttribute('aria-label'))
    expect(grilles).toEqual(['10×10', '1×1', '2×2', '5×5', '20×20', '50×50'].map((k) => `Activée : Mailles ${k} km`))
  })
})
