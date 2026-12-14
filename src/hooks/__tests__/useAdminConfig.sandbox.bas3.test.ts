// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-bac-a-sable-admin-3-ouverture` (BAS-3) — **T7 / AC13 : le toast HONNÊTE.**
 *
 * ⛔ **Sans ce test, BAS-3 livrerait une démonstration où CHAQUE CLIC produit un message de
 * panne générique**, c'est-à-dire l'inverse exact de la condition d'arrêt du lot (« un inconnu
 * change un réglage, voit l'observatoire changer, et la séquence est filmable d'une traite »).
 *
 * Deux causes se cumulaient : (1) `requireCsrfHeader` renvoie **déjà** un 403 (G5), donc le
 * statut seul ne dit rien ; (2) le client traite tout `!res.ok` par un unique
 * « Erreur lors de la sauvegarde ». D'où le **code machine** dans le corps (D4).
 *
 * ⚠️ Le refus est affiché comme ce qu'il est — un refus ATTENDU, pas une panne : `isError`
 * reste `false`. Un toast rouge à chaque clic ferait croire au prospect que le produit est
 * cassé, alors qu'il fonctionne exactement comme annoncé.
 */
import { renderHook, act } from '@testing-library/react'
import { vi, describe, it, expect, beforeEach } from 'vitest'
import { useAdminConfig } from '../useAdminConfig'
import { SANDBOX_LECTURE_SEULE, MESSAGE_REFUS_SANDBOX } from '@/lib/sandboxAdmin'
import { MESSAGE_FILET_ENREGISTREMENT } from '@/lib/adminMessagesEcriture'

const reponse = (status: number, body: unknown) => ({
  ok: status >= 200 && status < 300,
  status,
  json: () => Promise.resolve(body),
})

beforeEach(() => {
  vi.unstubAllGlobals()
})

describe('BAS-3 / AC13 — `useAdminConfig.save` distingue le refus du bac à sable', () => {
  it('403 `sandbox_lecture_seule` ⇒ « Bac à sable : rien n’est enregistré. »', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reponse(403, { error: SANDBOX_LECTURE_SEULE })))
    const { result } = renderHook(() => useAdminConfig())
    await act(async () => { await result.current.save('editorial', {}) })
    expect(result.current.toast.message).toBe(MESSAGE_REFUS_SANDBOX)
  })

  it('…et il n’est PAS présenté comme une panne (`isError` faux)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reponse(403, { error: SANDBOX_LECTURE_SEULE })))
    const { result } = renderHook(() => useAdminConfig())
    await act(async () => { await result.current.save('editorial', {}) })
    expect(result.current.toast.isError).toBe(false)
  })

  it('⛔ le 403 CSRF, lui, reste une ERREUR générique (G5) — les deux sont indiscernables par le statut', async () => {
    // C'est la faute que le code machine existe pour empêcher : sans lui, ce cas-ci et le
    // précédent produisent le même message, et le refus attendu passe pour une panne.
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reponse(403, { error: 'CSRF check failed' })))
    const { result } = renderHook(() => useAdminConfig())
    await act(async () => { await result.current.save('editorial', {}) })
    expect(result.current.toast.message).toBe(MESSAGE_FILET_ENREGISTREMENT)
    expect(result.current.toast.isError).toBe(true)
  })

  // ⛔ Story `backlog-images-admin-config` / AC7 — **le message du serveur doit ATTEINDRE
  //    l'admin**, sinon un refus « bruyant » est muet là où il compte. Le refus du plafond
  //    d'images nomme le champ, son poids et le plafond ; ce message était remplacé par
  //    « Erreur lors de la sauvegarde », c'est-à-dire exactement le mode de panne que cette
  //    story cite deux fois pour justifier AC8 : « un toast rouge qui ne désigne aucun
  //    champ ». Relevé en revue adverse le 2026-09-13.
  it('⛔ un refus MÉTIER (422) est affiché TEL QUEL — il nomme le champ et son poids', async () => {
    const refus =
      'Image trop lourde pour « logo.data » : 459619 caractères (449 Ko), plafond 400000 (391 Ko).'
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reponse(422, { error: refus })))
    const { result } = renderHook(() => useAdminConfig())
    await act(async () => {
      await result.current.save('logo', {})
    })
    expect(result.current.toast.message).toBe(refus)
    expect(result.current.toast.isError).toBe(true)
  })

  it('⚠️ un 422 au corps VIDE retombe sur le filet (backlog-admin-06, AC13)', async () => {
    // AC négatif : on affiche le message du serveur, jamais « undefined » ni une chaîne vide.
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reponse(422, {})))
    const { result } = renderHook(() => useAdminConfig())
    await act(async () => {
      await result.current.save('logo', {})
    })
    expect(result.current.toast.message).toBe(MESSAGE_FILET_ENREGISTREMENT)
  })

  it('une vraie panne (500) reste une erreur', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reponse(500, { error: 'Erreur de sauvegarde' })))
    const { result } = renderHook(() => useAdminConfig())
    await act(async () => { await result.current.save('editorial', {}) })
    expect(result.current.toast.isError).toBe(true)
    expect(result.current.toast.message).not.toBe(MESSAGE_REFUS_SANDBOX)
  })

  it('le succès n’a pas bougé', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reponse(200, { updated_at: new Date() })))
    const { result } = renderHook(() => useAdminConfig())
    await act(async () => { await result.current.save('editorial', {}) })
    expect(result.current.toast.message).toBe('Modifications enregistrées')
    expect(result.current.toast.isError).toBe(false)
  })

  it('`save` rend `null` sur refus : l’écran ne doit PAS avancer son état persisté', async () => {
    // ⚠️ Plusieurs écrans (carte, statistiques) mémorisent le dernier état ENREGISTRÉ pour ne
    // pas reposter un état fantôme. Un refus qui rendrait un objet les ferait avancer sur une
    // écriture qui n'a jamais eu lieu.
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reponse(403, { error: SANDBOX_LECTURE_SEULE })))
    const { result } = renderHook(() => useAdminConfig())
    let rendu: unknown = 'non-appelé'
    await act(async () => { rendu = await result.current.save('editorial', {}) })
    expect(rendu).toBeNull()
  })
})
