// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Cohérence de la fixture F-calc (story `backlog-sensibilite-0`, AC1).
 *
 * Comme pour F-diff, ce test ne prouve pas que les attendus sont justes (ils sont écrits à la
 * main, c'est leur raison d'être ; le harnais les confronte au moteur sur PostGIS). Il prouve
 * qu'ils ne se contredisent pas, que les trois listes de cas sont égales, que le référentiel
 * jouet ne touche que des taxons fictifs et des critères connus du moteur, et que personne n'a
 * touché la fixture sans réécrire son empreinte.
 */
import fs from 'fs'
import path from 'path'
import { describe, it, expect } from 'vitest'
import {
  DOSSIER_FIXTURE_CALC,
  FICHIERS_FIXTURE_CALC,
  calculerSha256Sums,
} from '../../../../scripts/sensibilite/empreinteFixture'
import { lireSchemaMin } from '../../../../scripts/sensibilite/schemaMin'
import { ORIGINES_CALCUL, type OrigineCalcul } from '../../../../scripts/sensibilite/moteur/calculNiveau'
import { CRITERES_MOTEUR, COLONNE_CRITERE } from '../../../../scripts/sensibilite/moteur/moteurVersion'
import type { ReferentielPortable } from '../../../../scripts/sensibilite/moteur/referentielPortable'

interface Attendu {
  cas: string
  id_synthese: number
  cd_ref: number | null
  niveau_strict: string | null
  niveau_prudent: string | null
  niveau: string | null
  origine: OrigineCalcul
  motif: string
  couche: { grain: string; origine: string; escalade: boolean; motif: string } | null
}

const lire = (f: string) => fs.readFileSync(path.join(DOSSIER_FIXTURE_CALC, f), 'utf8')
const attendus: Attendu[] = JSON.parse(lire('attendus.json')).observations
const referentiel: ReferentielPortable = JSON.parse(lire('referentiel.json'))
const donnees = lire('donnees.sql')
const catalogue = lire('catalogue-des-cas.md')

const casSql = [...donnees.matchAll(/^-- (CAS-\d{2})\b/gm)].map((m) => m[1])
const casCatalogue = [...catalogue.matchAll(/^\| (CAS-\d{2}) \|/gm)].map((m) => m[1])
const casAttendus = [...new Set(attendus.map((a) => a.cas))]
const idsSql = [...donnees.matchAll(/INSERT INTO gn_synthese\.synthese VALUES \((\d+),/g)].map((m) => Number(m[1]))
const NIVEAUX = ['0', '1', '1b', '2', '3', '4']

describe('fixture F-calc : cohérence', () => {
  it('les cas du SQL, du catalogue et des attendus sont les mêmes, dans le même ordre', () => {
    expect(casSql.length).toBeGreaterThan(20)
    expect(casCatalogue).toEqual(casSql)
    expect(casAttendus).toEqual(casSql)
  })

  it('une observation du SQL ⇔ une entrée d’attendus', () => {
    expect(attendus.map((a) => a.id_synthese)).toEqual(idsSql)
  })

  it('chaque attendu est cohérent avec son origine', () => {
    for (const a of attendus) {
      expect(ORIGINES_CALCUL, a.cas).toContain(a.origine)
      expect(a.motif.length, a.cas).toBeGreaterThan(10)
      for (const n of [a.niveau_strict, a.niveau_prudent, a.niveau]) if (n !== null) expect(NIVEAUX, a.cas).toContain(n)
      switch (a.origine) {
        case 'defaut':
          expect(a.niveau, a.cas).toBeNull()
          break
        case 'non_sensible':
          expect(a.niveau, a.cas).toBe('0')
          expect([null, '0'], a.cas).toContain(a.niveau_prudent)
          break
        case 'referentiel':
          expect(a.niveau, a.cas).not.toBe('0')
          expect(a.niveau_strict, a.cas).toBe(a.niveau)
          expect(a.niveau_prudent, a.cas).toBe(a.niveau)
          break
        case 'referentiel_prudent':
          expect(a.niveau_prudent, a.cas).toBe(a.niveau)
          expect(a.niveau_strict, a.cas).not.toBe(a.niveau_prudent)
          break
      }
    }
  })

  it('les quatre origines sont couvertes, et le repli prudent sur chacun des trois critères', () => {
    expect(new Set(attendus.map((a) => a.origine))).toEqual(new Set(ORIGINES_CALCUL))
    const typesPrudents = new Set(
      attendus
        .filter((a) => a.origine === 'referentiel_prudent')
        .flatMap((a) => {
          const regles = referentiel.regles.filter((r) => r.comments?.includes(a.cas)).map((r) => r.id_sensitivity)
          return referentiel.criteres.filter((c) => regles.includes(c.id_sensitivity)).map((c) => c.type)
        }),
    )
    expect(typesPrudents).toEqual(new Set(CRITERES_MOTEUR))
  })

  it('taxons fictifs seulement (plage réservée ≥ 9 001 001)', () => {
    for (const r of referentiel.regles) expect(r.cd_nom).toBeGreaterThanOrEqual(9001001)
    for (const m of donnees.matchAll(/^\s+\((\d{7}),\s*'(?:ES|GN)'/gm)) expect(Number(m[1])).toBeGreaterThanOrEqual(9001001)
  })

  it('le référentiel jouet : une zone par règle, des critères connus du moteur, chaque règle citée par un cas', () => {
    const ids = referentiel.regles.map((r) => r.id_sensitivity)
    expect(referentiel.zones.map((z) => z.id_sensitivity).sort()).toEqual([...ids].sort())
    for (const c of referentiel.criteres) {
      expect(ids).toContain(c.id_sensitivity)
      expect([...CRITERES_MOTEUR]).toContain(c.type)
    }
    for (const r of referentiel.regles) expect(r.comments, String(r.id_sensitivity)).toMatch(/CAS-\d{2}/)
  })

  it('aucune règle à cheval sur le 31 décembre : l’installation la refuserait (CAS-03 est scindé)', () => {
    const mmdd = (d: unknown) => (d ? String(d).slice(5, 10) : null)
    for (const r of referentiel.regles) {
      const [a, b] = [mmdd(r.date_min), mmdd(r.date_max)]
      if (a !== null && b !== null) expect(a <= b, String(r.id_sensitivity)).toBe(true)
    }
  })

  it('les colonnes de critère lues par le calcul existent dans le schéma de la fixture', () => {
    const colonnes = lireSchemaMin(lire('schema_calc.sql'))
      .filter((c) => c.schema === 'gn_synthese' && c.table === 'synthese')
      .map((c) => c.colonne)
    for (const c of CRITERES_MOTEUR) expect(colonnes).toContain(COLONNE_CRITERE[c])
    expect(colonnes).toEqual(expect.arrayContaining(['unique_id_sinp', 'cd_nom', 'the_geom_local', 'date_min']))
  })

  it('lot B : chaque attendu de couche est cohérent avec le niveau calculé', () => {
    const rang = (g: string) => ['precis', 'commune', 'maille5', 'maille10', 'departement', 'non_diffuse'].indexOf(g)
    const grainDuNiveau: Record<string, string> = { '0': 'precis', '1': 'commune', '1b': 'maille5', '2': 'maille10', '3': 'departement' }
    for (const a of attendus) {
      if (a.couche === null) {
        // Seule une observation dont le taxon est absent de TaxRef sort de la couche.
        expect(a.cd_ref, a.cas).toBeNull()
        continue
      }
      expect(a.couche.origine, a.cas).toBe(a.origine)
      expect(rang(a.couche.grain), a.cas).toBeGreaterThanOrEqual(0)
      if (a.origine === 'defaut') {
        expect(a.couche.grain, a.cas).toBe('non_diffuse')
        expect(a.couche.escalade, a.cas).toBe(false)
        continue
      }
      const plancher = grainDuNiveau[a.niveau!]
      // L'escalade monte le grain et seulement elle : sans escalade, le grain est celui du niveau.
      if (a.couche.escalade) expect(rang(a.couche.grain), a.cas).toBeGreaterThan(rang(plancher))
      else expect(a.couche.grain, a.cas).toBe(plancher)
    }
  })

  it('lot B : le repli prudent garde son origine dans la couche, escalade ou non', () => {
    const prudents = attendus.filter((a) => a.origine === 'referentiel_prudent')
    expect(prudents.length).toBeGreaterThan(0)
    for (const a of prudents) expect(a.couche?.origine, a.cas).toBe('referentiel_prudent')
  })

  it('empreinte : SHA256SUMS égale le contenu', () => {
    expect(calculerSha256Sums(DOSSIER_FIXTURE_CALC, FICHIERS_FIXTURE_CALC)).toBe(lire('SHA256SUMS'))
  })
})
