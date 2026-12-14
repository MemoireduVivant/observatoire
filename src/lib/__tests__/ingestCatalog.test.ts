// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Tests AC1/AC2/AC3 (story 18-25) puis AC1/AC2/AC3 (story backlog-instances-gbif-6) —
 * helpers PURS du périmètre des scripts d'ingestion enrichissement
 * (`scripts/ingest_taxon_{media,repartition,descriptions}.ts`).
 *
 * On verrouille ici, hors réseau/DB :
 *   - le parsing des flags (`--only-missing`, `--limit N`, `--regne <nom>`),
 *   - l'anti-join en mode delta (et son ABSENCE en mode full), dans LES DEUX branches
 *     (VM catalogue ET fallback `observatoire_commune`), avec son prédicat optionnel
 *     (`rang = 'espece'` pour `taxon_descriptions`, clé `(cd_ref, rang)`),
 *   - l'ordre `nb_obs DESC` + tie-break `cd_ref` (les plus observées d'abord, déterministe),
 *   - le filtre de règne en PARAMÈTRE POSITIONNEL, jamais interpolé.
 */
import { describe, it, expect } from 'vitest'
import {
  parseOnlyMissingFlag,
  parseLimitFlag,
  parseRegneFlag,
  buildCatalogVmSql,
  buildCatalogFallbackSql,
  ANTI_JOIN_RANG_ESPECE,
  type CatalogSqlParams,
} from '../ingestCatalog'

const NOM_EXPR = "COALESCE(NULLIF(nom_valide, ''), nom_complet)"
const NOM_EXPR_AGG = "COALESCE(NULLIF(MAX(nom_valide), ''), MAX(nom_complet))"

function params(onlyMissing: boolean, extra: Partial<CatalogSqlParams> = {}): CatalogSqlParams {
  return {
    schema: 'web',
    targetTable: 'web.taxon_media',
    nomExpr: NOM_EXPR,
    nomExprAgg: NOM_EXPR_AGG,
    onlyMissing,
    ...extra,
  }
}

const ANTI_JOIN_MEDIA = 'NOT EXISTS (SELECT 1 FROM web.taxon_media m WHERE m.cd_ref = c.cd_ref)'

describe('parseOnlyMissingFlag — détection du mode delta', () => {
  it('`--only-missing` présent → true (mode delta)', () => {
    expect(parseOnlyMissingFlag(['node', 'script', '--only-missing'])).toBe(true)
  })

  it('flag absent → false (catalogue complet, défaut)', () => {
    expect(parseOnlyMissingFlag(['node', 'script'])).toBe(false)
  })

  it('`--refresh` = alias explicite du mode full, ne force PAS only-missing', () => {
    expect(parseOnlyMissingFlag(['node', 'script', '--refresh'])).toBe(false)
  })

  it('composable avec `--limit` : `--only-missing --limit 20` → true', () => {
    expect(parseOnlyMissingFlag(['node', 'script', '--only-missing', '--limit', '20'])).toBe(true)
  })
})

describe('parseLimitFlag', () => {
  it('`--limit 20` → 20', () => {
    expect(parseLimitFlag(['node', 's', '--limit', '20'])).toBe(20)
  })
  it('`--limit=20` (forme avec `=`) → 20, jamais « flag absent »', () => {
    expect(parseLimitFlag(['node', 's', '--limit=20'])).toBe(20)
  })
  it('absent → null (catalogue complet)', () => {
    expect(parseLimitFlag(['node', 's'])).toBeNull()
  })
  it('présent mais invalide → erreur BRUYANTE, jamais un seed de masse (revue A6)', () => {
    for (const v of ['abc', '0', '-5', '20abc', '2.5']) {
      expect(() => parseLimitFlag(['node', 's', '--limit', v])).toThrow(/--limit/)
    }
    expect(() => parseLimitFlag(['node', 's', '--limit'])).toThrow(/--limit/)
    expect(() => parseLimitFlag(['node', 's', '--limit', '--only-missing'])).toThrow(/--limit/)
    expect(() => parseLimitFlag(['node', 's', '--limit='])).toThrow(/--limit/)
  })
})

describe('parseRegneFlag — filtre de règne venu de la CLI (D-A6-5)', () => {
  it('`--regne Fungi` → "Fungi"', () => {
    expect(parseRegneFlag(['node', 's', '--regne', 'Fungi'])).toBe('Fungi')
  })
  it('valeur rognée', () => {
    expect(parseRegneFlag(['node', 's', '--regne', '  Plantae '])).toBe('Plantae')
  })
  it('absent → null (aucun filtre)', () => {
    expect(parseRegneFlag(['node', 's'])).toBeNull()
  })
  it('valeur manquante ou qui est un autre flag → erreur BRUYANTE, jamais « aucun filtre »', () => {
    // Un `--regne` sans valeur qui retomberait sur « tous règnes » lancerait un seed de
    // masse là où l'opérateur voulait une validation bornée : on refuse.
    expect(() => parseRegneFlag(['node', 's', '--regne'])).toThrow(/--regne/)
    expect(() => parseRegneFlag(['node', 's', '--regne', '--limit', '20'])).toThrow(/--regne/)
    expect(() => parseRegneFlag(['node', 's', '--regne', '  '])).toThrow(/--regne/)
  })
  it('`--regne=Fungi` (forme avec `=`) → "Fungi", jamais « aucun filtre »', () => {
    expect(parseRegneFlag(['node', 's', '--regne=Fungi'])).toBe('Fungi')
    expect(() => parseRegneFlag(['node', 's', '--regne='])).toThrow(/--regne/)
  })
  it('composable avec `--limit` et `--only-missing`', () => {
    expect(parseRegneFlag(['node', 's', '--only-missing', '--regne', 'Chromista', '--limit', '20'])).toBe('Chromista')
  })
})

describe('buildCatalogVmSql — branche VM observatoire_especes_catalogue', () => {
  it('mode delta → anti-join WHERE NOT EXISTS sur la table cible (cd_ref absents)', () => {
    const q = buildCatalogVmSql(params(true))
    expect(q.text).toContain('FROM web.observatoire_especes_catalogue c')
    expect(q.text).toContain(`WHERE ${ANTI_JOIN_MEDIA}`)
    expect(q.text).toContain(NOM_EXPR)
    expect(q.values).toEqual([])
  })

  it('mode full → AUCUN anti-join', () => {
    const q = buildCatalogVmSql(params(false))
    expect(q.text).not.toContain('NOT EXISTS')
    expect(q.text).not.toContain('WHERE')
    expect(q.text).toContain('FROM web.observatoire_especes_catalogue c')
  })

  it('ordre : nb_obs décroissant (NULL en dernier) puis cd_ref (tie-break déterministe)', () => {
    const q = buildCatalogVmSql(params(false))
    expect(q.text).toMatch(/ORDER BY c\.nb_obs DESC NULLS LAST, c\.cd_ref\s*$/)
  })

  it('SELECT porte regne et cd_ref_sp (ventilation règne × espèces/non-espèces)', () => {
    const q = buildCatalogVmSql(params(false))
    expect(q.text).toContain('c.regne')
    expect(q.text).toContain('c.cd_ref_sp')
  })
})

describe('buildCatalogFallbackSql — branche fallback observatoire_commune agrégé', () => {
  it('mode delta → anti-join AVANT le GROUP BY (clause appliquée au périmètre lu)', () => {
    const q = buildCatalogFallbackSql(params(true))
    expect(q.text).toContain('FROM web.observatoire_commune c')
    expect(q.text).toContain(`WHERE ${ANTI_JOIN_MEDIA}`)
    expect(q.text.indexOf('NOT EXISTS')).toBeLessThan(q.text.indexOf('GROUP BY'))
    expect(q.text).toContain('GROUP BY c.cd_ref')
    expect(q.text).toContain(NOM_EXPR_AGG)
  })

  it('mode full → AUCUN anti-join', () => {
    const q = buildCatalogFallbackSql(params(false))
    expect(q.text).not.toContain('NOT EXISTS')
    expect(q.text).toContain('GROUP BY c.cd_ref')
  })

  it('ordre : SUM(nb_obs) décroissant puis cd_ref', () => {
    const q = buildCatalogFallbackSql(params(false))
    expect(q.text).toMatch(/ORDER BY SUM\(c\.nb_obs\) DESC NULLS LAST, c\.cd_ref\s*$/)
  })

  it('SELECT agrège regne et cd_ref_sp (dépendants de cd_ref)', () => {
    const q = buildCatalogFallbackSql(params(false))
    expect(q.text).toContain('MAX(c.regne) AS regne')
    expect(q.text).toContain('MAX(c.cd_ref_sp) AS cd_ref_sp')
  })
})

describe('--regne : paramètre positionnel, jamais interpolé (AC3)', () => {
  const REGNE_PIEGE = "Fungi' OR '1'='1"

  for (const [nom, build] of [
    ['VM', buildCatalogVmSql],
    ['fallback', buildCatalogFallbackSql],
  ] as const) {
    it(`${nom} : la valeur est dans values, le SQL ne porte que $1`, () => {
      const q = build(params(false, { regne: REGNE_PIEGE }))
      expect(q.text).toContain('c.regne = $1')
      expect(q.text).not.toContain(REGNE_PIEGE)
      expect(q.text).not.toContain('Fungi')
      expect(q.values).toEqual([REGNE_PIEGE])
    })

    it(`${nom} : composé avec l'anti-join (AND, une seule clause WHERE)`, () => {
      const q = build(params(true, { regne: 'Plantae' }))
      expect(q.text).toContain(`WHERE ${ANTI_JOIN_MEDIA} AND c.regne = $1`)
      expect(q.text.match(/WHERE/g)).toHaveLength(2) // le WHERE externe + celui du sous-select
      expect(q.values).toEqual(['Plantae'])
    })

    it(`${nom} : regne null → aucun filtre, aucun paramètre`, () => {
      const q = build(params(false, { regne: null }))
      expect(q.text).not.toContain('c.regne =')
      expect(q.values).toEqual([])
    })
  }

  it('fallback : le filtre de règne précède le GROUP BY', () => {
    const q = buildCatalogFallbackSql(params(false, { regne: 'Fungi' }))
    expect(q.text.indexOf('c.regne = $1')).toBeLessThan(q.text.indexOf('GROUP BY'))
  })
})

describe('prédicat d\'anti-jointure optionnel (taxon_descriptions, clé (cd_ref, rang)) — AC2', () => {
  const pDesc = (onlyMissing: boolean) =>
    params(onlyMissing, { targetTable: 'web.taxon_descriptions', antiJoinExtra: ANTI_JOIN_RANG_ESPECE })

  it('la constante borne à rang = espece', () => {
    expect(ANTI_JOIN_RANG_ESPECE).toBe("m.rang = 'espece'")
  })

  it('VM et fallback : prédicat ajouté DANS le sous-select', () => {
    for (const build of [buildCatalogVmSql, buildCatalogFallbackSql]) {
      expect(build(pDesc(true)).text).toContain(
        "NOT EXISTS (SELECT 1 FROM web.taxon_descriptions m WHERE m.cd_ref = c.cd_ref AND m.rang = 'espece')"
      )
    }
  })

  it('mode full : le prédicat est inerte', () => {
    expect(buildCatalogVmSql(pDesc(false)).text).not.toContain('rang')
  })

  it('sans prédicat, le SQL media/repartition est inchangé (anti-join à une seule condition)', () => {
    expect(buildCatalogVmSql(params(true)).text).toContain(
      'NOT EXISTS (SELECT 1 FROM web.taxon_media m WHERE m.cd_ref = c.cd_ref)'
    )
    expect(buildCatalogVmSql(params(true)).text).not.toContain('m.rang')
  })
})

describe('multi-tenant — la table cible de l\'anti-join suit DB_SCHEMA', () => {
  it('schema mdv → anti-join contre mdv.taxon_repartition', () => {
    const p: CatalogSqlParams = {
      schema: 'mdv',
      targetTable: 'mdv.taxon_repartition',
      nomExpr: "COALESCE(NULLIF(nom_complet, ''), nom_valide)",
      nomExprAgg: "COALESCE(NULLIF(MAX(nom_complet), ''), MAX(nom_valide))",
      onlyMissing: true,
    }
    expect(buildCatalogVmSql(p).text).toContain(
      'WHERE NOT EXISTS (SELECT 1 FROM mdv.taxon_repartition m WHERE m.cd_ref = c.cd_ref)'
    )
    expect(buildCatalogVmSql(p).text).toContain('FROM mdv.observatoire_especes_catalogue c')
  })
})
