// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Le SQL du calcul de niveau (story `backlog-sensibilite-0`, AC1 et AC2).
 *
 * Le comportement se prouve sur PostGIS par la fixture F-calc (`harnais_calcul.ts`). Ici, on tient
 * ce qu'un test sans base peut tenir : la forme du SQL, celle dont une dérive serait muette.
 */
import { describe, it, expect } from 'vitest'
import { CRITERES_MOTEUR, COLONNE_CRITERE } from '../../../../scripts/sensibilite/moteur/moteurVersion'
import { ORIGINES_CALCUL, sqlCalculNiveau } from '../../../../scripts/sensibilite/moteur/calculNiveau'

describe('calcul de niveau', () => {
  const { sql, params } = sqlCalculNiveau({ idSource: 9001, cdRefs: [60295, 60345] })

  it('appelle le moteur deux fois : critères bruts, puis critères prudents', () => {
    expect(sql.match(/gn_sensitivity\.get_id_nomenclature_sensitivity\(/g)).toHaveLength(2)
    expect(sql).toContain('o.criteres)')
    expect(sql).toContain('o.criteres_prudents)')
  })

  it('passe les trois critères du moteur de sensibilité, chacun depuis sa colonne', () => {
    for (const c of CRITERES_MOTEUR) {
      expect(sql).toContain(`'${c}', s.${COLONNE_CRITERE[c]}`)
      expect(sql).toContain(`WHEN s.${COLONNE_CRITERE[c]} IS NULL THEN`)
    }
  })

  it('lit les niveaux par cd_nomenclature du type SENSIBILITE, jamais par identifiant', () => {
    expect(sql).toContain("b.mnemonique = 'SENSIBILITE'")
    expect(sql).not.toMatch(/id_nomenclature\w*\s*(=|<>|IN)\s*\(?\s*\d/)
  })

  it('regroupe par cd_ref (taxon de référence), en suivant le synonyme saisi', () => {
    expect(sql).toMatch(/LEFT JOIN taxonomie\.taxref t ON t\.cd_nom = s\.cd_nom/)
    expect(sql).toContain('t.cd_ref')
    expect(sql).not.toContain('find_cdref')
  })

  it('un taxon ou une géométrie absents donnent `defaut`, jamais `non_sensible`', () => {
    expect(sql).toMatch(/WHEN c\.cd_ref IS NULL OR c\.geom IS NULL THEN 'defaut'/)
  })

  it('un critère manquant élargit au type entier, sans COALESCE vers un niveau', () => {
    expect(sql).toContain("COALESCE((SELECT ids FROM toutes WHERE critere = 'METH_OBS'), '{}'::jsonb)")
    expect(sql).not.toMatch(/COALESCE\([^)]*sensi[^)]*,\s*'?0'?\)/i)
  })

  it('les filtres passent en paramètres positionnels', () => {
    expect(sql).toContain('s.id_source = $1')
    expect(sql).toContain('t.cd_ref = ANY($2::int[])')
    expect(params).toEqual([9001, [60295, 60345]])
    expect(sql).not.toContain('9001')
  })

  it('sans filtre de taxon, un seul paramètre', () => {
    const r = sqlCalculNiveau({ idSource: 12 })
    expect(r.params).toEqual([12])
    expect(r.sql).not.toContain('$2')
  })

  it('tranche, échantillon et contrôle de fidélité : chaque valeur en paramètre', () => {
    const r = sqlCalculNiveau({ exclureSource: 9001, plage: [100, 200], taxonsARegleSeuls: true, echantillon: 50 })
    expect(r.sql).toContain('s.id_source <> $1')
    expect(r.sql).toContain('s.id_synthese BETWEEN $2 AND $3')
    expect(r.sql).toContain('t.cd_ref IN (SELECT cd_ref FROM regles)')
    expect(r.sql).toContain('s.id_synthese % $4 = 0')
    expect(r.params).toEqual([9001, 100, 200, 50])
  })

  it('un filtre vide est refusé : jamais toute la synthèse par accident', () => {
    expect(() => sqlCalculNiveau({})).toThrow(/filtre vide/)
  })

  it('toute la base, sans paramètre (fixture)', () => {
    const r = sqlCalculNiveau({ tout: true })
    expect(r.params).toEqual([])
    expect(r.sql).not.toMatch(/\$\d/)
  })

  it('les origines sont celles du cadrage §9.2', () => {
    expect([...ORIGINES_CALCUL]).toEqual(['referentiel', 'referentiel_prudent', 'non_sensible', 'defaut'])
    for (const o of ORIGINES_CALCUL) expect(sql).toContain(`'${o}'`)
  })
})
