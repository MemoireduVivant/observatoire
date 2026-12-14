// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-kpi-placement-3-admin-et-territoire` — noyau PUR du volet admin + territoire.
 *
 * Ce fichier couvre les trois primitives ajoutées au noyau par la story 3 :
 *   - `KPI_ROW_KEY`      : la clé de la LIGNE d'écran admin qui porte le réglage, par surface ;
 *   - `estLigneKpi`      : le prédicat de rendu du groupe radio (AC1/AC2/AC3) ;
 *   - `territoireKpiEpingle` : le prédicat UNIQUE de la surface territoire (AC9/AC10).
 *
 * ⚠️ **Les deux gardes d'ACCORD ci-dessous sont l'essentiel du fichier.** Les clés de ligne ne
 * sont pas des littéraux libres : `'fiche.kpi'` est déjà la constante `FICHE_KPI_KEY` du gate de
 * rendu fiche, et `'kpiCards'` est une entrée réelle de `STATS_REGISTRY`. Une clé recopiée qui
 * dérive (renommage du registre, refonte des clés fiche) ne casse RIEN de visible : le groupe
 * radio cesse simplement d'apparaître sur la ligne du KPI, sur toutes les autres lignes il
 * n'apparaissait déjà pas, et le réglage devient inatteignable depuis l'écran — sans un mot,
 * avec une suite verte. C'est exactement le mode de panne muet que la story 1 documente pour
 * son propre câblage.
 */
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stripComments } from '@/test/stripComments'
import {
  KPI_ROW_KEY,
  KPI_SURFACES,
  estLigneKpi,
  territoireKpiEpingle,
} from '@/lib/kpiPlacement'
import { FICHE_KPI_KEY } from '@/lib/visu/ficheVisibility'
import { STATS_REGISTRY } from '@/lib/statsRegistry'
import { FICHE_VISU_REGISTRY } from '@/lib/fiches/registry'

describe('KPI_ROW_KEY — accord avec les registres réels', () => {
  /**
   * ⛔ **La garde d'ACCORD porte sur le REGISTRE, pas sur `FICHE_KPI_KEY`** (revue adverse
   * 2026-09-03). Depuis que `FICHE_KPI_KEY` est *dérivée* de `KPI_ROW_KEY.fiche`, l'égalité des
   * deux est vraie PAR CONSTRUCTION : le test ne pouvait plus échouer, y compris sur la mutation
   * qui compte — renommer `KPI_ROW_KEY.fiche` en `'fiche.kpis'`. Ce jour-là, `estLigneKpi` ne
   * reconnaît plus aucune ligne (le groupe radio disparaît de l'écran fiche) ET les gates de
   * rendu lisent une clé inexistante, le tout sans un mot. Le pendant territoire ancrait déjà
   * sur `STATS_REGISTRY` ; l'asymétrie était le trou.
   */
  it('la clé fiche est une entrée RÉELLE de `FICHE_VISU_REGISTRY`', () => {
    expect(FICHE_VISU_REGISTRY.some((v) => v.key === KPI_ROW_KEY.fiche)).toBe(true)
  })

  /** La dérivation elle-même : une source, pas deux littéraux (elle reste utile à documenter). */
  it('… et `FICHE_KPI_KEY` en est bien dérivée', () => {
    expect(KPI_ROW_KEY.fiche).toBe(FICHE_KPI_KEY)
  })

  it('la clé territoire est une entrée RÉELLE de `STATS_REGISTRY`', () => {
    expect(STATS_REGISTRY.some((s) => s.key === KPI_ROW_KEY.territoire)).toBe(true)
  })

  it('couvre exactement les deux surfaces réglables, sans trou', () => {
    expect(Object.keys(KPI_ROW_KEY).sort()).toEqual([...KPI_SURFACES].sort())
  })
})

describe('estLigneKpi — AC1/AC2/AC3', () => {
  it('reconnaît la ligne KPI de chaque surface', () => {
    expect(estLigneKpi('fiche', 'fiche.kpi')).toBe(true)
    expect(estLigneKpi('territoire', 'kpiCards')).toBe(true)
  })

  it('AC2 — ne reconnaît AUCUNE autre ligne', () => {
    for (const key of ['fiche.map', 'fiche.especes', 'phenologie', 'listeEspeces', 'cartePointages']) {
      expect(estLigneKpi('fiche', key)).toBe(false)
      expect(estLigneKpi('territoire', key)).toBe(false)
    }
  })

  /**
   * ⚠️ AC3 — les deux mondes sont INDÉPENDANTS jusque dans le prédicat d'écran. Sans ce cas, un
   * `estLigneKpi` écrit comme un simple `key in KPI_ROW_KEY_VALUES` ferait apparaître le groupe
   * radio du territoire sur la ligne fiche (et l'inverse) : deux contrôles pour deux surfaces
   * différentes sur le même écran, réglant la MAUVAISE clé.
   */
  it('AC3 — la clé d’une surface n’ouvre pas le contrôle de l’autre', () => {
    expect(estLigneKpi('fiche', 'kpiCards')).toBe(false)
    expect(estLigneKpi('territoire', 'fiche.kpi')).toBe(false)
  })
})

describe('territoireKpiEpingle — prédicat UNIQUE de la surface territoire', () => {
  it('AC9 — `entete` épingle', () => {
    expect(territoireKpiEpingle('entete')).toBe(true)
  })

  it('AC11 — `flux` (défaut de tout le parc) n’épingle pas', () => {
    expect(territoireKpiEpingle('flux')).toBe(false)
  })
})

/**
 * **Garde statique de DÉPÔT — le piège n°1 ne doit pouvoir renaître nulle part** (revue adverse
 * 2026-09-03).
 *
 * ⛔ `kpi_placement` reste une clé de table écrivable par `saveAdminSection`, qui fait
 * `SET value = $2::jsonb` — un remplacement INTÉGRAL. Or ses deux champs relèvent de DEUX écrans
 * distincts : le monde Espèces qui poste `{fiche:…}` par cette porte **efface `territoire`**,
 * avec un toast vert et un `updated_at` qui avance. Le seul garde-fou existant était une
 * assertion locale dans les tests de l'écran actuel — elle ne dit rien du PROCHAIN écran qui
 * touchera cette clé, et c'est précisément celui-là qui refera la faute.
 *
 * ⚠️ **Mord sur un call-site NEUF, là où un test de comportement est aveugle.** L'unique porte
 * autorisée est la clé LOGIQUE `kpi_placement_surface` → `saveKpiPlacementSurface` (`jsonb_set`
 * path-scopé). Valve bornée à la ligne : `kpi-placement-write-exempt: <raison>`.
 */
describe('Garde de dépôt — aucune écriture NON path-scopée de `kpi_placement`', () => {
  const RACINE = path.resolve(__dirname, '../..')
  const VALVE = 'kpi-placement-write-exempt:'

  /** L'appel destructeur, sous ses deux formes d'écriture (guillemets simples ou doubles). */
  const MOTIF = /\b(?:save|saveAdminSection)\(\s*['"]kpi_placement['"]/

  const fichiers: string[] = []
  const balayer = (dir: string): void => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name)
      if (e.isDirectory()) {
        if (e.name === 'node_modules' || e.name === '__tests__') continue
        balayer(p)
      } else if (/\.(ts|tsx)$/.test(e.name)) {
        fichiers.push(p)
      }
    }
  }
  balayer(RACINE)

  it('aucun fichier de `src/**` n’écrit la clé ENTIÈRE', () => {
    const fautifs = fichiers.filter((f) => {
      const brut = fs.readFileSync(f, 'utf8')
      return stripComments(brut)
        .split('\n')
        .some((ligne, i) => MOTIF.test(ligne) && !brut.split('\n')[i]?.includes(VALVE))
    })
    expect(fautifs.map((f) => path.relative(RACINE, f))).toEqual([])
  })

  /**
   * ⛔ **Contrôle ANTI-TAUTOLOGIE.** Une garde par motif qui ne détecte plus rien est verte pour
   * la mauvaise raison — et elle est verte AU MOMENT PRÉCIS où elle devrait mordre. On rejoue
   * donc la faute que la story a écartée, et on exige que le motif la voie.
   */
  it('… et le motif détecte RÉELLEMENT la faute qu’il interdit', () => {
    expect(MOTIF.test("  const r = await save('kpi_placement', payload)")).toBe(true)
    expect(MOTIF.test('  await saveAdminSection("kpi_placement", data)')).toBe(true)
    // La porte AUTORISÉE ne doit pas être confondue avec la faute.
    expect(MOTIF.test("  await save('kpi_placement_surface', payload)")).toBe(false)
  })
})
