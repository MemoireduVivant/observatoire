// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-admin-06-enregistrement-atomique` : `saveMany`, le lot côté client (AC8 à AC10,
 * AC13, AC-BAS-4).
 *
 * ⚠️ L'accumulateur du bac à sable est simulé ici pour COMPTER les captures (AC-BAS-4 : une par
 * entrée du lot). Le contenu réel de la charge est prouvé par les tests BAS-4 et BAS-10, qui
 * montent le vrai provider.
 */
import { renderHook, act } from '@testing-library/react'
import { vi, describe, it, expect, afterEach, beforeEach } from 'vitest'

const enregistrer = vi.fn()
vi.mock('@/components/admin/SandboxChargeProvider', () => ({
  useSandboxCharge: () => ({ enregistrer, entrees: new Map(), sandbox: true }),
}))

import { useAdminConfig } from '../useAdminConfig'
import { SANDBOX_LECTURE_SEULE, MESSAGE_REFUS_SANDBOX } from '@/lib/sandboxAdmin'
import {
  MESSAGE_FILET_ENREGISTREMENT,
  MESSAGE_SESSION_EXPIREE,
  MESSAGE_SUCCES_ENREGISTREMENT,
  messageConflitVersion,
} from '@/lib/adminMessagesEcriture'
import { LIBELLE_SECTION } from '@/lib/previewCharge'
import type { AdminConfigKey } from '@/lib/adminConfig'

const reponse = (status: number, body: unknown) => ({
  ok: status >= 200 && status < 300,
  status,
  json: () => (body === undefined ? Promise.reject(new SyntaxError('Unexpected end of JSON')) : Promise.resolve(body)),
})

const lotOk = (cles: string[]) =>
  reponse(200, {
    updated_at: Object.fromEntries(cles.map((c) => [c, '2026-10-03T10:00:00.000Z'])),
    versions: Object.fromEntries(cles.map((c) => [c, '2026-10-03 10:00:00.000100+00'])),
  })

const corpsPoste = (fetchMock: ReturnType<typeof vi.fn>, appel = 0) =>
  JSON.parse((fetchMock.mock.calls[appel][1] as { body: string }).body)

let fetchMock: ReturnType<typeof vi.fn>
beforeEach(() => {
  enregistrer.mockReset()
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  vi.unstubAllGlobals()
})

describe('AC8 — une requête pour N clés', () => {
  it('3 clés ⇒ UNE requête vers la route par lot, corps `{ changes }` ; `isSaving` vrai pour chacune pendant le lot', async () => {
    let relacher: (v: unknown) => void = () => {}
    fetchMock.mockReturnValue(new Promise((r) => (relacher = r)))
    const { result } = renderHook(() => useAdminConfig())
    let promesse: Promise<unknown> = Promise.resolve()
    act(() => {
      promesse = result.current.saveMany([
        { key: 'share_config', data: { a: 1 } },
        { key: 'beta_features', data: { pdf: true }, version: '2026-10-03 10:00:00.000100+00' },
        { key: 'features_fiche' as AdminConfigKey, data: { chart_info: true }, options: { valeurComplete: { share: true } } },
      ])
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe('/api/admin/config/batch/')
    expect(corpsPoste(fetchMock)).toEqual({
      changes: [
        { key: 'share_config', data: { a: 1 } },
        { key: 'beta_features', data: { pdf: true }, version: '2026-10-03 10:00:00.000100+00' },
        // ⛔ `options` ne franchit jamais le réseau.
        { key: 'features_fiche', data: { chart_info: true } },
      ],
    })
    expect(result.current.isSaving('share_config')).toBe(true)
    expect(result.current.isSaving('beta_features')).toBe(true)
    await act(async () => {
      relacher(lotOk(['share_config', 'beta_features', 'features_fiche']))
      await promesse
    })
    expect(result.current.isSaving('share_config')).toBe(false)
    expect(result.current.toast.message).toBe(MESSAGE_SUCCES_ENREGISTREMENT)
  })

  it('`save` est un lot d’une clé : même route, même forme, retour `{ updated_at }` inchangé', async () => {
    fetchMock.mockResolvedValue(lotOk(['theme']))
    const { result } = renderHook(() => useAdminConfig())
    let r: unknown
    await act(async () => {
      r = await result.current.save('theme', { primary_ramp: ['#000000'] })
    })
    expect(corpsPoste(fetchMock)).toEqual({ changes: [{ key: 'theme', data: { primary_ramp: ['#000000'] } }] })
    expect(r).toEqual({ updated_at: '2026-10-03T10:00:00.000Z' })
  })

  it('`save` et `saveMany` gardent leur identité d’un rendu à l’autre, enregistrement compris', async () => {
    fetchMock.mockResolvedValue(lotOk(['theme']))
    const { result, rerender } = renderHook(() => useAdminConfig())
    const { save, saveMany } = result.current
    await act(async () => {
      await result.current.save('theme', {})
    })
    rerender()
    expect(result.current.save).toBe(save)
    expect(result.current.saveMany).toBe(saveMany)
  })
})

describe('AC9 — ré-entrance', () => {
  it('une clé du lot déjà en vol ⇒ `null` sans requête', async () => {
    fetchMock.mockReturnValue(new Promise(() => {}))
    const { result } = renderHook(() => useAdminConfig())
    act(() => {
      void result.current.saveMany([{ key: 'theme', data: {} }])
    })
    let r: unknown = 'pas appelé'
    await act(async () => {
      r = await result.current.saveMany([
        { key: 'beta_features', data: {} },
        { key: 'theme', data: {} },
      ])
    })
    expect(r).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    // La cause est posée (sans toast) : un écran `silencieux` n'affiche pas le filet.
    expect(result.current.dernierEchec()).toMatch(/déjà en cours/)
  })

  it('la remise à zéro de `dernierRefusSandbox` précède la garde', async () => {
    fetchMock.mockResolvedValueOnce(reponse(403, { error: SANDBOX_LECTURE_SEULE }))
    const { result } = renderHook(() => useAdminConfig())
    await act(async () => {
      await result.current.save('theme', {})
    })
    expect(result.current.dernierRefusSandbox()).toBe(true)
    fetchMock.mockReturnValue(new Promise(() => {}))
    act(() => {
      void result.current.save('theme', {})
    })
    await act(async () => {
      await result.current.save('theme', {})
    })
    expect(result.current.dernierRefusSandbox()).toBe(false)
  })
})

describe('AC-BAS-4 — le refus du bac à sable capture CHAQUE entrée', () => {
  it('lot de 3 dont `features_fiche` + `valeurComplete` ⇒ 3 captures, 1 toast, `null`', async () => {
    fetchMock.mockResolvedValue(reponse(403, { error: SANDBOX_LECTURE_SEULE }))
    const { result } = renderHook(() => useAdminConfig())
    let r: unknown = 'pas appelé'
    await act(async () => {
      r = await result.current.saveMany([
        { key: 'filters_config_arbre', data: [{ key: 'regne' }] },
        { key: 'features_fiche' as AdminConfigKey, data: { chart_info: false }, options: { valeurComplete: { share: true } } },
        { key: 'fiche_config', data: { donnees_volumineuses_threshold: 10 } },
      ])
    })
    expect(r).toBeNull()
    expect(enregistrer).toHaveBeenCalledTimes(3)
    expect(enregistrer.mock.calls.map((c) => c[0])).toEqual(['filters_config_arbre', 'features', 'fiche_config'])
    // La clé logique est traduite : sa fusion est passée, jamais le fragment seul sous `features`.
    expect(typeof enregistrer.mock.calls[1][2]).toBe('function')
    expect(result.current.dernierRefusSandbox()).toBe(true)
    expect(result.current.toast).toMatchObject({ visible: true, message: MESSAGE_REFUS_SANDBOX, isError: false })
  })
})

describe('AC10 — conflit de version (409)', () => {
  it('rend `null`, expose les clés, dit le conflit par un toast', async () => {
    fetchMock.mockResolvedValue(reponse(409, { error: 'conflit_version', cles: ['theme', 'features_fiche'] }))
    const { result } = renderHook(() => useAdminConfig())
    let r: unknown = 'pas appelé'
    await act(async () => {
      r = await result.current.saveMany([{ key: 'theme', data: {}, version: '2026-10-03 10:00:00+00' }])
    })
    expect(r).toBeNull()
    expect(result.current.dernierConflit()).toEqual(['theme', 'features_fiche'])
    expect(result.current.toast.visible).toBe(true)
    // Story backlog-admin-14b (AC9b) : le toast nomme les réglages en conflit, en langage produit.
    expect(result.current.toast.message).toBe(
      messageConflitVersion([LIBELLE_SECTION.theme, LIBELLE_SECTION.features_fiche])
    )
    expect(enregistrer).not.toHaveBeenCalled()
  })

  it('le conflit est oublié au lot suivant', async () => {
    fetchMock.mockResolvedValueOnce(reponse(409, { error: 'conflit_version', cles: ['theme'] }))
    fetchMock.mockResolvedValueOnce(lotOk(['theme']))
    const { result } = renderHook(() => useAdminConfig())
    await act(async () => {
      await result.current.save('theme', {})
    })
    await act(async () => {
      await result.current.save('theme', {})
    })
    expect(result.current.dernierConflit()).toEqual([])
  })
})

describe('AC13 — la cause du refus atteint l’admin', () => {
  it('422 porteur ⇒ le bandeau nomme la clé et le champ', async () => {
    fetchMock.mockResolvedValue(
      reponse(422, { error: 'Validation failed: Couleur invalide', cle: 'theme', champ: 'primary_ramp.0', raison: 'Couleur invalide' })
    )
    const { result } = renderHook(() => useAdminConfig())
    await act(async () => {
      await result.current.save('theme', {})
    })
    expect(result.current.toast.isError).toBe(true)
    expect(result.current.toast.message).toMatch(/« theme »/)
    expect(result.current.toast.message).toMatch(/primary_ramp\.0/)
    expect(result.current.toast.message).toMatch(/Couleur invalide/)
    expect(result.current.dernierEchec()).toBe(result.current.toast.message)
  })

  it('401 ⇒ session expirée, réglages toujours affichés (aucune redirection sur une écriture)', async () => {
    const assign = vi.fn()
    vi.stubGlobal('location', { ...window.location, assign })
    fetchMock.mockResolvedValue(reponse(401, { error: 'Non autorisé' }))
    const { result } = renderHook(() => useAdminConfig())
    await act(async () => {
      await result.current.save('theme', {})
    })
    expect(result.current.toast.message).toBe(MESSAGE_SESSION_EXPIREE)
    expect(assign).not.toHaveBeenCalled()
  })

  it.each([
    ['corps vide', reponse(500, undefined)],
    ['HTML de proxy', { ok: false, status: 502, json: () => Promise.reject(new SyntaxError('Unexpected token <')) }],
    ['libellé interne', reponse(403, { error: 'CSRF check failed' })],
    ['exception PostgreSQL', reponse(500, { error: 'relation "web.admin_config" does not exist' })],
  ])('%s ⇒ filet, jamais `undefined`, jamais le texte brut', async (_nom, rep) => {
    fetchMock.mockResolvedValue(rep)
    const { result } = renderHook(() => useAdminConfig())
    await act(async () => {
      await result.current.save('theme', {})
    })
    expect(result.current.toast.message).toBe(MESSAGE_FILET_ENREGISTREMENT)
    expect(result.current.toast.message).not.toMatch(/undefined|does not exist|CSRF/)
  })

  it('panne réseau ⇒ filet', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    const { result } = renderHook(() => useAdminConfig())
    await act(async () => {
      await result.current.save('theme', {})
    })
    expect(result.current.toast.message).toBe(MESSAGE_FILET_ENREGISTREMENT)
  })

  it('`silencieux` : aucun toast, la cause reste lisible par `dernierEchec()`', async () => {
    fetchMock.mockResolvedValue(reponse(401, {}))
    const { result } = renderHook(() => useAdminConfig())
    await act(async () => {
      await result.current.saveMany([{ key: 'theme', data: {} }], { silencieux: true })
    })
    expect(result.current.toast.visible).toBe(false)
    expect(result.current.dernierEchec()).toBe(MESSAGE_SESSION_EXPIREE)
  })
})

describe('Story backlog-sommaire-14a (AC4, AC11) : le transport de la clé du layout', () => {
  it('`ecraser_illisible` franchit le réseau, `cleVersion` jamais', async () => {
    fetchMock.mockResolvedValue(lotOk(['layout_config_monde']))
    const { result } = renderHook(() => useAdminConfig())
    await act(async () => {
      await result.current.saveMany([
        {
          key: 'layout_config_monde' as AdminConfigKey,
          data: { mondes: { espece: { blocs: [], presentation: {} } } },
          version: 'a'.repeat(32),
          cleVersion: 'layout_config_monde.espece',
          ecraser_illisible: true,
        },
        { key: 'visu_config', data: {}, cleVersion: 'jamais', ecraser_illisible: false },
      ])
    })
    expect(corpsPoste(fetchMock)).toEqual({
      changes: [
        { key: 'layout_config_monde', data: { mondes: { espece: { blocs: [], presentation: {} } } }, version: 'a'.repeat(32), ecraser_illisible: true },
        // Le drapeau n'est posé que vrai : le corps d'aujourd'hui ne change pas.
        { key: 'visu_config', data: {} },
      ],
    })
  })

  it('un 409 `layout_illisible` est nommé, jamais le filet', async () => {
    fetchMock.mockResolvedValue(
      reponse(409, { error: 'layout_illisible', cle: 'layout_config_monde', raison: 'x', champ: 'mondes.espece', inconnus: ['mondes.espece.carrousel'] })
    )
    const { result } = renderHook(() => useAdminConfig())
    await act(async () => {
      await result.current.saveMany([{ key: 'layout_config_monde' as AdminConfigKey, data: { mondes: { espece: { blocs: [] } } } }])
    })
    expect(result.current.dernierEchec()).toBe(
      'Les sections des fiches espèce et taxon contiennent des réglages que cette version de l’observatoire ne connaît pas. Rien n’a été enregistré. Rechargez la page pour les voir.'
    )
    expect(result.current.dernierConflit()).toEqual([])
    // Revue 14a : le code du refus est lisible, pour que la barre retienne ce message aussi.
    expect(result.current.dernierCodeEchec()).toBe('layout_illisible')
  })

  it('`dernierCodeEchec` : le code du 409, `null` sans code ni échec, oublié au lot suivant', async () => {
    fetchMock.mockResolvedValueOnce(reponse(409, { error: 'conflit_version', cles: ['theme'] }))
    fetchMock.mockResolvedValueOnce(reponse(500, undefined))
    fetchMock.mockResolvedValueOnce(lotOk(['theme']))
    const { result } = renderHook(() => useAdminConfig())
    await act(async () => {
      await result.current.save('theme', {})
    })
    expect(result.current.dernierCodeEchec()).toBe('conflit_version')
    await act(async () => {
      await result.current.save('theme', {})
    })
    expect(result.current.dernierCodeEchec()).toBeNull()
    await act(async () => {
      await result.current.save('theme', {})
    })
    expect(result.current.dernierCodeEchec()).toBeNull()
  })
})
