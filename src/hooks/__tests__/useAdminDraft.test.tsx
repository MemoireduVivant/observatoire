// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-10 (AC3, AC4, AC5) : le hook du brouillon.
 */
import { render, renderHook, act } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import type { ReactNode } from 'react'

const saveMany = vi.fn()
const dernierRefusSandbox = vi.fn(() => false)
const ouvrirPreview = vi.fn(async () => true)
const notify = vi.fn()
const dernierConflit = vi.fn((): string[] => [])
const dernierEchec = vi.fn((): string | null => null)
const dernierCodeEchec = vi.fn((): string | null => null)
let chemin = '/admin/partage'

vi.mock('@/hooks/useAdminConfig', () => ({
  useAdminConfig: () => ({
    saveMany,
    dernierRefusSandbox,
    ouvrirPreview,
    notify,
    dernierConflit,
    dernierEchec,
    dernierCodeEchec,
    toast: { visible: false, message: '', isError: false },
  }),
}))
vi.mock('next/navigation', () => ({
  usePathname: () => chemin,
  useRouter: () => ({ push: vi.fn() }),
}))

import { useAdminDraft, type EcritureHorsLot } from '../useAdminDraft'
import { AdminDraftProvider } from '@/components/admin/AdminDraftProvider'
import { RefusSandboxError } from '@/lib/sandboxAdmin'
import { MESSAGE_REFUS_SANDBOX } from '@/lib/sandboxAdmin'
import { MESSAGE_SUCCES_ENREGISTREMENT, messageConflitVersion } from '@/lib/adminMessagesEcriture'
import { LIBELLE_SECTION } from '@/lib/previewCharge'

const sousProvider = ({ children }: { children: ReactNode }) => <AdminDraftProvider>{children}</AdminDraftProvider>

beforeEach(() => {
  saveMany.mockReset()
  dernierRefusSandbox.mockReset().mockReturnValue(false)
  ouvrirPreview.mockReset().mockResolvedValue(true)
  notify.mockReset()
  dernierConflit.mockReset().mockReturnValue([])
  dernierEchec.mockReset().mockReturnValue(null)
  dernierCodeEchec.mockReset().mockReturnValue(null)
  chemin = '/admin/partage'
})

describe('AC3 : le lot', () => {
  it('poste les seules clés modifiées, avec leur version, en UN appel à saveMany', async () => {
    saveMany.mockResolvedValue({ updated_at: {}, versions: { share_config: 'v2' } })
    const { result } = renderHook(() => useAdminDraft(), { wrapper: sousProvider })
    act(() => {
      result.current.charger('share_config', { tabs: ['partager'] }, 'v1')
      result.current.charger('autre', { a: 1 }, 'w1')
    })
    act(() => result.current.modifier<{ tabs: string[] }>('share_config', () => ({ tabs: [] })))
    expect(result.current.nbModifications).toBe(1)

    let issue: string | undefined
    await act(async () => { issue = await result.current.enregistrer() })

    expect(saveMany).toHaveBeenCalledTimes(1)
    expect(saveMany).toHaveBeenCalledWith([{ key: 'share_config', data: { tabs: [] }, version: 'v1' }])
    expect(issue).toBe('enregistre')
  })

  it('un adaptateur poste une clé LOGIQUE avec valeurComplete, et reçoit la version de la clé de table', async () => {
    saveMany.mockResolvedValue({ updated_at: {}, versions: { features_territoire: 'f2', filters_config: null } })
    const versLot = {
      features: (_ref: unknown, brouillon: unknown) => [
        { key: 'features_territoire' as never, data: { share: (brouillon as { share: boolean }).share }, options: { valeurComplete: brouillon } },
      ],
    }
    const { result } = renderHook(() => useAdminDraft({ versLot }), { wrapper: sousProvider })
    act(() => {
      result.current.charger('features', { share: true, fiche: { x: 1 } }, 'f1')
      result.current.charger('filters_config', [{ key: 'mois', enabled: true, order: 0 }], null)
    })
    act(() => {
      result.current.modifier<{ share: boolean }>('features', (f) => ({ ...f, share: false }))
      result.current.modifier<{ enabled: boolean }[]>('filters_config', (l) => l.map((x) => ({ ...x, enabled: false })))
    })
    await act(async () => { await result.current.enregistrer() })

    expect(saveMany).toHaveBeenCalledWith([
      { key: 'features_territoire', data: { share: false }, options: { valeurComplete: { share: false, fiche: { x: 1 } } }, version: 'f1' },
      { key: 'filters_config', data: [{ key: 'mois', enabled: false, order: 0 }], version: null },
    ])
    // Les versions rendues avancent, la barre disparaît.
    expect(result.current.nbModifications).toBe(0)
    act(() => result.current.modifier<{ share: boolean }>('features', (f) => ({ ...f, share: true })))
    saveMany.mockClear()
    await act(async () => { await result.current.enregistrer() })
    expect(saveMany.mock.calls[0][0][0].version).toBe('f2')
  })

  it('rien de modifié : aucun appel', async () => {
    const { result } = renderHook(() => useAdminDraft(), { wrapper: sousProvider })
    act(() => result.current.charger('k', 1, null))
    let issue: string | undefined
    await act(async () => { issue = await result.current.enregistrer() })
    expect(issue).toBe('rien')
    expect(saveMany).not.toHaveBeenCalled()
  })
})

describe('AC4 : les issues', () => {
  const prepare = () => {
    const rendu = renderHook(() => useAdminDraft(), { wrapper: sousProvider })
    act(() => rendu.result.current.charger('share_config', { a: 1 }, 'v1'))
    act(() => rendu.result.current.modifier<{ a: number }>('share_config', () => ({ a: 2 })))
    return rendu
  }

  it('succès : la référence prend le brouillon, la barre disparaît', async () => {
    saveMany.mockResolvedValue({ updated_at: {}, versions: { share_config: 'v2' } })
    const { result } = prepare()
    await act(async () => { await result.current.enregistrer() })
    expect(result.current.nbModifications).toBe(0)
    expect(result.current.valeur('share_config')).toEqual({ a: 2 })
  })

  it('capture du bac à sable : la référence avance aussi', async () => {
    saveMany.mockResolvedValue(null)
    dernierRefusSandbox.mockReturnValue(true)
    const { result } = prepare()
    let issue: string | undefined
    await act(async () => { issue = await result.current.enregistrer() })
    expect(issue).toBe('capture')
    expect(result.current.nbModifications).toBe(0)
  })

  it('échec ou 409 : rien ne bouge, la barre reste', async () => {
    saveMany.mockResolvedValue(null)
    const { result } = prepare()
    let issue: string | undefined
    await act(async () => { issue = await result.current.enregistrer() })
    expect(issue).toBe('echec')
    expect(result.current.nbModifications).toBe(1)
    expect(result.current.valeur('share_config')).toEqual({ a: 2 })
  })

  it('annuler ramène la référence', () => {
    const { result } = prepare()
    act(() => result.current.annuler())
    expect(result.current.nbModifications).toBe(0)
    expect(result.current.valeur('share_config')).toEqual({ a: 1 })
  })
})

describe('Story backlog-admin-14b (AC9b) : le conflit de version', () => {
  // Le message est rédigé par `useAdminConfig` (porte de `previewCharge`) et lu par `dernierEchec`.
  const MESSAGE = messageConflitVersion([LIBELLE_SECTION.layers_config])
  const conflit409 = () => {
    saveMany.mockResolvedValue(null)
    dernierConflit.mockReturnValue(['layers_config'])
    dernierEchec.mockReturnValue(MESSAGE)
  }
  const prepare = () => {
    const rendu = renderHook(() => useAdminDraft(), { wrapper: sousProvider })
    act(() => rendu.result.current.charger('layers_config', { a: 1 }, 'v1'))
    act(() => rendu.result.current.modifier<{ a: number }>('layers_config', () => ({ a: 2 })))
    return rendu
  }

  it('un 409 pose le message qui nomme les réglages en conflit ; brouillon intact, un seul appel', async () => {
    conflit409()
    const { result } = prepare()
    expect(result.current.conflit).toBeNull()
    let issue: string | undefined
    await act(async () => { issue = await result.current.enregistrer() })
    expect(issue).toBe('echec')
    expect(result.current.conflit).toBe(MESSAGE)
    expect(result.current.nbModifications).toBe(1)
    expect(result.current.valeur('layers_config')).toEqual({ a: 2 })
    // Aucun second envoi sans geste.
    expect(saveMany).toHaveBeenCalledTimes(1)
  })

  it('revue 14a : un 409 `layout_illisible` est retenu aussi, jusqu’au geste suivant (méta-patron 11)', async () => {
    const ILLISIBLE = 'Les sections des pages territoire contiennent des réglages que cette version de l’observatoire ne connaît pas. Rien n’a été enregistré. Rechargez la page pour les voir.'
    saveMany.mockResolvedValue(null)
    dernierCodeEchec.mockReturnValue('layout_illisible')
    dernierEchec.mockReturnValue(ILLISIBLE)
    const { result } = prepare()
    await act(async () => { await result.current.enregistrer() })
    expect(result.current.conflit).toBe(ILLISIBLE)
    act(() => result.current.annuler())
    expect(result.current.conflit).toBeNull()
  })

  it('un échec qui n’est pas un conflit ne pose rien', async () => {
    saveMany.mockResolvedValue(null)
    dernierEchec.mockReturnValue('Enregistrement impossible : une erreur inattendue s’est produite.')
    const { result } = prepare()
    await act(async () => { await result.current.enregistrer() })
    expect(result.current.conflit).toBeNull()
  })

  it('Annuler, ou un nouvel Enregistrer, efface le message', async () => {
    conflit409()
    const { result } = prepare()
    await act(async () => { await result.current.enregistrer() })
    expect(result.current.conflit).not.toBeNull()

    saveMany.mockResolvedValue({ updated_at: {}, versions: { layers_config: 'v3' } })
    dernierConflit.mockReturnValue([])
    dernierEchec.mockReturnValue(null)
    await act(async () => { await result.current.enregistrer() })
    expect(result.current.conflit).toBeNull()

    act(() => result.current.modifier<{ a: number }>('layers_config', () => ({ a: 4 })))
    conflit409()
    await act(async () => { await result.current.enregistrer() })
    expect(result.current.conflit).not.toBeNull()
    act(() => result.current.annuler())
    expect(result.current.conflit).toBeNull()
  })
})

describe('AC8 : Prévisualiser', () => {
  it('ouvre le lien après une capture', async () => {
    saveMany.mockResolvedValue(null)
    dernierRefusSandbox.mockReturnValue(true)
    const { result } = renderHook(() => useAdminDraft(), { wrapper: sousProvider })
    act(() => result.current.charger('k', 1, null))
    act(() => result.current.modifier<number>('k', () => 2))
    await act(async () => { await result.current.previsualiser() })
    expect(ouvrirPreview).toHaveBeenCalledTimes(1)
  })

  it('n’ouvre rien sur un échec', async () => {
    saveMany.mockResolvedValue(null)
    const { result } = renderHook(() => useAdminDraft(), { wrapper: sousProvider })
    act(() => result.current.charger('k', 1, null))
    act(() => result.current.modifier<number>('k', () => 2))
    await act(async () => { await result.current.previsualiser() })
    expect(ouvrirPreview).not.toHaveBeenCalled()
  })
})

describe('story backlog-sommaire-15 (AC10, AC11, AC15) : un lien « Voir l’effet… »', () => {
  const onglet = () => ({ location: { href: 'about:blank' }, close: vi.fn() }) as unknown as Window

  it('capture le brouillon, puis pose la page sur l’onglet ouvert au clic', async () => {
    saveMany.mockResolvedValue(null)
    dernierRefusSandbox.mockReturnValue(true)
    const o = onglet()
    const { result } = renderHook(() => useAdminDraft(), { wrapper: sousProvider })
    act(() => result.current.charger('k', 1, null))
    act(() => result.current.modifier<number>('k', () => 2))
    await act(async () => { await result.current.apercu({ chemin: Promise.resolve('/espece/5'), onglet: o }, true) })
    expect(saveMany).toHaveBeenCalledTimes(1)
    expect(ouvrirPreview).toHaveBeenCalledWith({ chemin: '/espece/5', onglet: o })
  })

  it('sans modification : rien n’est posté, la charge accumulée s’ouvre quand même', async () => {
    const o = onglet()
    const { result } = renderHook(() => useAdminDraft(), { wrapper: sousProvider })
    act(() => result.current.charger('k', 1, null))
    await act(async () => { await result.current.apercu({ chemin: Promise.resolve('/especes'), onglet: o }, true) })
    expect(saveMany).not.toHaveBeenCalled()
    expect(ouvrirPreview).toHaveBeenCalledWith({ chemin: '/especes', onglet: o })
  })

  it('sans enregistrement (hors bac à sable, monde illisible) : rien n’est posté, même avec des modifications', async () => {
    const o = onglet()
    const { result } = renderHook(() => useAdminDraft(), { wrapper: sousProvider })
    act(() => result.current.charger('k', 1, null))
    act(() => result.current.modifier<number>('k', () => 2))
    await act(async () => { await result.current.apercu({ chemin: Promise.resolve('/territoires'), onglet: o }, false) })
    expect(saveMany).not.toHaveBeenCalled()
    expect(ouvrirPreview).toHaveBeenCalledTimes(1)
    expect(result.current.nbModifications).toBe(1)
  })

  it('un échec d’enregistrement ferme l’onglet, sans rien y poser : le toast dit la cause', async () => {
    saveMany.mockResolvedValue(null)
    const o = onglet()
    const { result } = renderHook(() => useAdminDraft(), { wrapper: sousProvider })
    act(() => result.current.charger('k', 1, null))
    act(() => result.current.modifier<number>('k', () => 2))
    await act(async () => { await result.current.apercu({ chemin: Promise.resolve('/territoires'), onglet: o }, true) })
    expect(ouvrirPreview).not.toHaveBeenCalled()
    expect(o.close).toHaveBeenCalledTimes(1)
  })

  it('une lecture de page qui lève ferme l’onglet au lieu de le laisser vierge', async () => {
    const o = onglet()
    const { result } = renderHook(() => useAdminDraft(), { wrapper: sousProvider })
    act(() => result.current.charger('k', 1, null))
    await act(async () => { await result.current.apercu({ chemin: Promise.reject(new Error('x')), onglet: o }, false) })
    expect(ouvrirPreview).not.toHaveBeenCalled()
    expect(o.close).toHaveBeenCalledTimes(1)
  })
})

describe('AC5 : le brouillon vit au-dessus de la page', () => {
  it('survit au démontage de l’écran et au rechargement de sa clé', () => {
    let draft: ReturnType<typeof useAdminDraft> | null = null
    const Ecran = () => {
      draft = useAdminDraft()
      return null
    }
    const arbre = (monte: boolean) => <AdminDraftProvider>{monte && <Ecran />}</AdminDraftProvider>
    const { rerender } = render(arbre(true))
    act(() => draft!.charger('share_config', { tabs: ['a'] }, 'v1'))
    act(() => draft!.modifier<{ tabs: string[] }>('share_config', () => ({ tabs: [] })))
    // L'écran est démonté (navigation `?monde=` qui remonte le panneau), puis remonté : il relit la
    // configuration et la recharge.
    rerender(arbre(false))
    draft = null
    rerender(arbre(true))
    act(() => draft!.charger('share_config', { tabs: ['a'] }, 'v1'))
    expect(draft!.valeur('share_config')).toEqual({ tabs: [] })
    expect(draft!.nbModifications).toBe(1)
  })

  it('deux pages ont deux brouillons', () => {
    const { result, rerender } = renderHook(() => useAdminDraft(), { wrapper: sousProvider })
    act(() => result.current.charger('k', 1, null))
    act(() => result.current.modifier<number>('k', () => 2))
    chemin = '/admin/territoires/boutons-et-filtres'
    rerender()
    expect(result.current.nbModifications).toBe(0)
    chemin = '/admin/partage/'
    rerender()
    // Barre finale normalisée : même page.
    expect(result.current.nbModifications).toBe(1)
  })
})

describe('backlog-admin-13b : la référence se lit', () => {
  it('`reference` rend la valeur persistée, le brouillon modifié à part', async () => {
    saveMany.mockResolvedValue({ updated_at: {}, versions: { k: 'v2' } })
    const { result } = renderHook(() => useAdminDraft(), { wrapper: sousProvider })
    expect(result.current.reference('k')).toBeUndefined()
    act(() => result.current.charger('k', { a: 1 }, 'v1'))
    act(() => result.current.modifier<{ a: number }>('k', () => ({ a: 2 })))
    expect(result.current.reference('k')).toEqual({ a: 1 })
    expect(result.current.valeur('k')).toEqual({ a: 2 })
    await act(async () => { await result.current.enregistrer() })
    expect(result.current.reference('k')).toEqual({ a: 2 })
  })
})

describe('backlog-admin-13b (AC2) : les écritures hors lot', () => {
  /** Une écriture hors lot espionnée, et le brouillon d'une page qui porte une clé de lot et deux hors lot. */
  const prepare = (ecrire: (cle: string) => Promise<void>) => {
    const espion = vi.fn((cle: string) => ecrire(cle))
    const horsLot = (cle: string): EcritureHorsLot | undefined =>
      cle.startsWith('explication:')
        ? { nom: `l’explication de « ${cle.slice(12)} »`, ecrire: () => espion(cle) }
        : undefined
    const rendu = renderHook(() => useAdminDraft({ horsLot }), { wrapper: sousProvider })
    act(() => {
      rendu.result.current.charger('stats_config', [{ key: 'a', enabled: true }], 's1')
      rendu.result.current.charger('explication:A', {}, undefined)
      rendu.result.current.charger('explication:B', {}, undefined)
    })
    return { ...rendu, espion }
  }
  const modifierExplications = (result: { current: ReturnType<typeof useAdminDraft> }, cles: string[]) =>
    act(() => {
      for (const cle of cles) result.current.modifier<{ methode?: string }>(cle, () => ({ methode: 'texte' }))
    })

  it('une clé hors lot ne part jamais dans `saveMany`, et s’écrit APRÈS le lot', async () => {
    const ordre: string[] = []
    saveMany.mockImplementation(async () => {
      ordre.push('lot')
      return { updated_at: {}, versions: { stats_config: 's2' } }
    })
    const { result, espion } = prepare(async (cle) => { ordre.push(cle) })
    act(() => result.current.modifier<{ key: string; enabled: boolean }[]>('stats_config', (l) => l.map((x) => ({ ...x, enabled: false }))))
    modifierExplications(result, ['explication:A'])
    expect(result.current.nbModifications).toBe(2)

    let issue: string | undefined
    await act(async () => { issue = await result.current.enregistrer() })

    expect(saveMany).toHaveBeenCalledWith([{ key: 'stats_config', data: [{ key: 'a', enabled: false }], version: 's1' }])
    expect(espion).toHaveBeenCalledTimes(1)
    expect(ordre).toEqual(['lot', 'explication:A'])
    expect(issue).toBe('enregistre')
    expect(result.current.nbModifications).toBe(0)
  })

  it('seules des clés hors lot modifiées : aucun lot, un toast de succès', async () => {
    const { result, espion } = prepare(async () => {})
    modifierExplications(result, ['explication:A', 'explication:B'])
    let issue: string | undefined
    await act(async () => { issue = await result.current.enregistrer() })
    expect(saveMany).not.toHaveBeenCalled()
    expect(espion).toHaveBeenCalledTimes(2)
    expect(issue).toBe('enregistre')
    expect(notify).toHaveBeenCalledWith(MESSAGE_SUCCES_ENREGISTREMENT, false)
    expect(result.current.nbModifications).toBe(0)
  })

  it('un verdict PAR écriture : l’une échoue, l’autre passe, seule la ratée reste au brouillon et elle est NOMMÉE', async () => {
    saveMany.mockResolvedValue({ updated_at: {}, versions: { stats_config: 's2' } })
    const { result } = prepare(async (cle) => {
      if (cle === 'explication:B') throw new Error('Erreur 500')
    })
    act(() => result.current.modifier<{ key: string; enabled: boolean }[]>('stats_config', (l) => l.map((x) => ({ ...x, enabled: false }))))
    modifierExplications(result, ['explication:A', 'explication:B'])
    let issue: string | undefined
    await act(async () => { issue = await result.current.enregistrer() })

    expect(issue).toBe('echec')
    expect(result.current.clesModifiees).toEqual(['explication:B'])
    expect(notify).toHaveBeenCalledTimes(1)
    const [message, enErreur] = notify.mock.calls[0]
    expect(enErreur).toBe(true)
    expect(message).toContain('l’explication de « B »')
    expect(message).not.toContain('« A »')
    // Le reste est passé : le message ne dit pas « rien n'est enregistré ».
    expect(message).toMatch(/reste est enregistré/)
  })

  it('le lot échoue : rien n’est écrit hors lot, tout reste au brouillon', async () => {
    saveMany.mockResolvedValue(null)
    const { result, espion } = prepare(async () => {})
    act(() => result.current.modifier<{ key: string; enabled: boolean }[]>('stats_config', (l) => l.map((x) => ({ ...x, enabled: false }))))
    modifierExplications(result, ['explication:A'])
    let issue: string | undefined
    await act(async () => { issue = await result.current.enregistrer() })
    expect(issue).toBe('echec')
    expect(espion).not.toHaveBeenCalled()
    expect(result.current.nbModifications).toBe(2)
  })

  it('bac à sable : le refus hors lot n’est pas une panne, la référence avance comme pour une capture', async () => {
    const { result } = prepare(async () => {
      throw new RefusSandboxError()
    })
    modifierExplications(result, ['explication:A'])
    let issue: string | undefined
    await act(async () => { issue = await result.current.enregistrer() })
    expect(issue).toBe('capture')
    expect(result.current.nbModifications).toBe(0)
    expect(notify).toHaveBeenCalledWith(MESSAGE_REFUS_SANDBOX, false)
  })

  it('le brouillon passé à l’écriture est celui de la clé, avec sa référence', async () => {
    const ecrire = vi.fn(async () => {})
    const { result } = renderHook(
      () => useAdminDraft({ horsLot: (cle) => (cle === 'x' ? { nom: 'x', ecrire } : undefined) }),
      { wrapper: sousProvider },
    )
    act(() => result.current.charger('x', { methode: 'a' }, undefined))
    act(() => result.current.modifier<{ methode: string }>('x', () => ({ methode: 'b' })))
    await act(async () => { await result.current.enregistrer() })
    expect(ecrire).toHaveBeenCalledWith({ methode: 'a' }, { methode: 'b' })
  })
})

describe('Story backlog-sommaire-14a : la version d’une portée, l’état complet, le comptage', () => {
  const MONDE = 'layout_config_monde'
  const JETON = 'layout_config_monde.espece'
  const versLot = {
    [MONDE]: (_ref: unknown, brouillon: unknown) => [
      { key: MONDE as never, data: { mondes: { espece: brouillon } }, cleVersion: JETON },
    ],
  }

  it('AC4 : deux enregistrements du même monde, le second poste le jeton rendu par le premier, aucun 409', async () => {
    saveMany
      .mockResolvedValueOnce({ updated_at: {}, versions: { [JETON]: 'b'.repeat(32) } })
      .mockResolvedValueOnce({ updated_at: {}, versions: { [JETON]: 'c'.repeat(32) } })
    const { result } = renderHook(() => useAdminDraft({ versLot }), { wrapper: sousProvider })
    act(() => result.current.charger(MONDE, undefined, null))
    act(() => result.current.modifier(MONDE, () => ({ blocs: [{ type: 'stat', cle: 'a' }] })))
    await act(async () => { await result.current.enregistrer() })
    expect(saveMany.mock.calls[0][0][0].version).toBeNull()
    act(() => result.current.modifier(MONDE, () => ({ blocs: [{ type: 'stat', cle: 'b' }] })))
    await act(async () => { await result.current.enregistrer() })
    // Relu par `res.versions[c.key]`, le jeton n'avançait pas : `null` reposté sur un monde présent, 409.
    expect(saveMany.mock.calls[1][0][0].version).toBe('b'.repeat(32))
  })

  it('l’adaptateur reçoit l’état complet de la page, en troisième argument', async () => {
    saveMany.mockResolvedValue({ updated_at: {}, versions: {} })
    const vu = vi.fn((_ref: unknown, brouillon: unknown, _etat: unknown) => [{ key: 'stats_config' as never, data: brouillon }])
    const { result } = renderHook(() => useAdminDraft({ versLot: { stats_config: vu } }), { wrapper: sousProvider })
    act(() => {
      result.current.charger('stats_config', [1], 'v1')
      result.current.charger(MONDE, undefined, null)
    })
    act(() => result.current.modifier('stats_config', () => [2]))
    await act(async () => { await result.current.enregistrer() })
    expect(vu.mock.calls[0][2]).toEqual({
      stats_config: { reference: [1], brouillon: [2], version: 'v1' },
      [MONDE]: { reference: undefined, brouillon: undefined, version: null },
    })
  })

  it('`projeterPourCompter` : la barre compte la vue projetée d’une clé', () => {
    const projeterPourCompter = (cle: string, v: unknown) => (cle === MONDE ? { nb: Array.isArray(v) ? v.length : 0 } : v)
    const { result } = renderHook(() => useAdminDraft({ projeterPourCompter }), { wrapper: sousProvider })
    act(() => result.current.charger(MONDE, [1, 2, 3], null))
    act(() => result.current.modifier(MONDE, () => [3, 2, 1, 4, 5]))
    expect(result.current.nbModifications).toBe(1)
    expect(result.current.clesModifiees).toEqual([MONDE])
  })
})
