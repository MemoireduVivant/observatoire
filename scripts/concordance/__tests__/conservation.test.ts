// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Conservation de la couche de diffusion (story `backlog-sensibilite-4`, AC6) : noyau pur, sans
 * base. La mesure réelle sur F-diff est jouée par `scripts/sensibilite/harnais_vms.ts`.
 */
import fs from 'fs'
import path from 'path'
import { describe, it, expect } from 'vitest'
import { codeConservation, evaluerConservation, REQUETES_CONSERVATION, type MesuresConservation } from '../conservation'
import { exigerLecture } from '../infra'

const sain: MesuresConservation = {
  sourceObservations: 35,
  calculees: 35,
  nonDiffusees: 8,
  diffusees: 27,
  diffuseesDistinctes: 27,
  parGrainCouche: { precis: 11, commune: 2, maille5: 3, maille10: 9, departement: 2 },
  parGrainCalcul: { precis: 11, commune: 2, maille5: 3, maille10: 9, departement: 2 },
  liensExactsPublies: 40,
  liensExactsCalcules: 40,
  liensExactsEcart: 0,
  liensExactsHorsSource: 0,
}

describe('evaluerConservation', () => {
  it('couche saine : cinq contrôles verts, code 0', () => {
    const c = evaluerConservation(sain)
    expect(c).toHaveLength(5)
    expect(c.every((x) => x.vert)).toBe(true)
    expect(codeConservation(c)).toBe(0)
  })

  it.each([
    ['une observation diffusée de trop', { diffusees: 28, diffuseesDistinctes: 28 }, 'diffusees = source − non diffusées'],
    ['un doublon', { diffuseesDistinctes: 26 }, 'chaque observation diffusée une seule fois'],
    ['un grain qui glisse', { parGrainCouche: { ...sain.parGrainCouche, precis: 10, commune: 3 } }, 'répartition par grain = calcul'],
    ['un lien exact perdu', { liensExactsEcart: 1, liensExactsPublies: 39 }, 'liens exacts publiés = liens exacts calculés'],
    ['un lien exact inventé', { liensExactsHorsSource: 1 }, 'aucun lien exact hors des rattachements de la source'],
  ])('%s : son contrôle rougit, code 1', (_nom, faute, id) => {
    const c = evaluerConservation({ ...sain, ...faute } as MesuresConservation)
    expect(c.filter((x) => !x.vert).map((x) => x.id)).toContain(id)
    expect(codeConservation(c)).toBe(1)
  })

  it('une source qui a changé depuis la construction est nommée dans le détail', () => {
    const c = evaluerConservation({ ...sain, sourceObservations: 36 })
    expect(c[0].vert).toBe(false)
    expect(c[0].detail).toMatch(/reconstruire la couche/)
  })
})

describe('les requêtes', () => {
  it('sont toutes des lectures d’une seule instruction', () => {
    for (const sql of Object.values(REQUETES_CONSERVATION)) expect(() => exigerLecture(sql)).not.toThrow()
  })

  it('lisent la source par les vues de contrat de l’adaptateur, jamais par ses tables', () => {
    for (const sql of Object.values(REQUETES_CONSERVATION)) expect(sql).not.toMatch(/gn_synthese|cor_area_synthese/)
    expect(REQUETES_CONSERVATION.source).toContain('sensi.source_obs')
    expect(REQUETES_CONSERVATION.liensHorsSource).toContain('sensi.source_obs_zone')
  })

  it('le lanceur prend le verrou des données en try, sur la constante, et se connecte en lecture seule', () => {
    const code = fs.readFileSync(path.join(__dirname, '..', 'conservation.ts'), 'utf8')
    expect(code).toContain('pg_try_advisory_lock($1)')
    expect(code).toContain('CLE_VERROU_DONNEES')
    expect(code).toContain('default_transaction_read_only=on')
    expect(code).toContain('jit=off')
  })
})
