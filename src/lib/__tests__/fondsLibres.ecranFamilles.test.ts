// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-fonds-libres-10-ecran-admin-familles` : le regroupement des fonds par usage pour
 * l'écran Cartes, la compatibilité bâtiments 3D d'un fond, et la complétude des vignettes.
 * Décisions D-F1, D-F3, D-F6 du 2026-10-12 et D10-1 à D10-3 de la story.
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect } from 'vitest'
import {
  PREDEFINED_BASEMAPS,
  cleMaptilerSaisie,
  clesMaptilerDivergentes,
  fondPorteBatiments3d,
  groupesFondsCatalogue,
  poserCleMaptiler,
  type BasemapDef,
} from '../basemapConfig'

const cles = (fonds: readonly BasemapDef[]) => fonds.map((b) => b.key)

describe('AC1 : les fonds libres rangés par usage, les commerciaux à part', () => {
  const { groupes, commerciaux } = groupesFondsCatalogue()

  it('trois groupes, Plan, Vue aérienne, Topographie, dans cet ordre', () => {
    expect(groupes.map((g) => g.usage)).toEqual(['plan', 'aerien', 'topo'])
  })

  it('la répartition attendue : recommandés d\'abord, puis les fonds en option, ordre du catalogue', () => {
    expect(groupes.map((g) => cles(g.fonds))).toEqual([
      ['positron', 'liberty', 'bright', 'ign-gris', 'ign-vecteur', 'ign', 'versatiles-gray', 'versatiles-muted', 'versatiles-colorful'],
      ['ign-ortho', 'versatiles-satellite'],
      ['opentopomap'],
    ])
  })

  it('les fonds MapTiler forment le bloc commercial, et seulement eux', () => {
    expect(cles(commerciaux)).toEqual(['basic-v2', 'satellite', 'streets-v2', 'outdoor-v2'])
    expect(groupes.flatMap((g) => g.fonds).some((b) => b.classe === 'commercial')).toBe(false)
  })

  it('aucun fond n\'est perdu ni compté deux fois', () => {
    const tous = [...groupes.flatMap((g) => cles(g.fonds)), ...cles(commerciaux)]
    expect([...tous].sort()).toEqual(cles(PREDEFINED_BASEMAPS).sort())
  })

  it('un fond en option ne passe jamais devant un fond recommandé', () => {
    for (const g of groupes) {
      const classes = g.fonds.map((b) => b.classe)
      expect(classes).toEqual([...classes].sort((a, b) => (a === b ? 0 : a === 'recommande' ? -1 : 1)))
    }
  })

  it('un groupe sans fond n\'est pas rendu', () => {
    const sansTopo = PREDEFINED_BASEMAPS.filter((b) => b.usage !== 'topo')
    expect(groupesFondsCatalogue(sansTopo).groupes.map((g) => g.usage)).toEqual(['plan', 'aerien'])
  })
})

describe('AC5 : un fond porte-t-il les bâtiments 3D ?', () => {
  it.each(['positron', 'liberty', 'bright', 'basic-v2', 'streets-v2', 'outdoor-v2'])('%s : oui', (cle) => {
    expect(fondPorteBatiments3d(cle)).toBe(true)
  })

  it.each(['ign-gris', 'ign-vecteur', 'ign', 'ign-ortho', 'versatiles-gray', 'versatiles-satellite', 'opentopomap', 'satellite'])(
    '%s : non',
    (cle) => {
      expect(fondPorteBatiments3d(cle)).toBe(false)
    },
  )

  it('un fond personnalisé ou une clé inconnue : non (D10-1)', () => {
    expect(fondPorteBatiments3d('custom-1712345678')).toBe(false)
    expect(fondPorteBatiments3d('')).toBe(false)
  })
})

describe('AC2 : une seule clé MapTiler pour les quatre fonds (D10-2)', () => {
  const QUATRE = ['basic-v2', 'satellite', 'streets-v2', 'outdoor-v2']

  it('poser une clé l\'écrit pour les quatre fonds, sans toucher aux autres entrées', () => {
    const suivant = poserCleMaptiler({ autre: 'x' }, ' K1 ')
    expect(suivant).toEqual({ autre: 'x', ...Object.fromEntries(QUATRE.map((c) => [c, 'K1'])) })
  })

  it('vider le champ retire les quatre entrées : un aller-retour rend les clés d\'origine', () => {
    const origine = { autre: 'x' }
    expect(poserCleMaptiler(poserCleMaptiler(origine, 'K1'), '')).toEqual(origine)
    expect(poserCleMaptiler(poserCleMaptiler(origine, 'K1'), '   ')).toEqual(origine)
  })

  it('la clé affichée : la première non vide dans l\'ordre du catalogue', () => {
    expect(cleMaptilerSaisie({})).toBe('')
    expect(cleMaptilerSaisie({ 'basic-v2': '', satellite: 'K2', 'outdoor-v2': 'K3' })).toBe('K2')
    expect(cleMaptilerSaisie('abîmé')).toBe('')
  })

  it('des clés différentes sont signalées, une seule clé ne l\'est pas', () => {
    expect(clesMaptilerDivergentes({ 'basic-v2': 'K1', satellite: 'K2' })).toBe(true)
    expect(clesMaptilerDivergentes({ 'basic-v2': 'K1', satellite: 'K1', 'streets-v2': '' })).toBe(false)
    expect(clesMaptilerDivergentes({})).toBe(false)
  })
})

describe('AC7 : une vignette locale par fond libre', () => {
  const dossier = join(process.cwd(), 'public', 'assets', 'basemaps')

  it.each(PREDEFINED_BASEMAPS.filter((b) => b.acces === 'libre').map((b) => b.key))(
    'public/assets/basemaps/%s.webp existe',
    (cle) => {
      expect(existsSync(join(dossier, `${cle}.webp`))).toBe(true)
    },
  )

  it('les fonds MapTiler n\'ont pas de vignette (D10-3)', () => {
    for (const b of PREDEFINED_BASEMAPS.filter((d) => d.acces === 'cle-maptiler')) {
      expect(existsSync(join(dossier, `${b.key}.webp`))).toBe(false)
    }
  })

  it('le crédit des vignettes est livré avec elles', () => {
    expect(existsSync(join(dossier, 'CREDITS.md'))).toBe(true)
  })
})
