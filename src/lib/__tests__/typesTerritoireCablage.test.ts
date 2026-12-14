// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-territoires-5-registre-admin-chevron` (AC2) : GARDE STATIQUE du câblage de la
 * liste des types.
 *
 * `getAdminConfig` ne valide rien en lecture (`filterConfig.ts`) : un lecteur qui relirait
 * `territories_config` brut ferait réapparaître une clé inconnue, proposerait un type que la base
 * ne sert plus, ou perdrait les types génériques, sans rien casser de visible. Tout lecteur passe
 * donc par `getTypesTerritoire` (la liste résolue), sauf les chemins d'écriture et de
 * réinitialisation, qui manipulent la clé elle-même.
 *
 * Seconde faute surveillée : `TERRITOIRE_LABELS[type] ?? type` affiche l'identifiant brut d'un
 * type générique (`m5`, `dep`) ; le libellé passe par `libelleType` (D5-8).
 *
 * Valve : `territories-config-exempt: <raison>` sur la ligne précédente.
 */
import { describe, it, expect } from 'vitest'
import fs from 'fs'
import path from 'path'
import { stripComments } from '@/test/stripComments'

const SRC = path.join(__dirname, '..', '..')
const VALVE = /territories-config-exempt\s*:\s*\S/

/** Les fichiers qui manipulent la clé elle-même : déclaration, schémas, écriture, aperçu, réinitialisation, écran d'écriture. */
const CHEMINS_DE_LA_CLE = new Set([
  'lib/adminConfig.ts',
  'lib/adminSchemas.ts',
  'lib/adminConfigEcriture.ts',
  'lib/previewCharge.ts',
  'lib/territoireConfigServeur.ts',
  'app/api/admin/reset/route.ts',
  'app/admin/territoires/TypesTerritoirePanel.tsx',
])

/**
 * Les surfaces que la story laisse aux 7 types historiques (D5-10 : filtre de lieu de l'accueil
 * Espèce, détail par territoire des fiches) : leur `?? type` ne voit jamais un type générique.
 */
const LIBELLES_HISTORIQUES_SEULS = new Set([
  'components/especes/FiltresObservationEspeces.tsx',
  'components/fiche-taxon/useSourceTerritoires.ts',
])

/** Les définitions et les lecteurs légitimes des tables de libellés. */
const SOURCES_DES_LIBELLES = new Set(['lib/territoireConfig.ts', 'lib/typesTerritoire.ts', 'lib/zonage/contratZonage.ts'])

function fichiersSource(dir: string, acc: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name === '__tests__' || e.name === 'node_modules' || e.name === 'test') continue
      fichiersSource(p, acc)
    } else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) acc.push(p)
  }
  return acc
}

/** Lignes de CODE (commentaires retirés) qui vérifient `fautive`, valves honorées. */
function violations(contenu: string, fautive: (ligne: string) => boolean): number[] {
  const valves = new Set<number>()
  contenu.split('\n').forEach((l, i) => {
    if (VALVE.test(l)) valves.add(i + 2) // la valve couvre la ligne SUIVANTE
  })
  const out: number[] = []
  stripComments(contenu)
    .split('\n')
    .forEach((ligne, i) => {
      if (!valves.has(i + 1) && fautive(ligne)) out.push(i + 1)
    })
  return out
}

/** Une lecture de la valeur stockée qui ne passe pas par le résolveur. */
const lectureBrute = (ligne: string) => /territories_config/.test(ligne) && !/getTypesTerritoire\s*\(/.test(ligne)
/** Une lecture directe d'une table de libellés : son repli est l'identifiant brut, ou un libellé faux (`'Communes'`). */
const libelleBrut = (ligne: string) => /TERRITOIRE_LABELS(_SINGULAR)?\s*\[/.test(ligne)

function fautifs(exclus: Set<string>, fautive: (ligne: string) => boolean): string[] {
  const out: string[] = []
  for (const f of fichiersSource(SRC)) {
    const rel = path.relative(SRC, f).split(path.sep).join('/')
    if (exclus.has(rel)) continue
    for (const n of violations(fs.readFileSync(f, 'utf8'), fautive)) out.push(`src/${rel}:${n}`)
  }
  return out
}

describe('câblage de la liste des types (story backlog-territoires-5, AC2)', () => {
  it('`territories_config` n’est lue que par getTypesTerritoire ou par les chemins de la clé', () => {
    expect(
      fautifs(CHEMINS_DE_LA_CLE, lectureBrute),
      'Ces sites lisent `territories_config` brut. Passer par getTypesTerritoire (territoireConfigServeur.ts) ' +
        'et faire descendre la liste résolue, ou poser une valve « territories-config-exempt: <raison> » sur la ligne précédente.',
    ).toEqual([])
  })

  it('aucun libellé de type ne retombe sur l’identifiant brut', () => {
    const exclus = new Set([...SOURCES_DES_LIBELLES, ...LIBELLES_HISTORIQUES_SEULS])
    expect(
      fautifs(exclus, libelleBrut),
      'Ces sites lisent TERRITOIRE_LABELS* directement : un type générique y afficherait son identifiant. ' +
        'Passer par libelleType (typesTerritoire.ts).',
    ).toEqual([])
  })

  it('la garde saurait voir une faute réintroduite (anti-tautologie)', () => {
    expect(violations('const t = config.territories_config\n', lectureBrute)).toHaveLength(1)
    expect(violations("const t = lire('territories_config')\n", lectureBrute)).toHaveLength(1)
    expect(violations('const t = await getTypesTerritoire(config.territories_config)\n', lectureBrute)).toEqual([])
    expect(violations('// la clé territories_config\n', lectureBrute)).toEqual([])
    expect(violations('// territories-config-exempt: raison\nconst t = config.territories_config\n', lectureBrute)).toEqual([])
    expect(violations('// territories-config-exempt:\nconst t = config.territories_config\n', lectureBrute)).toHaveLength(1)
    expect(violations('const l = TERRITOIRE_LABELS_SINGULAR[type] ?? type\n', libelleBrut)).toHaveLength(1)
    expect(violations('<span>{TERRITOIRE_LABELS[type]}</span>\n', libelleBrut)).toHaveLength(1)
    expect(violations("label={TERRITOIRE_LABELS[type] ?? 'Communes'}\n", libelleBrut)).toHaveLength(1)
    expect(violations("const l = libelleType(type, types, 'singulier')\n", libelleBrut)).toEqual([])
  })
})

/**
 * Story `backlog-territoires-7-grilles` (D7-3, AC4) : une grille se reconnaît à sa famille, jamais
 * à la clé `mailles`. Un test de clé laisserait `m5`, `m20`… charger la liste entière des zones de
 * leur type (21 915 mailles M5 sur herpéto) pour y chercher un nom. ⚠️ Homonymie : `mode ===
 * 'mailles'` (représentation de carte, `ObsMap.tsx`, `EspeceMap.tsx`, `carteTerritoireDefaut.ts`)
 * n'est pas un type de territoire et n'est pas surveillé ici.
 */
describe('une grille se reconnaît à sa famille (story backlog-territoires-7, AC4)', () => {
  const SITES_DU_TYPE = [
    'hooks/useTerritoireData.ts',
    'app/territoire/[type]/[code]/comparaison/TerritoireComparisonClient.tsx',
    'components/Sidebar.tsx',
  ]
  const TEST_DE_CLE = /[!=]==\s*['"]mailles['"]|['"]mailles['"]\s*[!=]==/

  it.each(SITES_DU_TYPE)('%s ne compare aucun type à la clé mailles', (rel) => {
    const code = stripComments(fs.readFileSync(path.join(SRC, rel), 'utf8'))
    const lignes = code.split('\n').map((l, i) => [i + 1, l] as const).filter(([, l]) => TEST_DE_CLE.test(l))
    expect(lignes.map(([n, l]) => `${n}: ${l.trim()}`)).toEqual([])
  })

  it('le détecteur voit un test de clé réintroduit', () => {
    expect(TEST_DE_CLE.test("const s = type === 'mailles' ? a : b")).toBe(true)
    expect(TEST_DE_CLE.test('if ("mailles" !== type) return')).toBe(true)
    expect(TEST_DE_CLE.test('estTypeGrille(type, typesTerritoire)')).toBe(false)
  })
})
