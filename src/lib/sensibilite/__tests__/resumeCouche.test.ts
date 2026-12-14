// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Résumé de la dernière construction de la couche, lu par l'admin (story `backlog-sensibilite-8`,
 * AC3) : la requête, la lecture de sa réponse, le lecteur serveur borné.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

import pool from '@/lib/db'
import { SQL_RESUME_COUCHE, etatResume, LIBELLES_TRAITEMENT } from '../resumeCouche'
import { lireResumeCouche } from '../resumeCoucheServeur'
import { TRAITEMENTS_DECLARATION } from '../coucheDiffusion'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
const query = pool.query as unknown as ReturnType<typeof vi.fn>

const ligne = (resume: unknown, calcule_le: unknown = new Date('2026-10-11T08:00:00Z')) => ({ rows: [{ calcule_le, resume }] })

describe('SQL_RESUME_COUCHE', () => {
  it('lit la dernière construction dans diffusion.resume_couche, nommée par diffusion()', () => {
    expect(SQL_RESUME_COUCHE).toBe('SELECT calcule_le, resume FROM diffusion.resume_couche ORDER BY calcule_le DESC LIMIT 1')
  })
})

describe('etatResume', () => {
  it('une construction : sources déclarées, non déclarées et non inscrite, dans l’ordre', () => {
    const e = etatResume(
      ligne({ declarations: { '12': 'ne_pas_diffuser', '3': 'publique_deja_diffusable' }, sources_non_declarees: { '7': 1200, non_inscrite: 4 } }),
    )
    expect(e).toEqual({
      etat: 'ok',
      calculeLe: new Date('2026-10-11T08:00:00Z'),
      sources: [
        { idSource: 3, traitement: 'publique_deja_diffusable', nonDiffusees: 0 },
        { idSource: 7, traitement: null, nonDiffusees: 1200 },
        { idSource: 12, traitement: 'ne_pas_diffuser', nonDiffusees: 0 },
        { idSource: null, traitement: null, nonDiffusees: 4 },
      ],
    })
  })

  it('table vide : absente ; réponse illisible : indisponible', () => {
    expect(etatResume({ rows: [] })).toEqual({ etat: 'absente' })
    expect(etatResume(null)).toEqual({ etat: 'indisponible' })
    expect(etatResume(ligne(null))).toEqual({ etat: 'indisponible' })
    expect(etatResume(ligne({}, 'pas une date'))).toEqual({ etat: 'indisponible' })
  })

  it('un traitement inconnu ou une clé non numérique ne s’affiche pas', () => {
    const e = etatResume(ligne({ declarations: { '1': 'tout_montrer', x: 'ne_pas_diffuser' }, sources_non_declarees: { y: 2 } }))
    expect(e).toEqual({ etat: 'ok', calculeLe: expect.any(Date), sources: [] })
  })

  it('chaque traitement a un libellé, sans les mots interdits à l’écran', () => {
    expect(Object.keys(LIBELLES_TRAITEMENT).sort()).toEqual([...TRAITEMENTS_DECLARATION].sort())
    for (const l of Object.values(LIBELLES_TRAITEMENT)) expect(l).not.toMatch(/sensible|masqu|cach/i)
  })
})

describe('lireResumeCouche (serveur)', () => {
  beforeEach(() => {
    query.mockReset()
  })

  it('table absente (42P01) : absente', async () => {
    query.mockRejectedValue(Object.assign(new Error('relation "diffusion.resume_couche" does not exist'), { code: '42P01' }))
    expect(await lireResumeCouche()).toEqual({ etat: 'absente' })
  })

  it('autre erreur : indisponible', async () => {
    query.mockRejectedValue(Object.assign(new Error('permission denied'), { code: '42501' }))
    expect(await lireResumeCouche()).toEqual({ etat: 'indisponible' })
  })

  it('délai dépassé : indisponible, sans attendre la base', async () => {
    query.mockReturnValue(new Promise(() => {}))
    expect(await lireResumeCouche(20)).toEqual({ etat: 'indisponible' })
  })

  it('réponse : lue', async () => {
    query.mockResolvedValue(ligne({ declarations: { '1': 'niveau_calcule' }, sources_non_declarees: {} }))
    expect(await lireResumeCouche()).toMatchObject({ etat: 'ok', sources: [{ idSource: 1, traitement: 'niveau_calcule' }] })
  })
})
