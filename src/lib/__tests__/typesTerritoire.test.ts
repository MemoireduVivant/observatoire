// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Noyau pur de la liste des types de territoire (story `backlog-territoires-5-registre-admin-chevron`,
 * D5-1 à D5-9, AC1) : les 7 historiques ∪ les types du registre publié, leur état, ce qui est
 * proposé, dans l'ordre de l'admin.
 */
import { describe, it, expect } from 'vitest'
import { TERRITOIRE_CONFIG, TERRITOIRE_LABELS, TERRITOIRE_LABELS_SINGULAR, TERRITOIRE_ORDER } from '@/lib/territoireConfig'
import {
  estTypeGrille,
  libelleType,
  listeReglee,
  nbTypesTerritoireProposes,
  premierTypePropose,
  refusTerritoriesConfig,
  resolveTypesTerritoire,
  typesProposes,
  typesTerritoireStatuQuo,
  type LigneRegistreType,
} from '@/lib/typesTerritoire'

type Entree = { key: string; label: string; enabled: boolean; order: number }

/** Une ligne du registre publié jointe à l'accueil ; `nb_zones` absent = pas de ligne d'accueil. */
function ligne(
  id_type: string,
  famille: LigneRegistreType['famille'],
  accueil: { total_obs: number; nb_zones: number } | null,
  libelles: [string, string] = [`Lib ${id_type}`, `Lib1 ${id_type}`],
  zonesMontrees?: number | null,
): LigneRegistreType {
  return {
    id_type,
    code_source: id_type.toUpperCase(),
    libelle: libelles[0],
    libelle_singulier: libelles[1],
    famille,
    construit: accueil !== null,
    a_des_observations: accueil ? accueil.total_obs > 0 : null,
    zones_servies: accueil?.nb_zones ?? null,
    ...(zonesMontrees === undefined ? {} : { zones_montrees: zonesMontrees }),
  }
}

/** Le registre d'herpéto lu le 2026-10-15 : 7 historiques, `com` et `mailles` construits, 5 vides. */
const FAMILLES: Record<string, LigneRegistreType['famille']> = {
  com: 'administratif', znieff: 'espaces_naturels', ens: 'espaces_naturels', pnr: 'espaces_naturels',
  rnn: 'espaces_naturels', epci: 'administratif', mailles: 'grille',
}
const REGISTRE_HERPETO: LigneRegistreType[] = TERRITOIRE_ORDER.map((t) =>
  ligne(t, FAMILLES[t], t === 'com' ? { total_obs: 1_350_594, nb_zones: 30_230 } : t === 'mailles' ? { total_obs: 1_363_617, nb_zones: 5_969 } : { total_obs: 0, nb_zones: 0 }, [TERRITOIRE_LABELS[t], TERRITOIRE_LABELS_SINGULAR[t]]),
)

/** Ligne aux sept clés, ordre non canonique, `mailles` éteinte (comme pnrlf) et `ens` éteint. */
const LIGNE_SEPT_CLES: Entree[] = [
  { key: 'pnr', label: 'Parcs naturels régionaux', enabled: true, order: 0 },
  { key: 'com', label: 'Communes', enabled: true, order: 1 },
  { key: 'mailles', label: 'Mailles 10×10 km', enabled: false, order: 2 },
  { key: 'znieff', label: 'ZNIEFF Type I', enabled: true, order: 3 },
  { key: 'ens', label: 'Espaces naturels sensibles', enabled: false, order: 4 },
  { key: 'rnn', label: 'Réserves naturelles nationales', enabled: true, order: 5 },
  { key: 'epci', label: 'Intercommunalités', enabled: true, order: 6 },
]

/** Ce que le menu proposait avant la story, à partir de la valeur brute (`Sidebar.tsx`). */
function menuAvant(stocke: Entree[]): string[] {
  if (stocke.length === 0) return TERRITOIRE_ORDER
  return [...stocke].filter((t) => t.enabled).sort((a, b) => a.order - b.order).map((t) => t.key)
}

const M5 = ligne('m5', 'grille', { total_obs: 1_362_291, nb_zones: 21_915 }, ['Mailles 5×5 km', 'Maille 5×5 km'])
const DEP = ligne('dep', 'administratif', { total_obs: 900, nb_zones: 5 }, ['Départements', 'Département'])
const REG_UNE_ZONE = ligne('reg', 'administratif', { total_obs: 900, nb_zones: 1 }, ['Régions', 'Région'])
const SCOT_VIDE = ligne('scot', 'administratif', { total_obs: 0, nb_zones: 0 })
const M1_A_CONSTRUIRE = ligne('m1', 'grille', null)
const EMPRISE = ligne('emprise', 'instance', null, ['Territoire de l’observatoire', 'Territoire de l’observatoire'])

describe('resolveTypesTerritoire : compatibilité (D5-4)', () => {
  it('ligne aux sept clés, registre et accueil illisibles : le menu d’avant, champ à champ', () => {
    const types = resolveTypesTerritoire({ registre: null, accueilHistoriques: null, stocke: LIGNE_SEPT_CLES })
    expect(typesProposes(types).map((t) => t.key)).toEqual(menuAvant(LIGNE_SEPT_CLES))
    expect(types.map((t) => [t.key, t.enabled])).toEqual(
      [...LIGNE_SEPT_CLES].sort((a, b) => a.order - b.order).map((t) => [t.key, t.enabled]),
    )
    for (const t of types) {
      expect(t.etat, t.key).toBe('inconnu')
      expect(t.libelle).toBe(TERRITOIRE_LABELS[t.key])
      expect(t.libelleSingulier).toBe(TERRITOIRE_LABELS_SINGULAR[t.key])
      expect(t.icone).toBe(TERRITOIRE_CONFIG[t.key]!.listIconName)
      expect(t.maxZonesForSearch).toBe(TERRITOIRE_CONFIG[t.key]!.maxZonesForSearch)
      expect(t.generique).toBe(false)
      expect(t.servi).toBe(true)
    }
  })

  it('ligne vide, lecture en échec : les 7 dans TERRITOIRE_ORDER, allumés', () => {
    const types = resolveTypesTerritoire({ registre: null, accueilHistoriques: null, stocke: [] })
    expect(types.map((t) => t.key)).toEqual(TERRITOIRE_ORDER)
    expect(typesProposes(types).map((t) => t.key)).toEqual(menuAvant([]))
  })

  it('même ligne, registre d’herpéto : mêmes enabled et ordre, états rendus, aucun historique éteint d’office', () => {
    const types = resolveTypesTerritoire({ registre: REGISTRE_HERPETO, accueilHistoriques: null, stocke: LIGNE_SEPT_CLES })
    expect(typesProposes(types).map((t) => t.key)).toEqual(menuAvant(LIGNE_SEPT_CLES))
    const etat = Object.fromEntries(types.map((t) => [t.key, t.etat]))
    expect(etat).toEqual({ pnr: 'vide', com: 'construit', mailles: 'construit', znieff: 'vide', ens: 'vide', rnn: 'vide', epci: 'vide' })
    expect(types.find((t) => t.key === 'pnr')).toMatchObject({ enabled: true, proposable: false, raison: 'vide' })
    expect(types.find((t) => t.key === 'com')).toMatchObject({ proposable: true, raison: null, nbZones: 30_230 })
  })

  it('ligne vide, registre d’herpéto : les 7 restent proposés, vides compris (question 4)', () => {
    const types = resolveTypesTerritoire({ registre: REGISTRE_HERPETO, accueilHistoriques: null, stocke: [] })
    expect(typesProposes(types).map((t) => t.key)).toEqual(TERRITOIRE_ORDER)
  })

  it('registre absent (instance sans zonage) : l’état des historiques vient de l’accueil', () => {
    const accueil = new Map([['com', { a_des_observations: true, zones_servies: 3 }], ['znieff', { a_des_observations: false, zones_servies: 0 }]])
    const types = resolveTypesTerritoire({ registre: null, accueilHistoriques: accueil, stocke: [] })
    expect(types.find((t) => t.key === 'com')?.etat).toBe('construit')
    expect(types.find((t) => t.key === 'znieff')?.etat).toBe('vide')
    // Un historique sans ligne d'accueil connue (VM absente) : état inconnu, statu quo.
    expect(types.find((t) => t.key === 'ens')?.etat).toBe('inconnu')
    expect(types.filter((t) => t.generique)).toEqual([])
  })
})

describe('resolveTypesTerritoire : types génériques (D5-1, D5-3, D-T10)', () => {
  const registre = [...REGISTRE_HERPETO, M5, DEP, REG_UNE_ZONE, SCOT_VIDE, M1_A_CONSTRUIRE, EMPRISE]

  it('ligne vide : les 7 dans TERRITOIRE_ORDER, puis les génériques proposables, allumés, par id_type', () => {
    const types = resolveTypesTerritoire({ registre, accueilHistoriques: null, stocke: [] })
    expect(typesProposes(types).map((t) => t.key)).toEqual([...TERRITOIRE_ORDER, 'm5', 'dep'])
  })

  it('générique proposable absent d’une ligne réglée : ajouté en fin, éteint', () => {
    const types = resolveTypesTerritoire({ registre, accueilHistoriques: null, stocke: LIGNE_SEPT_CLES })
    expect(typesProposes(types).map((t) => t.key)).toEqual(menuAvant(LIGNE_SEPT_CLES))
    const fin = types.slice(LIGNE_SEPT_CLES.length)
    expect(fin.map((t) => [t.key, t.enabled])).toEqual([['m1', false], ['m5', false], ['dep', false], ['reg', false], ['scot', false]])
  })

  it('générique allumé dans la ligne : proposé à sa place', () => {
    const stocke = [...LIGNE_SEPT_CLES, { key: 'm5', label: 'x', enabled: true, order: 1 }]
    const types = resolveTypesTerritoire({ registre, accueilHistoriques: null, stocke })
    expect(typesProposes(types).map((t) => t.key)).toEqual(['pnr', 'com', 'm5', 'znieff', 'rnn', 'epci'])
  })

  it('états et raisons : vide, à construire ; jamais proposables, forcés éteints', () => {
    const stocke = ['reg', 'scot', 'm1'].map((key, order) => ({ key, label: key, enabled: true, order }))
    const types = resolveTypesTerritoire({ registre, accueilHistoriques: null, stocke })
    const par = (k: string) => types.find((t) => t.key === k)!
    expect(par('scot')).toMatchObject({ etat: 'vide', proposable: false, raison: 'vide', avertissement: null, enabled: false, servi: true })
    expect(par('m1')).toMatchObject({ etat: 'a_construire', proposable: false, raison: 'a_construire', enabled: false, servi: false, nbZones: null })
  })

  it('une seule zone (D8T-8) : proposable avec un avertissement, allumé si l’admin l’allume', () => {
    const stocke = [{ key: 'reg', label: 'reg', enabled: true, order: 0 }]
    const types = resolveTypesTerritoire({ registre, accueilHistoriques: null, stocke })
    expect(types.find((t) => t.key === 'reg')).toMatchObject({ etat: 'construit', proposable: true, raison: null, avertissement: 'une_seule_zone', enabled: true })
  })

  it('une seule zone (D8T-8) : jamais allumé d’office sur une ligne vide', () => {
    const types = resolveTypesTerritoire({ registre, accueilHistoriques: null, stocke: [] })
    expect(types.find((t) => t.key === 'reg')).toMatchObject({ proposable: true, avertissement: 'une_seule_zone', enabled: false })
  })

  it('historique vide allumé dans la ligne : reste allumé (compatibilité, D5-3)', () => {
    const types = resolveTypesTerritoire({ registre, accueilHistoriques: null, stocke: LIGNE_SEPT_CLES })
    expect(types.find((t) => t.key === 'rnn')).toMatchObject({ etat: 'vide', enabled: true, proposable: false })
  })

  it('historique à une zone (PNR de pnrlf) allumé : reste allumé (question 2)', () => {
    const pnrlf = REGISTRE_HERPETO.map((l) => (l.id_type === 'pnr' ? { ...l, a_des_observations: true, zones_servies: 1 } : l))
    const types = resolveTypesTerritoire({ registre: pnrlf, accueilHistoriques: null, stocke: [] })
    expect(types.find((t) => t.key === 'pnr')).toMatchObject({ enabled: true, proposable: true, raison: null, avertissement: 'une_seule_zone' })
  })

  it('clé inconnue dans la ligne, et l’emprise : absentes de la sortie', () => {
    const stocke = [...LIGNE_SEPT_CLES, { key: 'foo', label: 'Foo', enabled: true, order: 7 }, { key: 'emprise', label: 'E', enabled: true, order: 8 }]
    const types = resolveTypesTerritoire({ registre, accueilHistoriques: null, stocke })
    expect(types.map((t) => t.key)).not.toContain('foo')
    expect(types.map((t) => t.key)).not.toContain('emprise')
  })

  it('libellés du registre pour un générique ; famille grille : pas de liste de zones, icône grille', () => {
    const types = resolveTypesTerritoire({ registre, accueilHistoriques: null, stocke: [] })
    expect(types.find((t) => t.key === 'm5')).toMatchObject({
      libelle: 'Mailles 5×5 km', libelleSingulier: 'Maille 5×5 km', famille: 'grille',
      maxZonesForSearch: 0, icone: 'LayoutGrid', generique: true,
    })
    expect(types.find((t) => t.key === 'dep')).toMatchObject({ maxZonesForSearch: 200, icone: 'LandPlot', famille: 'administratif' })
  })

  it('un générique qui porterait une clé historique dans le registre ne double pas l’historique', () => {
    const types = resolveTypesTerritoire({ registre, accueilHistoriques: null, stocke: [] })
    expect(types.filter((t) => t.key === 'mailles')).toHaveLength(1)
    expect(types.find((t) => t.key === 'mailles')?.generique).toBe(false)
  })

  it('order est l’index dans la sortie', () => {
    const types = resolveTypesTerritoire({ registre, accueilHistoriques: null, stocke: LIGNE_SEPT_CLES })
    expect(types.map((t) => t.order)).toEqual(types.map((_, i) => i))
  })
})

describe('libelleType et nbTypesTerritoireProposes', () => {
  const types = resolveTypesTerritoire({ registre: [...REGISTRE_HERPETO, M5], accueilHistoriques: null, stocke: [] })

  it('historique : libellé du code ; générique : libellé du registre', () => {
    expect(libelleType('com', types, 'pluriel')).toBe('Communes')
    expect(libelleType('com', types, 'singulier')).toBe('Commune')
    expect(libelleType('m5', types, 'pluriel')).toBe('Mailles 5×5 km')
    expect(libelleType('m5', types, 'singulier')).toBe('Maille 5×5 km')
  })

  it('historique hors liste résolue : libellé du code ; inconnu : repli, jamais l’identifiant', () => {
    expect(libelleType('znieff', [], 'singulier')).toBe('ZNIEFF Type I')
    expect(libelleType('dep', [], 'pluriel')).toBe('Territoires')
    expect(libelleType('dep', [], 'singulier')).toBe('Territoire')
  })

  it('nbTypesTerritoireProposes compte les types allumés de la liste résolue', () => {
    expect(nbTypesTerritoireProposes(types)).toBe(8)
    const reglee = resolveTypesTerritoire({ registre: null, accueilHistoriques: null, stocke: LIGNE_SEPT_CLES })
    expect(nbTypesTerritoireProposes(reglee)).toBe(5)
  })
})

describe('refusTerritoriesConfig (D5-5, AC3)', () => {
  const registre = [...REGISTRE_HERPETO, M5, DEP, REG_UNE_ZONE, SCOT_VIDE, M1_A_CONSTRUIRE, EMPRISE]
  const entree = (key: string, enabled = true, order = 0) => ({ key, label: key, enabled, order })

  it('ligne aux sept clés, historiques vides allumés compris : acceptée', () => {
    expect(refusTerritoriesConfig(LIGNE_SEPT_CLES, registre)).toBeNull()
    expect(refusTerritoriesConfig(TERRITOIRE_ORDER.map((k, i) => entree(k, true, i)), REGISTRE_HERPETO)).toBeNull()
  })

  it('générique proposable allumé, ou non proposable éteint : accepté', () => {
    expect(refusTerritoriesConfig([entree('m5'), entree('reg', false), entree('m1', false)], registre)).toBeNull()
  })

  it('clé inconnue, ou de famille instance : refusée, la clé nommée', () => {
    expect(refusTerritoriesConfig([entree('com'), entree('foo', false, 1)], registre)).toEqual({ cle: 'foo', champ: '1.key', raison: 'Type de territoire inconnu : foo.' })
    expect(refusTerritoriesConfig([entree('emprise', false)], registre)?.cle).toBe('emprise')
  })

  it('générique à une seule zone allumé : accepté (D8T-8)', () => {
    expect(refusTerritoriesConfig([entree('reg')], registre)).toBeNull()
  })

  it('générique non proposable allumé : refusé avec la raison', () => {
    expect(refusTerritoriesConfig([entree('scot')], registre)).toEqual({
      cle: 'scot', champ: '0.enabled', raison: 'Le type « Lib scot » ne peut pas être proposé : il ne compte aucune observation.',
    })
    expect(refusTerritoriesConfig([entree('m1')], registre)?.raison).toContain('pas encore construit')
  })

  it('registre illisible : historiques acceptés, générique refusé', () => {
    expect(refusTerritoriesConfig(LIGNE_SEPT_CLES, null)).toBeNull()
    expect(refusTerritoriesConfig([entree('m5', false)], null)?.raison).toBe('L’état des types de territoire n’a pas pu être lu. Réessayez.')
  })
})

describe('listeReglee et premierTypePropose (store)', () => {
  const registre = [...REGISTRE_HERPETO, M5, REG_UNE_ZONE]
  it('ligne vide : non réglée, avec ou sans génériques, un type à une seule zone compris', () => {
    expect(listeReglee(resolveTypesTerritoire({ registre: null, accueilHistoriques: null, stocke: [] }))).toBe(false)
    expect(listeReglee(resolveTypesTerritoire({ registre, accueilHistoriques: null, stocke: [] }))).toBe(false)
  })
  it('type à une seule zone allumé par l’admin, tout le reste comme une ligne vide : réglée', () => {
    const cles = [...TERRITOIRE_ORDER, 'm5', 'reg']
    const stocke = cles.map((key, order) => ({ key, label: key, enabled: true, order }))
    expect(listeReglee(resolveTypesTerritoire({ registre, accueilHistoriques: null, stocke }))).toBe(true)
    const eteint = stocke.map((s) => (s.key === 'reg' ? { ...s, enabled: false } : s))
    expect(listeReglee(resolveTypesTerritoire({ registre, accueilHistoriques: null, stocke: eteint }))).toBe(false)
  })
  it('ligne réglée : réglée ; premier type proposé dans l’ordre de l’admin', () => {
    const types = resolveTypesTerritoire({ registre, accueilHistoriques: null, stocke: LIGNE_SEPT_CLES })
    expect(listeReglee(types)).toBe(true)
    expect(premierTypePropose(types)).toBe('pnr')
  })
  it('aucun type proposé : com', () => {
    const tousEteints = TERRITOIRE_ORDER.map((key, order) => ({ key, label: key, enabled: false, order }))
    expect(premierTypePropose(resolveTypesTerritoire({ registre: null, accueilHistoriques: null, stocke: tousEteints }))).toBe('com')
  })
})

describe('grilles comme types de territoire (story backlog-territoires-7, D7-3, D7-4, D7-6)', () => {
  const grille = (id: string) => ligne(id, 'grille', { total_obs: 10, nb_zones: 4 })
  /** Registre dans un ordre quelconque : les grilles se rangent par côté, à leur place dans l'ordre des id_type. */
  const registre = [...REGISTRE_HERPETO, grille('m50'), grille('m5'), grille('m20'), grille('m1'), grille('m2'), DEP, ligne('reg', 'administratif', { total_obs: 9, nb_zones: 3 })]

  it('ligne vide : historiques, puis dep, les grilles par côté, puis reg', () => {
    const types = resolveTypesTerritoire({ registre, accueilHistoriques: null, stocke: [] })
    expect(typesProposes(types).map((t) => t.key)).toEqual([...TERRITOIRE_ORDER, 'm1', 'm2', 'm5', 'm20', 'm50', 'dep', 'reg'])
  })

  it('ligne réglée aux sept clés : les grilles ajoutées en fin, éteintes, dans le même ordre', () => {
    const types = resolveTypesTerritoire({ registre, accueilHistoriques: null, stocke: LIGNE_SEPT_CLES })
    expect(types.slice(LIGNE_SEPT_CLES.length).map((t) => [t.key, t.enabled])).toEqual(
      ['m1', 'm2', 'm5', 'm20', 'm50', 'dep', 'reg'].map((k) => [k, false]),
    )
  })

  it('une grille de code inconnu (ni M1 ni M50…) garde l’ordre des id_type, après les grilles connues', () => {
    const hexa = { ...grille('h5'), code_source: 'HEXA5' }
    const types = resolveTypesTerritoire({ registre: [...REGISTRE_HERPETO, grille('m5'), hexa, grille('m1')], accueilHistoriques: null, stocke: [] })
    expect(types.slice(TERRITOIRE_ORDER.length).map((t) => t.key)).toEqual(['m1', 'm5', 'h5'])
  })

  it('codeSource : celui du code pour un historique, celui du registre pour un générique', () => {
    const types = resolveTypesTerritoire({ registre, accueilHistoriques: null, stocke: [] })
    expect(types.find((t) => t.key === 'mailles')?.codeSource).toBe(TERRITOIRE_CONFIG.mailles!.areaTypeCode)
    expect(types.find((t) => t.key === 'com')?.codeSource).toBe(TERRITOIRE_CONFIG.com!.areaTypeCode)
    expect(types.find((t) => t.key === 'm1')?.codeSource).toBe('M1')
    expect(typesTerritoireStatuQuo().map((t) => t.codeSource)).toEqual(TERRITOIRE_ORDER.map((k) => TERRITOIRE_CONFIG[k]!.areaTypeCode))
  })

  it('estTypeGrille : famille grille dans la liste résolue', () => {
    const types = resolveTypesTerritoire({ registre, accueilHistoriques: null, stocke: [] })
    expect(estTypeGrille('mailles', types)).toBe(true)
    expect(estTypeGrille('m5', types)).toBe(true)
    expect(estTypeGrille('com', types)).toBe(false)
    expect(estTypeGrille('dep', types)).toBe(false)
    expect(estTypeGrille('inconnu', types)).toBe(false)
  })

  it('estTypeGrille : `mailles` reste une grille avant que la liste arrive (liste vide) et dans le statu quo', () => {
    expect(estTypeGrille('mailles', [])).toBe(true)
    expect(estTypeGrille('com', [])).toBe(false)
    expect(estTypeGrille('m5', [])).toBe(false)
    expect(estTypeGrille('mailles', typesTerritoireStatuQuo())).toBe(true)
  })
})

describe('D8T-3 : D-T10 compte les zones que le visiteur verrait (story backlog-territoires-8)', () => {
  const avec = (...lignes: LigneRegistreType[]) =>
    resolveTypesTerritoire({ registre: [...REGISTRE_HERPETO, ...lignes], accueilHistoriques: null, stocke: [] })
  const par = (types: ReturnType<typeof avec>, key: string) => types.find((t) => t.key === key)!

  it('sans emprise (zones_montrees absent ou null) : sortie identique, champ à champ', () => {
    const sans = avec(ligne('reg', 'administratif', { total_obs: 10, nb_zones: 13 }), ligne('dep', 'administratif', { total_obs: 10, nb_zones: 96 }))
    const nul = avec(ligne('reg', 'administratif', { total_obs: 10, nb_zones: 13 }, undefined, null), ligne('dep', 'administratif', { total_obs: 10, nb_zones: 96 }, undefined, null))
    expect(nul).toEqual(sans)
    expect(par(sans, 'reg')).toMatchObject({ proposable: true, raison: null, nbZones: 13 })
  })

  it('13 zones dans la VM, 1 montrée : proposable avec l’avertissement une_zone_dans_le_territoire, éteint d’office (D8T-8)', () => {
    const t = par(avec(ligne('reg', 'administratif', { total_obs: 10, nb_zones: 13 }, undefined, 1)), 'reg')
    expect(t).toMatchObject({ etat: 'construit', proposable: true, raison: null, avertissement: 'une_zone_dans_le_territoire', enabled: false, nbZones: 13 })
  })

  it('96 zones dans la VM, 5 montrées : proposable sans avertissement, allumé', () => {
    const t = par(avec(ligne('dep', 'administratif', { total_obs: 10, nb_zones: 96 }, undefined, 5)), 'dep')
    expect(t).toMatchObject({ proposable: true, raison: null, avertissement: null, enabled: true })
  })

  it('2 zones dont une écartée par le seuil (1 montrée) : avertissement ; aucune montrée : non proposable', () => {
    expect(par(avec(ligne('scot', 'administratif', { total_obs: 10, nb_zones: 2 }, undefined, 1)), 'scot')).toMatchObject({ proposable: true, avertissement: 'une_zone_dans_le_territoire' })
    expect(par(avec(ligne('scot', 'administratif', { total_obs: 10, nb_zones: 2 }, undefined, 0)), 'scot')).toMatchObject({ proposable: false, raison: 'aucune_zone_dans_le_territoire', avertissement: null, enabled: false })
  })

  it('une seule zone dans la VM garde son avertissement d’avant l’emprise (une_seule_zone)', () => {
    expect(par(avec(ligne('reg', 'administratif', { total_obs: 10, nb_zones: 1 }, undefined, 1)), 'reg')).toMatchObject({ proposable: true, avertissement: 'une_seule_zone' })
  })

  it('un historique allumé à 1 zone montrée reste allumé, avec l’avertissement', () => {
    const registre = REGISTRE_HERPETO.map((l) => (l.id_type === 'com' ? { ...l, zones_montrees: 1 } : l))
    const types = resolveTypesTerritoire({
      registre,
      accueilHistoriques: null,
      stocke: TERRITOIRE_ORDER.map((key, order) => ({ key, label: key, enabled: true, order })),
    })
    expect(types.find((t) => t.key === 'com')).toMatchObject({ enabled: true, proposable: true, avertissement: 'une_zone_dans_le_territoire' })
  })

  it('écriture : une zone montrée allumée acceptée ; aucune zone montrée refusée, avec sa phrase', () => {
    const une = [ligne('reg', 'administratif', { total_obs: 10, nb_zones: 13 }, undefined, 1)]
    expect(refusTerritoriesConfig([{ key: 'reg', label: 'Régions', enabled: true, order: 0 }], une)).toBeNull()
    const aucune = [ligne('reg', 'administratif', { total_obs: 10, nb_zones: 13 }, undefined, 0)]
    expect(refusTerritoriesConfig([{ key: 'reg', label: 'Régions', enabled: true, order: 0 }], aucune)?.raison).toContain('aucune de ses zones n’est dans le territoire de l’observatoire')
  })
})
