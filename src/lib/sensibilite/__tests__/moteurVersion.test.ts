// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Version figée du moteur de sensibilité (story `backlog-sensibilite-0`, AC0).
 *
 * Le corps de `get_id_nomenclature_sensitivity` est recopié octet pour octet depuis la base
 * d'origine du moteur. Ce test rougit dès que quelqu'un le reformate ou le « corrige » : la diffusion
 * des observations SiRF ne serait plus celle du moteur d'origine, sans que rien d'autre ne le dise.
 */
import fs from 'fs'
import { describe, it, expect } from 'vitest'
import {
  CRITERES_MOTEUR,
  FICHIER_MOTEUR,
  MOTEUR_PROSRC_SHA256,
  MOTEUR_VERSION,
  corpsFonctionMoteur,
  criteresPassesParDeclencheur,
  normaliserDefinitionVue,
  sha256,
} from '../../../../scripts/sensibilite/moteur/moteurVersion'

const sql = fs.readFileSync(FICHIER_MOTEUR, 'utf8')

describe('moteur de sensibilité figé', () => {
  it('le corps de la fonction a l’empreinte figée', () => {
    expect(sha256(corpsFonctionMoteur(sql))).toBe(MOTEUR_PROSRC_SHA256)
  })

  it('la version citée porte l’empreinte', () => {
    expect(MOTEUR_VERSION).toContain(MOTEUR_PROSRC_SHA256.slice(0, 12))
  })

  it('un corps reformaté change l’empreinte (le test peut rougir)', () => {
    const reformate = corpsFonctionMoteur(sql).replace('ORDER BY n.cd_nomenclature DESC', 'ORDER BY n.cd_nomenclature  DESC')
    expect(sha256(reformate)).not.toBe(MOTEUR_PROSRC_SHA256)
  })

  it('aucun déclencheur n’est posé : la synthèse n’est jamais modifiée', () => {
    expect(sql).not.toMatch(/CREATE\s+TRIGGER/i)
    expect(sql).not.toMatch(/gn_synthese\./i)
  })

  it('la vue des règles ne descend pas aux taxons fils (comme le moteur d’origine)', () => {
    const vue = sql.match(/CREATE MATERIALIZED VIEW[\s\S]*?WITH NO DATA;/)?.[0] ?? ''
    expect(vue).toContain('t_sensitivity_rules_cd_ref')
    expect(vue).not.toMatch(/cd_taxsup|RECURSIVE/i)
  })

  it('normalise une définition de vue sans dépendre de la mise en page de PostgreSQL', () => {
    expect(normaliserDefinitionVue(' SELECT t.cd_ref,\n    r.id\n   FROM (a r\n     JOIN b t USING (cd_nom))\n  WHERE (r.active IS TRUE);')).toBe(
      normaliserDefinitionVue('SELECT t.cd_ref, r.id FROM a r JOIN b t USING (cd_nom) WHERE r.active IS TRUE'),
    )
  })

  it('lit les critères passés par un déclencheur GeoNature', () => {
    const declencheur = `jsonb_build_object(
      'STATUT_BIO', id_nomenclature_bio_status,
      'OCC_COMPORTEMENT', id_nomenclature_behaviour,
      'METH_OBS', id_nomenclature_obs_technique
    )`
    expect(criteresPassesParDeclencheur(declencheur)).toEqual([...CRITERES_MOTEUR])
    const geonatureNatif =
      "jsonb_build_object('STATUT_BIO', NEW.id_nomenclature_bio_status, 'OCC_COMPORTEMENT', NEW.id_nomenclature_behaviour)"
    expect(criteresPassesParDeclencheur(geonatureNatif)).toEqual([
      'STATUT_BIO',
      'OCC_COMPORTEMENT',
    ])
  })
})
