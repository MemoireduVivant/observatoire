// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-vue-tableau-1` (AC4 ; D1-3, D-VT11) : le descripteur `table` est OBLIGATOIRE sur
 * chaque stat, au registre territoire comme au registre fiche (natives et promues). Une stat sans
 * tableau ne peut plus passer en silence : elle se déclare `exemptee` avec sa raison, ou `absente`
 * sous un cliquet qui ne fait que descendre.
 *
 * Cliquet (patron `availableContexts.test.ts`) : les plafonds en tête de fichier ne se BAISSENT
 * qu'au fil des stories 3 à 9, quand une stat passe de `extraite` ou `absente` à `projetee`.
 * Les relever est interdit : c'est réintroduire une table qui ment ou qui manque.
 */
import { describe, it, expect } from 'vitest'
import { STATS_REGISTRY, type DescripteurTable } from '..'
import { FICHE_VISU_REGISTRY, FICHE_PLACEMENT } from '@/lib/fiches/registry'
import { resolveFichePresentationKind } from '@/lib/fiches/ficheChartHost'
import { LIBELLE_MESURE } from '@/lib/charts/projeterTable'

/** Territoire : 25 extracteurs moins les deux listes, moins les deux de la story 6, les cinq de la story 4, les neuf de la story 5 et les sept de la story 7. Plus aucun : ne peut que rester à 0. */
const PLAFOND_EXTRAITE_TERRITOIRE = 0
/** Territoire : stats sans aucune table. Les quatre de la story 5, puis Sankey et Marimekko (story 7) en ont gagné une : ne peut que rester à 0. */
const PLAFOND_ABSENTE_TERRITOIRE = 0
/** Fiche (natives) : `fiche.repartitionLr`. Ne peut que baisser. */
const PLAFOND_ABSENTE_FICHE = 1

const MODES = ['projetee', 'extraite', 'liste', 'exemptee', 'absente']

function compter(descripteurs: DescripteurTable[], mode: DescripteurTable['mode']): number {
  return descripteurs.filter((d) => d.mode === mode).length
}

function verifierForme(cle: string, d: DescripteurTable | undefined) {
  expect(d, `${cle} sans descripteur table`).toBeDefined()
  expect(MODES).toContain(d!.mode)
  if (d!.mode === 'exemptee') expect(d!.raison.trim(), `${cle} exemptée sans raison`).not.toBe('')
  if (d!.mode === 'projetee') {
    expect(Object.keys(LIBELLE_MESURE)).toContain(d!.mesure)
    for (const m of d!.mesuresAnnexes ?? []) expect(Object.keys(LIBELLE_MESURE)).toContain(m)
  }
}

describe('descripteur table : registre territoire (AC4)', () => {
  it('chaque stat porte un descripteur bien formé', () => {
    for (const s of STATS_REGISTRY) verifierForme(s.key, s.table)
  })

  it('cartePointages et kpiCards sont exemptées (D-VT7)', () => {
    expect(STATS_REGISTRY.find((s) => s.key === 'cartePointages')!.table.mode).toBe('exemptee')
    expect(STATS_REGISTRY.find((s) => s.key === 'kpiCards')!.table.mode).toBe('exemptee')
  })

  it("liste ⇔ kind: 'table' (D-VT6)", () => {
    for (const s of STATS_REGISTRY) {
      expect(s.table.mode === 'liste', `${s.key} : liste et kind divergent`).toBe(s.kind === 'table')
    }
  })

  it("source props ⇒ jamais dans le tableau du PDF : hors carte, rien n'est publié (story 5, D5-3)", () => {
    for (const s of STATS_REGISTRY) {
      if (s.table.mode === 'projetee' && s.table.source === 'props') {
        expect(s.exportProfile?.pdfLayout, `${s.key} : table publiée par la carte, pas de tableau PDF`).not.toBe('viz+table')
      }
    }
  })

  it('extraite ⇒ un extracteur ; absente ⇒ aucun', () => {
    for (const s of STATS_REGISTRY) {
      if (s.table.mode === 'extraite') expect(s.dataExtractor, `${s.key} extraite sans extracteur`).toBeTypeOf('function')
      if (s.table.mode === 'absente') expect(s.dataExtractor, `${s.key} absente avec extracteur`).toBeUndefined()
    }
  })

  it('cliquet : extraite et absente ne font que baisser', () => {
    const d = STATS_REGISTRY.map((s) => s.table)
    expect(compter(d, 'extraite')).toBeLessThanOrEqual(PLAFOND_EXTRAITE_TERRITOIRE)
    expect(compter(d, 'absente')).toBeLessThanOrEqual(PLAFOND_ABSENTE_TERRITOIRE)
  })
})

describe('descripteur table : registre fiche (AC4)', () => {
  it('chaque entrée native porte un descripteur bien formé', () => {
    for (const e of FICHE_VISU_REGISTRY) verifierForme(e.key, e.table)
  })

  it('chaque clé promue porte un descripteur bien formé', () => {
    for (const [cle, p] of Object.entries(FICHE_PLACEMENT)) verifierForme(cle, p.table)
  })

  it("liste ⇔ kind: 'table' (natives)", () => {
    for (const e of FICHE_VISU_REGISTRY) {
      expect(e.table.mode === 'liste', `${e.key} : liste et kind divergent`).toBe(e.kind === 'table')
    }
  })

  it('projetee ⇔ famille projetable résolue (natives et promues)', () => {
    const entrees: [string, DescripteurTable][] = [
      ...FICHE_VISU_REGISTRY.map((e) => [e.key, e.table] as [string, DescripteurTable]),
      ...Object.entries(FICHE_PLACEMENT).map(([k, p]) => [k, p.table] as [string, DescripteurTable]),
    ]
    for (const [cle, d] of entrees) {
      expect(d.mode === 'projetee', `${cle} : projetee et famille divergent`).toBe(
        resolveFichePresentationKind(cle) !== undefined,
      )
    }
  })

  it('la fiche ne garde aucune table extraite (elle projette depuis ses props)', () => {
    const d = [...FICHE_VISU_REGISTRY.map((e) => e.table), ...Object.values(FICHE_PLACEMENT).map((p) => p.table)]
    expect(compter(d, 'extraite')).toBe(0)
  })

  it('cliquet : absente ne fait que baisser', () => {
    expect(compter(FICHE_VISU_REGISTRY.map((e) => e.table), 'absente')).toBeLessThanOrEqual(PLAFOND_ABSENTE_FICHE)
  })
})
