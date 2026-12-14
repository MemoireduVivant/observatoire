// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Les grilles comme types de territoire (story `backlog-territoires-7-grilles`, D7-1, D7-2, D7-4,
 * D7-6, AC1) : leurs libellés, leur rang et leur volume se DÉRIVENT de `grilleMailles.ts`, source
 * unique de la taille des mailles (B13'), jamais recopiés.
 */
import fs from 'fs'
import path from 'path'
import { describe, it, expect } from 'vitest'
import {
  CODES_GRILLE_MAILLE,
  GRILLE_MAILLE_SERVIE,
  LIBELLE_MAILLE_SERVIE,
  COTE_MAILLE_SERVIE,
  libelleGrille,
  rangGrille,
  volumeGrilleFine,
} from '@/lib/grilleMailles'
import { TERRITOIRE_CONFIG, TERRITOIRE_LABELS, TERRITOIRE_LABELS_SINGULAR, TERRITOIRE_ORDER } from '@/lib/territoireConfig'
import { TYPES_GRILLES, TYPES_HISTORIQUES, TYPE_EMPRISE } from '@/lib/zonage/contratZonage'

const RACINE = path.resolve(__dirname, '../../..')
const COUCHE = fs.readFileSync(path.join(RACINE, 'scripts/sensibilite/couche_diffusion.sql'), 'utf8')

/** Les codes d'un `INSERT INTO sensi.<table> … VALUES (…) ON CONFLICT` de la couche. */
function codesInseres(table: string): string[] {
  const debut = COUCHE.indexOf(`INSERT INTO sensi.${table}`)
  if (debut < 0) throw new Error(`INSERT INTO sensi.${table} introuvable`)
  const bloc = COUCHE.slice(debut, COUCHE.indexOf('ON CONFLICT', debut))
  return [...bloc.matchAll(/\('([A-Z0-9_]+)'/g)].map((m) => m[1])
}

describe('D7-2 : libellés et rang dérivés du côté', () => {
  it('le libellé dérivé de la grille servie égale celui de `mailles` (une divergence future rougit)', () => {
    expect(libelleGrille(GRILLE_MAILLE_SERVIE, 'pluriel')).toBe(TERRITOIRE_LABELS.mailles)
    expect(libelleGrille(GRILLE_MAILLE_SERVIE, 'singulier')).toBe(TERRITOIRE_LABELS_SINGULAR.mailles)
  })

  it('les six libellés suivent le côté', () => {
    expect(CODES_GRILLE_MAILLE.map((c) => libelleGrille(c, 'pluriel'))).toEqual([
      'Mailles 1×1 km', 'Mailles 2×2 km', 'Mailles 5×5 km', 'Mailles 10×10 km', 'Mailles 20×20 km', 'Mailles 50×50 km',
    ])
    expect(libelleGrille(CODES_GRILLE_MAILLE[2], 'singulier')).toBe('Maille 5×5 km')
  })

  it('le côté de la grille servie et la légende des fiches gardent leur valeur', () => {
    expect(COTE_MAILLE_SERVIE).toBe('10 km')
    expect(LIBELLE_MAILLE_SERVIE).toBe('Maille 10 km')
  })

  it('rang : le côté en kilomètres pour une grille, null pour un autre code', () => {
    expect(CODES_GRILLE_MAILLE.map((c) => rangGrille(c))).toEqual([1, 2, 5, 10, 20, 50])
    expect(rangGrille('COM')).toBeNull()
    expect(rangGrille('m5')).toBeNull()
  })
})

describe('D7-2 : TYPES_GRILLES, les grilles autres que la grille servie', () => {
  it('chaque code sauf la grille servie a une entrée et une seule, dans l’ordre des côtés', () => {
    expect(TYPES_GRILLES.map((t) => t.code_source)).toEqual(CODES_GRILLE_MAILLE.filter((c) => c !== GRILLE_MAILLE_SERVIE))
  })

  it('identifiant = code en minuscules (D4-11), famille grille, provenance source, libellés dérivés', () => {
    for (const t of TYPES_GRILLES) {
      expect(t.id_type).toBe(t.code_source.toLowerCase())
      expect(t.id_type).toMatch(/^[a-z][a-z0-9_]{0,31}$/)
      expect(t).toMatchObject({ famille: 'grille', provenance: 'source' })
      expect(t.libelle).toBe(libelleGrille(t.code_source as (typeof CODES_GRILLE_MAILLE)[number], 'pluriel'))
      expect(t.libelle_singulier).toBe(libelleGrille(t.code_source as (typeof CODES_GRILLE_MAILLE)[number], 'singulier'))
    }
  })

  it('aucun identifiant ni code source commun avec les historiques ou l’emprise', () => {
    const pris = new Set([...TYPES_HISTORIQUES, TYPE_EMPRISE].flatMap((t) => [t.id_type, t.code_source]))
    for (const t of TYPES_GRILLES) {
      expect(pris.has(t.id_type)).toBe(false)
      expect(pris.has(t.code_source)).toBe(false)
      expect(TERRITOIRE_ORDER).not.toContain(t.id_type)
    }
  })

  it('`mailles` reste la grille servie (alias permanent, D-T8)', () => {
    expect(TERRITOIRE_CONFIG.mailles!.areaTypeCode).toBe(GRILLE_MAILLE_SERVIE)
  })
})

describe('AC1 : la couche publie chaque grille du registre', () => {
  it('chaque code source de TYPES_GRILLES est dans sensi.type_zone_publie et dans sensi.grille', () => {
    const publies = codesInseres('type_zone_publie')
    const grilles = codesInseres('grille')
    for (const t of TYPES_GRILLES) {
      expect(publies).toContain(t.code_source)
      expect(grilles).toContain(t.code_source)
    }
  })
})

describe('D7-6 : volume mesuré des grilles fines', () => {
  it('M1 et M2 portent un volume, les autres grilles et les autres codes n’en portent pas', () => {
    expect(CODES_GRILLE_MAILLE.map((c) => volumeGrilleFine(c) !== null)).toEqual([true, true, false, false, false, false])
    expect(volumeGrilleFine('COM')).toBeNull()
    expect(volumeGrilleFine(undefined)).toBeNull()
  })
})
