// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story backlog-admin-10 (AC1, AC2, AC4) : le noyau pur du brouillon de l'admin.
 */
import { describe, it, expect } from 'vitest'
import {
  egalProfond,
  compterFeuillesDifferentes,
  charger,
  modifier,
  annuler,
  appliquerSucces,
  rebaser,
  abandonner,
  clesModifiees,
  nbModifications,
  libelleModifications,
  versionLue,
  type EtatBrouillon,
} from '@/lib/adminDraft'

describe('egalProfond', () => {
  it('l’ordre des clés d’objet est indifférent', () => {
    expect(egalProfond({ a: 1, b: { c: 2, d: 3 } }, { b: { d: 3, c: 2 }, a: 1 })).toBe(true)
  })

  it('l’ordre des tableaux est significatif', () => {
    expect(egalProfond(['a', 'b'], ['b', 'a'])).toBe(false)
    expect(egalProfond([{ key: 'x' }, { key: 'y' }], [{ key: 'y' }, { key: 'x' }])).toBe(false)
  })

  it('une clé à `undefined` vaut une clé absente (sémantique JSON)', () => {
    expect(egalProfond({ a: 1, b: undefined }, { a: 1 })).toBe(true)
  })

  it('distingue les types : `null`, objet, tableau, primitives', () => {
    expect(egalProfond(null, {})).toBe(false)
    expect(egalProfond([], {})).toBe(false)
    expect(egalProfond(1, '1')).toBe(false)
    expect(egalProfond(NaN, NaN)).toBe(true)
  })
})

describe('compterFeuillesDifferentes (AC2)', () => {
  it('trois interrupteurs basculés dans `features` font 3', () => {
    const ref = { share: true, download: true, comparison: true, quick_copy: false, fiche: { chart_info: true } }
    const brouillon = { ...ref, share: false, download: false, quick_copy: true }
    expect(compterFeuillesDifferentes(ref, brouillon)).toBe(3)
  })

  it('une feuille imbriquée compte pour une', () => {
    expect(compterFeuillesDifferentes({ fiche: { a: true, b: true } }, { fiche: { a: true, b: false } })).toBe(1)
  })

  it('un sous-objet ajouté compte ses feuilles', () => {
    expect(compterFeuillesDifferentes({ a: 1 }, { a: 1, fiche: { x: true, y: false } })).toBe(2)
    expect(compterFeuillesDifferentes({ a: 1 }, { a: 1, vide: {} })).toBe(1)
  })

  it('un identifiant ajouté ou retiré d’une liste de composition compte pour un', () => {
    // `share_config.territoire.tabs` : un interrupteur = un identifiant dans la liste.
    expect(compterFeuillesDifferentes(['partager', 'donnees'], ['donnees'])).toBe(1)
    expect(compterFeuillesDifferentes(['partager'], ['partager', 'donnees'])).toBe(1)
    expect(compterFeuillesDifferentes(['a', 'b'], ['b', 'c'])).toBe(2)
  })

  it('une liste réordonnée sans autre changement compte pour un', () => {
    expect(compterFeuillesDifferentes(['a', 'b', 'c'], ['c', 'a', 'b'])).toBe(1)
  })

  it('une liste d’objets identifiés par `key` se compare élément par élément', () => {
    const ref = [
      { key: 'mois', enabled: true, order: 0 },
      { key: 'annee', enabled: true, order: 1 },
    ]
    // Un filtre désactivé : une feuille.
    expect(compterFeuillesDifferentes(ref, [ref[0], { ...ref[1], enabled: false }])).toBe(1)
    // Un filtre ajouté : ses feuilles.
    expect(compterFeuillesDifferentes(ref, [...ref, { key: 'regne', enabled: false, order: 2 }])).toBe(3)
    // Réordonné sans toucher aux champs : un.
    expect(compterFeuillesDifferentes(ref, [ref[1], ref[0]])).toBe(1)
  })

  it('rien de différent, rien à compter', () => {
    expect(compterFeuillesDifferentes({ a: [1, 2], b: { c: 'x' } }, { b: { c: 'x' }, a: [1, 2] })).toBe(0)
  })

  // Story backlog-sommaire-14a (AC5) : un bloc de `layout_config` s'identifie par `cle`.
  it('déplacer un `BlocStat` d’une position compte une modification, pas deux', () => {
    const blocs = [
      { type: 'stat', cle: 'phenologie' },
      { type: 'stat', cle: 'carte' },
      { type: 'stat', cle: 'groupes' },
    ]
    expect(compterFeuillesDifferentes({ blocs }, { blocs: [blocs[1], blocs[0], blocs[2]] })).toBe(1)
    // Une section se reconnaît à son `id`, ses blocs à leur `cle`.
    const section = { type: 'section', id: 'sec-aaaaaa', titre: 'Faune', blocs }
    expect(compterFeuillesDifferentes([section], [{ ...section, blocs: [blocs[2], blocs[0], blocs[1]] }])).toBe(1)
  })
})

describe('l’état du brouillon (AC1, AC4)', () => {
  const vide: EtatBrouillon = {}

  it('charger pose référence, brouillon et version ; rien n’est modifié', () => {
    const e = charger(vide, 'share_config', { a: 1 }, 'v1')
    expect(e.share_config).toEqual({ reference: { a: 1 }, brouillon: { a: 1 }, version: 'v1' })
    expect(nbModifications(e)).toBe(0)
    expect(clesModifiees(e)).toEqual([])
  })

  it('modifier change le brouillon seul, et compte les feuilles de toutes les clés', () => {
    let e = charger(vide, 'features', { share: true, download: true }, 'v1')
    e = charger(e, 'filters_config', [{ key: 'mois', enabled: true, order: 0 }], null)
    e = modifier(e, 'features', (f) => ({ ...(f as object), share: false, download: false }))
    e = modifier(e, 'filters_config', (l) => (l as { enabled: boolean }[]).map((x) => ({ ...x, enabled: false })))
    expect(e.features.reference).toEqual({ share: true, download: true })
    expect(clesModifiees(e)).toEqual(['features', 'filters_config'])
    expect(nbModifications(e)).toBe(3)
  })

  it('⛔ recharger une clé MODIFIÉE garde le brouillon (survie au changement d’onglet, AC5)', () => {
    let e = charger(vide, 'share_config', { tabs: ['a'] }, 'v1')
    e = modifier(e, 'share_config', () => ({ tabs: [] }))
    const recharge = charger(e, 'share_config', { tabs: ['a'] }, 'v1')
    expect(recharge.share_config.brouillon).toEqual({ tabs: [] })
    expect(nbModifications(recharge)).toBe(1)
  })

  it('recharger une clé NON modifiée prend la valeur et la version fraîches', () => {
    const e = charger(charger(vide, 'k', { a: 1 }, 'v1'), 'k', { a: 2 }, 'v2')
    expect(e.k).toEqual({ reference: { a: 2 }, brouillon: { a: 2 }, version: 'v2' })
  })

  it('annuler ramène chaque brouillon à sa référence', () => {
    let e = charger(vide, 'k', { a: 1 }, 'v1')
    e = modifier(e, 'k', () => ({ a: 2 }))
    e = annuler(e)
    expect(e.k.brouillon).toEqual({ a: 1 })
    expect(nbModifications(e)).toBe(0)
  })

  it('succès : la référence prend la valeur ENVOYÉE et la version avance', () => {
    let e = charger(vide, 'k', { a: 1 }, 'v1')
    e = modifier(e, 'k', () => ({ a: 2 }))
    e = appliquerSucces(e, { k: 'v2' })
    expect(e.k).toEqual({ reference: { a: 2 }, brouillon: { a: 2 }, version: 'v2' })
    expect(nbModifications(e)).toBe(0)
  })

  it('capture du bac à sable : la référence avance, la version ne bouge pas', () => {
    let e = charger(vide, 'k', { a: 1 }, 'v1')
    e = modifier(e, 'k', () => ({ a: 2 }))
    e = appliquerSucces(e, {})
    expect(e.k).toEqual({ reference: { a: 2 }, brouillon: { a: 2 }, version: 'v1' })
  })

  it('⚠️ une modification faite PENDANT l’écriture reste en cours après le succès', () => {
    let e = charger(vide, 'k', { a: 1 }, 'v1')
    e = modifier(e, 'k', () => ({ a: 2 }))
    const envoyes = { k: e.k.brouillon }
    e = modifier(e, 'k', () => ({ a: 3 }))
    e = appliquerSucces(e, { k: 'v2' }, envoyes)
    expect(e.k.reference).toEqual({ a: 2 })
    expect(e.k.brouillon).toEqual({ a: 3 })
    expect(nbModifications(e)).toBe(1)
  })

  it('story 14a : `rebaser` pose référence et version même sur une clé modifiée, le brouillon reste', () => {
    let e = charger(vide, 'k', undefined, null)
    e = modifier(e, 'k', () => ({ blocs: ['b', 'a'] }))
    e = rebaser(e, 'k', { blocs: ['a', 'b'] }, 'j1')
    expect(e.k).toEqual({ reference: { blocs: ['a', 'b'] }, brouillon: { blocs: ['b', 'a'] }, version: 'j1' })
    expect(nbModifications(e)).toBe(1)
  })

  it('story 14a : `rebaser` sur une clé non modifiée vaut `charger` : brouillon et référence prennent la valeur', () => {
    const e = rebaser(charger(vide, 'k', { a: 1 }, 'v1'), 'k', { a: 2 }, 'v2')
    expect(e.k).toEqual({ reference: { a: 2 }, brouillon: { a: 2 }, version: 'v2' })
    expect(rebaser(vide, 'k', 1, 'v1').k).toEqual({ reference: 1, brouillon: 1, version: 'v1' })
  })

  it('abandonner efface le brouillon de la page', () => {
    expect(abandonner(charger(vide, 'k', 1, null))).toEqual({})
  })

  it('les fonctions sont pures : l’état reçu n’est jamais muté', () => {
    const e = charger(vide, 'k', { a: 1 }, 'v1')
    const copie = JSON.parse(JSON.stringify(e))
    modifier(e, 'k', () => ({ a: 2 }))
    appliquerSucces(e, { k: 'v2' })
    annuler(e)
    expect(e).toEqual(copie)
  })
})

describe('libelleModifications (AC2)', () => {
  it('s’accorde au nombre', () => {
    expect(libelleModifications(1)).toBe('1 modification non enregistrée')
    expect(libelleModifications(3)).toBe('3 modifications non enregistrées')
  })
})

describe('versionLue', () => {
  it('distingue « ligne absente » (null) de « rien à contrôler » (undefined)', () => {
    expect(versionLue({ versions: { share_config: 'v1' } }, 'share_config')).toBe('v1')
    expect(versionLue({ versions: {} }, 'share_config')).toBeNull()
    expect(versionLue({}, 'share_config')).toBeUndefined()
    expect(versionLue(null, 'share_config')).toBeUndefined()
  })
})
