// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Lecteur serveur de `seuil_emprise` (story `backlog-territoires-6`, AC3) : état de l'emprise
 * (D6-3), résolution du filtre de l'accueil et de son empreinte (D6-7), fragment SQL (D6-2).
 */
import { vi, describe, it, expect, beforeEach } from 'vitest'

vi.mock('@/lib/db', () => ({ default: { query: vi.fn() } }))
const apercu = { valeur: null as unknown, enPreview: false }
vi.mock('@/lib/adminConfigEffective', () => ({
  getSeuilEmprisePrevisualise: vi.fn(async () => apercu.valeur),
  requetePorteUnPreview: vi.fn(async () => apercu.enPreview),
}))

import pool from '@/lib/db'
import {
  SQL_ETAT_EMPRISE,
  empreinteAccueil,
  filtreAccueilDeRequete,
  getSeuilEmprise,
  lireEtatEmprise,
  resoudreFiltreAccueil,
  sqlFiltreEmprise,
  viderCachesSeuilEmprise,
} from '../seuilEmprise'
import { empreinteSeuilEmprise, resolveSeuilEmprise, SEUIL_EMPRISE_DEFAUT } from '../seuilEmpriseCore'

const mockQuery = vi.mocked(pool.query)

/** Réponses du pool selon la requête : état de l'emprise, puis valeur de la clé. */
function base(etat: { parts: boolean; publiee: boolean } | Error, valeur: unknown | Error = null) {
  mockQuery.mockImplementation((async (sql: string) => {
    if (sql === SQL_ETAT_EMPRISE) {
      if (etat instanceof Error) throw etat
      return { rows: [etat] }
    }
    if (valeur instanceof Error) throw valeur
    return { rows: valeur === null ? [] : [{ value: valeur }] }
  }) as never)
}

const params = (q: string) => new URLSearchParams(q)

beforeEach(() => {
  apercu.valeur = null
  apercu.enPreview = false
  mockQuery.mockReset()
  viderCachesSeuilEmprise()
})

describe('lireEtatEmprise (D6-3)', () => {
  it('lit la colonne et la zone EMPRISE dans diffusion.zonage_zone, en paramètres', async () => {
    base({ parts: true, publiee: true })
    expect(await lireEtatEmprise()).toEqual({ publiee: true, partsCalculees: true })
    expect(mockQuery.mock.calls[0][1]).toEqual(['diffusion.zonage_zone', 'EMPRISE'])
    expect(SQL_ETAT_EMPRISE).toContain('FROM diffusion.zonage_zone z WHERE z.code_source = $2')
  })

  it('relation absente ou base indisponible : aucune emprise, sans lever', async () => {
    base(Object.assign(new Error('relation absente'), { code: '42P01' }))
    expect(await lireEtatEmprise()).toEqual({ publiee: false, partsCalculees: false })
    viderCachesSeuilEmprise()
    const erreur = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    base(new Error('connexion refusée'))
    // Panne transitoire : indéterminée (sortie du cache partagé), et jamais mise en cache.
    expect(await lireEtatEmprise()).toEqual({ publiee: false, partsCalculees: false, indeterminee: true })
    erreur.mockRestore()
  })
})

describe('getSeuilEmprise', () => {
  it('base indisponible ⇒ défaut de la clé ; aperçu en argument prioritaire', async () => {
    base({ parts: true, publiee: true }, new Error('down'))
    expect(await getSeuilEmprise()).toEqual(SEUIL_EMPRISE_DEFAUT)
    expect(await getSeuilEmprise({ seuil_pct: 40 })).toEqual({ seuil_pct: 40, toujours: [], jamais: [] })
  })
})

describe('resoudreFiltreAccueil', () => {
  const stocke = { seuil_pct: 10, toujours: [{ type: 'com', code: '80001' }] }
  const se = empreinteSeuilEmprise(resolveSeuilEmprise(stocke))

  it('sans ?accueil=1 : aucun filtre, aucune lecture', async () => {
    base({ parts: true, publiee: true }, stocke)
    expect(await resoudreFiltreAccueil(params(`type=com&se=${se}`))).toBeNull()
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('sans emprise publiée, ou sans parts calculées : aucun filtre', async () => {
    base({ parts: true, publiee: false }, stocke)
    expect(await resoudreFiltreAccueil(params(`accueil=1&se=${se}`))).toBeNull()
    viderCachesSeuilEmprise()
    base({ parts: false, publiee: true }, stocke)
    expect(await resoudreFiltreAccueil(params(`accueil=1&se=${se}`))).toBeNull()
  })

  it('empreinte égale : le réglage, cacheable', async () => {
    base({ parts: true, publiee: true }, stocke)
    expect(await resoudreFiltreAccueil(params(`accueil=1&se=${se}`))).toEqual({
      reglage: resolveSeuilEmprise(stocke),
      enRetard: false,
    })
  })

  it('empreinte différente : relu sans cache, puis hors du cache partagé si l’écart demeure', async () => {
    base({ parts: true, publiee: true }, stocke)
    const r = await resoudreFiltreAccueil(params('accueil=1&se=autre'))
    expect(r).toEqual({ reglage: resolveSeuilEmprise(stocke), enRetard: true })
    // Deux lectures de la clé : la cachée, puis la fraîche.
    expect(mockQuery.mock.calls.filter(([sql]) => sql !== SQL_ETAT_EMPRISE)).toHaveLength(2)
  })

  it('cache de module en retard sur la base : la relecture fraîche rattrape l’URL', async () => {
    base({ parts: true, publiee: true }, { seuil_pct: 0 })
    await getSeuilEmprise() // remplit le cache avec l’ancien réglage
    base({ parts: true, publiee: true }, stocke)
    // `cache()` React n’existe pas hors rendu : chaque appel relit le cache de module.
    expect(await resoudreFiltreAccueil(params(`accueil=1&se=${se}`))).toEqual({
      reglage: resolveSeuilEmprise(stocke),
      enRetard: false,
    })
  })

  it('empreinteAccueil : null sans emprise, l’empreinte du réglage sinon', async () => {
    base({ parts: true, publiee: false }, stocke)
    expect(await empreinteAccueil()).toBeNull()
    viderCachesSeuilEmprise()
    base({ parts: true, publiee: true }, stocke)
    expect(await empreinteAccueil()).toBe(se)
  })
})

describe('sqlFiltreEmprise (D6-2)', () => {
  it('sans filtre : clause et params vides', () => {
    expect(sqlFiltreEmprise(null, 'g.area_code', 3, 'com', 'COM')).toEqual({ clause: '', params: [] })
  })

  it('avec filtre : exceptions du type, code source et seuil en paramètres positionnels', () => {
    const reglage = resolveSeuilEmprise({
      seuil_pct: 25,
      toujours: [{ type: 'com', code: 'b' }, { type: 'epci', code: 'x' }],
      jamais: [{ type: 'com', code: 'a' }],
    })
    const { clause, params: p } = sqlFiltreEmprise({ reglage, enRetard: false }, 'g.area_code', 3, 'com', 'COM')
    expect(p).toEqual([['a'], ['b'], 'COM', 25])
    expect(clause).toBe(
      ' AND NOT (g.area_code = ANY($3::text[]))' +
        ' AND (g.area_code = ANY($4::text[]) OR NOT EXISTS (SELECT 1 FROM diffusion.zonage_zone ze' +
        ' WHERE ze.code_source = $5 AND ze.code = g.area_code AND ze.part_emprise IS NOT NULL' +
        ' AND NOT (ze.part_emprise > 0 AND ze.part_emprise * 100 >= $6::int)))',
    )
    expect(clause).not.toMatch(/'/)
  })
})

describe('filtreAccueilDeRequete', () => {
  const stocke = { seuil_pct: 10 }
  const se = empreinteSeuilEmprise(resolveSeuilEmprise(stocke))

  it('sans ?accueil=1 : rien n’est lu, régime de cache inchangé', async () => {
    base({ parts: true, publiee: true }, stocke)
    apercu.enPreview = true
    expect(await filtreAccueilDeRequete(params(`se=${se}`))).toEqual({ filtre: null, horsCachePartage: false })
    expect(mockQuery).not.toHaveBeenCalled()
  })

  it('filtre actif, empreinte égale, sans aperçu : cache partagé', async () => {
    base({ parts: true, publiee: true }, stocke)
    expect(await filtreAccueilDeRequete(params(`accueil=1&se=${se}`))).toEqual({
      filtre: { reglage: resolveSeuilEmprise(stocke), enRetard: false },
      horsCachePartage: false,
    })
  })

  it('aperçu du bac à sable : le réglage du lien, hors du cache partagé', async () => {
    base({ parts: true, publiee: true }, stocke)
    apercu.valeur = { seuil_pct: 60, toujours: [], jamais: [] }
    apercu.enPreview = true
    const seApercu = empreinteSeuilEmprise(resolveSeuilEmprise(apercu.valeur))
    const r = await filtreAccueilDeRequete(params(`accueil=1&se=${seApercu}`))
    expect(r.filtre?.reglage.seuil_pct).toBe(60)
    expect(r.horsCachePartage).toBe(true)
  })

  it('empreinte en retard : hors du cache partagé', async () => {
    base({ parts: true, publiee: true }, stocke)
    expect((await filtreAccueilDeRequete(params('accueil=1&se=vieille'))).horsCachePartage).toBe(true)
  })

  it('aucune emprise : aucun filtre, même sous aperçu', async () => {
    base({ parts: true, publiee: false }, stocke)
    apercu.enPreview = true
    expect(await filtreAccueilDeRequete(params(`accueil=1&se=${se}`))).toEqual({ filtre: null, horsCachePartage: false })
  })
})
