// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Noyau de la sonde de privilèges (story `backlog-sensibilite-6a`, AC2), sur des photos du
 * catalogue écrites à la main. Le comportement contre un vrai PostgreSQL est prouvé par
 * `scripts/roles/harnais_roles.ts` sur `sensi_fixture`.
 */
import { describe, expect, it } from 'vitest'
import { chargerMatrice } from '../matrice'
import {
  bilan,
  droitsAttendus,
  evaluerCatalogue,
  evaluerRequetes,
  requetesDeLaSonde,
  type PhotoCatalogue,
  type RelationPhoto,
} from '../sondeCore'

const m = chargerMatrice()

const rel = (schema: string, nom: string, privileges: string[], kind = 'r', reloptions: string[] = []): RelationPhoto => ({
  schema, nom, kind, privileges, possedeeParApp: false, reloptions,
})

/** Une base à deux comptes, conforme à la matrice. */
function photoVerte(): PhotoCatalogue {
  return {
    base: 'b', roleApp: 'b_app', roleFabrique: 'fab', roleExiste: true,
    attributs: { rolcanlogin: true, rolsuper: false, rolcreatedb: false, rolcreaterole: false, rolreplication: false, rolbypassrls: false },
    membreDe: [], parametres: { statement_timeout: '45s', jit: 'off' },
    privilegesBase: { CONNECT: true, CREATE: false }, possedeLaBase: false, objetsPossedes: 0,
    schemas: [
      { nom: 'web', usage: true, create: false },
      { nom: 'diffusion', usage: true, create: false },
      { nom: 'ref_geo', usage: true, create: false },
      { nom: 'gn_synthese', usage: false, create: false },
      { nom: 'sensi', usage: false, create: false },
      { nom: 'public', usage: true, create: false },
    ],
    relations: [
      rel('web', 'observatoire_commune', ['SELECT'], 'm'),
      rel('web', 'admin_config', ['SELECT', 'INSERT', 'UPDATE', 'DELETE']),
      rel('web', 'admin_audit_log_id_seq', ['USAGE'], 'S'),
      rel('web', 'taxon_facts_id_seq', [], 'S'),
      rel('diffusion', 'obs_diffusion', ['SELECT'], 'v', ['security_invoker=false', 'security_barrier=false']),
      rel('ref_geo', 'l_areas', ['SELECT']),
      rel('ref_geo', 'li_municipalities', []),
      rel('gn_synthese', 'synthese', []),
      rel('sensi', 'obs_sensibilite', []),
    ],
    fonctions: [],
    droitsParDefaut: [{ schema: 'web', privileges: ['SELECT'] }, { schema: 'diffusion', privileges: ['SELECT'] }],
    droitsPublicGnSynthese: [],
  }
}

const echecs = (p: PhotoCatalogue) =>
  evaluerCatalogue(p, m, 'web').filter((c) => c.verdict === 'echec').map((c) => c.id)

describe('evaluerCatalogue', () => {
  it('une base conforme est verte', () => {
    expect(echecs(photoVerte())).toEqual([])
    const b = bilan(evaluerCatalogue(photoVerte(), m, 'web'))
    expect(b.vert).toBe(true)
    expect(b.sansObjet).toBeGreaterThan(0) // gn_sensitivity, utilisateurs, gn_meta absents
  })

  it('rôle absent : un seul échec, rien d’autre n’est évalué', () => {
    expect(echecs({ ...photoVerte(), roleExiste: false })).toEqual(['role.existe'])
  })

  it('un droit sur la source, même par une seule colonne, est un échec', () => {
    const p = photoVerte()
    p.relations.find((r) => r.nom === 'synthese')!.privileges = ['SELECT']
    expect(echecs(p)).toEqual(['relation.gn_synthese.synthese'])
  })

  it('USAGE sur gn_synthese ou sensi est un échec', () => {
    const p = photoVerte()
    p.schemas.find((s) => s.nom === 'gn_synthese')!.usage = true
    p.schemas.find((s) => s.nom === 'sensi')!.usage = true
    expect(echecs(p)).toEqual(['schema.gn_synthese.usage', 'schema.sensi.usage'])
  })

  it('une relation de ${DB_SCHEMA} absente de la matrice fait échouer la sonde', () => {
    const p = photoVerte()
    p.relations.push(rel('web', 'home_global_stats_old', [], 'm'))
    expect(echecs(p)).toEqual(['relation.web.home_global_stats_old'])
  })

  it('une relation inconnue hors ${DB_SCHEMA} est attendue sans droit, pas en échec', () => {
    expect(droitsAttendus(m.schemas.ref_geo, 'li_municipalities', false)).toEqual([])
    expect(droitsAttendus(m.schemas['${DB_SCHEMA}'], 'inconnue', false)).toBe('hors_matrice')
  })

  it('un droit en trop sur une table admin, une séquence de fabrication ouverte : échecs', () => {
    const p = photoVerte()
    p.relations.find((r) => r.nom === 'admin_config')!.privileges.push('TRUNCATE')
    p.relations.find((r) => r.nom === 'taxon_facts_id_seq')!.privileges = ['USAGE']
    expect(echecs(p)).toEqual(['relation.web.admin_config', 'relation.web.taxon_facts_id_seq'])
  })

  it('propriétaire de quoi que ce soit, membre d’un rôle, CREATE quelque part : échecs', () => {
    const p = photoVerte()
    p.objetsPossedes = 3
    p.membreDe = ['geonatadmin']
    p.privilegesBase.CREATE = true
    p.schemas.find((s) => s.nom === 'public')!.create = true
    p.attributs.rolcreaterole = true
    expect(echecs(p).sort()).toEqual(
      ['base.create', 'objets.possedes', 'role.membre_de', 'role.rolcreaterole', 'schema.public.create'].sort(),
    )
  })

  it('paramètres du rôle absents : échecs', () => {
    expect(echecs({ ...photoVerte(), parametres: {} })).toEqual(['role.parametre.statement_timeout', 'role.parametre.jit'])
  })

  it('vue de diffusion sans security_barrier ni security_invoker explicites : échecs', () => {
    const p = photoVerte()
    p.relations.find((r) => r.nom === 'obs_diffusion')!.reloptions = []
    expect(echecs(p)).toEqual(['relation.diffusion.obs_diffusion.security_invoker', 'relation.diffusion.obs_diffusion.security_barrier'])
  })

  it('droits par défaut absents : échec (une VM recréée naîtrait illisible)', () => {
    expect(echecs({ ...photoVerte(), droitsParDefaut: [{ schema: 'diffusion', privileges: ['SELECT'] }] })).toEqual(['defaut.web'])
  })

  it('droit accordé à PUBLIC sur gn_synthese : échec nommé', () => {
    expect(echecs({ ...photoVerte(), droitsPublicGnSynthese: ['gn_synthese.synthese : SELECT'] })).toEqual(['gn_synthese.public'])
  })

  it('schéma diffusion absent (avant la story 3) : sans objet, pas en échec', () => {
    const p = photoVerte()
    p.schemas = p.schemas.filter((s) => s.nom !== 'diffusion')
    p.relations = p.relations.filter((r) => r.schema !== 'diffusion')
    p.droitsParDefaut = p.droitsParDefaut.filter((d) => d.schema !== 'diffusion')
    const c = evaluerCatalogue(p, m, 'web')
    expect(c.find((x) => x.id === 'schema.diffusion')?.verdict).toBe('sans_objet')
    expect(bilan(c).vert).toBe(true)
  })
})

describe('requêtes réelles', () => {
  it('le jeu de requêtes couvre la barrière, la diffusion, l’écriture admin, la VM et la création', () => {
    const q = requetesDeLaSonde({
      schemaApp: 'web', relationsSensi: ['obs_sensibilite'], relationsZonage: ['type', 'source_zone'],
      relationsDiffusion: ['obs_diffusion', 'zonage_type', 'zonage_zone'],
      vmTemoin: 'observatoire_commune', gnSyntheseExiste: true, adminConfigExiste: true, diffusionExiste: true,
    })
    expect(q.map((r) => [r.id, r.attente])).toEqual([
      ['lecture.gn_synthese.synthese', 'refusee_42501'],
      ['lecture.sensi.obs_sensibilite', 'refusee_42501'],
      ['lecture.zonage.type', 'refusee_42501'],
      ['lecture.zonage.source_zone', 'refusee_42501'],
      ['lecture.diffusion.obs_diffusion', 'acceptee'],
      ['lecture.diffusion.zonage_type', 'acceptee'],
      ['lecture.diffusion.zonage_zone', 'acceptee'],
      ['ecriture.web.admin_config', 'acceptee'],
      ['ecriture.web.observatoire_commune', 'refusee_42501'],
      ['creation.web', 'refusee_42501'],
      ['creation.diffusion', 'refusee_42501'],
      ['creation.public', 'refusee_42501'],
    ])
  })

  it('un refus qui n’est pas 42501 ne vaut pas barrière (propriétaire : 42809 sur une VM)', () => {
    const c = evaluerRequetes([
      { id: 'ecriture.web.observatoire_commune', attente: 'refusee_42501', sqlstate: '42809', message: 'cannot change materialized view' },
      { id: 'lecture.gn_synthese.synthese', attente: 'refusee_42501', sqlstate: null },
      { id: 'lecture.diffusion.x', attente: 'acceptee', sqlstate: '42501' },
      { id: 'creation.web', attente: 'refusee_42501', sqlstate: '42501' },
    ])
    expect(c.map((x) => x.verdict)).toEqual(['echec', 'echec', 'echec', 'ok'])
  })

  it('bilan vide : jamais vert', () => {
    expect(bilan([]).vert).toBe(false)
  })
})
