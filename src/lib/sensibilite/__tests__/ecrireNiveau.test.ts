// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Écriture du niveau calculé (story `backlog-sensibilite-0`, lot B, AC3).
 *
 * Le comportement se prouve sur PostGIS (harnais F-calc, phase « couche »). Ici, la forme des
 * requêtes dont une dérive serait muette : une écriture partielle, une ligne `defaut` changée en
 * `0`, une déclaration écrite hors de la transaction du niveau.
 */
import { describe, it, expect } from 'vitest'
import {
  FICHIER_ENV_DEFAUT,
  SQL_BASCULER,
  SQL_DECLARER,
  SQL_PREPARER_TABLE,
  sqlPreparerTranche,
} from '../../../../scripts/sensibilite/moteur/ecrire_niveau'

describe('écriture du niveau calculé', () => {
  it('la préparation lit le SQL de calcul partagé, tranche par tranche, en paramètres', () => {
    const { sql, params } = sqlPreparerTranche(9001, [10, 20])
    expect(sql).toMatch(/^\s*INSERT INTO sensi\.niveau_calcule_prepare/)
    expect(sql).toContain('gn_sensitivity.get_id_nomenclature_sensitivity(')
    expect(sql).toContain('s.id_source = $1')
    expect(sql).toContain('s.id_synthese BETWEEN $2 AND $3')
    expect(params).toEqual([9001, 10, 20])
  })

  it('une observation sans identifiant SINP n’est pas écrite (la couche la laissera en `defaut`)', () => {
    expect(sqlPreparerTranche(9001, [1, 2]).sql).toContain('WHERE x.unique_id_sinp IS NOT NULL')
  })

  it('la table de préparation garde le `defaut` comme NULL, jamais comme 0', () => {
    expect(SQL_PREPARER_TABLE).toContain('CREATE UNLOGGED TABLE sensi.niveau_calcule_prepare')
    expect(SQL_PREPARER_TABLE).toMatch(/cd_nomenclature text NULL/)
    expect(sqlPreparerTranche(9001, [1, 2]).sql).toContain('x.niveau, x.origine')
    for (const sql of [SQL_PREPARER_TABLE, SQL_BASCULER, SQL_DECLARER]) expect(sql).not.toMatch(/COALESCE/i)
  })

  it('la bascule réécrit chaque ligne en entier, clé unique_id_sinp (rejouable)', () => {
    expect(SQL_BASCULER).toContain('ON CONFLICT (unique_id_sinp) DO UPDATE SET')
    for (const c of ['cd_nomenclature', 'origine', 'ref_version', 'moteur_version', 'calcule_le']) {
      expect(SQL_BASCULER).toContain(`${c} = EXCLUDED.${c}`)
    }
  })

  it('la déclaration passe la source à `niveau_calcule`, rejouable', () => {
    expect(SQL_DECLARER).toContain("'niveau_calcule'")
    expect(SQL_DECLARER).toContain('ON CONFLICT (id_source) DO UPDATE SET')
    expect(SQL_DECLARER).toContain('traitement = EXCLUDED.traitement')
  })

  it('écrit avec le compte de fabrication par défaut, jamais celui de l’application', () => {
    expect(FICHIER_ENV_DEFAUT).toBe('.env.fabrique.local')
  })
})
