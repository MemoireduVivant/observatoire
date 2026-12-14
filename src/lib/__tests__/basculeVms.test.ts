// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * État de la dernière bascule des VMs pour `/api/health` (story `backlog-sensibilite-4`, AC5).
 */
import { describe, it, expect } from 'vitest'
import { SQL_JOURNAL_BASCULE, etatBascule } from '../basculeVms'

describe('etatBascule', () => {
  it('passage accepté : verdict, génération, dates en ISO, contrôles non verts nommés', () => {
    const r = etatBascule({
      rows: [{
        generation: 'txid-42',
        debut: new Date('2026-11-06T02:00:00Z'),
        fin: new Date('2026-11-06T02:41:00Z'),
        verdict: 'inconclusive',
        controles: { defaut: { etat: 'ok' }, droits: { etat: 'inconclusive' }, premiere_bascule: { etat: 'sans_objet' } },
      }],
    })
    expect(r).toEqual({
      etat: 'inconclusive',
      generation: 'txid-42',
      debut: '2026-11-06T02:00:00.000Z',
      fin: '2026-11-06T02:41:00.000Z',
      controles_non_verts: ['droits'],
    })
  })

  it('refusée : les contrôles en échec sont nommés', () => {
    const r = etatBascule({ rows: [{ generation: 'g', debut: null, fin: null, verdict: 'refusee', controles: { defaut: { etat: 'echec' }, sentinelles: { etat: 'ok' } } }] })
    expect(r.etat).toBe('refusee')
    expect(r.controles_non_verts).toEqual(['defaut'])
  })

  it('verdict et fin vides : en cours, ou interrompue avant la sonde', () => {
    expect(etatBascule({ rows: [{ generation: 'g', debut: '2026-11-06T02:00:00Z', fin: null, verdict: null, controles: {} }] }).etat)
      .toBe('en_cours_ou_interrompue')
  })

  it('journal vide : aucune ; réponse absente (table absente, délai) : indisponible', () => {
    expect(etatBascule({ rows: [] }).etat).toBe('aucune')
    expect(etatBascule(null).etat).toBe('indisponible')
    expect(etatBascule({}).etat).toBe('indisponible')
  })

  it('la requête lit le journal par vm(), une ligne, sans agrégat', () => {
    expect(SQL_JOURNAL_BASCULE).toMatch(/FROM web\.journal_bascule_vms/)
    expect(SQL_JOURNAL_BASCULE).toMatch(/LIMIT 1/)
    expect(SQL_JOURNAL_BASCULE).not.toMatch(/\b(count|sum|max|min|avg)\s*\(/i)
  })

  it('verdict ok sans fin : le passage est tombé après la sonde, jamais « ok »', () => {
    expect(etatBascule({ rows: [{ generation: 'g', debut: '2026-11-06T02:00:00Z', fin: null, verdict: 'ok', controles: {} }] }).etat)
      .toBe('en_cours_ou_interrompue')
  })
})
