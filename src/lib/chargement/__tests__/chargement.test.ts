// SPDX-FileCopyrightText: 2026 Mathias Broutin (NatureEnLigne)
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Story `backlog-chargement-orbes` (AC3 à AC6) : le noyau pur du chargement, forme, état et teinte.
 *
 * La librairie est lue ici en vrai (`resolvePreset`, `STATE_TO_MODE`) : c'est elle qui plante sur
 * une taille de dessin qu'elle ne connaît pas, jamais notre table.
 */
import { describe, it, expect } from 'vitest'
import { resolvePreset, STATE_TO_MODE, type OrbState } from 'thinking-orbs'
import { DESSINS_ORBE, TAILLES_CHARGEMENT, formeDuChargement } from '../formeDuChargement'
import { ETATS_ORBE, ETAT_ORBE_DEFAUT, STYLES_CHARGEMENT, TAILLE_ORBE_FICHE, TEINTES_CHARGEMENT } from '../etatsOrbe'
import { SURFACES_CHARGEMENT, TEINTE_PAR_SURFACE, couleurDeLOrbe, couleurDeLaRoue } from '../teinteSurface'
import { resolveChargement } from '../reglage'
import { REGLAGE_CHARGEMENT_DEFAUT } from '../defaut'
import { COULEURS_INTERFACE, DEFAULT_THEME, LONGUEUR_CHART_RAMP, resolveTheme } from '@/lib/themeResolve'

const HEX6 = /^#[0-9a-f]{6}$/i
const DEFAUT_SPINNER_HEX = COULEURS_INTERFACE.find((c) => c.champ === 'spinner_color')!.defautHex

describe('ETATS_ORBE : les neuf états de la librairie, verdict T0 du 2026-10-20', () => {
  it('porte exactement les états publiés par thinking-orbs 0.3.2', () => {
    expect(ETATS_ORBE.map((e) => e.id).sort()).toEqual(Object.keys(STATE_TO_MODE).sort())
  })

  it('le premier état est le défaut, Respiration', () => {
    expect(ETAT_ORBE_DEFAUT).toBe('breathing')
    expect(ETATS_ORBE[0].id).toBe(ETAT_ORBE_DEFAUT)
    expect(ETATS_ORBE[0].libelle).toBe('Respiration')
  })

  it('chaque libellé est français et distinct, jamais le nom anglais de l’état', () => {
    const libelles = ETATS_ORBE.map((e) => e.libelle)
    expect(new Set(libelles).size).toBe(ETATS_ORBE.length)
    for (const e of ETATS_ORBE) expect(e.libelle.toLowerCase()).not.toBe(e.id)
  })

  it('les deux enums du réglage, premier = statu quo', () => {
    expect(STYLES_CHARGEMENT).toEqual(['roue', 'orbe'])
    expect(TEINTES_CHARGEMENT).toEqual(['unie', 'rampe'])
  })
})

describe('AC4 : formeDuChargement ne sort jamais un dessin inconnu de la librairie', () => {
  it('les dessins de la table sont ceux de la librairie', () => {
    expect([...DESSINS_ORBE]).toEqual([20, 32, 64])
  })

  it.each(TAILLES_CHARGEMENT.flatMap((t) => STYLES_CHARGEMENT.map((s) => [t, s] as const)))(
    'taille %i, style %s',
    (taille, style) => {
      const forme = formeDuChargement(taille, { style })
      if (style === 'roue') {
        expect(forme).toEqual({ forme: 'roue' })
        return
      }
      expect(forme.forme).toBe('orbe')
      if (forme.forme !== 'orbe') return
      expect(DESSINS_ORBE).toContain(forme.dessin)
      expect(forme.affichage).toBe(taille)
      // La vraie librairie : chaque état se résout à ce dessin, sans planter.
      for (const e of ETATS_ORBE) expect(() => resolvePreset(e.id as OrbState, forme.dessin)).not.toThrow()
    },
  )

  it('verdict T0 : le dessin natif si la taille en a un, sinon le natif supérieur réduit ; au-delà de 64, le 64 agrandi', () => {
    const dessins = Object.fromEntries(
      TAILLES_CHARGEMENT.map((t) => {
        const f = formeDuChargement(t, { style: 'orbe' })
        return [t, f.forme === 'orbe' ? f.dessin : null]
      }),
    )
    expect(dessins).toEqual({ 32: 32, 40: 64, 48: 64, 64: 64, 80: 64 })
  })

  it('écran des fiches : l’orbe à la taille réglée par l’admin, 160 par défaut, dessin 64 ; les autres surfaces à leur taille', () => {
    expect(formeDuChargement(80, { style: 'orbe' }, 'fiche')).toEqual({ forme: 'orbe', dessin: 64, affichage: 160 })
    expect(formeDuChargement(80, { style: 'orbe', tailleOrbeFiche: 212 }, 'fiche')).toEqual({ forme: 'orbe', dessin: 64, affichage: 212 })
    // La taille réglée ne touche que les fiches.
    expect(formeDuChargement(64, { style: 'orbe', tailleOrbeFiche: 212 }, 'carte-accueil')).toEqual({ forme: 'orbe', dessin: 64, affichage: 64 })
    expect(formeDuChargement(80, { style: 'orbe' }, 'comparaison')).toEqual({ forme: 'orbe', dessin: 64, affichage: 80 })
    expect(formeDuChargement(64, { style: 'orbe' }, 'carte-accueil')).toEqual({ forme: 'orbe', dessin: 64, affichage: 64 })
    // La roue des fiches ne change pas (AC1).
    expect(formeDuChargement(80, { style: 'roue' }, 'fiche')).toEqual({ forme: 'roue' })
  })

  it('anti-tautologie : la librairie plante bien sur un dessin hors table', () => {
    expect(() => resolvePreset('breathing', 40 as never)).toThrow()
  })
})

describe('AC3 : la teinte passée à l’orbe est toujours un hex à six chiffres', () => {
  const cas: [string, unknown][] = [
    ['spinner_color posé', { primary_ramp: ['#111111'], spinner_color: '#1D4ED8' }],
    ['spinner_color en hex court (seed psql)', { primary_ramp: ['#111111'], spinner_color: '#abc' }],
    ['spinner_color absent', { primary_ramp: ['#111111'] }],
    ['chart_ramp absente', { primary_ramp: ['#111111'] }],
    ['chart_ramp illisible', { primary_ramp: ['#111111'], chart_ramp: ['rouge', 'vert'] }],
    ['chart_ramp en hex courts', { primary_ramp: ['#111111'], chart_ramp: ['#abc', '#def', '#123', '#456', '#789', '#aaa', '#bbb'] }],
    ['clé absente', undefined],
    ['clé illisible', 'n’importe quoi'],
  ]

  it.each(cas)('%s', (_cas, stocke) => {
    for (const teinte of TEINTES_CHARGEMENT) {
      const reglage = { ...resolveChargement(resolveTheme(stocke)), style: 'orbe' as const, teinte }
      expect(reglage.hexSpinner).toMatch(HEX6)
      expect(reglage.hexRampe).toHaveLength(LONGUEUR_CHART_RAMP)
      for (const surface of SURFACES_CHARGEMENT) expect(couleurDeLOrbe(surface, reglage)).toMatch(HEX6)
    }
  })

  it('spinner_color absent : le hex de départ de l’admin, équivalent du défaut CSS de `@theme`', () => {
    // `defautHex` est la conversion de `var(--color-amber-600)` (garde `themeDefautsCss.test.ts`).
    expect(DEFAUT_SPINNER_HEX).toBe('#e17100')
    expect(resolveChargement(resolveTheme({ primary_ramp: ['#111111'] })).hexSpinner).toBe(DEFAUT_SPINNER_HEX)
  })

  it('hex court normalisé en six chiffres minuscules', () => {
    expect(resolveChargement(resolveTheme({ primary_ramp: ['#111111'], spinner_color: '#ABC' })).hexSpinner).toBe('#aabbcc')
  })

  it('chart_ramp illisible : la rampe par défaut', () => {
    expect(resolveChargement(resolveTheme({ chart_ramp: ['rouge'] })).hexRampe).toEqual(DEFAULT_THEME.chart_ramp)
  })
})

describe('AC5 : une teinte fixe par surface en mode rampe, la couleur de chargement en mode unie', () => {
  const RAMPE = ['#000001', '#000002', '#000003', '#000004', '#000005', '#000006', '#000007']
  const base = resolveChargement(resolveTheme({ primary_ramp: ['#111111'], spinner_color: '#123456', chart_ramp: RAMPE }))

  it('la table couvre chaque surface, utilise les 7 couleurs de la rampe une fois chacune', () => {
    expect(Object.keys(TEINTE_PAR_SURFACE).sort()).toEqual([...SURFACES_CHARGEMENT].sort())
    const indices = Object.values(TEINTE_PAR_SURFACE).filter((v): v is number => typeof v === 'number')
    expect(indices.sort()).toEqual([0, 1, 2, 3, 4, 5, 6])
  })

  it('les fiches et l’aperçu admin gardent la couleur de chargement, même en mode rampe', () => {
    expect(TEINTE_PAR_SURFACE.fiche).toBe('spinner')
    expect(TEINTE_PAR_SURFACE['apercu-admin']).toBe('spinner')
  })

  it.each(STYLES_CHARGEMENT)('style %s, teinte rampe : chaque surface prend sa couleur de la table', (style) => {
    const reglage = { ...base, style, teinte: 'rampe' as const }
    for (const surface of SURFACES_CHARGEMENT) {
      const attendu = TEINTE_PAR_SURFACE[surface] === 'spinner' ? '#123456' : RAMPE[TEINTE_PAR_SURFACE[surface] as number]
      expect(couleurDeLOrbe(surface, reglage), surface).toBe(attendu)
      // La roue : la couleur de rampe en style en ligne, sinon le jeton `border-spinner` suffit.
      expect(couleurDeLaRoue(surface, reglage), surface).toBe(TEINTE_PAR_SURFACE[surface] === 'spinner' ? null : attendu)
    }
  })

  it.each(STYLES_CHARGEMENT)('style %s, teinte unie : toutes les surfaces prennent la couleur de chargement', (style) => {
    const reglage = { ...base, style, teinte: 'unie' as const }
    for (const surface of SURFACES_CHARGEMENT) {
      expect(couleurDeLOrbe(surface, reglage), surface).toBe('#123456')
      expect(couleurDeLaRoue(surface, reglage), surface).toBeNull()
    }
  })
})

describe('AC6 : une valeur hors enum, écrite en SQL, est servie comme le défaut', () => {
  it.each([
    ['spinner_style', { spinner_style: 'toupie' }, 'style', 'roue'],
    ['spinner_style non chaîne', { spinner_style: 1 }, 'style', 'roue'],
    ['spinner_orbe_etat', { spinner_orbe_etat: 'thinking' }, 'etat', 'breathing'],
    ['spinner_orbe_etat à la casse près', { spinner_orbe_etat: 'Weaving' }, 'etat', 'breathing'],
    ['spinner_teinte', { spinner_teinte: 'arc-en-ciel' }, 'teinte', 'unie'],
  ] as const)('%s', (_cas, stocke, champ, attendu) => {
    expect(() => resolveChargement(resolveTheme(stocke))).not.toThrow()
    expect(resolveChargement(resolveTheme(stocke))[champ]).toBe(attendu)
  })

  it.each([
    ['absente', {}, 160],
    ['dans les bornes', { spinner_orbe_taille_fiche: 200 }, 200],
    ['borne basse', { spinner_orbe_taille_fiche: 64 }, 64],
    ['borne haute', { spinner_orbe_taille_fiche: 240 }, 240],
    ['sous la borne (SQL)', { spinner_orbe_taille_fiche: 20 }, 160],
    ['au-dessus (SQL)', { spinner_orbe_taille_fiche: 900 }, 160],
    ['décimale (SQL)', { spinner_orbe_taille_fiche: 150.5 }, 160],
    ['chaîne (SQL)', { spinner_orbe_taille_fiche: '200' }, 160],
  ] as const)('spinner_orbe_taille_fiche %s', (_cas, stocke, attendu) => {
    expect(resolveChargement(resolveTheme(stocke)).tailleOrbeFiche).toBe(attendu)
  })

  it('les bornes de la taille des fiches : 64 à 240, 160 par défaut', () => {
    expect(TAILLE_ORBE_FICHE).toEqual({ min: 64, max: 240, defaut: 160 })
  })

  it('valeurs de l’enum servies telles quelles', () => {
    const r = resolveChargement(resolveTheme({ spinner_style: 'orbe', spinner_orbe_etat: 'weaving', spinner_teinte: 'rampe' }))
    expect([r.style, r.etat, r.teinte]).toEqual(['orbe', 'weaving', 'rampe'])
  })

  it('défaut de toute la clé : la roue, unie, Respiration, la couleur de départ et la rampe par défaut', () => {
    expect(REGLAGE_CHARGEMENT_DEFAUT).toEqual({
      style: 'roue',
      etat: 'breathing',
      teinte: 'unie',
      hexSpinner: '#e17100',
      hexRampe: DEFAULT_THEME.chart_ramp,
      tailleOrbeFiche: 160,
    })
  })

  it('le défaut en littéraux est exactement la sortie du résolveur sur une clé absente', () => {
    expect(REGLAGE_CHARGEMENT_DEFAUT).toEqual(resolveChargement(resolveTheme(undefined)))
  })

  it('structure figée : le provider ne peut pas la muter', () => {
    expect(Object.isFrozen(REGLAGE_CHARGEMENT_DEFAUT)).toBe(true)
    expect(Object.isFrozen(REGLAGE_CHARGEMENT_DEFAUT.hexRampe)).toBe(true)
  })
})
