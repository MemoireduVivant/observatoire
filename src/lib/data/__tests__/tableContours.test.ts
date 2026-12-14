// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le chargement de la table des contours en tuiles (story `backlog-contours-4`, D4-1, D4-3) :
 * `null` sur le 404 nommé, un nouvel essai puis la levée sur toute autre erreur (story
 * `backlog-contours-7-retrait`, D7-4), cache par aperçu, type et version.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DELAI_NOUVEL_ESSAI_TABLE_MS, chargerContourZone, chargerTableContours, viderCacheTableContours } from '../tableContours'
import { publierPreviewCourant } from '@/lib/previewFetch'

const TABLE = { v: '1-a', type: 'com', paliers: { min: 3, max: 12 }, emprise: null, zones: [{ id: 1, code: '80001', nom: 'Abbeville' }] }
const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } })

let fetchMock: ReturnType<typeof vi.fn>
beforeEach(() => {
  viderCacheTableContours()
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  vi.unstubAllGlobals()
  publierPreviewCourant(null)
})

describe('chargerTableContours', () => {
  it('demande la table du type à la version, barre finale, et la rend', async () => {
    fetchMock.mockResolvedValue(json(TABLE))
    const signal = new AbortController().signal
    expect(await chargerTableContours('com', '1-a', signal)).toEqual(TABLE)
    expect(fetchMock).toHaveBeenCalledWith('/api/territoires/tuiles/table/?type=com&v=1-a', { signal })
  })

  it('404 contours-absents : null, sans nouvel essai (une instance sans VM, D7-4)', async () => {
    fetchMock.mockResolvedValue(json({ error: 'x', reason: 'contours-absents' }, 404))
    expect(await chargerTableContours('dep', '1-a')).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  describe('le nouvel essai (D7-4)', () => {
    beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }) })
    afterEach(() => { vi.useRealTimers() })

    it('un 503 puis la table : un seul nouvel essai, après le délai, et la table', async () => {
      fetchMock.mockResolvedValueOnce(json({ error: 'coupure' }, 503)).mockResolvedValueOnce(json(TABLE))
      const promesse = chargerTableContours('com', '1-a')
      await vi.advanceTimersByTimeAsync(DELAI_NOUVEL_ESSAI_TABLE_MS - 1)
      expect(fetchMock).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(1)
      expect(await promesse).toEqual(TABLE)
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it.each([
      ['un autre 404', () => json({ error: 'x' }, 404), /HTTP 404/],
      ['un 503', () => json({ error: 'coupure' }, 503), /HTTP 503/],
      ['un corps illisible', () => json({ v: '1-a', zones: [] }), /illisible/],
    ])('%s deux fois : lève après deux demandes, et rien n’entre au cache', async (_cas, reponse, attendu) => {
      fetchMock.mockImplementation(async () => reponse())
      const promesse = chargerTableContours('com', '1-a')
      const verdict = expect(promesse).rejects.toThrow(attendu)
      await vi.advanceTimersByTimeAsync(DELAI_NOUVEL_ESSAI_TABLE_MS)
      await verdict
      expect(fetchMock).toHaveBeenCalledTimes(2)
      fetchMock.mockResolvedValue(json(TABLE))
      expect(await chargerTableContours('com', '1-a')).toEqual(TABLE)
    })

    it('annulée pendant l’attente : AbortError, aucune seconde demande', async () => {
      fetchMock.mockResolvedValue(json({ error: 'coupure' }, 503))
      const controleur = new AbortController()
      const promesse = chargerTableContours('com', '1-a', controleur.signal)
      const verdict = expect(promesse).rejects.toMatchObject({ name: 'AbortError' })
      await vi.advanceTimersByTimeAsync(10)
      controleur.abort()
      await verdict
      await vi.advanceTimersByTimeAsync(DELAI_NOUVEL_ESSAI_TABLE_MS)
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })

    it('une annulation n’est jamais réessayée', async () => {
      fetchMock.mockRejectedValue(Object.assign(new Error('aborted'), { name: 'AbortError' }))
      await expect(chargerTableContours('com', '1-a')).rejects.toMatchObject({ name: 'AbortError' })
      expect(fetchMock).toHaveBeenCalledTimes(1)
    })
  })

  it('cache par type et version : un seul fetch au retour, un nouveau à une autre version', async () => {
    fetchMock.mockImplementation(async () => json(TABLE))
    await chargerTableContours('com', '1-a')
    await chargerTableContours('com', '1-a')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await chargerTableContours('com', '2-b')
    await chargerTableContours('dep', '1-a')
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it('une table prévisualisée ne sert pas une page sans aperçu', async () => {
    fetchMock.mockImplementation(async () => json(TABLE))
    publierPreviewCourant('eyJ9')
    await chargerTableContours('com', '1-a')
    expect(fetchMock.mock.calls[0][0]).toBe('/api/territoires/tuiles/table/?type=com&v=1-a&preview=eyJ9')
    publierPreviewCourant(null)
    await chargerTableContours('com', '1-a')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})

describe('chargerContourZone (story backlog-contours-5, D5-3, D5-5, D5-6)', () => {
  const UNE_ZONE = { ...TABLE, v: '7-k', zones: [{ id: 42, code: '80001', nom: 'Abbeville' }] }
  let erreurs: ReturnType<typeof vi.spyOn>
  beforeEach(() => {
    erreurs = vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    erreurs.mockRestore()
  })

  it('demande la table à un code, sans version, barre finale, et rend les tuiles de la zone', async () => {
    fetchMock.mockResolvedValue(json(UNE_ZONE))
    const contour = await chargerContourZone('com', '80001')
    expect(fetchMock).toHaveBeenCalledWith('/api/territoires/tuiles/table/?type=com&code=80001', undefined)
    expect(contour).toEqual({
      id: 42,
      paliers: { min: 3, max: 12 },
      gabarit: `${window.location.origin}/api/territoires/tuiles/{z}/{x}/{y}/?type=com&v=7-k`,
    })
    expect(erreurs).not.toHaveBeenCalled()
  })

  it('le gabarit est absolu, garde ses accolades, porte le v DE LA RÉPONSE, aucun .pbf ni accueil', async () => {
    fetchMock.mockResolvedValue(json({ ...UNE_ZONE, type: 'zonage:12', v: 'a b' }))
    const contour = await chargerContourZone('zonage:12', 'X 1')
    expect(fetchMock.mock.calls[0][0]).toBe('/api/territoires/tuiles/table/?type=zonage%3A12&code=X%201')
    if (!contour) throw new Error('un contour attendu')
    expect(contour.gabarit.startsWith(`${window.location.origin}/`)).toBe(true)
    expect(contour.gabarit).toContain('/{z}/{x}/{y}/?')
    expect(contour.gabarit).toContain('type=zonage%3A12&v=a%20b')
    expect(contour.gabarit).not.toMatch(/\.pbf|accueil|%7B/)
  })

  it('passe par avecPreviewFetch : l’aperçu suit la table', async () => {
    fetchMock.mockResolvedValue(json(UNE_ZONE))
    publierPreviewCourant('eyJ9')
    await chargerContourZone('com', '80001')
    expect(fetchMock.mock.calls[0][0]).toBe('/api/territoires/tuiles/table/?type=com&code=80001&preview=eyJ9')
  })

  it('404 contours-absents : aucun contour, en silence (une instance sans VM)', async () => {
    fetchMock.mockResolvedValue(json({ error: 'x', reason: 'contours-absents' }, 404))
    expect(await chargerContourZone('com', '80001')).toBeNull()
    expect(erreurs).not.toHaveBeenCalled()
  })

  it.each([
    ['un 500', () => json({ error: 'x' }, 500)],
    ['un 503', () => json({ error: 'coupure', reason: 'pool' }, 503)],
    ['un autre 404', () => json({ error: 'x' }, 404)],
    ['un JSON invalide', () => new Response('<html>', { status: 200 })],
    ['une forme inattendue', () => json({ type: 'FeatureCollection', features: [] })],
    ['un identifiant non entier', () => json({ ...UNE_ZONE, zones: [{ id: '42', code: '80001', nom: 'A' }] })],
  ])('%s : aucun contour, un console.error', async (_cas, reponse) => {
    fetchMock.mockResolvedValue(reponse())
    expect(await chargerContourZone('com', '80001')).toBeNull()
    expect(erreurs).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['zones vides', () => json({ ...UNE_ZONE, zones: [] })],
    ['une zone sans donnée publique', () => json({ ...UNE_ZONE, zones: [{ id: 42, code: '80001', nom: 'A', sans_obs: true }] })],
  ])('%s : aucun contour, sans bruit', async (_cas, reponse) => {
    fetchMock.mockResolvedValue(reponse())
    expect(await chargerContourZone('com', '80001')).toBeNull()
    expect(erreurs).not.toHaveBeenCalled()
  })

  it('un rejet réseau : aucun contour, un console.error', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    expect(await chargerContourZone('com', '80001')).toBeNull()
    expect(erreurs).toHaveBeenCalledTimes(1)
  })

  it('une demande annulée : aucun contour, sans bruit', async () => {
    fetchMock.mockRejectedValue(Object.assign(new Error('aborted'), { name: 'AbortError' }))
    const controleur = new AbortController()
    controleur.abort()
    expect(await chargerContourZone('com', '80001', controleur.signal)).toBeNull()
    expect(erreurs).not.toHaveBeenCalled()
  })
})
