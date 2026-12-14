// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * AC9, AC10, AC13 : l'ordre des gardes de l'exécuteur, prouvé avec un faux contexte (sans base).
 */
import { describe, it, expect } from 'vitest'
import { applicabilite, CLE_ADMIN_PERIMETRE_REGNES, etatInstance, schemasLus, SQL_RELATIONS_DU_SCHEMA, type EtatInstance } from '../applicabilite'
import { executerRejeu, executerVivant, RAISON_VERROU, type FabriqueContexte } from '../executer'
import { fabriquerContexte } from '../infra'
import { Indetermine, scalaire, serie, valeur, type Paire } from '../types'

const AUJOURDHUI = '2026-09-29'

function paire(over: Partial<Paire> = {}): Paire {
  return {
    id: 'PT',
    question: 'Combien de quelque chose ?',
    etageCher: 'propriété de la distribution réelle',
    budgetLignes: 10,
    prerequis: { relations: ['observatoire_x'] },
    cotes: {
      A: { nature: 'route', surfaces: [{ nom: 'a', lecture: { mode: 'directe', pourquoi: 'test' } }] },
      B: { nature: 'route', surfaces: [{ nom: 'b', lecture: { mode: 'directe', pourquoi: 'test' } }] },
    },
    mesurer: async () => ({ A: scalaire(valeur(3)), B: scalaire(valeur(3)) }),
    ...over,
  }
}

const instance = (relations: Record<string, boolean>): EtatInstance => ({
  schema: 'web',
  relations: new Map(Object.entries(relations).map(([k, peuplee]) => [k, { peuplee }])),
})

const fabrique: FabriqueContexte = (p) =>
  fabriquerContexte({
    serveur: 'http://sonde.invalid',
    schema: 'web',
    aujourdhui: AUJOURDHUI,
    perimetre: { regnes: [] },
    budget: p.budgetLignes,
    requeteSql: async () => [{ x: 1 }, { x: 2 }],
    get: async () => ({ statut: 200, corps: [] }),
    memoPartage: new Map(),
  })

const opts = (o: Partial<Parameters<typeof executerVivant>[2]> = {}) => ({
  aujourdhui: AUJOURDHUI as typeof AUJOURDHUI,
  verrouObtenu: true,
  instance: instance({ observatoire_x: true }),
  fraicheurAttestee: false,
  ...o,
})

describe('AC9 : verrou non obtenu ⇒ INDÉTERMINÉ pour toutes les paires, jamais ROUGE, jamais mesuré', () => {
  it('aucune paire n’est mesurée, toutes sont INDÉTERMINÉES avec la raison du verrou', async () => {
    let mesures = 0
    const p = paire({ mesurer: async () => (mesures++, { A: scalaire(valeur(1)), B: scalaire(valeur(2)) }) })
    const r = await executerVivant([p, { ...p, id: 'PU' }], fabrique, opts({ verrouObtenu: false }))
    expect(mesures).toBe(0)
    expect(r.map((x) => x.verdict.etat)).toEqual(['INDETERMINE', 'INDETERMINE'])
    expect(r[0].verdict).toMatchObject({ raison: RAISON_VERROU })
  })
})

describe('AC13 : l’applicabilité est calculée, jamais lue dans une liste d’instances', () => {
  it('une VM absente rend NON APPLICABLE avec sa raison, jamais ROUGE, et la paire n’est pas mesurée', async () => {
    let mesures = 0
    const p = paire({ mesurer: async () => (mesures++, { A: scalaire(valeur(1)), B: scalaire(valeur(2)) }) })
    const [r] = await executerVivant([p], fabrique, opts({ instance: instance({}) }))
    expect(mesures).toBe(0)
    expect(r.verdict.etat).toBe('NON_APPLICABLE')
    if (r.verdict.etat === 'NON_APPLICABLE') expect(r.verdict.raison).toContain('web.observatoire_x')
  })

  it('une VM créée mais jamais peuplée est INDÉTERMINÉE (état d’un refresh cassé), jamais NON APPLICABLE ni ROUGE', () => {
    // NON APPLICABLE rendrait le code 0, et le runbook 02 déclarerait terminé un refresh qui a
    // échoué après son DROP + CREATE.
    const v = applicabilite(paire(), instance({ observatoire_x: false }))
    expect(v?.etat).toBe('INDETERMINE')
    if (v?.etat === 'INDETERMINE') expect(v.raison).toMatch(/jamais peuplée/)
  })

  it('un type de territoire inconnu du code livré (getTerritoireConfig) est NON APPLICABLE', () => {
    const p = paire({ prerequis: { relations: [], territoires: ['com', 'hexagone'] } })
    const v = applicabilite(p, instance({}))
    expect(v?.etat).toBe('NON_APPLICABLE')
    if (v?.etat === 'NON_APPLICABLE') expect(v.raison).toContain('hexagone')
    expect(applicabilite(paire({ prerequis: { relations: [], territoires: ['com'] } }), instance({}))).toBeNull()
  })

  // Story `backlog-sensibilite-5a` (B10) : un prérequis peut viser la couche de diffusion.
  it('un prérequis qualifié par schéma (`diffusion.obs_diffusion`) se lit dans son schéma', () => {
    expect(schemasLus('web')).toEqual(['web', 'diffusion'])
    expect(SQL_RELATIONS_DU_SCHEMA).toContain('n.nspname = ANY($1::text[])')
    const lignes = [
      { schema: 'web', nom: 'observatoire_x', peuplee: true },
      { schema: 'diffusion', nom: 'obs_diffusion', peuplee: true },
    ]
    const etat = etatInstance('web', lignes)
    const p = paire({ prerequis: { relations: ['diffusion.obs_diffusion', 'observatoire_x'] } })
    expect(applicabilite(p, etat)).toBeNull()
    // Un nom NU ne vise que le schéma applicatif : `obs_diffusion` seul n'existe pas dans `web`.
    expect(applicabilite(paire({ prerequis: { relations: ['obs_diffusion'] } }), etat)?.etat).toBe('NON_APPLICABLE')
    // Couche absente : NON APPLICABLE, nommée par son nom qualifié, jamais rouge.
    const sansCouche = etatInstance('web', lignes.slice(0, 1))
    const v = applicabilite(p, sansCouche)
    expect(v?.etat).toBe('NON_APPLICABLE')
    if (v?.etat === 'NON_APPLICABLE') expect(v.raison).toContain('relation diffusion.obs_diffusion absente')
  })

  it('la clé admin du périmètre de règnes est celle du produit (copie tenue égale)', async () => {
    const { PERIMETRE_REGNES_KEY } = await import('@/lib/perimetreRegnes')
    expect(CLE_ADMIN_PERIMETRE_REGNES).toBe(PERIMETRE_REGNES_KEY)
  })
})

describe('D-C0-3 : une mesure qui échoue ne crie pas', () => {
  it('une erreur de mesure rend INDÉTERMINÉ avec sa raison', async () => {
    const p = paire({
      mesurer: async () => {
        throw Object.assign(new Error('canceling statement due to statement timeout'), { code: '57014' })
      },
    })
    const [r] = await executerVivant([p], fabrique, opts())
    expect(r.verdict.etat).toBe('INDETERMINE')
    if (r.verdict.etat === 'INDETERMINE') expect(r.verdict.raison).toMatch(/statement_timeout/)
  })

  it('un budget de lignes dépassé rend INDÉTERMINÉ, jamais une lecture sans borne', async () => {
    const p = paire({
      budgetLignes: 3,
      mesurer: async (ctx) => {
        await ctx.sql('SELECT 1')
        await ctx.sql('SELECT 1')
        return { A: scalaire(valeur(1)), B: scalaire(valeur(1)) }
      },
    })
    const [r] = await executerVivant([p], fabrique, opts())
    expect(r.verdict.etat).toBe('INDETERMINE')
    if (r.verdict.etat === 'INDETERMINE') expect(r.verdict.raison).toMatch(/budget/)
  })

  it('une Indetermine levée par une paire garde sa raison telle quelle', async () => {
    const p = paire({
      mesurer: async () => {
        throw new Indetermine('refresh du catalogue en cours')
      },
    })
    const [r] = await executerVivant([p], fabrique, opts())
    expect(r.verdict).toEqual({ etat: 'INDETERMINE', raison: 'refresh du catalogue en cours' })
  })
})

describe('Vert et rouge passent par comparer', () => {
  it('deux mesures égales : VERT ; différentes : ROUGE', async () => {
    const vert = await executerVivant([paire()], fabrique, opts())
    expect(vert[0].verdict.etat).toBe('VERT')
    const p = paire({ mesurer: async () => ({ A: serie([{ cle: 'k', v: valeur(1) }]), B: serie([{ cle: 'k', v: valeur(2) }]) }) })
    const rouge = await executerVivant([p], fabrique, opts())
    expect(rouge[0].verdict.etat).toBe('ROUGE')
  })
})

describe('Rejeu', () => {
  it('une paire sans rejouer() est NON APPLICABLE en rejeu, raison nommée', () => {
    const [r] = executerRejeu([paire()], {}, AUJOURDHUI)
    expect(r.verdict.etat).toBe('NON_APPLICABLE')
  })
})
