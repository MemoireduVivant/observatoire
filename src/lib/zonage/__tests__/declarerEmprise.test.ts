// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Garde statique de la déclaration de l'emprise (story `backlog-territoires-3-emprise-instance`,
 * AC8). Le comportement se prouve sur un vrai PostGIS (`npm run test:diffusion`, étapes AC1, AC2
 * et AC4 de `scripts/zonage/verificationsEmprise.ts`, modes `web` et `mdv`). Ce test-ci prouve
 * sans base ce que le script et les fonctions de `zonage.sql` doivent dire : réglages de session,
 * verrou, aucune source nommée, répétition à sec sans écriture, identifiants égaux à
 * `TYPE_EMPRISE`.
 */
import fs from 'fs'
import path from 'path'
import { describe, it, expect } from 'vitest'
import { TYPE_EMPRISE, ZONE_EMPRISE } from '../contratZonage'

const RACINE = path.resolve(__dirname, '../../../..')
const SCRIPT = fs.readFileSync(path.join(RACINE, 'scripts/zonage/declarer_emprise.sql'), 'utf8')
const ZONAGE = fs.readFileSync(path.join(RACINE, 'scripts/zonage/zonage.sql'), 'utf8')

/** Le code exécuté : commentaires `--` retirés. */
const codeSql = (texte: string) =>
  texte
    .split('\n')
    .map((l) => l.replace(/--.*$/, ''))
    .join('\n')

/** Le texte d'une fonction de `zonage.sql`, de son `CREATE` à la fin de son corps. */
function fonction(nom: string): string {
  const code = codeSql(ZONAGE)
  const debut = code.indexOf(`CREATE OR REPLACE FUNCTION zonage.${nom}(`)
  expect(debut, `zonage.${nom} introuvable`).toBeGreaterThan(-1)
  return code.slice(debut, code.indexOf('$fn$;', debut))
}

/**
 * Les blocs de `declarer_emprise.sql` : ce qui se joue quel que soit le mode, la répétition à sec,
 * la déclaration (`\if :appliquer`), le retrait (`\if :retirer`).
 */
function blocs(texte: string) {
  const code = codeSql(texte)
  // Le dernier `\if :retirer` ouvre le corps du script ; le premier ne sert qu'au refus
  // « appliquer et retirer ensemble ».
  const debutRetrait = code.lastIndexOf('\\if :retirer\n')
  const debutSec = code.indexOf('\\else', debutRetrait)
  const debutAppliquer = code.indexOf('\\if :appliquer', debutSec)
  return {
    retrait: code.slice(debutRetrait, debutSec),
    sec: code.slice(debutSec, debutAppliquer),
    appliquer: code.slice(debutAppliquer),
    avant: code.slice(0, debutRetrait),
    ok: debutRetrait > 0 && debutSec > debutRetrait && debutAppliquer > debutSec,
  }
}

describe('declarer_emprise.sql : réglages, verrou, aucune source nommée', () => {
  const code = codeSql(SCRIPT)

  it('jit coupé, aucun délai de requête, verrou des données en attente', () => {
    expect(code).toMatch(/^SET jit = off;$/m)
    expect(code).toMatch(/^SET statement_timeout = 0;$/m)
    expect(code).toMatch(/^SELECT pg_advisory_lock\(7202609290\);$/m)
    expect(code).toMatch(/^\\set ON_ERROR_STOP on$/m)
  })

  it('ne nomme aucune source : le contrat zonage suffit, en web comme en mdv', () => {
    expect(code).not.toMatch(/gn_synthese|cor_area_synthese|\bref_geo\.|\bmdv\.|\btaxonomie\.|ref_nomenclatures/)
  })

  it('la répétition à sec ne crée aucune table et n’écrit rien : elle se joue en lecture seule', () => {
    const b = blocs(SCRIPT)
    expect(b.ok, 'blocs retrait / à sec / appliquer introuvables').toBe(true)
    for (const fragment of [b.avant, b.sec]) {
      expect(fragment).not.toMatch(/CREATE\s+(TEMP|TEMPORARY|TABLE)|INSERT\s+INTO|UPDATE\s+\w|DELETE\s+FROM|declarer_emprise\(|retirer_emprise\(/i)
    }
    expect(b.sec).toContain('zonage.designation_emprise(')
    expect(b.sec).toContain('zonage.union_emprise(')
  })

  it('la déclaration n’a lieu que sous -v appliquer=1, le retrait que sous -v retirer=1', () => {
    const b = blocs(SCRIPT)
    expect(b.appliquer).toMatch(/SELECT zonage\.declarer_emprise\(:'zones', :'libelle', now\(\), current_user\)/)
    expect(b.appliquer).not.toContain('retirer_emprise(')
    expect(b.retrait).toContain('SELECT zonage.retirer_emprise()')
    expect(b.retrait).not.toContain('declarer_emprise(')
    expect(code.match(/zonage\.declarer_emprise\(/g)).toHaveLength(1)
    expect(code.match(/zonage\.retirer_emprise\(/g)).toHaveLength(1)
  })

  it('le détecteur voit une écriture glissée dans la répétition à sec (anti-tautologie)', () => {
    const altere = SCRIPT.replace(
      'WITH designees AS MATERIALIZED (',
      "INSERT INTO zonage.zone_declaree SELECT 1;\nWITH designees AS MATERIALIZED (",
    )
    expect(altere).not.toBe(SCRIPT)
    expect(blocs(altere).sec).toMatch(/INSERT\s+INTO/i)
  })
})

describe('zonage.sql : la logique de l’emprise', () => {
  it('le type et la zone écrits égalent TYPE_EMPRISE et ZONE_EMPRISE', () => {
    const f = fonction('declarer_emprise')
    const t = TYPE_EMPRISE
    expect(f).toContain(
      `VALUES ('${t.id_type}', '${t.code_source}', '${t.libelle}', '${t.libelle_singulier}', '${t.famille}', '${t.provenance}')`,
    )
    expect(f).toContain(`VALUES (${ZONE_EMPRISE.id_zone}, '${t.code_source}', '${ZONE_EMPRISE.code}', v_libelle`)
    expect(f).toContain("INSERT INTO sensi.type_zone_publie (type_code) VALUES ('EMPRISE')")
    expect(f).toContain('INSERT INTO zonage.profil_rattachement')
  })

  it('rejouer avec les mêmes zones ne réécrit pas la géométrie (égalité spatiale)', () => {
    const f = fonction('declarer_emprise')
    expect(f).toMatch(/ELSIF ST_Equals\(v_avant, v_geom\) THEN\s+UPDATE zonage\.zone_declaree d SET libelle = v_libelle, declaree_depuis = p_zones\s/)
  })

  it('les zones désignées viennent de la source, jamais des zones déclarées', () => {
    const f = fonction('designation_emprise')
    expect(f.match(/FROM zonage\.source_zone z/g)?.length).toBe(3)
    expect(f.match(/z\.provenance <> 'declaree'/g)?.length).toBe(3)
  })

  it('déclarer et retirer prennent le verrou des données ; retirer défait tout, profil d’abord', () => {
    for (const nom of ['declarer_emprise', 'retirer_emprise']) expect(fonction(nom)).toContain('PERFORM pg_advisory_xact_lock(7202609290)')
    const r = fonction('retirer_emprise')
    const ordre = [
      'DELETE FROM zonage.profil_rattachement',
      'DROP TABLE zonage.lien_calcule_emprise',
      'DELETE FROM zonage.zone_declaree',
      'DELETE FROM sensi.type_zone_publie',
      'DELETE FROM zonage.type',
    ].map((x) => r.indexOf(x))
    expect(ordre.every((i) => i > 0)).toBe(true)
    expect([...ordre].sort((a, b) => a - b)).toEqual(ordre)
  })

  it('le type d’emprise n’est jamais inscrit par le bloc types-historiques', () => {
    const debut = ZONAGE.indexOf('-- types-historiques:debut')
    const fin = ZONAGE.indexOf('-- types-historiques:fin')
    expect(ZONAGE.slice(debut, fin)).not.toMatch(/emprise|EMPRISE|instance/)
  })
})
